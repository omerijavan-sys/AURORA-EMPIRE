// Small text utilities for the study-note extractor: sentence splitting with timestamps, tokens and stopwords.

import type { Segment } from "../transcript.ts";

export interface Sentence {
  index: number;
  text: string;
  /** Seconds: where this sentence starts in the recording (from the segment it begins in). */
  start: number;
  words: string[];
}

const STOPWORDS = new Set(
  `a about above after again against all almost also although always am among an and another any anybody anyone anything
  are aren't around as at back be became because become been before being below between both but by can can't cannot could
  couldn't did didn't do does doesn't doing don't done down during each either else enough even ever every everything few
  first for from further get gets getting go goes going gonna got gotta had hadn't has hasn't have haven't having he he'd
  he'll he's her here here's hers herself him himself his how how's however i i'd i'll i'm i've if in into is isn't it it's
  its itself just kind know let let's like little lot lots made make makes many may maybe me might mine more most much must
  my myself need needs never new no nor not nothing now of off often oh ok okay on once one only or other others our ours
  ourselves out over own pretty probably put quite rather really right said same say says see seem seems she she'd she'll
  she's should shouldn't so some something sort still such sure take than that that's the their theirs them themselves then
  there there's these they they'd they'll they're they've thing things think this those though through thus to too toward
  two uh um under until up upon us use used using very via want wanna was wasn't way we we'd we'll we're we've well went
  were weren't what what's whatever when when's where where's whether which while who who's whom whose why why's will with
  within without won't would wouldn't yeah yes yet you you'd you'll you're you've your yours yourself yourselves actually
  basically literally just really gonna kinda sorta alright anyway anyways mean means called call talk talking today
  going said guys stuff`
    .split(/\s+/)
    .filter(Boolean),
);

export function isStopword(w: string): boolean {
  return STOPWORDS.has(w);
}

/** Lower-cased word tokens, apostrophes kept ("don't"), digits kept. */
export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+(?:['’][a-z]+)?/g) ?? []).map((w) => w.replace("’", "'"));
}

/** Very light stemmer, only so "network" and "networks" count as one term. */
export function stem(w: string): string {
  if (w.length > 4 && w.endsWith("ies")) return `${w.slice(0, -3)}y`;
  if (w.length > 4 && w.endsWith("sses")) return w.slice(0, -2);
  if (w.length > 6 && w.endsWith("ing")) return w.slice(0, -3);
  if (w.length > 6 && w.endsWith("ed") && !w.endsWith("eed")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us") && !w.endsWith("is")) return w.slice(0, -1);
  return w;
}

/** Content words: tokens that aren't stopwords, numbers-only, or too short. */
export function contentWords(text: string): string[] {
  return tokenize(text).filter((w) => w.length > 2 && !STOPWORDS.has(w) && !/^\d+$/.test(w));
}

const FILLER_LEAD = /^(?:(?:so|okay|ok|and|but|um+|uh+|hmm+|well|alright|right|now|yeah|like|also|then|anyway)[\s,]+)+/i;

/** Drops spoken fillers at the start of a sentence and capitalises it: "so, um, we need to" → "We need to". */
export function tidySentence(text: string): string {
  let t = text.replace(/\s+/g, " ").trim().replace(FILLER_LEAD, "");
  t = t.replace(/\b(?:um+|uh+)\b,?\s*/gi, "").replace(/\s+([,.!?])/g, "$1").trim();
  return t ? t[0].toUpperCase() + t.slice(1) : t;
}

const ABBREV = /\b(?:mr|mrs|ms|dr|prof|sr|jr|st|vs|etc|e\.g|i\.e|fig|no|approx|dept|inc|ltd|u\.s)\.$/i;

/**
 * Splits a transcript into sentences and keeps each sentence's start time. Whisper usually punctuates; when it
 * doesn't, segments themselves act as sentence boundaries, and run-ons over ~40 words are broken at commas.
 */
export function splitSentences(segments: Segment[]): Sentence[] {
  const pieces: { text: string; start: number }[] = [];
  let buf = "";
  let bufStart = 0;
  const flush = () => {
    const t = buf.trim();
    if (t) pieces.push({ text: t, start: bufStart });
    buf = "";
  };
  for (const seg of segments) {
    const parts = seg.text.match(/[^.!?]+(?:[.!?]+["')\]]*|$)/g) ?? [seg.text];
    for (const part of parts) {
      if (!part.trim()) continue;
      if (!buf) bufStart = seg.start;
      buf += (buf ? " " : "") + part.trim();
      const ended = /[.!?]["')\]]*$/.test(part.trim()) && !ABBREV.test(part.trim());
      if (ended || tokenize(buf).length > 60) flush();
    }
    // A long pause with no punctuation is also a boundary.
    if (buf && tokenize(buf).length > 25) flush();
  }
  flush();

  const out: Sentence[] = [];
  for (const p of pieces) {
    for (const text of breakRunOn(p.text)) {
      const words = tokenize(text);
      if (words.length) out.push({ index: out.length, text, start: p.start, words });
    }
  }
  return out;
}

function breakRunOn(text: string): string[] {
  if (tokenize(text).length <= 45) return [text];
  const out: string[] = [];
  let cur = "";
  for (const clause of text.split(/(?<=,)\s+/)) {
    if (cur && tokenize(cur + clause).length > 35) {
      out.push(cur.trim().replace(/,$/, "."));
      cur = "";
    }
    cur += `${clause} `;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

export function jaccard(a: string[], b: string[]): number {
  const A = new Set(a);
  const B = new Set(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}

export function titleCase(s: string): string {
  return s.replace(/\b([a-z])([a-z]*)/g, (_, a: string, b: string) => a.toUpperCase() + b);
}
