import { useSyncExternalStore } from 'react';
import { GALLERY, LAST_STEP } from '../data/auroraChapters';
import { clamp, damp } from '../lib/math';

/**
 * Tiny external store shared by the WebGL scene, the DOM cards and the HUD.
 * Hot values (current, pointer) are mutated every frame and read imperatively;
 * React only subscribes to the coarse values (target step, flags) via `useStage`.
 */
export interface StageState {
  /** integer step we are travelling to: 0 = hero, 1..6 = chapters */
  target: number;
  /** damped, fractional step that drives every transform */
  current: number;
  /** raw pointer in -1..1 */
  px: number;
  py: number;
  /** damped pointer */
  sx: number;
  sy: number;
  /** accumulated animation time (frozen when motion is off) */
  time: number;
  motion: boolean;
  /** true while a modal (contact drawer) owns input */
  locked: boolean;
  reel: boolean;
  sound: boolean;
  /** index into GALLERY of the picture shown full-view, or -1 when the lightbox is closed */
  lightbox: number;
}

const prefersReduced =
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const stage: StageState = {
  target: 0,
  current: 0,
  px: 0,
  py: 0,
  sx: 0,
  sy: 0,
  time: 0,
  motion: !prefersReduced,
  locked: false,
  reel: false,
  sound: false,
  lightbox: -1,
};

const subscribers = new Set<() => void>();
const frameCallbacks = new Set<(dt: number) => void>();

function emit() {
  subscribers.forEach((fn) => fn());
}

function subscribe(fn: () => void) {
  subscribers.add(fn);
  return () => {
    subscribers.delete(fn);
  };
}

/** Subscribe a component to a primitive slice of the stage. */
export function useStage<T extends string | number | boolean>(select: (s: StageState) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => select(stage),
    () => select(stage),
  );
}

/** Run a callback after every stage tick (used by cards to write transforms). */
export function onStageFrame(cb: (dt: number) => void): () => void {
  frameCallbacks.add(cb);
  return () => {
    frameCallbacks.delete(cb);
  };
}

/* ---------- navigation ---------- */

let reelTimer: number | undefined;

export function stopReel() {
  if (reelTimer !== undefined) {
    window.clearInterval(reelTimer);
    reelTimer = undefined;
  }
  if (stage.reel) {
    stage.reel = false;
    emit();
  }
}

export function goTo(step: number, fromReel = false) {
  if (!fromReel) stopReel();
  const next = clamp(Math.round(step), 0, LAST_STEP);
  if (next !== stage.target) {
    stage.target = next;
    emit();
  }
}

export const nextStep = () => goTo(stage.target + 1);
export const prevStep = () => goTo(stage.target - 1);

export function startReel() {
  stopReel();
  stage.reel = true;
  goTo(1, true);
  reelTimer = window.setInterval(() => {
    if (stage.locked) return;
    if (stage.target >= LAST_STEP) {
      stopReel();
      return;
    }
    goTo(stage.target + 1, true);
  }, 2600);
  emit();
}

/* ---------- lightbox ---------- */

export function openLightbox(index: number) {
  stopReel();
  stage.lightbox = Math.max(0, Math.min(index, GALLERY.length - 1));
  stage.locked = true;
  emit();
}

export function closeLightbox() {
  if (stage.lightbox < 0) return;
  stage.lightbox = -1;
  stage.locked = false;
  emit();
}

/** Step through every picture on the site, wrapping at both ends. */
export function stepLightbox(dir: 1 | -1) {
  if (stage.lightbox < 0) return;
  stage.lightbox = (stage.lightbox + dir + GALLERY.length) % GALLERY.length;
  emit();
}

export function setLocked(locked: boolean) {
  if (stage.locked !== locked) {
    stage.locked = locked;
    emit();
  }
}

export function setMotion(motion: boolean) {
  if (stage.motion !== motion) {
    stage.motion = motion;
    emit();
  }
}

export function setSound(sound: boolean) {
  if (stage.sound !== sound) {
    stage.sound = sound;
    emit();
  }
}

export function setPointer(nx: number, ny: number) {
  stage.px = clamp(nx, -1, 1);
  stage.py = clamp(ny, -1, 1);
}

/* ---------- the single animation loop ---------- */

function tick(dt: number) {
  const calm = !stage.motion;
  stage.current = damp(stage.current, stage.target, calm ? 40 : 6.2, dt);
  if (Math.abs(stage.current - stage.target) < 0.0004) stage.current = stage.target;

  stage.sx = damp(stage.sx, calm ? 0 : stage.px, calm ? 40 : 4.5, dt);
  stage.sy = damp(stage.sy, calm ? 0 : stage.py, calm ? 40 : 4.5, dt);
  if (!calm) stage.time += dt;

  frameCallbacks.forEach((cb) => cb(dt));
}

/** Starts the loop; returns a stop function (safe under React StrictMode). */
export function startStageLoop(): () => void {
  let raf = 0;
  let last = performance.now();
  const loop = (now: number) => {
    const dt = Math.min(0.1, Math.max(0.0001, (now - last) / 1000));
    last = now;
    tick(dt);
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return () => cancelAnimationFrame(raf);
}
