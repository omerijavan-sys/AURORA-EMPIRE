/**
 * Astria Studio: checks for everything the app sends to astria-studio (projects, uploads, generations). Pure functions,
 * so they can be tested without a network. The app's own types are in apps/aurora-ai/src/studio/types.ts; this file
 * accepts exactly that shape and rejects anything else (unknown fields are dropped, numbers are range-checked).
 */

export const KEYS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;
export const SCALES = ["major", "minor", "dorian", "phrygian", "lydian", "mixolydian", "locrian", "harmonic_minor",
  "pentatonic_major", "pentatonic_minor", "blues", "chromatic"] as const;
export const TIME_SIGS = ["2/4", "3/4", "4/4", "5/4", "6/8", "7/8", "12/8"] as const;
export const TRACK_TYPES = ["vocal", "drums", "bass", "melody", "chords", "fx"] as const;
export const INSTRUMENTS = ["none", "kit", "bass", "sub", "keys", "pluck", "lead", "pad", "fx"] as const;
export const MARKERS = ["Intro", "Verse", "Pre-chorus", "Chorus", "Hook", "Bridge", "Drop", "Outro"] as const;
export const PADS = 16;

export const LIMITS = { tracks: 32, clips: 600, notes: 4000, totalNotes: 40000, steps: 64, markers: 64, beats: 4096, lyrics: 20000, name: 80 };

export class Invalid extends Error {}
const fail = (m: string): never => { throw new Invalid(m); };

const ID = /^[A-Za-z0-9_-]{1,40}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLOR = /^#[0-9a-fA-F]{6}$/;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

// deno-lint-ignore no-explicit-any
type Any = any;
const obj = (v: unknown, what: string): Record<string, Any> =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, Any> : fail(`${what} must be an object`);
const arr = (v: unknown, what: string, max: number): Any[] => {
  if (!Array.isArray(v)) fail(`${what} must be a list`);
  if ((v as Any[]).length > max) fail(`Too many ${what} (at most ${max})`);
  return v as Any[];
};
const num = (v: unknown, what: string, min: number, max: number): number => {
  const n = typeof v === "number" ? v : NaN;
  if (!Number.isFinite(n) || n < min || n > max) fail(`${what} must be a number from ${min} to ${max}`);
  return Math.round(n * 10000) / 10000;
};
const int = (v: unknown, what: string, min: number, max: number) => Math.round(num(v, what, min, max));
const bool = (v: unknown) => v === true;
const oneOf = <T extends string>(v: unknown, list: readonly T[], what: string): T =>
  (list as readonly string[]).includes(v as string) ? v as T : fail(`${what} isn't one of the allowed values`);
const id = (v: unknown, what: string): string => typeof v === "string" && ID.test(v) ? v : fail(`${what} must be a short id`);
const text = (v: unknown, what: string, max: number, min = 0): string => {
  const s = typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim() : "";
  if (s.length < min) fail(`${what} is empty`);
  return s.slice(0, max);
};

export const cleanName = (v: unknown) => text(v, "Name", LIMITS.name, 1);
export const cleanLyrics = (v: unknown) => typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").slice(0, LIMITS.lyrics) : "";

export interface Meta { name: string; bpm: number; key_root: string; scale: string; time_sig: string }
export function cleanMeta(v: unknown): Meta {
  const m = obj(v, "Project");
  return {
    name: cleanName(m.name),
    bpm: Math.round(num(m.bpm, "BPM", 40, 300) * 10) / 10,
    key_root: oneOf(m.key_root, KEYS, "Key"),
    scale: oneOf(m.scale, SCALES, "Scale"),
    time_sig: oneOf(m.time_sig, TIME_SIGS, "Time signature"),
  };
}

