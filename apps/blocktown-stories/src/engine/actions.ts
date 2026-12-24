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
export const STRIDE = { walk: 2.15, run: 3.3 };

/** Walk or run. `phase` comes from distance travelled, so steps match the street. */
export function gaitPose(kind: 'walk' | 'run', phase: number): Pose {
  const p = rest();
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
  p.elbowL = (run ? 1.5 : 0.4) + max(0, -s) * 0.3;
  p.elbowR = (run ? 1.5 : 0.4) + max(0, s) * 0.3;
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
    case 'idle':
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
      p.armR = [-1.35 * inn, -0.45 * inn];
      p.elbowR = 1.75 * inn;
      p.armL = [-0.7 * inn, 0.5 * inn];
      p.elbowL = 1.2 * inn;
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
      p.armL = [-0.2, -2.5 * air];
      p.armR = [-0.2, 2.5 * air];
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
      p.armL = [-0.6 - beat * 0.5, -1.4 - half];
      p.armR = [-0.6 + beat * 0.5, 1.4 - half];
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
      p.armL = [-0.7 * inn, 0.42 * inn];
      p.armR = [-0.8 * inn, -0.42 * inn];
      p.elbowL = p.elbowR = 1.25 * inn;
      p.headX = -0.08;
      p.headZ = sin(t * 2) * 0.05;
      break;
    case 'facepalm':
      p.armR = [-1.75 * inn, -0.4 * inn];
      p.elbowR = 1.75 * inn;
      p.headX = 0.3 * inn;
      p.headY = sin(t * 5) * 0.09 * inn;
      p.lean = 0.08 * inn;
      break;
    case 'celebrate': {
      const hop = abs(sin(t * 7 + seed));
      p.y = hop * 0.34;
      p.squash = max(0, 0.1 - hop * 0.4);
      p.armL = [-0.15, -2.55 + sin(t * 14) * 0.25];
      p.armR = [-0.15, 2.55 - sin(t * 14) * 0.25];
      p.headX = -0.18;
      p.mouth = 0.8;
      break;
    }
    case 'sit':
    case 'standUp': {
      const k = action === 'sit' ? ease(t / 0.4) : 1 - ease((t - 0.25) / 0.5);
      p.y = -0.52 * k + (action === 'standUp' ? sin(clamp01((t - 0.75) / 0.35) * PI) * 0.12 : 0);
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
