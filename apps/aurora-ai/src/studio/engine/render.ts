/**
 * Export: renders the whole song (every track, its effects, mute and solo, the master) on an OfflineAudioContext with the
 * same mixer and scheduler as playback, then saves it as a WAV file. The metronome and the loop region are left out.
 */
import type { Doc } from "../types";
import { beatsToSec, songEnd, beatsPerBar } from "../theory";
import { Mixer } from "./mixer";
import { Buffers } from "./buffers";
import { scheduleRange } from "./schedule";
import { encodeWav } from "./wav";

export async function renderMix(doc: Doc, bpm: number, timeSig: string, buffers: Buffers, onProgress?: (f: number) => void): Promise<AudioBuffer> {
  const rate = 44100;
  const end = songEnd(doc.clips, beatsPerBar(timeSig));
  const seconds = beatsToSec(end, bpm) + 2.5;   // room for the reverb and echo to die away
  if (seconds > 20 * 60) throw new Error("The song is longer than 20 minutes, too long to export in the browser.");
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);
  const mixer = new Mixer(ctx, bpm);
  mixer.sync(doc.tracks, doc.master.volume, true);
  const start = 0.05;
  scheduleRange({ ctx, mixer, buffers, bpm, timeOf: (b) => start + beatsToSec(b, bpm), out: (id) => mixer.channel(id)?.input ?? null },
    { ...doc, loop: { ...doc.loop, on: false } }, 0, end + 1e-6, 0);
  let timer: number | null = null;
  if (onProgress) timer = window.setInterval(() => onProgress(Math.min(0.99, ctx.currentTime / seconds)), 200);
  try { return await ctx.startRendering(); } finally { if (timer !== null) window.clearInterval(timer); onProgress?.(1); }
}

export async function exportWav(doc: Doc, bpm: number, timeSig: string, buffers: Buffers, onProgress?: (f: number) => void): Promise<Blob> {
  const out = await renderMix(doc, bpm, timeSig, buffers, onProgress);
  keepUnderFullScale(out);
  return new Blob([encodeWav(out)], { type: "audio/wav" });
}

/** If the mix goes over full scale anywhere, turns the whole file down just enough (to -0.2 dB), so the WAV never clips. */
export function keepUnderFullScale(b: { numberOfChannels: number; getChannelData(ch: number): Float32Array }, ceiling = 0.977): number {
  let peak = 0;
  for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; } }
  if (peak <= ceiling) return 1;
  const g = ceiling / peak;
  for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] *= g; }
  return g;
}