function cleanTrack(v: unknown) {
  const t = obj(v, "Track"); const eq = obj(t.eq ?? {}, "EQ");
  return {
    id: id(t.id, "Track id"), name: text(t.name, "Track name", 40, 1), type: oneOf(t.type, TRACK_TYPES, "Track type"),
    instrument: oneOf(t.instrument, INSTRUMENTS, "Instrument"), color: typeof t.color === "string" && COLOR.test(t.color) ? t.color : fail("Track color"),
    mute: bool(t.mute), solo: bool(t.solo), arm: bool(t.arm),
    volume: num(t.volume, "Volume", 0, 1.5), pan: num(t.pan, "Pan", -1, 1),
    eq: { low: num(eq.low ?? 0, "EQ low", -24, 24), mid: num(eq.mid ?? 0, "EQ mid", -24, 24), high: num(eq.high ?? 0, "EQ high", -24, 24) },
    reverb: num(t.reverb ?? 0, "Reverb", 0, 1), delay: num(t.delay ?? 0, "Delay", 0, 1), comp: num(t.comp ?? 0, "Compressor", 0, 1),
    gain: num(t.gain ?? 1, "Input gain", 0, 4),
  };
}

/**
 * A clip. Recording paths must be the person's own, in this project (<user>/<project>/<name>.<ext>); generated audio is
 * a Create music job id (checked again against the person's own jobs when it is signed).
 */
function cleanClip(v: unknown, trackIds: Set<string>, uid: string, projectId: string, counter: { notes: number }) {
  const c = obj(v, "Clip");
  const kind = oneOf(c.kind, ["audio", "notes", "drums"] as const, "Clip kind");
  const track = id(c.track, "Clip track");
  if (!trackIds.has(track)) fail("A clip is on a track that doesn't exist");
  const out: Record<string, Any> = {
    id: id(c.id, "Clip id"), track, kind, name: text(c.name, "Clip name", 60),
    start: num(c.start, "Clip start", 0, LIMITS.beats), length: num(c.length, "Clip length", 1 / 64, LIMITS.beats),
    offset: num(c.offset ?? 0, "Clip offset", 0, LIMITS.beats), loop: bool(c.loop),
    fadeIn: num(c.fadeIn ?? 0, "Fade in", 0, 256), fadeOut: num(c.fadeOut ?? 0, "Fade out", 0, 256), gain: num(c.gain ?? 1, "Clip gain", 0, 2),
  };
  if (kind === "audio") {
    const a = obj(c.audio, "Clip audio");
    const src = oneOf(a.src, ["rec", "gen"] as const, "Audio source");
    let ref: string;
    if (src === "rec") {
      ref = typeof a.ref === "string" ? a.ref : fail("Recording path");
      const re = new RegExp(`^${uid}/${projectId}/[A-Za-z0-9_-]{1,60}\\.(webm|ogg|m4a|mp4|aac|mp3|wav)$`);
      if (!re.test(ref)) fail("A recording isn't in this project");
    } else ref = isUuid(a.ref) ? a.ref.toLowerCase() : fail("Generated audio id");
    out.audio = { src, ref, duration: num(a.duration, "Audio length", 0.01, 3600), offset: num(a.offset ?? 0, "Audio offset", 0, 3600) };
  } else if (kind === "notes") {
    const notes = arr(c.notes ?? [], "notes", LIMITS.notes);
    counter.notes += notes.length;
    if (counter.notes > LIMITS.totalNotes) fail(`Too many notes in the project (at most ${LIMITS.totalNotes})`);
    out.notes = notes.map((n) => { const o = obj(n, "Note"); return { p: int(o.p, "Note pitch", 0, 127), s: num(o.s, "Note start", 0, LIMITS.beats), l: num(o.l, "Note length", 1 / 64, 256), v: num(o.v, "Velocity", 0, 1) }; });
    out.contentLength = num(c.contentLength ?? 4, "Pattern length", 1 / 4, 256);
  } else {
    const rows = arr(c.steps, "drum rows", PADS);
    if (rows.length !== PADS) fail(`A drum pattern needs ${PADS} rows`);
    let n = -1;
    out.steps = rows.map((r) => {
      const row = arr(r, "steps", LIMITS.steps);
      if (n === -1) n = row.length; else if (row.length !== n) fail("Drum rows must be the same length");
      return row.map((x) => num(x, "Step", 0, 1));
    });
    if (n < 1) fail("A drum pattern needs steps");
    out.stepsPerBeat = int(c.stepsPerBeat ?? 4, "Steps per beat", 1, 8);
    out.contentLength = n / out.stepsPerBeat;
  }
  return out;
}

