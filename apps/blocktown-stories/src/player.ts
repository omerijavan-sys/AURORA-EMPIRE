import fixWebmDuration from 'fix-webm-duration';
import { directOffline } from '../shared/director';
import { estimateDuration, estimateWords, splitBeats } from '../shared/text';
import { sceneTimes } from '../shared/timeline';
import type { ShotList, Word } from '../shared/types';
import type { VoiceId } from '../shared/voices';
import { directScript, speak } from './api';
import type { CaptionStyle } from './engine/overlay';
import { Stage, type Story } from './engine/stage';
import { exportPlan, exportVideo } from './export';
import { mixSound } from './sound';

export type Step = 'writing' | 'directing' | 'voice' | 'rendering';

export interface ShotReport { lines: string[]; rules: Array<{ text: string; ok: boolean }>; ok: boolean }
export interface Prepared { story: Story; audio: AudioBuffer; warnings: string[]; title: string; shots: ShotReport }
/** fps is what the file plays at. Only the live fallback can fall below 30. */
export interface Recording { blob: Blob; extension: 'mp4' | 'webm'; fps: number }

const MIME_TYPES = [
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/mp4;codecs=avc1.42E028,mp4a.40.2',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

export function buildStory(shots: ShotList, words: Word[], audioDuration: number): Story {
  const times = sceneTimes(shots, words, audioDuration);
  return { shots, words, times, duration: times[times.length - 1].end };
}

export class Player {
  readonly stage: Stage;
  private context: AudioContext | null = null;
  private stopCurrent: (() => void) | null = null;
  private prepared: Prepared | null = null;

  private bitrate: number;

  constructor(canvas: HTMLCanvasElement, renderScale = 1) {
    // Phones hand the file to the app in one piece, so keep it small there.
    this.bitrate = matchMedia('(pointer: coarse)').matches ? 5_000_000 : 12_000_000;
    this.stage = new Stage(canvas, renderScale);
  }

  /** Must be called from a click so the browser allows sound. */
  unlockAudio() {
    this.context ??= new AudioContext();
    void this.context.resume();
  }

  /** A still frame for the empty editor. */
  showPoster(script: string) {
    const shots = directOffline(splitBeats(script));
    const story = buildStory(shots, [], estimateDuration(script));
    this.stage.load(story);
    this.stage.render(1.2);
  }

  async prepare(script: string, speed: number, voice: VoiceId, onStep: (s: Step) => void): Promise<Prepared> {
    this.stop();
    const warnings: string[] = [];

    onStep('directing');
    let shots: ShotList;
    try {
      const res = await directScript(script);
      shots = res.shots;
      if (res.warning) warnings.push(res.warning);
    } catch (e) {
      shots = directOffline(splitBeats(script));
      warnings.push(`AI director unavailable (${(e as Error).message}) The built-in director made the shots.`);
    }

    onStep('voice');
    let spoken: AudioBuffer | null = null;
    let words: Word[];
    let duration: number;
    try {
      const res = await speak(script, speed, voice);
      const bytes = Uint8Array.from(atob(res.audio), (c) => c.charCodeAt(0));
      this.context ??= new AudioContext();
      spoken = await this.context.decodeAudioData(bytes.buffer);
      duration = spoken.duration;
      words = res.words;
      if (res.estimated) {
        words = estimateWords(script, duration);
        warnings.push('The voice gave no word timings, so captions are timed by word length.');
      }
    } catch (e) {
      duration = estimateDuration(script, speed);
      words = estimateWords(script, duration);
      warnings.push(`No voiceover (${(e as Error).message}) This video will be silent.`);
    }

    const story = buildStory(shots, words, duration);
    this.stage.load(story);
    const report = this.stage.report();
    console.log(['SHOT LIST', ...report.lines, ...report.rules.map((r) => `${r.ok ? 'PASS' : 'FAIL'} ${r.text}`)].join('\n'));
    this.prepared = { story, audio: await mixSound(spoken, this.stage.edit, story.duration), warnings, title: shots.title, shots: report };
    this.stage.render(0);
    return this.prepared;
  }

  setCaptionStyle(style: CaptionStyle) {
    this.stage.captionStyle = style;
  }

  stop() {
    this.stopCurrent?.();
  }

  /** Plays the story once. Resolves true if it reached the end. */
  private run(audioTarget: AudioNode | null, onProgress: (p: number) => void): Promise<boolean> {
    const { story, audio } = this.prepared!;
    this.stop();
    return new Promise((resolve) => {
      const context = this.context!;
      const source = context.createBufferSource();
      source.buffer = audio;
      source.connect(context.destination);
      if (audioTarget) source.connect(audioTarget);
      // The audio clock drives the picture, so captions stay on the voice.
      const begin = context.currentTime + 0.05;
      source.start(begin);
      let frame = 0;
      this.framesDrawn = 0;
      const finish = (complete: boolean) => {
        cancelAnimationFrame(frame);
        this.stopCurrent = null;
        source.stop();
        source.disconnect();
        resolve(complete);
      };
      this.stopCurrent = () => finish(false);
      const tick = () => {
        const t = Math.max(0, context.currentTime - begin);
        this.stage.render(Math.min(t, story.duration - 0.001));
        this.framesDrawn++;
        onProgress(Math.min(1, t / story.duration));
        if (t >= story.duration) finish(true);
        else frame = requestAnimationFrame(tick);
      };
      tick();
    });
  }

  async preview(onProgress: (p: number) => void) {
    await this.context?.resume();
    return this.run(null, onProgress);
  }

  /** Makes the video file. Resolves null if it was stopped. */
  async record(onProgress: (p: number) => void): Promise<Recording | null> {
    this.stop();
    const { story, audio } = this.prepared!;
    const plan = await exportPlan(this.bitrate).catch(() => null);
    if (!plan) return this.recordLive(onProgress);
    let stopped = false;
    this.stopCurrent = () => { stopped = true; };
    // Keep the screen from sleeping while the frames are drawn.
    const awake = await navigator.wakeLock?.request('screen').catch(() => null);
    try {
      const file = await exportVideo({
        plan, canvas: this.stage.target, sound: audio, duration: story.duration, bitrate: this.bitrate,
        draw: (t) => this.stage.render(t), onProgress, stopped: () => stopped,
      });
      return file && { ...file, fps: 30 };
    } finally {
      this.stopCurrent = null;
      void awake?.release();
    }
  }

  /** For browsers without a frame-by-frame encoder: films the canvas while it plays. */
  private async recordLive(onProgress: (p: number) => void): Promise<Recording | null> {
    if (!('MediaRecorder' in window) || !this.stage.target.captureStream) throw new Error('This browser cannot record video. Use a recent Chrome, Edge or Firefox.');
    this.context ??= new AudioContext();
    await this.context.resume();
    this.stop();
    this.stage.render(0);

    const stream = this.stage.target.captureStream(30);
    const sound = this.context.createMediaStreamDestination();
    sound.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
    const mimeType = MIME_TYPES.find((m) => MediaRecorder.isTypeSupported(m));
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: this.bitrate, audioBitsPerSecond: 160_000 });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const stopped = new Promise<void>((resolve, reject) => {
      recorder.onstop = () => resolve();
      recorder.onerror = () => reject(new Error('The browser video encoder failed. Try the "Fast" render quality.'));
    });

    // Browsers pause drawing in hidden tabs, which would freeze the video.
    let interrupted = false;
    const onHide = () => {
      if (document.hidden) {
        interrupted = true;
        this.stop();
      }
    };
    document.addEventListener('visibilitychange', onHide);
    // Keep the screen from sleeping while the story records.
    const awake = await navigator.wakeLock?.request('screen').catch(() => null);
    const started = performance.now();
    recorder.start(1000);
    let complete = false;
    try {
      complete = await this.run(sound, onProgress);
    } finally {
      document.removeEventListener('visibilitychange', onHide);
      void awake?.release();
      const elapsed = performance.now() - started;
      if (recorder.state !== 'inactive') recorder.stop();
      await stopped;
      stream.getTracks().forEach((t) => t.stop());
      this.lastElapsed = elapsed;
    }
    if (interrupted) throw new Error('Recording stopped because the tab was hidden. Keep this tab visible and export again.');
    if (!complete) return null;

    const type = (recorder.mimeType || mimeType || 'video/webm').split(';')[0];
    let blob = new Blob(chunks, { type });
    // Chrome leaves the length out of WebM files, which breaks seeking and some uploads.
    if (type === 'video/webm') blob = await fixWebmDuration(blob, this.lastElapsed, { logger: false });
    return { blob, extension: type === 'video/mp4' ? 'mp4' : 'webm', fps: Math.min(30, (this.framesDrawn * 1000) / this.lastElapsed) };
  }

  private lastElapsed = 0;
  private framesDrawn = 0;

  dispose() {
    this.stop();
    this.stage.dispose();
    void this.context?.close();
  }
}
