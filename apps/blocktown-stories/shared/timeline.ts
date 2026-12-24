import type { ShotList, Word } from './types';
import { splitWords } from './text';

export interface TimedScene { start: number; end: number }
export const TAIL_SECONDS = 1;

/** Scene start/end times, taken from the first word of each scene. */
export function sceneTimes(shots: ShotList, words: Word[], audioDuration: number): TimedScene[] {
  const total = Math.max(audioDuration, words.at(-1)?.end ?? 0) + TAIL_SECONDS;
  const counts = shots.scenes.map((s) => Math.max(1, splitWords(s.text).length));
  const sum = counts.reduce((a, b) => a + b, 0);
  let index = 0;
  const starts = counts.map((n, i) => {
    // The voice may split words a little differently, so scale the index.
    const w = Math.min(words.length - 1, Math.round((index / sum) * words.length));
    index += n;
    if (i === 0) return 0;
    // Somebody new speaks: their voice starts a moment before the picture follows.
    const lead = /^["“]/.test(shots.scenes[i].text) ? 0.12 : -0.08;
    return words[w] ? Math.max(0, words[w].start + lead) : (i / counts.length) * total;
  });
  return starts.map((start, i) => ({ start, end: i + 1 < starts.length ? Math.max(starts[i + 1], start + 0.1) : total }));
}

/** Index of the word to show as the caption at time t, or -1. */
export function wordAt(words: Word[], t: number): number {
  let lo = 0, hi = words.length - 1, found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (words[mid].start <= t) { found = mid; lo = mid + 1; }
    else hi = mid - 1;
  }
  if (found < 0) return -1;
  const next = words[found + 1];
  return t < (next ? Math.min(next.start, words[found].end + 0.6) : words[found].end + 0.5) ? found : -1;
}
