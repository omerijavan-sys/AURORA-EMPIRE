/**
 * Aurora Video Studio: the project as the editor keeps it (saved as JSON in vstudio_projects.data). Positions and sizes are
 * fractions of the frame, so the preview (small) and the export (720p, 1080p, 4K) lay out the same.
 */
export type Aspect = "9:16" | "16:9" | "1:1" | "4:5";
export type TrackKind = "video" | "overlay" | "text" | "sticker" | "audio" | "voice" | "effect";
export type Ease = "linear" | "in" | "out" | "inOut" | "hold";
export interface Key { t: number; v: number; e: Ease }
export type KeyProp = "x" | "y" | "scale" | "rotation" | "opacity" | "volume";
export type Keys = Partial<Record<KeyProp, Key[]>>;

export interface Transform { x: number; y: number; scale: number; rotation: number; opacity: number; flipH: boolean; flipV: boolean }
export interface Crop { l: number; t: number; r: number; b: number }
export type MaskShape = "none" | "rect" | "circle" | "linear";
export interface Mask { shape: MaskShape; x: number; y: number; w: number; h: number; angle: number; feather: number; invert: boolean }
export interface Chroma { on: boolean; color: string; tolerance: number; softness: number; spill: number }
export interface Adjust {
  brightness: number; contrast: number; saturation: number; exposure: number; highlights: number; shadows: number;
  temperature: number; tint: number; sharpness: number; vignette: number; grain: number; blur: number;
}
export type BlendMode = "normal" | "multiply" | "screen" | "overlay" | "darken" | "lighten" | "add" | "difference" | "softLight" | "hardLight" | "colorDodge" | "colorBurn";
export type EffectId = "shake" | "zoomPulse" | "glitch" | "rgbSplit" | "kenBurns" | "confetti";
export interface Fx { id: EffectId; amount: number }
export type TransitionId = "fade" | "dissolve" | "slideLeft" | "slideRight" | "slideUp" | "slideDown" | "zoomIn" | "zoomOut" | "spin" | "glitch" | "blur" | "wipeLeft" | "wipeRight" | "wipeUp" | "wipeDown";
export interface Transition { id: TransitionId; dur: number }
export interface AudioOpts {
  volume: number; fadeIn: number; fadeOut: number; pitch: number; keepPitch: boolean;
  bass: number; treble: number; denoise: boolean; enhance: boolean; duck: boolean;
}
export type AnimIn = "none" | "fade" | "typewriter" | "pop" | "slideUp" | "slideLeft" | "bounce";
export type AnimLoop = "none" | "pulse" | "wiggle" | "float" | "blink";
export interface Anim { in: AnimIn; out: AnimIn; loop: AnimLoop; inDur: number; outDur: number }

interface Base { id: string; start: number; dur: number; keys: Keys; tf: Transform }
export interface ClipItem extends Base {
  type: "clip"; mediaId: string; in: number; speed: number; reverse: boolean; loop: boolean; freeze: boolean;
  crop: Crop; blend: BlendMode; chroma: Chroma; mask: Mask; filter: { id: string; amount: number }; adjust: Adjust; fx: Fx[];
  trans: Transition | null; audio: AudioOpts; name?: string;
}
export interface TextStyle {
  font: string; size: number; color: string; bold: boolean; italic: boolean; align: "left" | "center" | "right";
  stroke: { on: boolean; color: string; width: number };
  shadow: { on: boolean; color: string; blur: number; x: number; y: number };
  box: { on: boolean; color: string; opacity: number; pad: number; radius: number };
  letter: number; line: number; highlight: string;
}
export interface Word { w: string; s: number; e: number }
export interface TextItem extends Base {
  type: "text"; text: string; style: TextStyle; anim: Anim; blend: BlendMode;
  /** auto captions: the words with their times (seconds on the timeline), for karaoke highlighting */
  words?: Word[]; karaoke?: boolean;
}
export interface StickerItem extends Base { type: "sticker"; emoji?: string; mediaId?: string; anim: Anim; blend: BlendMode }
export interface EffectItem { type: "effect"; id: string; start: number; dur: number; fx: Fx; keys: Keys; tf: Transform }
export type Item = ClipItem | TextItem | StickerItem | EffectItem;

export interface Track { id: string; kind: TrackKind; name: string; locked: boolean; hidden: boolean; muted: boolean; solo: boolean; items: Item[] }
export interface Marker { id: string; t: number; label: string; color: string }
export interface Project {
  v: 1; aspect: Aspect; fps: 24 | 30 | 60; bg: string; tracks: Track[]; markers: Marker[];
  captionStyle: TextStyle; captionLang: "en" | "sw" | "auto";
}

