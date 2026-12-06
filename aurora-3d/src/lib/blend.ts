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

/** Same blend for the numeric scene parameters (core size, rings, hue …). */
export function blendScene(step: number): Omit<ScenePreset, 'formation' | 'palette'> {
  const s = clamp(step, 0, 1e6);
  const lo = Math.floor(s);
  const f = ease(s - lo);
  const a = sceneForStep(lo);
  const b = sceneForStep(lo + 1);
  const l = (x: number, y: number) => x + (y - x) * f;
  return {
    coreScale: l(a.coreScale, b.coreScale),
    coreAmp: l(a.coreAmp, b.coreAmp),
    coreFreq: l(a.coreFreq, b.coreFreq),
    knot: l(a.knot, b.knot),
    rings: l(a.rings, b.rings),
    ringTilt: l(a.ringTilt, b.ringTilt),
    hue: l(a.hue, b.hue),
  };
}