/** The arrangement document, cleaned. Throws Invalid with a short reason. */
export function cleanDoc(v: unknown, uid: string, projectId: string) {
  const d = obj(v, "Project document");
  const tracks = arr(d.tracks ?? [], "tracks", LIMITS.tracks).map(cleanTrack);
  const ids = new Set<string>();
  for (const t of tracks) { if (ids.has(t.id)) fail("Two tracks have the same id"); ids.add(t.id); }
  const counter = { notes: 0 };
  const clips = arr(d.clips ?? [], "clips", LIMITS.clips).map((c) => cleanClip(c, ids, uid, projectId, counter));
  const clipIds = new Set<string>();
  for (const c of clips) { if (clipIds.has(c.id)) fail("Two clips have the same id"); clipIds.add(c.id); }
  const markers = arr(d.markers ?? [], "markers", LIMITS.markers).map((m) => {
    const o = obj(m, "Marker");
    return { id: id(o.id, "Marker id"), beat: num(o.beat, "Marker position", 0, LIMITS.beats), label: oneOf(o.label, MARKERS, "Marker") };
  });
  const loop = obj(d.loop ?? { on: false, start: 0, end: 16 }, "Loop");
  const loopStart = num(loop.start ?? 0, "Loop start", 0, LIMITS.beats), loopEnd = num(loop.end ?? 16, "Loop end", 0, LIMITS.beats);
  if (loopEnd <= loopStart) fail("The loop must end after it starts");
  const master = obj(d.master ?? {}, "Master");
  const pat = d.pattern === undefined ? null : obj(d.pattern, "Drum pattern");
  let pattern = null;
  if (pat) {
    const rows = arr(pat.steps, "drum rows", PADS);
    if (rows.length !== PADS) fail(`A drum pattern needs ${PADS} rows`);
    pattern = { steps: rows.map((r) => arr(r, "steps", LIMITS.steps).map((x) => num(x, "Step", 0, 1))) };
    const n = pattern.steps[0].length;
    if (n < 1 || pattern.steps.some((r) => r.length !== n)) fail("Drum rows must be the same length");
  }
  return {
    v: 1, tracks, clips, markers,
    loop: { on: bool(loop.on), start: loopStart, end: loopEnd },
    master: { volume: num(master.volume ?? 0.9, "Master volume", 0, 1.5) },
    metronome: bool(d.metronome),
    snap: typeof d.snap === "number" && [0, 4, 1, 0.5, 0.25, 0.125, 0.0625].includes(d.snap) ? d.snap : 0.25,
    ...(pattern ? { pattern } : {}),
  };
}

/** Recording and generated references in a cleaned document. */
export function audioRefs(doc: { clips: { kind: string; audio?: { src: string; ref: string } }[] }) {
  const rec = new Set<string>(), gen = new Set<string>();
  for (const c of doc.clips) if (c.kind === "audio" && c.audio) (c.audio.src === "rec" ? rec : gen).add(c.audio.ref);
  return { rec: [...rec], gen: [...gen] };
}

// ---------------------------------------------------------------- uploads
export const REC_TYPES: Record<string, string> = {
  "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/aac": "aac", "audio/mpeg": "mp3", "audio/wav": "wav", "audio/x-wav": "wav",
};
/** The bucket's type for what the browser recorded ("audio/webm;codecs=opus" is audio/webm). */
export function recType(v: unknown): { mime: string; ext: string } {
  const m = typeof v === "string" ? v.split(";")[0].trim().toLowerCase() : "";
  const ext = REC_TYPES[m];
  if (!ext) fail("That recording format isn't supported");
  return { mime: m, ext };
}

// ---------------------------------------------------------------- generation
export const STYLES = ["Afrobeats", "Amapiano", "Bongo Flava", "Gengetone", "Benga", "Hip-hop", "Trap", "Drill", "R&B", "Pop", "Dancehall",
  "Reggae", "Gospel", "House", "EDM", "Lo-fi", "Rock", "Jazz", "Soul", "Cinematic", "Acoustic"] as const;
