// Transcript primitives shared by the Whisper engine, the study-note extractor, exports and the share page.

export interface Segment {
  /** Seconds from the start of the recording. */
  start: number;
  end: number;
  text: string;
}

export interface RawChunk {
  timestamp: [number, number | null];
  text: string;
}

/**
 * Converts Whisper chunks from one audio window into absolute segments. Whisper leaves the end of the last chunk as
 * null when speech runs to the window edge, so it is clamped to the window's end.
 */
export function chunksToSegments(chunks: RawChunk[], offset: number, windowEnd: number): Segment[] {
  const out: Segment[] = [];
  for (const c of chunks) {
    const text = cleanText(c.text);
    if (!text || isNoise(text)) continue;
    const start = round2(offset + Math.max(0, c.timestamp[0] ?? 0));
    const rawEnd = c.timestamp[1];
    const end = round2(Math.min(windowEnd, rawEnd == null ? windowEnd : offset + rawEnd));
    out.push({ start, end: Math.max(start, end), text });
  }
  return out;
}

const NOISE = /^[\s([]*(?:blank_audio|music|silence|inaudible|applause|laughter|no speech|sound|noise)[\s)\]]*\.?$/i;

/** Whisper's markers for non-speech, such as "[BLANK_AUDIO]" or "(music)". */
export function isNoise(text: string): boolean {
  return NOISE.test(text.trim()) || /^[\s.,!?…-]*$/.test(text);
}

export function cleanText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function transcriptText(segments: Segment[]): string {
  return segments.map((s) => s.text).join(" ").replace(/\s+/g, " ").trim();
}

export function wordCount(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

/** 75 → "1:15", 3725 → "1:02:05". */
export function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

/** Index of the segment playing at `time`, or -1. Segments are sorted by start. */
export function segmentAt(segments: Segment[], time: number): number {
  let lo = 0;
  let hi = segments.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (segments[mid].start <= time) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  if (found >= 0 && time > segments[found].end + 1.5 && found + 1 < segments.length) return -1;
  return found;
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}
