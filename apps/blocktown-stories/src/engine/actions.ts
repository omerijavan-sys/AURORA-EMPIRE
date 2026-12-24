import type { Action } from '../../shared/types';
import { clamp01, ease } from './kit';

/** Joint angles for one frame. Arm = [swing forward/back, raise sideways]. */
export interface Pose {
  y: number; pitch: number; yaw: number; roll: number; squash: number; lean: number;
  headX: number; headY: number; headZ: number; headPush: number;
  armL: [number, number]; armR: [number, number];
  /** Forearm bend, 0 = straight. */
  elbowL: number; elbowR: number;
  legL: number; legR: number;
  /** Knee bend, 0 = straight. */
  kneeL: number; kneeR: number;
  /** How far the head dropped (sitting, falling), so the label follows. */
  sink: number;
  /** How wide the mouth is forced open, 0 to 1. */
  mouth: number;
}

const rest = (): Pose => ({
  y: 0, pitch: 0, yaw: 0, roll: 0, squash: 0, lean: 0,
  headX: 0, headY: 0, headZ: 0, headPush: 0,
  armL: [0, -0.1], armR: [0, 0.1], elbowL: 0.18, elbowR: 0.18,
  legL: 0, legR: 0, kneeL: 0, kneeR: 0, sink: 0, mouth: 0,
});

const { sin, cos, abs, PI, min, max } = Math;

/** Ground covered by one full cycle (two steps). Keeps feet from sliding. */
export const STRIDE = { walk: 2.15, run: 3.3, ride: 3.4 };
/** Height of the saddle: how far a rider sits off the ground. */
export const SADDLE = 0.5;

/** Walk or run. `phase` comes from distance travelled, so steps match the street. */
export function gaitPose(kind: 'walk' | 'run' | 'ride', phase: number): Pose {
  const p = rest();
  if (kind === 'ride') {
    // On the saddle, hands on the bars, feet going round.
    p.y = SADDLE + abs(sin(phase * 2)) * 0.02;
    p.lean = 0.24;
    p.headX = -0.18;
    p.armL = [-1.2, 0.16];
    p.armR = [-1.2, -0.16];
    p.elbowL = p.elbowR = 0;
    p.legL = -0.75 + sin(phase) * 0.5;
    p.legR = -0.75 - sin(phase) * 0.5;
    p.roll = sin(phase) * 0.03;
    return p;
  }
  const run = kind === 'run';
  const s = sin(phase);
  const c = cos(phase);
  const swing = run ? 1.0 : 0.62;
  p.legL = -s * swing;
  p.legR = s * swing;
  // The knee folds while its leg comes forward.
  p.kneeL = max(0, -c) * (run ? 1.5 : 0.8) + 0.05;
  p.kneeR = max(0, c) * (run ? 1.5 : 0.8) + 0.05;
  p.armL = [s * swing * 0.95, -0.12];
  p.armR = [-s * swing * 0.95, 0.12];
  p.elbowL = (run ? 0.35 : 0.12) + max(0, -s) * 0.3;
  p.elbowR = (run ? 0.35 : 0.12) + max(0, s) * 0.3;
  p.y = abs(c) * (run ? 0.24 : 0.11);
  p.squash = max(0, 0.05 - p.y * 0.4);
  p.lean = run ? 0.3 : 0.1;
  p.headX = run ? -0.16 : -0.05;
  p.roll = s * 0.03;
  p.yaw = s * 0.07;
  p.headY = -s * 0.07;
  p.headZ = -s * 0.03;
  return p;
}

/** Values between two poses. */
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export function blendPose(a: Pose, b: Pose, k: number): Pose {
  if (k >= 1) return b;
  const out = { ...b } as unknown as Record<string, number | [number, number]>;
  for (const key of Object.keys(b) as Array<keyof Pose>) {
    const x = a[key], y = b[key];
    out[key] = typeof x === 'number' ? lerp(x, y as number, k) : [lerp(x[0], (y as [number, number])[0], k), lerp(x[1], (y as [number, number])[1], k)];
  }
  return out as unknown as Pose;
}

/**
 * What a standing person does. t = seconds since the scene began, d = scene
 * length, seed = per-character phase, talk = how much they are speaking (0-1).
 */
