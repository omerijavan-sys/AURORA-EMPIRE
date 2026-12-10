// Splits long audio into Whisper-sized windows (Whisper reads 30 s at a time). Each cut is moved to the quietest
// moment near the window's end, so words are rarely split in half, and each window is transcribed on its own.

export const SAMPLE_RATE = 16_000;

export interface AudioWindow {
  start: number; // sample index (inclusive)
  end: number; // sample index (exclusive)
}

export interface WindowOptions {
  /** Target window length in seconds (default 28, under Whisper's 30 s limit). */
  targetSec?: number;
  /** How far back from the target the cut may move to find silence (default 4 s). */
  searchSec?: number;
  /** Frame length for the energy scan (default 20 ms). */
  frameSec?: number;
  sampleRate?: number;
}

export function planWindows(samples: Float32Array, opts: WindowOptions = {}): AudioWindow[] {
  const sr = opts.sampleRate ?? SAMPLE_RATE;
  const target = Math.round((opts.targetSec ?? 28) * sr);
  const search = Math.round((opts.searchSec ?? 4) * sr);
  const frame = Math.max(1, Math.round((opts.frameSec ?? 0.02) * sr));
  const out: AudioWindow[] = [];
  let start = 0;
  while (start < samples.length) {
    const remaining = samples.length - start;
    // Don't leave a tiny tail window: take the rest when it fits in target + 2 s.
    if (remaining <= target + 2 * sr) {
      out.push({ start, end: samples.length });
      break;
    }
    const hardEnd = start + target;
    const from = Math.max(start + frame, hardEnd - search);
    let bestAt = hardEnd;
    let bestEnergy = Infinity;
    for (let at = from; at + frame <= hardEnd; at += frame) {
      let e = 0;
      for (let i = at; i < at + frame; i++) e += samples[i] * samples[i];
      // `<=` keeps the latest of equally quiet frames, so windows stay as long as possible.
      if (e <= bestEnergy) {
        bestEnergy = e;
        bestAt = at + (frame >> 1);
      }
    }
    out.push({ start, end: bestAt });
    start = bestAt;
  }
  return out;
}

/** RMS level of a slice, 0–1. Used to skip silent windows without running the model. */
export function rms(samples: Float32Array, start = 0, end = samples.length): number {
  if (end <= start) return 0;
  let sum = 0;
  for (let i = start; i < end; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / (end - start));
}