/** A file of the project (vstudio_media), with links the server signed and what the device loaded. */
export interface MediaInfo {
  id: string; kind: "video" | "image" | "audio"; source: string; name: string; mime: string; bytes: number; parts: number;
  duration: number | null; width: number | null; height: number | null; has_audio?: boolean | null; peaks?: number[] | null;
  proxy: boolean; thumb: boolean; status: string; created_at?: string;
}

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`).replace(/-/g, "").slice(0, 16);
export const end = (i: { start: number; dur: number }) => i.start + i.dur;
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** The frame size for an aspect ratio at a height class (720, 1080, 2160 = the short side). Always even. */
export function frameSize(aspect: Aspect, short: number): { w: number; h: number } {
  const [a, b] = aspect.split(":").map(Number);
  const even = (n: number) => Math.round(n / 2) * 2;
  return a >= b ? { w: even((short * a) / b), h: short } : { w: short, h: even((short * b) / a) };
}
export const aspectRatio = (aspect: Aspect) => { const [a, b] = aspect.split(":").map(Number); return a / b; };

export const defaultTf = (): Transform => ({ x: 0.5, y: 0.5, scale: 1, rotation: 0, opacity: 1, flipH: false, flipV: false });
export const defaultAdjust = (): Adjust => ({ brightness: 0, contrast: 0, saturation: 0, exposure: 0, highlights: 0, shadows: 0, temperature: 0, tint: 0, sharpness: 0, vignette: 0, grain: 0, blur: 0 });
export const defaultAudio = (): AudioOpts => ({ volume: 1, fadeIn: 0, fadeOut: 0, pitch: 0, keepPitch: true, bass: 0, treble: 0, denoise: false, enhance: false, duck: false });
export const defaultMask = (): Mask => ({ shape: "none", x: 0.5, y: 0.5, w: 0.6, h: 0.6, angle: 0, feather: 0.05, invert: false });
export const defaultChroma = (): Chroma => ({ on: false, color: "#00ff00", tolerance: 0.25, softness: 0.1, spill: 0.5 });
export const defaultAnim = (): Anim => ({ in: "none", out: "none", loop: "none", inDur: 0.4, outDur: 0.4 });
export const defaultTextStyle = (): TextStyle => ({
  font: "Inter", size: 0.06, color: "#ffffff", bold: true, italic: false, align: "center",
  stroke: { on: false, color: "#000000", width: 0.08 }, shadow: { on: true, color: "#000000", blur: 0.3, x: 0, y: 0.04 },
  box: { on: false, color: "#000000", opacity: 0.6, pad: 0.3, radius: 0.2 }, letter: 0, line: 1.2, highlight: "#facc15",
});

export function newClip(mediaId: string, start: number, dur: number, extra: Partial<ClipItem> = {}): ClipItem {
  return { type: "clip", id: uid(), start, dur, mediaId, in: 0, speed: 1, reverse: false, loop: false, freeze: false, tf: defaultTf(),
    crop: { l: 0, t: 0, r: 0, b: 0 }, blend: "normal", chroma: defaultChroma(), mask: defaultMask(), filter: { id: "none", amount: 1 },
    adjust: defaultAdjust(), fx: [], trans: null, audio: defaultAudio(), keys: {}, ...extra };
}
export function newText(text: string, start: number, dur: number, style = defaultTextStyle(), extra: Partial<TextItem> = {}): TextItem {
  return { type: "text", id: uid(), start, dur, text, style, anim: defaultAnim(), blend: "normal", tf: { ...defaultTf(), y: 0.5 }, keys: {}, ...extra };
}

const track = (kind: TrackKind, name: string): Track => ({ id: uid(), kind, name, locked: false, hidden: false, muted: false, solo: false, items: [] });
/** A new project's tracks, top to bottom as the timeline shows them (the video track is drawn first, under the rest). */
export function newProject(aspect: Aspect = "9:16"): Project {
  return {
    v: 1, aspect, fps: 30, bg: "#000000", markers: [], captionLang: "en",
    captionStyle: { ...defaultTextStyle(), size: 0.055, box: { on: false, color: "#000000", opacity: 0.6, pad: 0.3, radius: 0.2 }, stroke: { on: true, color: "#000000", width: 0.12 } },
    tracks: [track("effect", "Effects"), track("text", "Text"), track("sticker", "Stickers"), track("overlay", "Overlay"), track("video", "Video"), track("audio", "Music"), track("voice", "Voiceover")],
  };
}
export const isVisualTrack = (k: TrackKind) => k === "video" || k === "overlay" || k === "text" || k === "sticker" || k === "effect";
export const isAudioTrack = (k: TrackKind) => k === "audio" || k === "voice";
/** Which tracks take which items. */
export function fits(kind: TrackKind, item: Item, media?: MediaInfo): boolean {
  if (item.type === "text") return kind === "text";
  if (item.type === "sticker") return kind === "sticker" || kind === "overlay";
  if (item.type === "effect") return kind === "effect";
  const k = media?.kind;
  if (k === "audio") return kind === "audio" || kind === "voice";
  return kind === "video" || kind === "overlay";
}
export const projectDuration = (p: Project) => p.tracks.reduce((m, t) => t.items.reduce((n, i) => Math.max(n, end(i)), m), 0);

export const PLAN_HEIGHT: Record<string, number> = { free: 720, lite: 1080, pro: 2160, ultra: 2160, max: 2160 };
export const fmtTime = (s: number, fps = 30) => {
  if (!Number.isFinite(s) || s < 0) s = 0;
  const m = Math.floor(s / 60), sec = Math.floor(s % 60), f = Math.floor((s % 1) * fps);
  return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}:${String(f).padStart(2, "0")}`;
};
export const fmtBytes = (n: number) => n >= 1073741824 ? `${(n / 1073741824).toFixed(1)} GB` : n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
