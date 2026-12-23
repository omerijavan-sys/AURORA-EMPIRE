/**
 * Timing shared by the preview and the export: where each clip is in its file at a time, keyframes with easing, text and
 * sticker animations, effects that move the picture, filter presets. Pure functions, no drawing.
 */
import type { Adjust, Anim, ClipItem, Ease, Item, Key, KeyProp, Project, Track, Transform, TransitionId } from "./types";
import { clamp, end } from "./types";

export const ease = (e: Ease, x: number): number => {
  x = clamp(x, 0, 1);
  switch (e) {
    case "in": return x * x * x;
    case "out": return 1 - Math.pow(1 - x, 3);
    case "inOut": return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    case "hold": return 0;
    default: return x;
  }
};
/** A property's value at `local` seconds into the item: its keyframes if it has two or more, else the base value. */
export function keyed(keys: Key[] | undefined, local: number, base: number): number {
  if (!keys?.length) return base;
  const k = [...keys].sort((a, b) => a.t - b.t);
  if (local <= k[0].t) return k[0].v;
  const last = k[k.length - 1];
  if (local >= last.t) return last.v;
  for (let i = 0; i < k.length - 1; i++) {
    const a = k[i], b = k[i + 1];
    if (local >= a.t && local <= b.t) return a.v + (b.v - a.v) * ease(a.e, (local - a.t) / Math.max(1e-6, b.t - a.t));
  }
  return base;
}
/** The item's transform at time t (timeline seconds), keyframes applied. */
export function tfAt(item: Item, t: number): Transform {
  const l = t - item.start, k = item.keys ?? {};
  return { ...item.tf, x: keyed(k.x, l, item.tf.x), y: keyed(k.y, l, item.tf.y), scale: keyed(k.scale, l, item.tf.scale),
    rotation: keyed(k.rotation, l, item.tf.rotation), opacity: keyed(k.opacity, l, item.tf.opacity) };
}
export const propValue = (item: Item, prop: KeyProp, t: number): number =>
  prop === "volume" ? keyed(item.keys?.volume, t - item.start, (item as ClipItem).audio?.volume ?? 1) : (tfAt(item, t) as unknown as Record<string, number>)[prop];

/** How much of a file a clip uses (seconds of source) for its length on the timeline. */
export const srcSpan = (c: ClipItem) => (c.freeze ? 0 : c.dur * c.speed);
/**
 * The time in the clip's file to show at timeline time t. Before the clip starts or after it ends (during a transition)
 * the file keeps going where it can, else the first or last frame holds.
 */
export function srcTime(c: ClipItem, t: number, mediaDur: number | null, fps = 30): number {
  const md = mediaDur && mediaDur > 0 ? mediaDur : Infinity;
  const last = Math.max(0, md - 1 / fps / 2);
  if (c.freeze) return clamp(c.in, 0, last);
  let s = (t - c.start) * c.speed;
  if (c.loop && Number.isFinite(md)) { const len = Math.max(0.05, md - c.in); s = ((s % len) + len) % len; }
  const v = c.reverse ? c.in + c.dur * c.speed - s : c.in + s;
  return clamp(v, 0, last);
}

/** The transition into `b` from the clip just before it on the same track, if any, and its window. */
export function transitionOf(track: Track, b: ClipItem): { a: ClipItem; id: TransitionId; from: number; to: number } | null {
  if (!b.trans || b.trans.dur <= 0) return null;
  const a = track.items.find((x) => x.type === "clip" && x.id !== b.id && Math.abs(end(x) - b.start) < 0.05) as ClipItem | undefined;
  if (!a) return null;
  const d = Math.min(b.trans.dur, a.dur, b.dur);
  return { a, id: b.trans.id, from: b.start - d / 2, to: b.start + d / 2 };
}

