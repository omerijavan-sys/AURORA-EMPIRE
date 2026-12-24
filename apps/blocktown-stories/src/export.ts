import {
  AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, WebMOutputFormat,
  canEncodeAudio, canEncodeVideo, type AudioCodec, type VideoCodec,
} from 'mediabunny';

export const EXPORT_FPS = 30;
const SIZE = { width: 1080, height: 1920 };

interface Plan { video: VideoCodec; audio: AudioCodec; mp4: boolean }

/** Picks a file type this device can write. MP4 with H.264 plays everywhere, so it comes first. */
export async function exportPlan(bitrate: number): Promise<Plan | null> {
  if (!('VideoEncoder' in window)) return null;
  if (await canEncodeVideo('avc', { ...SIZE, bitrate })) {
    if (!(await canEncodeAudio('aac'))) {
      // Firefox and some Linux builds cannot write AAC sound themselves.
      const { registerAacEncoder } = await import('@mediabunny/aac-encoder');
      registerAacEncoder();
    }
    return { video: 'avc', audio: 'aac', mp4: true };
  }
  for (const video of ['vp9', 'vp8'] as const) {
    if ((await canEncodeVideo(video, { ...SIZE, bitrate })) && (await canEncodeAudio('opus'))) return { video, audio: 'opus', mp4: false };
  }
  return null;
}

/** Lets the page breathe between frames. Unlike a timer, this is not slowed down in a hidden tab. */
const breathe = () => new Promise<void>((resolve) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); resolve(); };
  port2.postMessage(0);
});

/**
 * Draws every frame of the film in turn and writes it at its exact time. A slow
 * phone takes longer to finish, but the file never skips, stalls or freezes.
 */
export async function exportVideo(options: {
  plan: Plan; canvas: HTMLCanvasElement; sound: AudioBuffer; duration: number; bitrate: number;
  draw: (t: number) => void; onProgress: (done: number) => void; stopped: () => boolean;
}): Promise<{ blob: Blob; extension: 'mp4' | 'webm' } | null> {
  const { plan, canvas, sound, duration, bitrate, draw, onProgress, stopped } = options;
  const target = new BufferTarget();
  const output = new Output({ format: plan.mp4 ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(), target });
  const video = new CanvasSource(canvas, { codec: plan.video, bitrate, keyFrameInterval: 2 });
  const audio = new AudioBufferSource({ codec: plan.audio, bitrate: 160_000 });
  output.addVideoTrack(video, { frameRate: EXPORT_FPS });
  output.addAudioTrack(audio);
  await output.start();
  try {
    // The sound goes in alongside the picture, a second at a time.
    const frames = Math.round(duration * EXPORT_FPS);
    const step = sound.sampleRate;
    for (let n = 0; n < frames; n++) {
      if (stopped()) { await output.cancel(); return null; }
      if (n % EXPORT_FPS === 0) {
        const from = (n / EXPORT_FPS) * step, length = Math.min(step, sound.length - from);
        if (length > 0) {
          const part = new AudioBuffer({ numberOfChannels: sound.numberOfChannels, length, sampleRate: step });
          for (let c = 0; c < sound.numberOfChannels; c++) part.copyToChannel(sound.getChannelData(c).subarray(from, from + length), c);
          await audio.add(part);
        }
      }
      draw(n / EXPORT_FPS);
      await video.add(n / EXPORT_FPS, 1 / EXPORT_FPS);
      onProgress((n + 1) / frames);
      await breathe();
    }
    await output.finalize();
  } catch (e) {
    if (output.state !== 'canceled' && output.state !== 'finalized') await output.cancel().catch(() => undefined);
    throw e;
  }
  return { blob: new Blob([target.buffer!], { type: plan.mp4 ? 'video/mp4' : 'video/webm' }), extension: plan.mp4 ? 'mp4' : 'webm' };
}
