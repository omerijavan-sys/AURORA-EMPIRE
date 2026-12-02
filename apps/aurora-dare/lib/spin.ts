// The movement of the bottle and the wheel, worked out from a few numbers so that every phone in a room
// shows exactly the same spin.

import type { Spin, WheelSpin } from "./types";

export const mod = (a: number, n = 360) => ((a % n) + n) % n;

/** The angle where player [index] of [count] sits, clockwise from the top. */
export const seatAngle = (index: number, count: number) => (index * 360) / count;

/** The player the neck points at. */
export function seatAt(angle: number, count: number): number {
  const sector = 360 / count;
  return Math.floor(mod(angle + sector / 2) / sector) % count;
}

const WINDUP_MS = 320;
const SETTLE_MS = 700;
const WINDUP_BACK = 26;
const OVERSHOOT = 9;

/** How far past the winner the bottle swings before settling, never so far that it leaves their space. */
function overshootFor(spin: Pick<Spin, "to">, slack: number) {
  return Math.min(OVERSHOOT, Math.max(1.5, slack));
}

/**
 * Where the neck points [ms] into a spin: a flick backwards, a fast spin that slows by friction,
 * then a small wobble that comes to rest on [spin.to].
 */
export function spinAngle(spin: Pick<Spin, "from" | "to" | "duration">, ms: number, slack = OVERSHOOT): number {
  const { from, to, duration } = spin;
  const t = Math.min(Math.max(ms, 0), duration);
  const main = Math.max(1, duration - WINDUP_MS - SETTLE_MS);
  const pulled = from - WINDUP_BACK;
  const over = overshootFor(spin, slack);
  if (t < WINDUP_MS) {
    const p = t / WINDUP_MS;
    return from - WINDUP_BACK * Math.sin((p * Math.PI) / 2);
  }
  if (t < WINDUP_MS + main) {
    const p = (t - WINDUP_MS) / main;
    // A quick start (smoothed over the first tenth) and a long slow finish.
    const eased = easeSpin(p);
    return pulled + (to + over - pulled) * eased;
  }
  const q = (t - WINDUP_MS - main) / SETTLE_MS;
  return to + over * (1 - q) * (1 - q) * Math.cos(q * Math.PI * 2);
}

const RAMP = 0.08;
const POWER = 3.4;

/** 0 to 1: speeds up over the first [RAMP] of the time, then slows like a real bottle. */
export function easeSpin(p: number): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  // Speed climbs in a straight line during the ramp and then follows (1 - x)^(POWER - 1).
  const rampArea = RAMP / 2;
  const tailArea = (1 - RAMP) / POWER;
  const total = rampArea + tailArea;
  if (p < RAMP) return (p * p) / (2 * RAMP) / total;
  const x = (p - RAMP) / (1 - RAMP);
  return (rampArea + tailArea * (1 - Math.pow(1 - x, POWER))) / total;
}

export interface Random {
  /** 0 up to but not including 1. */
  (): number;
}

/** Chooses who the bottle picks. With three or more players nobody is picked twice running. */
export function pickWinner(ids: string[], lastId: string | null, random: Random): string {
  const pool = ids.length > 2 && lastId ? ids.filter((id) => id !== lastId) : ids;
  return pool[Math.floor(random() * pool.length)];
}

/** Plans a spin that starts at [from] and comes to rest pointing inside the winner's space. */
export function planSpin(id: number, ids: string[], winnerId: string, from: number, random: Random, quick = false): Spin {
  const index = ids.indexOf(winnerId);
  const sector = 360 / ids.length;
  // Anywhere in the middle seven tenths of their space, so it often looks like a close call.
  const jitter = (random() - 0.5) * sector * 0.7;
  const target = mod(seatAngle(index, ids.length) + jitter);
  const turns = quick ? 1 : 5 + Math.floor(random() * 3);
  const to = from + turns * 360 + mod(target - from);
  const duration = quick ? 1600 : 4600 + Math.floor(random() * 900);
  return { id, from, to, duration, winnerId };
}

/** The room the bottle has to overshoot without pointing at a neighbour. */
export function slackFor(to: number, count: number): number {
  const sector = 360 / count;
  const offset = mod(to + sector / 2) % sector;
  return Math.max(0, Math.min(offset, sector - offset) - 1);
}

/** The slice under the pointer at the top when the wheel is turned by [angle]. */
export function sliceAt(angle: number, count: number): number {
  const sector = 360 / count;
  return Math.floor(mod(-angle) / sector) % count;
}

/** Plans a wheel spin. Slice i covers the angles from i to i + 1 sectors, clockwise from the top. */
export function planWheel(id: number, pool: number, size: number, from: number, random: Random, quick = false): WheelSpin {
  const all = Array.from({ length: pool }, (_, i) => i);
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  const slices = all.slice(0, size);
  const winner = Math.floor(random() * slices.length);
  const sector = 360 / slices.length;
  const inside = sector * (winner + 0.15 + random() * 0.7);
  const turns = quick ? 1 : 6 + Math.floor(random() * 3);
  const to = from + turns * 360 + mod(-inside - from);
  const duration = quick ? 1600 : 5200 + Math.floor(random() * 900);
  return { id, slices, winner, from, to, duration };
}

/** Where the wheel is [ms] into its spin: no wind-up, a long slowing run, and no wobble past the line. */
export function wheelAngle(wheel: Pick<WheelSpin, "from" | "to" | "duration">, ms: number): number {
  const p = Math.min(Math.max(ms / wheel.duration, 0), 1);
  return wheel.from + (wheel.to - wheel.from) * easeSpin(p);
}
