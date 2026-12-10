"use client";

import { SAMPLE_RATE } from "./windows.ts";

type AudioContextCtor = typeof AudioContext;

/** Decodes any browser-playable file (mp3, wav, m4a, webm, ogg…) to 16 kHz mono PCM, the format Whisper expects. */
export async function decodeTo16kMono(blob: Blob): Promise<{ samples: Float32Array; durationSec: number }> {
  const Ctx: AudioContextCtor | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
  if (!Ctx) throw new Error("This browser can't decode audio (no Web Audio API).");
  const ctx = new Ctx();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  } catch {
    throw new Error("This audio format can't be decoded by your browser. Try MP3, WAV, M4A or WebM.");
  } finally {
    ctx.close().catch(() => {});
  }
  const length = Math.max(1, Math.ceil(decoded.duration * SAMPLE_RATE));
  // Rendering into a 1-channel 16 kHz context both resamples and down-mixes to mono.
  const offline = new OfflineAudioContext(1, length, SAMPLE_RATE);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start();
  const rendered = await offline.startRendering();
  return { samples: rendered.getChannelData(0), durationSec: decoded.duration };
}

/** Duration without the full resample, for files dropped into the vault. */
export async function probeDuration(blob: Blob): Promise<number> {
  const url = URL.createObjectURL(blob);
  try {
    return await new Promise<number>((resolve) => {
      const a = new Audio();
      a.preload = "metadata";
      a.onloadedmetadata = () => {
        // MediaRecorder webm files report Infinity until seeked to the end.
        if (Number.isFinite(a.duration)) return resolve(a.duration);
        a.currentTime = 1e9;
        a.ontimeupdate = () => {
          a.ontimeupdate = null;
          resolve(Number.isFinite(a.duration) ? a.duration : 0);
        };
      };
      a.onerror = () => resolve(0);
      a.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