export function pose(action: Action, t: number, d: number, seed = 0, talk = 0): Pose {
  const p = rest();
  const breathe = sin(t * 2.6 + seed * 3);
  p.y = breathe * 0.015 + 0.015;
  p.armL[1] -= breathe * 0.03;
  p.armR[1] += breathe * 0.03;
  p.headZ = sin(t * 1.3 + seed) * 0.03;
  const u = t / max(d, 0.001);
  const inn = ease(t / 0.35);

  switch (action) {
    case 'talk': {
      // Three ways to talk with your hands, a new one every second or so. Quiet people let their arms hang.
      const turn = t * 0.9 + seed * 2, way = Math.floor(turn), beat = sin(t * 6.4 + seed), k = talk * inn;
      // One flows into the next.
      const x = Math.min(1, (turn - way) / 0.3), flow = x * x * (3 - 2 * x);
      const now = (a: number, b: number, c: number) => { const of = [a, b, c], old = of[(way + 2) % 3]; return old + (of[way % 3] - old) * flow; };
      p.headX = sin(t * 6 + seed) * 0.05 * k;
      p.headZ += sin(t * 2.1 + seed) * 0.05 * k;
      p.lean = 0.05 * k;
      p.armR = [now(-0.75, -1.2, -0.75) * k - beat * 0.16 * k, now(0.05, 0.05, 0.22) * k + 0.1 * (1 - k)];
      p.armL = [now(-0.55, -0.1, -0.8) * k + beat * 0.12 * k, now(-0.05, -0.05, -0.22) * k - 0.1 * (1 - k)];
      p.elbowR = 0.2 + k * 0.45;
      p.elbowL = 0.2 + k * 0.3;
      break;
    }
    case 'nod':
      p.headX = sin(min(t * 9, PI * 3)) * 0.16;
      p.armL[0] = -0.12 * inn;
      p.armR[0] = -0.12 * inn;
      break;
    case 'hold':
    case 'open':
    case 'give':
    case 'take':
    case 'drop': {
      // Both hands round the thing, held out where everybody can see it.
      p.armL = [-1.12 * inn - talk * sin(t * 5) * 0.08, 0.34 * inn - 0.1 * (1 - inn)];
      p.armR = [-1.12 * inn - talk * sin(t * 5) * 0.08, -0.34 * inn + 0.1 * (1 - inn)];
      p.elbowL = p.elbowR = 0;
      p.lean = 0.04;
      p.headX = 0.08 * inn;
      if (action === 'give' || action === 'take') {
        const k = action === 'give' ? ease((u - 0.25) / 0.2) - ease((u - 0.62) / 0.2) : ease((u - 0.15) / 0.2) - ease((u - 0.5) / 0.2);
        p.armL[0] -= 0.42 * k; p.armR[0] -= 0.42 * k; p.lean += 0.24 * k;
        if (action === 'give') { const off = ease((u - 0.62) / 0.2); p.armL = [mix(p.armL[0], -0.1, off), mix(p.armL[1], -0.1, off)]; p.armR = [mix(p.armR[0], -0.1, off), mix(p.armR[1], 0.1, off)]; }
      }
      if (action === 'open') { const k = ease((u - 0.3) / 0.25); p.armR = [-1.12 - 0.75 * k, -0.34 + 0.75 * k]; p.headX = 0.16 * inn; p.mouth = k * 0.5; }
      if (action === 'drop') { const k = ease((u - 0.34) / 0.12); p.armL = [mix(p.armL[0], -0.7, k), mix(p.armL[1], -0.55, k)]; p.armR = [mix(p.armR[0], -0.7, k), mix(p.armR[1], 0.55, k)]; p.headX = 0.3 * k; p.mouth = k * 0.7; }
      break;
    }
    case 'eat': {
      // To the mouth, three good bites.
      const bite = sin(t * 9);
      p.armL = [-1.95 * inn + bite * 0.05, 0.5 * inn];
      p.armR = [-1.95 * inn + bite * 0.05, -0.5 * inn];
      p.elbowL = p.elbowR = 0;
      p.headX = 0.08 + max(0, bite) * 0.12;
      p.mouth = 0.35 + abs(bite) * 0.55;
      break;
    }
    case 'catch': {
      const k = ease((u - 0.42) / 0.15);
      p.armL = [mix(-1.9, -1.12, k) * inn, mix(-0.1, 0.34, k) * inn];
      p.armR = [mix(-1.9, -1.12, k) * inn, mix(0.1, -0.34, k) * inn];
      p.elbowL = p.elbowR = 0;
      p.y += sin(clamp01((u - 0.36) / 0.2) * PI) * 0.25;
      p.mouth = 0.4 * (1 - k);
      break;
    }
    case 'wear': {
      const up = ease((u - 0.1) / 0.22) - ease((u - 0.55) / 0.2);
      p.armL = [mix(-1.12 * inn * (u < 0.3 ? 1 : 0), -2.75, up), mix(-0.1, 0.32, up)];
      p.armR = [mix(-1.12 * inn * (u < 0.3 ? 1 : 0), -2.75, up), mix(0.1, -0.32, up)];
      p.elbowL = p.elbowR = 0;
      p.headX = -0.1 * ease((u - 0.6) / 0.2);
      break;
    }
    case 'scared': {
      // Hands up by the face, leaning away, shaking.
      const shake = sin(t * 26) * 0.025 * inn;
      p.armL = [-2.85 * inn, -0.62 * inn - 0.1 * (1 - inn) + shake];
      p.armR = [-2.85 * inn, 0.62 * inn + 0.1 * (1 - inn) + shake];
      p.elbowL = p.elbowR = 0;
      p.lean = -0.16 * inn;
      p.headX = -0.06 * inn;
      p.headZ = shake;
      p.y += sin(min(t * 9, PI)) * 0.12;
      p.mouth = 0.55 * inn;
      break;
    }
    case 'think':
      p.armR = [-1.75 * inn, -0.52 * inn];
      p.armL = [-0.75 * inn, 0.55 * inn];
      p.elbowL = 0.5 * inn;
      p.elbowR = 0;
      p.headZ = 0.14 * inn + sin(t * 1.4) * 0.03;
      p.headX = -0.1 * inn;
      break;
    case 'wave':
      p.armR = [-0.25 * inn, (2.35 + sin(t * 11) * 0.3) * inn];
      p.elbowR = 0;
      p.headZ = -0.1 * inn;
      p.mouth = 0.3 * inn * (talk ? 0 : 1);
      break;
    case 'idle':
    case 'ride':
    case 'walk':
    case 'run':
    case 'walkAway':
    case 'chase':
      p.headY = sin(t * 0.9 + seed * 5) * 0.08;
      // Hands talk too.
      p.armR = [-0.5 * talk - sin(t * 5 + seed) * 0.22 * talk, 0.12];
      p.elbowR = 0.2 + talk * (0.9 + sin(t * 6.5 + seed) * 0.35);
      p.armL = [-0.25 * talk, -0.12];
      p.elbowL = 0.2 + talk * (0.6 + sin(t * 4.3 + seed) * 0.3);
      p.headX = sin(t * 6 + seed) * 0.05 * talk;
      p.lean = 0.05 * talk;
      break;
    case 'roar':
    case 'stomp':
      // A person's version: a full-body yell.
      p.lean = 0.2 * inn;
      p.headX = -0.2 * inn;
      p.armL = [-0.5 * inn, -0.7 * inn];
      p.armR = [-0.5 * inn, 0.7 * inn];
      p.elbowL = p.elbowR = 1.2 * inn;
      p.roll = sin(t * 30) * 0.02;
      p.mouth = inn;
      break;
    case 'point':
      p.armR = [-1.55 * inn, 0.25 + sin(t * 9) * 0.04];
      p.armL = [0.2, -0.35];
      p.lean = 0.1 * inn;
      p.elbowR = 0;
      p.headX = -0.05;
      break;
    case 'laugh': {
      const shake = sin(t * 17);
      p.headX = -0.32 * inn + shake * 0.05;
      p.lean = -0.1 * inn;
      p.y += abs(shake) * 0.06;
      p.squash = max(0, shake) * 0.035;
      p.armL = [-0.75 * inn, 0.45];
      p.armR = [-0.75 * inn, -0.45];
      p.elbowL = p.elbowR = 1.3 * inn;
      p.mouth = 0.55 + sin(t * 17) * 0.4;
      break;
    }
    case 'cry':
      p.headX = 0.34 * inn;
      p.lean = 0.14 * inn;
      p.armL = [-1.5 * inn, 0.35];
      p.armR = [-1.5 * inn, -0.35];
      p.elbowL = p.elbowR = 1.5 * inn;
      p.mouth = 0.45 + sin(t * 9) * 0.25;
      p.roll = sin(t * 14) * 0.025;
      p.headZ = sin(t * 7) * 0.07;
      break;
    case 'mew':
      // Hand to jaw, head tilt, jaw pushed forward.
      p.armR = [-1.95 * inn, -0.6 * inn];
      p.elbowR = 0;
      p.armL = [-0.15 * inn, -0.12];
      p.elbowL = 0;
      p.headZ = -0.2 * inn;
      p.headY = -0.28 * inn + sin(t * 1.6) * 0.06;
      p.headX = -0.12 * inn;
      p.headPush = 0.16 * ease((t - 0.3) / 0.3);
      break;
    case 'shrug':
      p.armL = [-0.2 * inn, -0.55 * inn];
      p.armR = [-0.2 * inn, 0.55 * inn];
      p.elbowL = p.elbowR = 1.35 * inn;
      p.y += 0.05 * sin(min(t * 4, PI));
      p.headZ = 0.22 * inn;
      break;
    case 'fall': {
      const f = ease((t - 0.25) / 0.45);
      const land = clamp01((t - 0.7) / 0.35);
      p.pitch = -1.45 * f;
      p.y = f * 0.36 + (land > 0 && land < 1 ? sin(land * PI) * 0.14 : 0);
      p.squash = land > 0 ? sin(land * PI) * 0.12 : 0;
      p.armL = [-2.4 * f - sin(t * 20) * 0.4 * (1 - land), -0.9 * f];
      p.armR = [-2.4 * f + sin(t * 20) * 0.4 * (1 - land), 0.9 * f];
      p.legL = -0.55 * f;
      p.legR = -0.2 * f;
      p.sink = 1.9 * f;
      break;
    }
    case 'jump':
    case 'hop':
    case 'fly': {
      const cycle = (t % 0.95) / 0.95;
      const air = sin(clamp01((cycle - 0.18) / 0.62) * PI);
      p.y = air * 0.95;
      p.squash = cycle < 0.18 ? sin((cycle / 0.18) * PI) * 0.16 : cycle > 0.8 ? sin(((cycle - 0.8) / 0.2) * PI) * 0.18 : -air * 0.04;
      p.armL = [-2.6 * air, -0.1 - 0.35 * air];
      p.armR = [-2.6 * air, 0.1 + 0.35 * air];
      p.legL = -0.6 * air;
      p.legR = -0.2 * air;
      p.kneeL = p.kneeR = 0.9 * air;
      p.mouth = air * 0.7;
      break;
    }
    case 'dance': {
      const beat = sin(t * 8 + seed);
      const half = sin(t * 4 + seed);
      p.roll = half * 0.13;
      p.yaw = half * 0.4;
      p.y = abs(beat) * 0.16;
      p.armL = [-1.3 - beat * 0.7, -0.35 - half * 0.25];
      p.armR = [-1.3 + beat * 0.7, 0.35 - half * 0.25];
      p.legL = max(0, beat) * -0.6;
      p.legR = max(0, -beat) * -0.6;
      p.kneeL = max(0, beat) * 0.9;
      p.kneeR = max(0, -beat) * 0.9;
      p.elbowL = p.elbowR = 0.7;
      p.headZ = -half * 0.18;
      break;
    }
    case 'write':
      p.lean = 0.16 * inn;
      p.headX = 0.34 * inn;
      p.armL = [-0.75 * inn, 0.2];
      p.elbowL = 0.9 * inn;
      p.armR = [(-0.8 + sin(t * 16) * 0.07) * inn, -0.2 + sin(t * 11) * 0.1];
      p.elbowR = 0.9 * inn;
      break;
    case 'throw': {
      const wind = ease(u / 0.3);
      const release = ease((u - 0.32) / 0.14);
      p.armR = [1.3 * wind - 3.6 * release, 0.3];
      p.lean = -0.16 * wind + 0.4 * release;
      p.yaw = -0.3 * wind + 0.55 * release;
      p.legL = -0.35 * release;
      p.legR = 0.25 * release;
      p.elbowR = 1.4 * wind * (1 - release);
      break;
    }
    case 'handPaper':
      p.armR = [-1.3 * inn, -0.08];
      p.armL = [-1.15 * inn, 0.12];
      p.elbowL = p.elbowR = 0.15;
      p.lean = 0.12 * inn;
      break;
    case 'armsCrossed':
      p.armL = [-0.75 * inn, 0.6 * inn];
      p.armR = [-0.95 * inn, -0.6 * inn];
      p.elbowL = p.elbowR = 1.25 * inn;
      p.headX = -0.08;
      p.headZ = sin(t * 2) * 0.05;
      break;
    case 'facepalm':
      p.armR = [-2.25 * inn, -0.62 * inn];
      p.elbowR = 0;
      p.headX = 0.3 * inn;
      p.headY = sin(t * 5) * 0.09 * inn;
      p.lean = 0.08 * inn;
      break;
    case 'celebrate': {
      const hop = abs(sin(t * 7 + seed));
      p.y = hop * 0.34;
      p.squash = 0.1 * ease(1 - hop * 1.5);
      p.armL = [-0.15, -2.55 + sin(t * 14) * 0.25];
      p.armR = [-0.15, 2.55 - sin(t * 14) * 0.25];
      p.headX = -0.18;
      p.mouth = 0.8;
      break;
    }
    case 'sleep': {
      // Sitting up asleep: the head sinks, comes up a little, sinks again.
      const k = ease(t / 0.4), nod = sin(t * 1.5 + seed);
      p.y = 0.28 * k + nod * 0.015;
      p.legL = p.legR = -1.5 * k;
      p.kneeL = p.kneeR = 1.5 * k;
      p.armL = [-0.35 * k, -0.06];
      p.armR = [-0.35 * k, 0.06];
      p.lean = 0.1 * k;
      p.headX = (0.34 + nod * 0.08) * k;
      p.headZ = (0.22 + nod * 0.03) * k;
      break;
    }
    case 'hug': {
      const wide = 1 - ease((t - 0.15) / 0.45);
      p.armL = [-1.45 * inn, 0.1 - 0.75 * wide * inn];
      p.armR = [-1.45 * inn, -0.1 + 0.75 * wide * inn];
      p.lean = 0.14 * inn;
      p.headZ = 0.12 * inn;
      p.roll = sin(t * 3) * 0.04;
      break;
    }
    case 'hit': {
      // Left, right, left: a cartoon punch every half second.
      const step = t * 2.2, hand = Math.floor(step) % 2, go = sin(min(1, (step % 1) / 0.6) * PI);
      p.armL = [-0.9 - (hand ? 0 : go * 0.75), 0.12];
      p.armR = [-0.9 - (hand ? go * 0.75 : 0), -0.12];
      p.elbowL = hand ? 1.3 : 1.3 * (1 - go);
      p.elbowR = hand ? 1.3 * (1 - go) : 1.3;
      p.lean = 0.1 + go * 0.12;
      p.yaw = (hand ? 1 : -1) * go * 0.3;
      break;
    }
    case 'sit':
    case 'standUp': {
      const k = action === 'sit' ? ease(t / 0.4) : 1 - ease((t - 0.25) / 0.5);
      p.y = 0.28 * k + (action === 'standUp' ? sin(clamp01((t - 0.75) / 0.35) * PI) * 0.12 : 0);
      p.legL = p.legR = -1.5 * k;
      p.kneeL = p.kneeR = 1.5 * k;
      p.armL = [-0.55 * k, -0.08];
      p.armR = [-0.55 * k, 0.08];
      p.lean = action === 'standUp' ? sin(clamp01((t - 0.2) / 0.6) * PI) * 0.3 : 0.03 * k;
      break;
    }
  }
  return p;
}
