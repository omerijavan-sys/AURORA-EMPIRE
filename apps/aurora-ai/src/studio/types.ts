/**
 * Astria Studio's project: what is saved (checked again on the server by backend/functions/_shared/astria-studio.ts).
 * Times on the timeline are in beats (quarter notes); a recording's own offset and length are in seconds.
 */
export type TrackType = "vocal" | "drums" | "bass" | "melody" | "chords" | "fx";
export type Instrument = "none" | "kit" | "bass" | "sub" | "keys" | "pluck" | "lead" | "pad" | "fx";
export type MarkerLabel = "Intro" | "Verse" | "Pre-chorus" | "Chorus" | "Hook" | "Bridge" | "Drop" | "Outro";
export const MARKER_LABELS: MarkerLabel[] = ["Intro", "Verse", "Pre-chorus", "Chorus", "Hook", "Bridge", "Drop", "Outro"];

export interface Track {
  id: string; name: string; type: TrackType; instrument: Instrument; color: string;
  mute: boolean; solo: boolean; arm: boolean;
  /** 0 to 1.5 (1 = 0 dB) */ volume: number;
  /** -1 left to 1 right */ pan: number;
  /** dB, -24 to 24 */ eq: { low: number; mid: number; high: number };
  /** send amounts and compressor amount, 0 to 1 */ reverb: number; delay: number; comp: number;
  /** input gain before the chain (recording level boost), 0 to 4 */ gain: number;
}
export interface Note { p: number; s: number; l: number; v: number }
export interface AudioRef { src: "rec" | "gen"; ref: string; duration: number; offset: number }
export interface Clip {
  id: string; track: string; kind: "audio" | "notes" | "drums"; name: string;
  start: number; length: number;
  /** beats into the pattern (notes and drums) */ offset: number;
  loop: boolean; fadeIn: number; fadeOut: number; gain: number;
  audio?: AudioRef;
  notes?: Note[]; contentLength?: number;
  steps?: number[][]; stepsPerBeat?: number;
}
export interface Marker { id: string; beat: number; label: MarkerLabel }
export interface Doc {
  v: 1; tracks: Track[]; clips: Clip[]; markers: Marker[];
  loop: { on: boolean; start: number; end: number };
  master: { volume: number }; metronome: boolean;
  /** grid in beats (0 = off) */ snap: number;
  /** the drum pads' own pattern (16 pads x steps) */ pattern?: { steps: number[][] };
}
export interface Meta { name: string; bpm: number; key_root: string; scale: string; time_sig: string }
export interface Project extends Meta { id: string; version: number; doc: Doc; lyrics: string; created_at: string; updated_at: string }
export interface ProjectSummary extends Meta { id: string; version: number; created_at: string; updated_at: string }

export const KEYS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export const SCALES: Record<string, { name: string; steps: number[] }> = {
  major: { name: "Major", steps: [0, 2, 4, 5, 7, 9, 11] },
  minor: { name: "Minor", steps: [0, 2, 3, 5, 7, 8, 10] },
  dorian: { name: "Dorian", steps: [0, 2, 3, 5, 7, 9, 10] },
  phrygian: { name: "Phrygian", steps: [0, 1, 3, 5, 7, 8, 10] },
  lydian: { name: "Lydian", steps: [0, 2, 4, 6, 7, 9, 11] },
  mixolydian: { name: "Mixolydian", steps: [0, 2, 4, 5, 7, 9, 10] },
  locrian: { name: "Locrian", steps: [0, 1, 3, 5, 6, 8, 10] },
  harmonic_minor: { name: "Harmonic minor", steps: [0, 2, 3, 5, 7, 8, 11] },
  pentatonic_major: { name: "Pentatonic major", steps: [0, 2, 4, 7, 9] },
  pentatonic_minor: { name: "Pentatonic minor", steps: [0, 3, 5, 7, 10] },
  blues: { name: "Blues", steps: [0, 3, 5, 6, 7, 10] },
  chromatic: { name: "Chromatic", steps: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
};
export const TIME_SIGS = ["2/4", "3/4", "4/4", "5/4", "6/8", "7/8", "12/8"];
export const PADS = 16;
export const STEPS = 16;

export const TRACK_DEFAULTS: Record<TrackType, { name: string; instrument: Instrument; color: string }> = {
  vocal: { name: "Vocal", instrument: "none", color: "#f472b6" },
  drums: { name: "Drums", instrument: "kit", color: "#f59e0b" },
  bass: { name: "Bass", instrument: "bass", color: "#22d3ee" },
  melody: { name: "Melody", instrument: "pluck", color: "#a78bfa" },
  chords: { name: "Chords", instrument: "pad", color: "#34d399" },
  fx: { name: "FX", instrument: "fx", color: "#fb7185" },
};
export const TRACK_COLORS = ["#f472b6", "#f59e0b", "#22d3ee", "#a78bfa", "#34d399", "#fb7185", "#60a5fa", "#facc15", "#e879f9", "#94a3b8"];
export const INSTRUMENT_NAMES: Record<Instrument, string> = {
  none: "Audio only", kit: "Drum kit", bass: "Bass synth", sub: "808 sub", keys: "Keys", pluck: "Pluck", lead: "Lead", pad: "Pad", fx: "FX synth",
};

export const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => (b % 36).toString(36)).join("");

export function newTrack(type: TrackType, n = 1): Track {
  const d = TRACK_DEFAULTS[type];
  return { id: uid(), name: n > 1 ? `${d.name} ${n}` : d.name, type, instrument: d.instrument, color: d.color,
    mute: false, solo: false, arm: type === "vocal", volume: 0.8, pan: 0, eq: { low: 0, mid: 0, high: 0 },
    reverb: type === "vocal" ? 0.2 : type === "chords" ? 0.25 : 0.08, delay: 0, comp: type === "vocal" ? 0.4 : 0, gain: 1 };
}
export const emptySteps = (steps = STEPS) => Array.from({ length: PADS }, () => Array(steps).fill(0));

/** A new project: the six standard tracks and nothing on them. */
export function newDoc(): Doc {
  return { v: 1, tracks: (["vocal", "drums", "bass", "melody", "chords", "fx"] as TrackType[]).map((t) => newTrack(t)),
    clips: [], markers: [], loop: { on: false, start: 0, end: 16 }, master: { volume: 0.9 }, metronome: false, snap: 0.25,
    pattern: { steps: emptySteps() } };
}
