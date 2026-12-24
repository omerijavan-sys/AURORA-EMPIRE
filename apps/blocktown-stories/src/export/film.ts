import {
  ALL_FORMATS, AudioSample, AudioSampleSource, BlobSource, BufferTarget, EncodedPacket, EncodedVideoPacketSource, Input, Mp4OutputFormat, Output, WebMOutputFormat,
  canEncodeAudio,
} from 'mediabunny';
import type { CaptionStyle } from '../engine/overlay';
import { Stage, type Story } from '../engine/stage';

/**
 * Turns a story into a video file without showing or playing it. Frame n is the
 * picture at n / 30 seconds, so the result never depends on how fast, or when,
 * it is drawn. Runs in a worker (film.worker.ts) or, where that is impossible,
 * on the page. Nothing here may touch the page or the clock.
 */
export const FPS = 30;
/** Frames per block. Each block starts afresh, so a lost encoder costs two seconds of work, not the film. */
const BLOCK = 60;
const TRIES = 6;

export interface FilmJob {
  story: Story;
  captionStyle: CaptionStyle;
  watermark: string;
  width: 1080 | 720;
  bitrate: number;
  sound: { channels: Float32Array<ArrayBuffer>[]; sampleRate: number };
}
export interface FilmFile { buffer: ArrayBuffer; extension: 'mp4' | 'webm'; mime: string; frames: number; seconds: number; /** Blocks that had to be drawn again. */ resumed: number }
export interface FilmHooks { onProgress: (done: number, total: number) => void; stopped: () => boolean }

/** No way to encode here: the caller may film the preview in real time instead. */
export class NoEncoder extends Error {}
export class Stopped extends Error {}

interface Plan { config: VideoEncoderConfig; video: 'avc' | 'vp9' | 'vp8'; audio: 'aac' | 'opus' }

async function choosePlan(width: number, height: number, bitrate: number): Promise<Plan> {
  if (typeof VideoEncoder === 'undefined') throw new NoEncoder('This browser has no video encoder.');
  const base = { width, height, bitrate, framerate: FPS, latencyMode: 'quality' as const };
  // MP4 with H.264 plays everywhere, so it comes first.
  const options: Array<[Plan['video'], string]> = [['avc', 'avc1.640028'], ['avc', 'avc1.4d0028'], ['avc', 'avc1.42e028'], ['vp9', 'vp09.00.40.08'], ['vp8', 'vp8']];
  for (const [video, codec] of options) {
    const config: VideoEncoderConfig = { ...base, codec, ...(video === 'avc' ? { avc: { format: 'avc' as const } } : {}) };
    const ok = await VideoEncoder.isConfigSupported(config).then((r) => r.supported, () => false);
    if (!ok) continue;
    if (video === 'avc') return { config, video, audio: 'aac' };
    if (await canEncodeAudio('opus')) return { config, video, audio: 'opus' };
  }
  throw new NoEncoder('This browser cannot encode video.');
}

/** Lets other work run between frames. Browsers slow timers down in hidden tabs, but not this. */
const breathe = () => new Promise<void>((resolve) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); resolve(); };
  port2.postMessage(0);
});

/** Fails if `work` takes too long. Time the phone spent asleep does not count. */
function within<T>(work: Promise<T>, seconds: number, what: string): Promise<T> {
  return new Promise((resolve, reject) => {
    let left = seconds * 2;
    const timer = setInterval(() => { if (--left < 0) { clearInterval(timer); reject(new Error(`${what} stopped answering.`)); } }, 500);
    work.then(resolve, reject).finally(() => clearInterval(timer));
  });
}

let ownAac = false;
async function useOwnAac() {
  if (ownAac) return;
  ownAac = true;
  // iPhones before iOS 26 and Firefox cannot write AAC sound themselves.
  const { registerAacEncoder } = await import('@mediabunny/aac-encoder');
  registerAacEncoder();
}

/** Opens the file and writes the whole soundtrack, at exact sample positions. */
async function openFile(plan: Plan, sound: FilmJob['sound']) {
  const target = new BufferTarget();
  const output = new Output({ format: plan.video === 'avc' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(), target });
  const video = new EncodedVideoPacketSource(plan.video);
  const audio = new AudioSampleSource({ codec: plan.audio, bitrate: 160_000 });
  output.addVideoTrack(video, { frameRate: FPS });
  output.addAudioTrack(audio);
  await output.start();
  const { channels, sampleRate } = sound, length = channels[0].length;
  for (let from = 0; from < length; from += sampleRate) {
    const n = Math.min(sampleRate, length - from);
    const data = new Float32Array(n * channels.length);
    channels.forEach((c, k) => data.set(c.subarray(from, from + n), k * n));
    const sample = new AudioSample({ data, format: 'f32-planar', numberOfChannels: channels.length, sampleRate, timestamp: from / sampleRate });
    await within(audio.add(sample), 20, 'The sound encoder');
    sample.close();
  }
  audio.close();
  return { target, output, video };
}

interface Chunk { chunk: EncodedVideoChunk; meta?: EncodedVideoChunkMetadata }

