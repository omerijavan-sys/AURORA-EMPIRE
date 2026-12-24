import type { ShotList, Word } from './types';
import { splitWords } from './text';

export interface TimedScene { start: number; end: number }
export const TAIL_SECONDS = 1;
/** A dialogue ends on a picture that holds. */
export const FINALE_SECONDS = 2;

/** Scene start/end times, taken from the first word of each scene. */
export function sceneTimes(shots: ShotList, words: Word[], audioDuration: number): TimedScene[] {
  const total = Math.max(audioDuration, words.at(-1)?.end ?? 0) + (shots.talk ? FINALE_SECONDS : TAIL_SECONDS);
  const counts = shots.scenes.map((s) => Math.max(1, splitWords(s.text).length));
  const sum = counts.reduce((a, b) => a + b, 0);
  let index = 0;
  const starts = counts.map((n, i) => {
    // The voice may split words a little differently, so scale the index.
    const w = Math.min(words.length - 1, Math.round((index / sum) * words.length));
    index += n;
    if (i === 0) return 0;
    // Somebody new speaks: their voice starts a moment before the picture follows.
    const lead = shots.talk ? -0.12 : /^["“]/.test(shots.scenes[i].text) ? 0.12 : -0.08;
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

const letters = (w: string) => w.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '');

/**
 * Gives every word of the script its own time from what the voice reported.
 * The voice joins, splits or skips words ("$1,200", "9:30", "no-one"), so counting
 * along makes captions and pictures slide further off with every scene. Here
 * each word is found by its letters, and only the odd ones between are shared out.
 */
export function alignWords(script: string, spoken: Word[]): Word[] {
  const texts = splitWords(script);
  if (!spoken.length || !texts.length) return [];
  const a = texts.map(letters), b = spoken.map((w) => letters(w.text));
  const n = a.length, m = b.length;
  // Longest run of matching words, long words counting for more.
  const score = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  const same = (i: number, j: number) => (a[i] && a[i] === b[j] ? 1 + a[i].length / 10 : 0);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    const hit = same(i, j);
    score[i][j] = Math.max(score[i + 1][j], score[i][j + 1], hit ? hit + score[i + 1][j + 1] : 0);
  }
  const match = new Array<number>(n).fill(-1);
  for (let i = 0, j = 0; i < n && j < m; ) {
    const hit = same(i, j);
    if (hit && score[i][j] <= hit + score[i + 1][j + 1] + 1e-9) match[i++] = j++;
    else if (score[i + 1][j] >= score[i][j + 1]) i++;
    else j++;
  }
  const out: Word[] = [];
  for (let i = 0; i < n; ) {
    if (match[i] >= 0) { const w = spoken[match[i]]; out.push({ text: texts[i++], start: w.start, end: w.end }); continue; }
    let to = i;
    while (to < n && match[to] < 0) to++;
    // Words the voice reported differently: spread them over what was said in between.
    const before = i ? match[i - 1] : -1, after = to < n ? match[to] : m;
    const from = before + 1 < after ? spoken[before + 1].start : before >= 0 ? spoken[before].end : 0;
    const until = before + 1 < after ? spoken[after - 1].end : after < m ? spoken[after].start : from + 0.25 * (to - i);
    const sizes = a.slice(i, to).map((w) => w.length + 1), sum = sizes.reduce((x, y) => x + y, 0);
    let at = from;
    for (let k = i; k < to; k++) {
      const end = at + (Math.max(0, until - from) * sizes[k - i]) / sum;
      out.push({ text: texts[k], start: at, end });
      at = end;
    }
    i = to;
  }
  // Time only runs forwards.
  out.forEach((w, i) => { if (i) w.start = Math.max(w.start, out[i - 1].start); w.end = Math.max(w.end, w.start); });
  return out;
}

/** Words shown together: two to four at a time, never across the end of a sentence. */
export function captionGroups(words: Word[]): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const size = (a: number, b: number) => words.slice(a, b + 1).reduce((n, w) => n + w.text.length + 1, -1);
  for (let from = 0; from < words.length; ) {
    // One sentence, or up to the next pause.
    let end = from;
    while (end + 1 < words.length && !/[.!?…]["”']?$/.test(words[end].text) && words[end + 1].start - words[end].end < 0.6) end++;
    while (from <= end) {
      let to = from;
      while (to < end && to - from < 3 && size(from, to + 1) <= 17) to++;
      // Nobody likes a single word left over.
      if (end - to === 1 && to - from >= 2) to--;
      out.push([from, to]);
      from = to + 1;
    }
  }
  return out;
}
