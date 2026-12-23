/** Music and timeline math for Astria Studio. Pure functions (tested in test/studio). */
import { KEYS, SCALES, type Clip, type Note } from "./types";

export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export const noteName = (p: number) => `${NOTE_NAMES[((p % 12) + 12) % 12]}${Math.floor(p / 12) - 1}`;
export const midiHz = (p: number) => 440 * Math.pow(2, (p - 69) / 12);

/** Beats (quarter notes) in one bar: 4/4 = 4, 3/4 = 3, 6/8 = 3, 7/8 = 3.5. */
export function beatsPerBar(timeSig: string): number {
  const [n, d] = timeSig.split("/").map(Number);
  return n > 0 && d > 0 ? (n * 4) / d : 4;
}
/** The click pattern: one click a beat of the signature (6/8 clicks eighth notes), the first of each bar louder. */
export function clickStep(timeSig: string): number {
  const d = Number(timeSig.split("/")[1]);
  return d === 8 ? 0.5 : 1;
}

export function inScale(p: number, root: string, scale: string): boolean {
  const r = KEYS.indexOf(root); const s = SCALES[scale] ?? SCALES.chromatic;
  return s.steps.includes((((p - r) % 12) + 12) % 12);
}

export const secPerBeat = (bpm: number) => 60 / bpm;
export const beatsToSec = (b: number, bpm: number) => (b * 60) / bpm;
export const secToBeats = (s: number, bpm: number) => (s * bpm) / 60;

/** Rounds to the grid (0 = no grid). */
export function snap(beat: number, grid: number): number {
  if (!grid) return Math.max(0, Math.round(beat * 1000) / 1000);
  return Math.max(0, Math.round(beat / grid) * grid);
}
/** Notes moved to the grid: starts rounded, lengths rounded up to at least one grid step. */
export function quantize(notes: Note[], grid: number): Note[] {
  if (!grid) return notes;
  return notes.map((n) => ({ ...n, s: snap(n.s, grid), l: Math.max(grid, Math.round(n.l / grid) * grid) }));
}

export const clipEnd = (c: Clip) => c.start + c.length;

/** The pattern length a notes or drums clip repeats over. */
export function contentLength(c: Clip): number {
  if (c.kind === "drums") return (c.steps?.[0]?.length ?? 16) / (c.stepsPerBeat ?? 4);
  return Math.max(0.25, c.contentLength ?? 4);
}

export interface NoteEvent { beat: number; pitch: number; length: number; velocity: number; clip: Clip }
export interface HitEvent { beat: number; pad: number; velocity: number; clip: Clip }

/**
 * The notes of a notes clip that start in [b0, b1) on the timeline. A looping clip repeats its pattern from `offset`; a
 * clip that doesn't loop plays its pattern once. Notes are cut at the clip's end.
 */
export function noteEvents(c: Clip, b0: number, b1: number): NoteEvent[] {
  const out: NoteEvent[] = [];
  if (c.kind !== "notes" || !c.notes?.length) return out;
  const from = Math.max(b0, c.start), to = Math.min(b1, clipEnd(c));
  if (to <= from) return out;
  const len = contentLength(c);
  const local0 = c.offset + (from - c.start), local1 = c.offset + (to - c.start);
  const firstRep = c.loop ? Math.floor(local0 / len) : 0, lastRep = c.loop ? Math.floor((local1 - 1e-9) / len) : 0;
  for (let rep = firstRep; rep <= lastRep; rep++) {
    for (const n of c.notes) {
      if (!c.loop && n.s >= len) continue;
      const local = rep * len + n.s;
      if (local < local0 - 1e-9 || local >= local1 - 1e-9) continue;
      const beat = c.start + (local - c.offset);
      const noteLen = Math.min(n.l, c.loop ? len - n.s : n.l, clipEnd(c) - beat);
      if (noteLen > 0) out.push({ beat, pitch: n.p, length: noteLen, velocity: n.v * c.gain * fadeAt(c, beat), clip: c });
    }
  }
  return out.sort((a, b) => a.beat - b.beat);
}

/** The drum hits of a drums clip in [b0, b1). A drums clip always repeats its bar while it lasts. */
export function hitEvents(c: Clip, b0: number, b1: number): HitEvent[] {
  const out: HitEvent[] = [];
  if (c.kind !== "drums" || !c.steps?.length) return out;
  const from = Math.max(b0, c.start), to = Math.min(b1, clipEnd(c));
  if (to <= from) return out;
  const spb = c.stepsPerBeat ?? 4, n = c.steps[0].length, step = 1 / spb, len = n * step;
  const local0 = c.offset + (from - c.start), local1 = c.offset + (to - c.start);
  for (let k = Math.ceil(local0 / step - 1e-9); k * step < local1 - 1e-9; k++) {
    const s = ((k % n) + n) % n;
    if (!c.loop && k * step >= len) break;
    const beat = c.start + (k * step - c.offset);
    for (let pad = 0; pad < c.steps.length; pad++) {
      const v = c.steps[pad][s];
      if (v > 0) out.push({ beat, pad, velocity: v * c.gain * fadeAt(c, beat), clip: c });
    }
  }
  return out;
}

/** The clip's fade level (0 to 1) at a beat on the timeline. */
export function fadeAt(c: Clip, beat: number): number {
  const t = beat - c.start, left = clipEnd(c) - beat;
  let g = 1;
  if (c.fadeIn > 0 && t < c.fadeIn) g *= Math.max(0, t / c.fadeIn);
  if (c.fadeOut > 0 && left < c.fadeOut) g *= Math.max(0, left / c.fadeOut);
  return g;
}

/** Splits a clip at a beat inside it; returns the two halves (or null when the beat isn't inside). */
export function splitClip(c: Clip, at: number, bpm: number, newId: string): [Clip, Clip] | null {
  if (at <= c.start + 1e-6 || at >= clipEnd(c) - 1e-6) return null;
  const leftLen = at - c.start;
  const left: Clip = { ...c, length: leftLen, fadeOut: 0 };
  const right: Clip = { ...c, id: newId, start: at, length: c.length - leftLen, fadeIn: 0 };
  if (c.kind === "audio" && c.audio) right.audio = { ...c.audio, offset: c.audio.offset + beatsToSec(leftLen, bpm) };
  else right.offset = c.offset + leftLen;
  return [left, right];
}

/** How long the song runs: the end of the last clip (at least one bar). */
export function songEnd(clips: Clip[], barBeats: number): number {
  return Math.max(barBeats, ...clips.map(clipEnd));
}

/** Rough syllable count of English or Swahili-style text (vowel groups; a silent final "e" is not counted). */
export function syllables(line: string): number {
  let total = 0;
  for (const raw of line.toLowerCase().match(/[a-zà-ÿ']+/g) ?? []) {
    const w = raw.replace(/'/g, "");
    if (!w) continue;
    let groups = (w.match(/[aeiouyà-ÿ]+/g) ?? []).length;
    if (w.length > 2 && /[^aeiou]e$/.test(w) && !/[^aeiou]le$/.test(w) && groups > 1) groups--;
    total += Math.max(1, groups);
  }
  return total;
}

export const fmtTime = (sec: number) => {
  const s = Math.max(0, sec);
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}.${String(Math.floor((s % 1) * 10))}`;
};
/** Bar.beat position: 1.1 is the start. */
export function barBeat(beat: number, timeSig: string): string {
  const bpb = beatsPerBar(timeSig);
  const bar = Math.floor(beat / bpb + 1e-9);
  const inBar = beat - bar * bpb;
  return `${bar + 1}.${Math.floor(inBar / clickStep(timeSig) + 1e-9) + 1}`;
}
