import fixWebmDuration from 'fix-webm-duration';
import type { CaptionStyle } from '../engine/overlay';
import { Stage, type Story } from '../engine/stage';
import { Stopped } from './film';

const TYPES = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.42E028,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];

/**
 * Last resort for browsers that cannot encode frame by frame: plays the story on
 * a canvas of its own and films it. It runs in real time, so while the page is
 * hidden it pauses, sound and all, and goes on from there afterwards.
 */
export async function filmLive(story: Story, sound: AudioBuffer, captionStyle: CaptionStyle, watermark: string, width: number, bitrate: number, context: AudioContext,
  onProgress: (done: number, total: number) => void, stopped: () => boolean): Promise<{ blob: Blob; extension: 'mp4' | 'webm' }> {
  const canvas = document.createElement('canvas');
  if (!('MediaRecorder' in window) || !canvas.captureStream) throw new Error('This browser cannot make videos. Use a recent Chrome, Edge, Safari or Firefox.');
  const stage = new Stage(canvas, width);
  const total = Math.round(story.duration * 30);
  try {
    stage.captionStyle = captionStyle;
    stage.watermark = watermark;
    stage.load(story);
    stage.render(0);
    await context.resume();
    const stream = canvas.captureStream(30);
    const out = context.createMediaStreamDestination();
    out.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
    const mimeType = TYPES.find((m) => MediaRecorder.isTypeSupported(m));
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bitrate, audioBitsPerSecond: 160_000 });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const closed = new Promise<void>((resolve, reject) => {
      recorder.onstop = () => resolve();
      recorder.onerror = () => reject(new Error('The video encoder of this browser failed. Try 720p.'));
    });
    const source = new AudioBufferSourceNode(context, { buffer: sound });
    source.connect(out);
    const onVisibility = () => {
      if (document.hidden) { if (recorder.state === 'recording') recorder.pause(); void context.suspend(); }
      else void context.resume().then(() => { if (recorder.state === 'paused') recorder.resume(); });
    };
    document.addEventListener('visibilitychange', onVisibility);
    recorder.start(1000);
    const begin = context.currentTime + 0.05;
    source.start(begin);
    try {
      await new Promise<void>((resolve, reject) => {
        const tick = () => {
          if (stopped()) return reject(new Stopped());
          const t = Math.max(0, context.currentTime - begin);
          stage.render(Math.min(t, story.duration - 0.001));
          onProgress(Math.min(total, Math.round(t * 30)), total);
          if (t >= story.duration) resolve();
          else requestAnimationFrame(tick);
        };
        tick();
      });
    } finally {
      document.removeEventListener('visibilitychange', onVisibility);
      source.stop();
      source.disconnect();
      if (recorder.state !== 'inactive') recorder.stop();
      stream.getVideoTracks().forEach((t) => t.stop());
    }
    await closed;
    const type = (recorder.mimeType || mimeType || 'video/webm').split(';')[0];
    let blob = new Blob(chunks, { type });
    if (!blob.size) throw new Error('This browser returned an empty video. Please try another browser.');
    // Chrome leaves the length out of WebM files, which breaks seeking and some uploads.
    if (type === 'video/webm') blob = await fixWebmDuration(blob, story.duration * 1000, { logger: false });
    return { blob, extension: type === 'video/mp4' ? 'mp4' : 'webm' };
  } finally {
    stage.dispose();
  }
}
