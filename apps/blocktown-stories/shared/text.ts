import type { Word } from './types';

/** Splits a script into spoken words, keeping punctuation attached. */
export function splitWords(script: string): string[] {
  return script.replace(/\s+/g, ' ').trim().split(' ').filter((w) => /[\p{L}\p{N}]/u.test(w));
}

/** Splits a script into short story beats (one beat = one shot). */
export function splitBeats(script: string, maxWords = 13, minWords = 4): string[] {
  const words = splitWords(script);
  const beats: string[][] = [];
  let cur: string[] = [];
  words.forEach((w, i) => {
    cur.push(w);
    const sentenceEnd = /[.!?…]["'”’)]*$/.test(w) && !/^["'“(]*(mr|mrs|ms|dr|st|jr|sr)\.$/i.test(w);
    const clauseEnd = /[,;:—]["'”’)]*$/.test(w);
    const nextIsJoin = /^(and|but|so|then|because)$/i.test(words[i + 1] ?? '');
    if (
      (sentenceEnd && cur.length >= 2) ||
      (cur.length >= 8 && (clauseEnd || nextIsJoin)) ||
      cur.length >= maxWords
    ) {
      beats.push(cur);
      cur = [];
    }
  });
  if (cur.length) beats.push(cur);
  // Merge very short beats into a neighbour.
  for (let i = 0; i < beats.length && beats.length > 1; ) {
    if (beats[i].length < minWords) {
      const j = i === 0 ? 1 : i - 1;
      const [a, b] = i < j ? [i, j] : [j, i];
      if (beats[a].length + beats[b].length <= maxWords + 3) {
        beats.splice(a, 2, [...beats[a], ...beats[b]]);
        continue;
      }
    }
    i++;
  }
  return beats.map((b) => b.join(' '));
}

/** Estimates word timings from word length when the voice gives no timestamps. */
export function estimateWords(script: string, duration: number): Word[] {
  const words = splitWords(script);
  const weights = words.map((w) => w.replace(/[^\p{L}\p{N}]/gu, '').length + 2 + (/[.!?…]$/.test(w) ? 5 : /[,;:]$/.test(w) ? 2.5 : 0));
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  let t = 0;
  return words.map((text, i) => {
    const slot = (weights[i] / total) * duration;
    const pause = /[.!?…]$/.test(text) ? 5 : /[,;:]$/.test(text) ? 2.5 : 0;
    const word = { text, start: t, end: t + slot * (1 - pause / weights[i]) };
    t += slot;
    return word;
  });
}

/** Spoken length of a script with no audio, at about 2.7 words per second. */
export function estimateDuration(script: string, speed = 1): number {
  return Math.max(2, splitWords(script).length / (2.7 * speed));
}