/** What shows on a visual track at time t: one item, or two in a transition. */
export function activeOn(track: Track, t: number): { items: Item[]; trans?: { a: ClipItem; b: ClipItem; id: TransitionId; p: number } } {
  if (track.hidden) return { items: [] };
  if (track.kind === "video" || track.kind === "overlay") {
    for (const it of track.items) {
      if (it.type !== "clip") continue;
      const tr = transitionOf(track, it);
      if (tr && t >= tr.from && t < tr.to) return { items: [], trans: { a: tr.a, b: it, id: tr.id, p: (t - tr.from) / (tr.to - tr.from) } };
    }
  }
  return { items: track.items.filter((i) => t >= i.start && t < end(i)) };
}

// ---------------------------------------------------------------- text and sticker animations
export interface AnimState { opacity: number; dx: number; dy: number; scale: number; rotation: number; chars: number | null; visible: boolean }
/** In, out and loop animations at time t. dx and dy are fractions of the frame; chars is how many characters show. */
export function animAt(a: Anim, start: number, dur: number, t: number, textLen = 0): AnimState {
  const s: AnimState = { opacity: 1, dx: 0, dy: 0, scale: 1, rotation: 0, chars: null, visible: true };
  const l = t - start, r = start + dur - t;
  const apply = (kind: string, p: number, entering: boolean) => {   // p: 0 hidden .. 1 fully in
    const q = clamp(p, 0, 1);
    switch (kind) {
      case "fade": s.opacity *= q; break;
      case "typewriter": s.chars = Math.floor(textLen * q); break;
      case "pop": { const x = q < 0.7 ? (q / 0.7) * 1.15 : 1.15 - ((q - 0.7) / 0.3) * 0.15; s.scale *= Math.max(0.01, x); s.opacity *= Math.min(1, q * 3); break; }
      case "slideUp": s.dy += (1 - ease("out", q)) * 0.12 * (entering ? 1 : -1); s.opacity *= q; break;
      case "slideLeft": s.dx += (1 - ease("out", q)) * 0.25 * (entering ? 1 : -1); s.opacity *= q; break;
      case "bounce": { const b = 1 - q; s.dy -= Math.abs(Math.cos(q * Math.PI * 2.5)) * b * 0.1; s.opacity *= Math.min(1, q * 4); break; }
    }
  };
  if (a.in !== "none" && l < a.inDur) apply(a.in, l / Math.max(0.01, a.inDur), true);
  if (a.out !== "none" && r < a.outDur) apply(a.out === "typewriter" ? "fade" : a.out, r / Math.max(0.01, a.outDur), false);
  switch (a.loop) {
    case "pulse": s.scale *= 1 + 0.06 * Math.sin(l * Math.PI * 2); break;
    case "wiggle": s.rotation += 4 * Math.sin(l * Math.PI * 4); break;
    case "float": s.dy += 0.01 * Math.sin(l * Math.PI * 1.5); break;
    case "blink": s.opacity *= (Math.floor(l * 3) % 2 === 0 ? 1 : 0.25); break;
  }
  return s;
}

// ---------------------------------------------------------------- effects that move the picture
const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
/** Smooth noise -1..1, the same every time for the same t (preview and export shake alike). */
export const noise = (t: number, seed = 0) => { const i = Math.floor(t), f = t - i; const u = f * f * (3 - 2 * f); return (hash(i + seed) * (1 - u) + hash(i + 1 + seed) * u) * 2 - 1; };
export interface Motion { dx: number; dy: number; scale: number; rotation: number }
/** Shake, zoom pulse and Ken Burns for an item (amount 0..1), at `local` seconds into it, `dur` long. */
export function motionAt(fx: { id: string; amount: number }[], local: number, dur: number): Motion {
  const m: Motion = { dx: 0, dy: 0, scale: 1, rotation: 0 };
  for (const f of fx) {
    const a = clamp(f.amount, 0, 1);
    if (f.id === "shake") { m.dx += noise(local * 14, 1) * 0.02 * a; m.dy += noise(local * 14, 7) * 0.02 * a; m.rotation += noise(local * 9, 3) * 1.5 * a; }
    else if (f.id === "zoomPulse") m.scale *= 1 + 0.08 * a * (0.5 + 0.5 * Math.sin(local * Math.PI * 4));
    else if (f.id === "kenBurns") { const p = dur > 0 ? clamp(local / dur, 0, 1) : 0; m.scale *= 1 + 0.2 * a * p; m.dx += 0.03 * a * (p - 0.5); m.dy += 0.02 * a * (0.5 - p); }
  }
  return m;
}

