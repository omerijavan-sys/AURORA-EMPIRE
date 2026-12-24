import type { Action } from '../../shared/types';
import { clamp01, ease } from './kit';

/** Joint angles for one frame. Arm = [swing forward/back, raise sideways]. */
export interface Pose {
  y: number; z: number; pitch: number; yaw: number; roll: number; squash: number; lean: number;
  headX: number; headY: number; headZ: number; headPush: number;
  armL: [number, number]; armR: [number, number];
  legL: number; legR: number;
  /** How far the head dropped (sitting, falling), so the score label follows. */
  sink: number;
  /** Walking offset along x, in units (positive = away from the start). */
  travel: number;
  mouthOpen: boolean;
}

const rest = (): Pose => ({
  y: 0, z: 0, pitch: 0, yaw: 0, roll: 0, squash: 0, lean: 0,
  headX: 0, headY: 0, headZ: 0, headPush: 0,
  armL: [0, -0.08], armR: [0, 0.08], legL: 0, legR: 0, sink: 0, travel: 0, mouthOpen: false,
});

const { sin, cos, abs, PI, min, max } = Math;
export const WALK_SPEED = 1.15;
export const RUN_SPEED = 2.4;

function gait(p: Pose, t: number, rate: number, swing: number, hop: number) {
  const s = sin(t * rate);
  p.legL = s * swing;
  p.legR = -s * swing;
  p.armL = [-s * swing * 0.95, -0.1];
  p.armR = [s * swing * 0.95, 0.1];
  p.y = abs(cos(t * rate)) * hop;
  p.squash = max(0, 0.06 - p.y * 0.5);
  p.roll = s * 0.035;
  p.headZ = -s * 0.04;
}

/**
 * Procedural animation. t = seconds since the scene began, d = scene length,
 * seed = per-character phase so people do not move in lockstep.
 */
export function pose(action: Action, t: number, d: number, seed = 0): Pose {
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
      p.headY = sin(t * 0.9 + seed * 5) * 0.12;
      break;
    case 'walk':
      gait(p, t + seed, 7.5, 0.62, 0.11);
      p.travel = t * WALK_SPEED;
      p.yaw = 0.55;
      break;
    case 'run':
      gait(p, t + seed, 11.5, 1.05, 0.22);
      p.lean = 0.24;
      p.travel = t * RUN_SPEED;
      p.yaw = 0.72;
      break;
    case 'walkAway':
      gait(p, t, 7, 0.55, 0.09);
      p.travel = max(0, t - 0.3) * WALK_SPEED * 1.2;
      p.yaw = ease(t / 0.45) * 2.0;
      p.z = -max(0, t - 0.3) * 0.35;
      break;
    case 'point':
      p.armR = [-1.55 * inn, 0.25 + sin(t * 9) * 0.04];
      p.armL = [0.2, -0.35];
      p.lean = 0.1 * inn;
      p.yaw = 0.25 * inn;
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
      p.mouthOpen = sin(t * 12) > -0.5;
      break;
    }
    case 'cry':
      p.headX = 0.34 * inn;
      p.lean = 0.14 * inn;
      p.armL = [-2.15 * inn, 0.5];
      p.armR = [-2.15 * inn, -0.5];
      p.roll = sin(t * 14) * 0.025;
      p.headZ = sin(t * 7) * 0.07;
      break;
    case 'mew':
      // Hand to jaw, head tilt, jaw pushed forward.
      p.armR = [-2.3 * inn, -0.62 * inn];
      p.armL = [-0.9 * inn, 0.75 * inn];
      p.headZ = -0.2 * inn;
      p.headY = -0.28 * inn + sin(t * 1.6) * 0.06;
      p.headX = -0.12 * inn;
      p.headPush = 0.16 * ease((t - 0.3) / 0.3);
      break;
    case 'shrug':
      p.armL = [-0.3 * inn, -1.15 * inn];
      p.armR = [-0.3 * inn, 1.15 * inn];
      p.y += 0.05 * sin(min(t * 4, PI));
      p.headZ = 0.22 * inn;
      break;
    case 'fall': {
      const f = ease((t - 0.25) / 0.45);
      const land = clamp01((t - 0.7) / 0.35);
      p.pitch = -1.45 * f;
      p.y = f * 0.36 + (land > 0 && land < 1 ? sin(land * PI) * 0.14 : 0);
      p.z = f * 0.9;
      p.squash = land > 0 ? sin(land * PI) * 0.12 : 0;
      p.armL = [-2.4 * f - sin(t * 20) * 0.4 * (1 - land), -0.9 * f];
      p.armR = [-2.4 * f + sin(t * 20) * 0.4 * (1 - land), 0.9 * f];
      p.legL = -0.55 * f;
      p.legR = -0.2 * f;
      p.sink = 1.9 * f;
      break;
    }
    case 'jump': {
      const cycle = (t % 0.95) / 0.95;
      const air = sin(clamp01((cycle - 0.18) / 0.62) * PI);
      p.y = air * 0.95;
      p.squash = cycle < 0.18 ? sin((cycle / 0.18) * PI) * 0.16 : cycle > 0.8 ? sin(((cycle - 0.8) / 0.2) * PI) * 0.18 : -air * 0.04;
      p.armL = [-0.2, -2.5 * air];
      p.armR = [-0.2, 2.5 * air];
      p.legL = -0.35 * air;
      p.legR = 0.2 * air;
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
      p.legL = max(0, beat) * -0.5;
      p.legR = max(0, -beat) * -0.5;
      p.headZ = -half * 0.18;
      break;
    }
    case 'write':
      p.lean = 0.16 * inn;
      p.headX = 0.34 * inn;
      p.armL = [-1.15 * inn, 0.28];
      p.armR = [(-1.2 + sin(t * 16) * 0.09) * inn, -0.3 + sin(t * 11) * 0.12];
      break;
    case 'throw': {
      const wind = ease(u / 0.3);
      const release = ease((u - 0.32) / 0.14);
      p.armR = [1.3 * wind - 3.6 * release, 0.3];
      p.lean = -0.16 * wind + 0.4 * release;
      p.yaw = -0.3 * wind + 0.55 * release;
      p.legL = -0.3 * release;
      break;
    }
    case 'handPaper':
      p.armR = [-1.4 * inn, -0.08];
      p.armL = [-1.25 * inn, 0.12];
      p.lean = 0.12 * inn;
      p.yaw = 0.22 * inn;
      break;
    case 'armsCrossed':
      p.armL = [-1.02 * inn, 0.92 * inn];
      p.armR = [-1.18 * inn, -0.92 * inn];
      p.headX = -0.08;
      p.headZ = sin(t * 2) * 0.05;
      break;
    case 'facepalm':
      p.armR = [-2.5 * inn, -0.55 * inn];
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
      p.mouthOpen = true;
      break;
    }
    case 'sit':
    case 'standUp': {
      const k = action === 'sit' ? ease(t / 0.4) : 1 - ease((t - 0.25) / 0.5);
      p.y = -0.52 * k + (action === 'standUp' ? sin(clamp01((t - 0.75) / 0.35) * PI) * 0.12 : 0);
      p.legL = p.legR = -1.5 * k;
      p.armL = [-0.55 * k, -0.08];
      p.armR = [-0.55 * k, 0.08];
      p.lean = action === 'standUp' ? sin(clamp01((t - 0.2) / 0.6) * PI) * 0.3 : 0.03 * k;
      break;
    }
  }
  return p;
}