/** The video encoder, with failures turned into exceptions at the next step. */
class BlockEncoder {
  private out: Chunk[] = [];
  private failure: Error | null = null;
  private encoder: VideoEncoder;
  constructor(config: VideoEncoderConfig) {
    this.encoder = new VideoEncoder({ output: (chunk, meta) => this.out.push({ chunk, meta }), error: (e) => { this.failure = e; } });
    this.encoder.configure(config);
  }
  private check() {
    if (this.failure) throw this.failure;
    if (this.encoder.state !== 'configured') throw new Error('The video encoder was closed.');
  }
  async add(picture: HTMLCanvasElement | OffscreenCanvas, n: number, first: boolean) {
    this.check();
    const at = (k: number) => Math.round((k * 1e6) / FPS);
    const frame = new VideoFrame(picture, { timestamp: at(n), duration: at(n + 1) - at(n) });
    try { this.encoder.encode(frame, { keyFrame: first }); } finally { frame.close(); }
    if (this.encoder.encodeQueueSize > 3) await within((async () => { while (this.encoder.encodeQueueSize > 2 && !this.failure) await breathe(); })(), 20, 'The video encoder');
  }
  /** Everything encoded since the last call. */
  async take(expected: number): Promise<Chunk[]> {
    this.check();
    await within(this.encoder.flush(), 20, 'The video encoder');
    this.check();
    const out = this.out;
    this.out = [];
    if (out.length !== expected) throw new Error(`The video encoder returned ${out.length} of ${expected} frames.`);
    return out;
  }
  close() { if (this.encoder.state !== 'closed') this.encoder.close(); }
}

/** Reads the finished file back, so an empty or silent one is never handed over. */
async function inspect(blob: Blob, frames: number, seconds: number) {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  const video = await input.getPrimaryVideoTrack(), audio = await input.getPrimaryAudioTrack();
  if (!video || !audio) throw new Error(`The finished file has no ${video ? 'sound' : 'picture'}.`);
  const pictures = (await video.computePacketStats()).packetCount;
  const heard = await audio.computeDuration();
  if (pictures !== frames) throw new Error(`The finished file has ${pictures} of ${frames} frames.`);
  if (Math.abs(heard - seconds) > 0.25) throw new Error(`The sound is ${heard.toFixed(1)}s long but the picture ${seconds.toFixed(1)}s.`);
}

export async function makeFilm(job: FilmJob, makeCanvas: (w: number, h: number) => HTMLCanvasElement | OffscreenCanvas, hooks: FilmHooks): Promise<FilmFile> {
  const height = (job.width / 9) * 16;
  const plan = await choosePlan(job.width, height, job.bitrate);
  const total = Math.max(1, Math.round(job.story.duration * FPS));
  hooks.onProgress(0, total);
  if (plan.audio === 'aac' && !(await canEncodeAudio('aac', { numberOfChannels: job.sound.channels.length, sampleRate: job.sound.sampleRate, bitrate: 160_000 }))) await useOwnAac();
  const file = await openFile(plan, job.sound).catch(async (e) => {
    if (plan.audio !== 'aac' || ownAac) throw e;
    // Some phones say they can write AAC and then cannot.
    await useOwnAac();
    return openFile(plan, job.sound);
  });

  let stage: Stage | null = null;
  let encoder: BlockEncoder | null = null;
  let resumed = 0;
  const openStage = () => {
    const s = new Stage(makeCanvas(job.width, height), job.width);
    s.captionStyle = job.captionStyle;
    s.watermark = job.watermark;
    s.load(job.story);
    return s;
  };
  try {
    for (let from = 0; from < total; from += BLOCK) {
      const to = Math.min(total, from + BLOCK);
      for (let attempt = 1; ; attempt++) {
        try {
          if (!stage || stage.lost) { stage?.dispose(); stage = openStage(); }
          encoder ??= new BlockEncoder(plan.config);
          for (let n = from; n < to; n++) {
            if (hooks.stopped()) throw new Stopped();
            stage.render(n / FPS);
            if (stage.lost) throw new Error('The graphics memory was taken away.');
            await encoder.add(stage.target, n, n === from);
            hooks.onProgress(n + 1, total);
            await breathe();
          }
          const block = await encoder.take(to - from);
          for (const { chunk, meta } of block) await file.video.add(EncodedPacket.fromEncodedChunk(chunk), meta);
          break;
        } catch (e) {
          if (e instanceof Stopped || attempt >= TRIES) throw e;
          // The system took the encoder or the graphics away, usually while the app was in the background.
          console.warn(`Export: going back to frame ${from}. ${(e as Error).message}`);
          resumed++;
          encoder?.close();
          encoder = null;
          await new Promise((r) => setTimeout(r, 150 * attempt));
        }
      }
    }
    file.video.close();
    await file.output.finalize();
  } catch (e) {
    await file.output.cancel().catch(() => undefined);
    throw e;
  } finally {
    encoder?.close();
    stage?.dispose();
  }
  const mp4 = plan.video === 'avc', mime = mp4 ? 'video/mp4' : 'video/webm';
  const buffer = file.target.buffer!;
  await inspect(new Blob([buffer], { type: mime }), total, job.story.duration);
  return { buffer, extension: mp4 ? 'mp4' : 'webm', mime, frames: total, seconds: job.story.duration, resumed };
}
