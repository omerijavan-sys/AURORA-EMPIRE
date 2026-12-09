export const GENRES = [
  "Afrobeats",
  "Bongo Flava",
  "Trap",
  "Drill",
  "R&B",
  "AI Experimental",
] as const;

export type Genre = (typeof GENRES)[number];
export type CoverArtKind = "rings" | "sun" | "grid" | "waves" | "orbs" | "neural";

export interface Track {
  id: string;
  title: string;
  artist: string;
  verified: boolean;
  genre: Genre;
  bpm: number;
  /** Display key, e.g. "F♯ min" */
  key: string;
  /** MIDI note of the tonic (used by the demo synth) */
  root: number;
  mode: "min" | "maj";
  /** seconds */
  duration: number;
  plays: number;
  priceKes: number;
  isAi: boolean;
  featured?: boolean;
  blurb: string;
  /** [primary, secondary, highlight] */
  palette: [string, string, string];
  art: CoverArtKind;
  seed: number;
}

/** Mock catalogue — replaced by the API in a later step. */
export const TRACKS: Track[] = [
  {
    id: "midnight-matatu",
    title: "Midnight Matatu",
    artist: "Zuri Kamau",
    verified: true,
    genre: "Afrobeats",
    bpm: 104,
    key: "F♯ min",
    root: 54,
    mode: "min",
    duration: 188,
    plays: 248_100,
    priceKes: 150,
    isAi: false,
    featured: true,
    blurb: "Late-night Nairobi energy: rolling log-drum bounce, silky guitar licks and a hook that sticks.",
    palette: ["#DC2626", "#F59E0B", "#FDE68A"],
    art: "sun",
    seed: 11,
  },
  {
    id: "pwani-sunset",
    title: "Pwani Sunset",
    artist: "Baraka Jumaa",
    verified: true,
    genre: "Bongo Flava",
    bpm: 96,
    key: "A min",
    root: 57,
    mode: "min",
    duration: 174,
    plays: 92_400,
    priceKes: 120,
    isAi: false,
    blurb: "Coastal taarab strings meet a warm Bongo Flava groove.",
    palette: ["#0EA5A4", "#F59E0B", "#FCD34D"],
    art: "waves",
    seed: 23,
  },
  {
    id: "chrome-mirage",
    title: "Chrome Mirage",
    artist: "Kali.ai",
    verified: false,
    genre: "Trap",
    bpm: 140,
    key: "C min",
    root: 48,
    mode: "min",
    duration: 161,
    plays: 311_000,
    priceKes: 200,
    isAi: true,
    blurb: "AI-generated trap with glassy bells and a 808 that rattles the room.",
    palette: ["#6D28D9", "#EF4444", "#F9A8D4"],
    art: "grid",
    seed: 37,
  },
  {
    id: "ngong-road-drill",
    title: "Ngong Road Drill",
    artist: "OG Kijana",
    verified: true,
    genre: "Drill",
    bpm: 144,
    key: "G♯ min",
    root: 44,
    mode: "min",
    duration: 153,
    plays: 176_800,
    priceKes: 180,
    isAi: false,
    blurb: "Sliding 808s, ice-cold pads and a menacing bounce.",
    palette: ["#1E293B", "#DC2626", "#FCA5A5"],
    art: "rings",
    seed: 49,
  },
  {
    id: "velvet-hours",
    title: "Velvet Hours",
    artist: "Amara Sol",
    verified: true,
    genre: "R&B",
    bpm: 82,
    key: "D♭ maj",
    root: 49,
    mode: "maj",
    duration: 206,
    plays: 64_800,
    priceKes: 150,
    isAi: false,
    blurb: "Slow-burn neo-soul keys wrapped in warm tape saturation.",
    palette: ["#BE185D", "#D97706", "#FDBA74"],
    art: "orbs",
    seed: 61,
  },
  {
    id: "neural-savannah",
    title: "Neural Savannah",
    artist: "AURA-9",
    verified: false,
    genre: "AI Experimental",
    bpm: 118,
    key: "E min",
    root: 52,
    mode: "min",
    duration: 225,
    plays: 53_200,
    priceKes: 100,
    isAi: true,
    blurb: "A neural network dreams of the Mara: granular drums, shifting harmonics.",
    palette: ["#047857", "#F59E0B", "#A7F3D0"],
    art: "neural",
    seed: 73,
  },
];

export const FEATURED_TRACK = TRACKS.find((t) => t.featured) ?? TRACKS[0];