export const MOODS = ["Happy", "Energetic", "Romantic", "Chill", "Sad", "Dark", "Epic", "Dreamy", "Hopeful", "Aggressive"] as const;
export const PARTS: Record<string, string> = {
  vocal: "a solo lead vocal performance with no instruments (a cappella vocal stem)",
  drums: "drums and percussion only, no melody, no bass, no vocals (a drum stem)",
  bass: "a bass line only, no drums, no vocals (a bass stem)",
  melody: "a lead melody only, no drums, no vocals (a melody stem)",
  chords: "chords only, sustained harmony, no drums, no vocals (a chord stem)",
  fx: "atmospheric sound effects, risers and textures only (an FX stem)",
};

export interface GenInput {
  project_id: string; model: string; prompt: string; style: string; mood: string; seconds: number;
  target: "song" | "track"; track_id: string | null; track_type: string | null; use_lyrics: boolean; instrumental: boolean;
}
export function cleanGen(v: unknown): GenInput {
  const g = obj(v, "Generation");
  const target = oneOf(g.target ?? "song", ["song", "track"] as const, "Target");
  const style = typeof g.style === "string" && g.style ? text(g.style, "Style", 40) : "";
  const mood = typeof g.mood === "string" && g.mood ? text(g.mood, "Mood", 40) : "";
  const out: GenInput = {
    project_id: isUuid(g.project_id) ? g.project_id : fail("Project id"),
    model: typeof g.model === "string" && /^[a-z0-9][a-z0-9-]{1,40}$/.test(g.model) ? g.model : fail("Model"),
    prompt: text(g.prompt, "Prompt", 600),
    style, mood,
    seconds: int(g.seconds ?? 120, "Length", 10, 300),
    target,
    track_id: target === "track" ? id(g.track_id, "Track") : null,
    track_type: target === "track" ? oneOf(g.track_type, TRACK_TYPES, "Track type") : null,
    use_lyrics: bool(g.use_lyrics), instrumental: bool(g.instrumental),
  };
  if (!out.prompt && !out.style && !out.mood && !out.use_lyrics) fail("Describe the music, or choose a style or mood");
  return out;
}

/** The text sent to Lyria: the person's words, then the project's tempo, key and lyrics. At most 2,000 characters. */
export function buildPrompt(g: GenInput, p: { bpm: number; key_root: string; scale: string; time_sig: string; lyrics: string }, fixedSeconds: number | null): string {
  const scale = p.scale.replace(/_/g, " ");
  const parts: string[] = [];
  if (g.prompt) parts.push(g.prompt.replace(/\s+/g, " "));
  if (g.style) parts.push(`Genre: ${g.style}.`);
  if (g.mood) parts.push(`Mood: ${g.mood}.`);
  parts.push(`Tempo: ${Number(p.bpm)} BPM, ${p.time_sig} time, key of ${p.key_root} ${scale}.`);
  if (g.target === "track" && g.track_type) parts.push(`Make ${PARTS[g.track_type]}.`);
  if (!fixedSeconds) parts.push(`Length: about ${g.seconds >= 60 ? `${Math.floor(g.seconds / 60)} minute${g.seconds >= 120 ? "s" : ""}${g.seconds % 60 ? ` ${g.seconds % 60} seconds` : ""}` : `${g.seconds} seconds`}.`);
  const vocalsAllowed = !g.instrumental && !(g.target === "track" && g.track_type !== "vocal");
  if (!vocalsAllowed) parts.push("Instrumental only, no vocals.");
  let head = parts.join(" ");
  if (head.length > 1200) head = head.slice(0, 1200);
  const lyrics = vocalsAllowed && g.use_lyrics ? p.lyrics.trim() : "";
  if (!lyrics) return head.slice(0, 2000);
  const room = 2000 - head.length - 10;
  const cut = lyrics.length > room ? lyrics.slice(0, Math.max(0, room)).replace(/\n[^\n]*$/, "") : lyrics;
  return `${head}\nLyrics:\n${cut}`.slice(0, 2000);
}
/** How much of the lyrics fits (what the app warns about before generating). */
export const lyricsRoom = 2000 - 1200 - 10;
