import { directOffline } from '../shared/director';
import { directPlay, type Play } from '../shared/play';
import { applyBible, settingOf, type Counter, type Episode, type Series } from '../shared/series';
import { estimateDuration, estimateWords, splitBeats } from '../shared/text';
import { alignWords, sceneTimes } from '../shared/timeline';
import type { ShotList, Word } from '../shared/types';
import { voiceOf, type VoiceId } from '../shared/voices';
import { Refused, type Ticket } from './account';
import { directScript, speak, speakLines, startSilent, type About } from './api';
import { FRAME, type CaptionStyle } from './engine/overlay';
import { Stage, type Story } from './engine/stage';
import { decode, mixSound } from './sound';

export type Step = 'writing' | 'directing' | 'voice' | 'rendering';

export interface ShotReport { lines: string[]; rules: Array<{ text: string; ok: boolean }>; ok: boolean }
export interface Prepared { story: Story; audio: AudioBuffer; warnings: string[]; title: string; shots: ShotReport; /** Leave to make the video. A silent look at the story needs none. */ ticket: Ticket | null }
export interface Request { /** A dialogue. Without one, the script is read by one narrator. */ play?: Play; title?: string; counter?: Counter | null; script: string; speed: number; voice: VoiceId; music: boolean; /** One narrator reads everything, also what characters say. */ alone?: boolean; /** Go on without a voice after it failed. */ silent?: boolean; /** Only a look: no voice, and it does not count as a video. */ look?: boolean; about: About; onTicket?: (t: Ticket) => void; episode?: { series: Series; episode: Episode } }

/** The voice failed even after retries. The person decides what happens next. */
export class VoiceError extends Error {}

export function buildStory(shots: ShotList, words: Word[], audioDuration: number): Story {
  const times = sceneTimes(shots, words, audioDuration);
  return { shots, words, times, duration: times[times.length - 1].end };
}

/** Beats the AI director can take in one go. */
const LONG = 28;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The voice, with a second try before giving up. */
async function voiceOver(script: string, play: Play | undefined, alone: boolean, speed: number, voice: VoiceId, about: About, warnings: string[], onTicket?: (t: Ticket) => void): Promise<{ sound: AudioBuffer; words: Word[]; ticket: Ticket }> {
  let failure: Error = new Error('No answer.');
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await wait(1200);
    try {
      const res = play
        ? await speakLines(play.lines.map((l) => ({ text: l.line, voice: (!alone && play.people.find((p) => p.name === l.speaker)?.voice) || 'narrator' })), speed, voice, about)
        : { ...(await speak(script, speed, voice, about)), missed: 0 };
      onTicket?.(res.ticket);
      const bytes = Uint8Array.from(atob(res.audio), (c) => c.charCodeAt(0));
      const sound = await decode(bytes.buffer);
      if (sound.duration < 0.5) throw new Error('The voice came back empty.');
      if (res.voice && res.voice !== voice) warnings.push(`The voice "${voiceOf(voice).label}" did not answer, so "${voiceOf(res.voice).label}" reads this one.`);
      if (res.missed) warnings.push(`${res.missed} lines are read by another voice, because the right one did not answer.`);
      if (res.estimated) warnings.push('The voice gave no word timings, so captions are timed by word length.');
      const words = play && res.words.length ? res.words : play || res.estimated ? estimateWords(script, sound.duration) : alignWords(script, res.words);
      return { sound, words, ticket: res.ticket };
    } catch (e) {
      if (e instanceof Refused) throw e;
      failure = e as Error;
    }
  }
  throw new VoiceError(failure.message);
}

/** The preview on the page. Exports do not go through here. */
export class Player {
  readonly stage: Stage;
  private context: AudioContext | null = null;
  private stopCurrent: (() => void) | null = null;
  private prepared: Prepared | null = null;
  private at = 0;
  private observer: ResizeObserver;

  constructor(private canvas: HTMLCanvasElement) {
    this.stage = new Stage(canvas, this.fit());
    // As sharp as the screen needs and no more: phones get hot from drawing pixels nobody sees.
    this.observer = new ResizeObserver(() => {
      const width = this.fit();
      if (Math.abs(width - this.stage.target.width) < 18) return;
      this.stage.resize(width);
      if (!this.stopCurrent) this.stage.render(this.at);
    });
    this.observer.observe(canvas);
  }

  private fit() {
    return Math.min(FRAME.width, Math.max(270, Math.round((this.canvas.clientWidth || 360) * Math.min(devicePixelRatio || 1, 2))));
  }

  /** Must be called from a click so the browser allows sound. */
  unlockAudio(): AudioContext {
    this.context ??= new AudioContext();
    void this.context.resume();
    return this.context;
  }

  private show(t: number) {
    this.at = t;
    this.stage.render(t);
  }