// ---------------------------------------------------------------- filter presets (a colour matrix and adjustments)
export interface FilterDef { id: string; name: string; m?: number[]; adjust?: Partial<Adjust> }
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
export const FILTERS: FilterDef[] = [
  { id: "none", name: "None", m: I },
  { id: "vivid", name: "Vivid", adjust: { saturation: 0.35, contrast: 0.15 } },
  { id: "warm", name: "Warm", adjust: { temperature: 0.45, saturation: 0.1 } },
  { id: "cool", name: "Cool", adjust: { temperature: -0.45, tint: -0.05 } },
  { id: "mono", name: "Mono", m: [0.299, 0.587, 0.114, 0, 0.299, 0.587, 0.114, 0, 0.299, 0.587, 0.114, 0] },
  { id: "noir", name: "Noir", m: [0.3, 0.6, 0.1, -0.05, 0.3, 0.6, 0.1, -0.05, 0.3, 0.6, 0.1, -0.05], adjust: { contrast: 0.45 } },
  { id: "sepia", name: "Sepia", m: [0.393, 0.769, 0.189, 0, 0.349, 0.686, 0.168, 0, 0.272, 0.534, 0.131, 0] },
  { id: "vintage", name: "Vintage", m: [0.9, 0.1, 0, 0.04, 0.05, 0.85, 0.05, 0.03, 0, 0.1, 0.75, 0.05], adjust: { contrast: -0.15, vignette: 0.35, grain: 0.25 } },
  { id: "fade", name: "Faded", adjust: { contrast: -0.3, saturation: -0.2, brightness: 0.08 } },
  { id: "teal", name: "Teal & Orange", m: [1.1, 0, -0.05, 0.02, 0, 1, 0.05, 0, -0.05, 0.1, 1.05, 0.02], adjust: { contrast: 0.15, saturation: 0.15 } },
  { id: "cyber", name: "Cyber", m: [0.9, 0, 0.3, 0, 0, 0.8, 0.3, 0, 0.2, 0.1, 1.2, 0.05], adjust: { contrast: 0.2 } },
  { id: "golden", name: "Golden hour", m: [1.1, 0.05, 0, 0.04, 0.02, 1, 0, 0.02, 0, 0, 0.8, 0], adjust: { temperature: 0.25 } },
  { id: "film", name: "Film", adjust: { contrast: 0.1, saturation: -0.1, grain: 0.3, vignette: 0.2, highlights: -0.2 } },
  { id: "drama", name: "Drama", adjust: { contrast: 0.4, saturation: -0.25, shadows: -0.2, vignette: 0.3 } },
];
export const filterById = (id: string) => FILTERS.find((f) => f.id === id) ?? FILTERS[0];
/** The adjustments a clip ends up with: its own plus its filter's, by the filter's intensity. */
export function mergedAdjust(a: Adjust, filterId: string, amount: number): Adjust {
  const f = filterById(filterId).adjust ?? {};
  const out = { ...a };
  for (const k of Object.keys(f) as (keyof Adjust)[]) out[k] = clamp(out[k] + (f[k] ?? 0) * amount, -1, 1);
  return out;
}

/** Items of a project that show at t, bottom to top: the video track first, effects last. */
export function visualOrder(p: Project): Track[] {
  return [...p.tracks].reverse().filter((t) => t.kind !== "audio" && t.kind !== "voice");
}
