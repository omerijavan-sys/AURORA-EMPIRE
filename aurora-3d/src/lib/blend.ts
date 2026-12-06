import { sceneForStep } from '../data/auroraChapters';
import type { ScenePreset } from '../data/auroraChapters';
import { clamp } from './math';

type RGB = [number, number, number];

const cache = new Map<string, RGB>();

function rgb(hex: string): RGB {
  let v = cache.get(hex);
  if (!v) {
    const n = parseInt(hex.slice(1), 16);
    v = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    cache.set(hex, v);
  }
  return v;
}

function mix(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

const css = (c: RGB) => `rgb(${Math.round(c[0])} ${Math.round(c[1])} ${Math.round(c[2])})`;

/** Eased fraction so colours linger on a card and blend mostly while it is in motion. */
function ease(t: number) {
  return t * t * (3 - 2 * t);
}

/**
 * The palette for a fractional step. Between two cards the colours cross-fade continuously,
 * so the backdrop, glass and 3D scene are never "on" one card's colour while travelling.
 */
export function blendPalette(step: number): [string, string, string] {
  const s = clamp(step, 0, 1e6);
  const lo = Math.floor(s);
  const f = ease(s - lo);
  const a = sceneForStep(lo).palette;
  const b = sceneForStep(lo + 1).palette;
  return [0, 1, 2].map((i) => css(mix(rgb(a[i]), rgb(b[i]), f))) as [string, string, string];
}

type SceneNumbers = Omit<ScenePreset, 'formation' | 'palette'>;

const sceneScratch: SceneNumbers = { coreScale: 0, coreAmp: 0, coreFreq: 0, knot: 0, rings: 0, ringTilt: 0, hue: 0 };

/**
 * Same blend for the numeric scene parameters (core size, rings, hue …).
 * Allocation-free: the returned object is a shared scratch value, read it immediately.
 */
export function blendScene(step: number): SceneNumbers {
  const s = clamp(step, 0, 1e6);
  const lo = Math.floor(s);
  const f = ease(s - lo);
  const a = sceneForStep(lo);
  const b = sceneForStep(lo + 1);
  const o = sceneScratch;
  o.coreScale = a.coreScale + (b.coreScale - a.coreScale) * f;
  o.coreAmp = a.coreAmp + (b.coreAmp - a.coreAmp) * f;
  o.coreFreq = a.coreFreq + (b.coreFreq - a.coreFreq) * f;
  o.knot = a.knot + (b.knot - a.knot) * f;
  o.rings = a.rings + (b.rings - a.rings) * f;
  o.ringTilt = a.ringTilt + (b.ringTilt - a.ringTilt) * f;
  o.hue = a.hue + (b.hue - a.hue) * f;
  return o;
}

/**
 * Blended palette as nine 0..1 sRGB floats (r,g,b × 3) written into `out`, for the WebGL scene.
 * No strings, no arrays, no colour parsing per frame.
 */
export function blendPaletteInto(step: number, out: Float32Array): void {
  const s = clamp(step, 0, 1e6);
  const lo = Math.floor(s);
  const f = ease(s - lo);
  const a = sceneForStep(lo).palette;
  const b = sceneForStep(lo + 1).palette;
  for (let i = 0; i < 3; i++) {
    const ca = rgb(a[i]);
    const cb = rgb(b[i]);
    for (let k = 0; k < 3; k++) out[i * 3 + k] = (ca[k] + (cb[k] - ca[k]) * f) / 255;
  }
}