  /** A still frame for the empty editor. */
  showPoster(script: string) {
    const shots = directOffline(splitBeats(script));
    this.stage.load(buildStory(shots, [], estimateDuration(script)));
    this.show(1.2);
  }

  async prepare(request: Request, onStep: (s: Step) => void): Promise<Prepared> {
    this.stop();
    const { speed, voice, episode, play } = request;
    // What is said. Names of speakers are not.
    const script = play ? play.lines.map((l) => l.line).join('\n') : request.script;
    const warnings: string[] = [];

    onStep('directing');
    let shots: ShotList;
    // A dialogue comes with everything the stage needs, line by line.
    if (play) shots = directPlay(play, request.title ?? 'BlockTown', request.counter ?? null);
    // The AI director loses the thread in a long text; the built-in one does not.
    else if (splitBeats(script).length > LONG) shots = directOffline(splitBeats(script));
    else try {
      const res = await directScript(script, episode && settingOf(episode.series, episode.episode));
      shots = res.shots;
      if (res.warning) warnings.push(res.warning);
    } catch (e) {
      shots = directOffline(splitBeats(script));
      warnings.push(`AI director unavailable (${(e as Error).message}) The built-in director made the shots.`);
    }
    if (episode && !play) shots = applyBible(shots, episode.series, episode.episode);

    onStep('voice');
    let sound: AudioBuffer | null = null;
    let words: Word[];
    let ticket: Ticket | null = null;
    if (request.look) {
      words = estimateWords(script, estimateDuration(script, speed));
    } else if (request.silent) {
      ({ ticket } = await startSilent(script, request.about));
      request.onTicket?.(ticket);
      words = estimateWords(script, estimateDuration(script, speed));
      warnings.push('This video has no voice.');
    } else ({ sound, words, ticket } = await voiceOver(script, play, !!request.alone, speed, voice, request.about, warnings, request.onTicket));

    const story = buildStory(shots, words, sound?.duration ?? estimateDuration(script, speed));
    this.stage.load(story);
    const report = this.stage.report();
    console.log(['SHOT LIST', ...report.lines, ...report.rules.map((r) => `${r.ok ? 'PASS' : 'FAIL'} ${r.text}`)].join('\n'));
    this.prepared = { story, audio: await mixSound(sound, this.stage.edit, story.duration, request.music ? { seed: script.length } : null, this.stage.moments()), warnings, title: shots.title, shots: report, ticket };
    this.show(0);
    return this.prepared;
  }

  setCaptionStyle(style: CaptionStyle) {
    this.stage.captionStyle = style;
    if (!this.stopCurrent && this.prepared) this.show(this.at);
  }

  /** What free videos carry in the corner, so the preview shows what the file will look like. */
  setWatermark(text: string) {
    this.stage.watermark = text;
    if (!this.stopCurrent && this.prepared) this.show(this.at);
  }

  /** A small picture of the best moment, without captions, for the series page. */
  thumbnail(): string {
    const small = Object.assign(document.createElement('canvas'), { width: 216, height: 384 });
    this.stage.render(this.stage.bestMoment(), false);
    small.getContext('2d')!.drawImage(this.stage.target as HTMLCanvasElement, 0, 0, 216, 384);
    this.stage.render(this.at);
    return small.toDataURL('image/jpeg', 0.72);
  }

  stop() {
    this.stopCurrent?.();
  }

  /** Plays the story once. It pauses, sound and picture, while the page is hidden. */
  async preview(onProgress: (p: number) => void): Promise<void> {
    const { story, audio } = this.prepared!;
    this.stop();
    const context = this.unlockAudio();
    await context.resume();
    return new Promise((resolve) => {
      const source = new AudioBufferSourceNode(context, { buffer: audio });
      source.connect(context.destination);
      // The audio clock drives the picture, so captions stay on the voice.
      const begin = context.currentTime + 0.05;
      source.start(begin);
      let frame = 0;
      const visible = () => { if (document.hidden) { cancelAnimationFrame(frame); void context.suspend(); } else void context.resume().then(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(tick); }); };
      const finish = () => {
        cancelAnimationFrame(frame);
        document.removeEventListener('visibilitychange', visible);
        this.stopCurrent = null;
        source.stop();
        source.disconnect();
        resolve();
      };
      const tick = () => {
        const t = Math.max(0, context.currentTime - begin);
        this.show(Math.min(t, story.duration - 0.001));
        onProgress(Math.min(1, t / story.duration));
        if (t >= story.duration) finish();
        else frame = requestAnimationFrame(tick);
      };
      document.addEventListener('visibilitychange', visible);
      this.stopCurrent = finish;
      tick();
    });
  }

  dispose() {
    this.stop();
    this.observer.disconnect();
    this.stage.dispose();
    void this.context?.close();
  }
}
