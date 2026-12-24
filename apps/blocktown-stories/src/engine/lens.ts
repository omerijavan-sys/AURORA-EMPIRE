import * as THREE from 'three';
import type { Cut } from './cinema';
import { clamp01, ease } from './kit';

/**
 * Where the camera stands for every shot type, and what it looks at.
 * The street runs along x; shops are at -z and the road is at +z.
 */
export const FOV = 62;
export interface View { pos: THREE.Vector3; look: THREE.Vector3; roll: number; fov: number }
/** The lens may not be further from the middle of a room than this. */
const WALL = 6.8;
/** Outdoors there are trees, stalls and houses across the street. */
const ACROSS = 9.6;

/** Someone the camera can look at. */
export interface Subject { x: number; z: number; facing: number; height: number; radius: number; counts: boolean; creature: boolean; /** Flat on their back. */ down: boolean }
export interface Setting {
  hero: Subject;
  partner: Subject | null;
  focus: Subject;
  /** Which way the hero travels along the street. */
  dir: number;
  gait: 'stand' | 'walk' | 'run' | 'ride';
  outdoor: boolean;
  /** Where the crowd for this shot is gathered. */
  crowd: { x: number; z: number };
  /** Dialogue: what must be in the picture. z is the side nearest the lens. */
  box?: Box;
  /** Two people in a car. */
  car?: boolean;
}
export interface Box { x0: number; x1: number; y0: number; y1: number; z: number }

/** Camera distance that shows h units of height. */
export const reach = (h: number, fov = FOV) => h / (2 * Math.tan((fov * Math.PI) / 360));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function frame(cut: Cut, s: Setting, local: number): View {
  const length = Math.max(0.1, cut.end - cut.start);
  const u = clamp01(local / length);
  const { hero, partner, focus, dir, crowd } = s;
  const hx = hero.x, f = hero.facing;
  const px = partner?.x ?? hx;
  const side = Math.sign(px - hx) || f;
  const flip = cut.variant % 2 ? -1 : 1;
  /** How far a framed shot has moved in: forwards, backwards or not at all. */
  const push = cut.move === 'pull' ? 1 - u : cut.move === 'static' ? 0.5 : u;
  const big = focus.height > 5;
  const small = focus.height < 2.6;
  const faceY = big || focus.creature ? focus.height * (big ? 0.6 : 0.62) : small ? focus.height * 0.6 : small ? focus.height * 0.65 : 2.95;

  if (s.box) {
    // Everything in the box fits, with spare room below, where the captions are.
    const { x0, x1, y0, y1, z } = s.box;
    const tall = y1 - y0, slow = cut.type === 'finale' ? 0 : 1;
    // A car is long: from in front it fits, and the faces look our way.
    const turn = s.car && s.outdoor ? 0.75 : 0;
    const h = Math.max(tall, ((x1 - x0) * Math.cos(turn) + (turn ? 1.2 : 0)) / 0.5625) * mix(1.05, 1.05 - 0.05 * slow, u);
    // A wide picture of small people: their feet stay above the captions, and the sky gets the rest, not the road.
    const y = y0 - Math.min((h - tall) * 0.7, h * 0.27) + h / 2;
    let d = reach(h), fov = FOV;
    const limit = s.outdoor ? ACROSS : WALL;
    if (z + d > limit) { d = limit - z; fov = Math.min(100, (Math.atan(h / 2 / d) * 360) / Math.PI); }
    // No room to step back any further: then the hero is the one who is whole.
    const half = d * Math.tan((fov * Math.PI) / 360) * 0.5625, mid = (x0 + x1) / 2;
    const x = cut.type !== 'finale' || (x1 - x0) / 2 <= half ? mid : focus.x > mid ? x0 + half : x1 - half;
    if (turn) return { pos: v(x + dir * Math.sin(turn) * d, y + 1.4, z + Math.cos(turn) * d), look: v(x, y, z), roll: 0, fov };
    return { pos: v(x + flip * 0.35 * (0.5 - u) * slow, y + 0.12, z + d), look: v(x, y, z), roll: 0, fov };
  }

  if (focus.down && ['closeup', 'pushIn', 'lowAngle', 'orbit', 'whipPan', 'dutchTilt'].includes(cut.type)) {
    // Down to the ground, where the face is now.
    const head = focus.x - focus.facing * 1.45;
    return { pos: v(head + focus.facing * mix(0.9, 0.5, u), 2.5 - u * 0.25, 2.9 - u * 0.3), look: v(head + focus.facing * 0.1, 1.05, -0.2), roll: 0.06 * flip, fov: FOV };
  }

  switch (cut.type) {
    case 'aerial': {
      // Down out of the sky, over the roofs, to where the story is.
      const k = ease(u);
      return { pos: v(hx - dir * flip * mix(23, 9, k), mix(37, 18.5, k), mix(43, 25.5, k)), look: v(hx + dir * flip * mix(7, 0, k), mix(0, 1.2, k), mix(-9, -2, k)), roll: flip * mix(0.1, 0, k), fov: FOV };
    }
    case 'cityWide':
      if (!s.outdoor) return { pos: v(hx - flip * (6.4 - u * 0.8), 5.9 - u * 0.4, 6.7), look: v(hx + flip * 1.5, 1.7, -3), roll: 0, fov: 70 };
      return { pos: v(hx - dir * flip * (16 - u * 2), 8.6 - u * 0.6, 15.6 - u * 0.8), look: v(hx + dir * flip * 2.5, 1.6, -1.2), roll: 0, fov: 66 };
    case 'crowdPan': {
      // Along the faces in the crowd, arriving at the hero.
      const k = mix(u, ease(u), 0.6);
      const from = s.outdoor ? 10.5 : 6;
      const at = hx + dir * mix(from, 3.6, k);
      const end = ease((u - 0.7) / 0.3);
      return { pos: v(at, 3.05, s.outdoor ? 2.7 : 2.4), look: v(mix(at - dir * 0.7, hx + dir * 0.3, end), mix(2.75, 2.85, end), mix(-2.4, 0, end)), roll: 0, fov: FOV };
    }
    case 'frontTracking':
      // Backing away in front of the hero while people make room.
      return { pos: v(hx + dir * (5.5 - u * 0.9), 2.15, hero.z + 0.75 * flip), look: v(hx, 2.5, hero.z - 0.05), roll: 0, fov: FOV };
    case 'overShoulder': {
      const other = partner ?? focus;
      if (other.height > 5 && focus !== hero) return { pos: v(hx - side * (4.8 - push * 0.8), 1.7, 4.8 - push * 0.4), look: v(mix(hx, px, 0.62), other.height * 0.52, -0.3), roll: 0, fov: FOV };
      // The one we look at, past the other one's shoulder.
      const onHero = focus === hero;
      const near = onHero ? px : hx, far = onHero ? hx : px, away = onHero ? -side : side;
      const tall = onHero ? Math.max(3.35, Math.min(5.4, other.height * 0.9)) : 3.35;
      return { pos: v(near - away * (1.5 + (other.height > 5 && onHero ? 1.2 : 0) - push * 0.35), tall, 3.5 - push * 0.35), look: v(far - away * 0.35, Math.min(2.5, (onHero ? hero : other).height * 0.7), 0), roll: 0, fov: FOV };
    }
    case 'twoShot': {
      const gap = Math.abs(px - hx);
      const h = Math.max(5.3, (gap + 1.5) / 0.5625) - push * 0.35;
      return { pos: v((hx + px) / 2 + flip * 0.5 * (0.5 - u), 2.7, reach(h)), look: v((hx + px) / 2, hero.counts || partner?.counts ? 3.1 : 2.6, 0), roll: 0, fov: FOV };
    }
    case 'statInsert': {
      // Snap in to the number while it counts, then ease back out to the face.
      const k = ease(local / 0.2) * (1 - 0.45 * ease((local - (length - 0.35)) / 0.35));
      const top = focus.height + 0.85;
      const h = mix(4.8, 2.8, k);
      return { pos: v(focus.x + focus.facing * 0.5 * (1 - k), mix(3, top, k), focus.z + reach(h)), look: v(focus.x, mix(Math.min(3.1, top), top - 0.32, k), focus.z), roll: 0, fov: FOV };
    }
    case 'closeup':
    case 'pushIn': {
      const tight = big ? focus.height * 0.72 : focus.creature ? Math.max(2.8, focus.height * 1.25) : small ? 2.8 : focus.counts ? 3.5 : 2.45;
      const y = faceY + (focus.counts && !big && !small ? 0.2 : 0);
      if (cut.type === 'closeup') {
        const h = tight * mix(1.16, 1, 0.6 * ease(local / 0.35) + 0.4 * push);
        return { pos: v(focus.x + focus.facing * (1.0 - u * 0.3) * (big ? 2 : 1), y - 0.15, focus.z + reach(h)), look: v(focus.x + focus.facing * 0.1, y, focus.z), roll: 0, fov: FOV };
      }
      // Dolly zoom: the face holds still while the street behind it stretches away.
      const k = ease(u);
      const h = tight * mix(1.5, 1.05, k), fov = mix(34, 78, k);
      return { pos: v(focus.x + focus.facing * mix(1.4, 0.7, k), y - 0.15, focus.z + reach(h, fov)), look: v(focus.x + focus.facing * 0.1, y, focus.z), roll: 0, fov };
    }
    case 'lowAngle':
      if (big) return { pos: v(focus.x + focus.facing * (4.6 - u * 0.6), 0.4, 3.7), look: v(focus.x, focus.height * 0.6, 0), roll: 0.05 * flip, fov: 70 };
      return { pos: v(focus.x + focus.facing * (2.3 - u * 0.6), 0.4, 3.3 - u * 0.4), look: v(focus.x, focus.counts ? 2.9 : 2.5, 0), roll: 0.05 * flip, fov: FOV };
    case 'highAngle':
      return { pos: v(hx + f * (1.8 - u * 1.2), s.outdoor ? 7.6 + u * 0.9 : 6.7, 3.9), look: v(hx + f * 0.2, 1.5, 0), roll: 0.09 * flip, fov: FOV };
    case 'reaction':
      if (cut.focus !== 'crowd') return { pos: v(focus.x + focus.facing * 0.9, faceY - 0.1, focus.z + reach(big ? focus.height : small ? 3 : 3.6) - push * 0.3), look: v(focus.x, faceY, focus.z), roll: 0, fov: FOV };
      return { pos: v(crowd.x + flip * 0.9, 2.75, crowd.z + 3.9 - push * 0.35), look: v(crowd.x, 2.55, crowd.z - 0.4), roll: 0.03 * flip, fov: FOV };
    case 'craneReveal': {
      const k = ease((local - 0.25) / Math.max(0.8, length - 0.7));
      if (partner && partner.height > 3.8 && cut.focus !== 'city') {
        // Off the hero's shoulder, up and back as the thing towers over them.
        const h = partner.height;
        return { pos: v(hx - side * mix(1.9, 5.4, k), mix(2.9, h > 5 ? 1.1 : 2.4, k), mix(2.9, 5.6, k)), look: v(mix(hx, px, mix(0.2, 0.58, k)), mix(2.8, h * 0.53, k), -0.2), roll: 0, fov: FOV };
      }
      const end = s.outdoor ? v(hx + f * 6, 8.8, 13.5) : v(hx + f * 4.5, 6.3, 6.7);
      return { pos: v(hx + f * 0.9, 1.05, 2.5).lerp(end, k), look: v(hx, mix(0.95, 2.6, k), mix(0, -2, k)), roll: 0, fov: FOV };
    }
    case 'whipPan':
      return { pos: v(focus.x + focus.facing * 1.6, small ? 1.9 : 2.8, focus.z + reach(big ? focus.height * 1.2 : 4.5) - u * 0.35), look: v(focus.x, big ? focus.height * 0.55 : faceY - 0.35, focus.z), roll: 0, fov: FOV };
    case 'pov': {
      const other = partner ?? focus;
      const bob = Math.sin(local * 5) * 0.05;
      // Something huge is seen from a few steps back, or it would only be a mouth.
      if (other.height > 5) return { pos: v(hx - side * (2.6 - u * 0.5), 2.7 + bob, 0.5), look: v(px, other.height * 0.56, other.z), roll: Math.sin(local * 2.5) * 0.03, fov: 72 };
      return { pos: v(hx + side * 0.4 + side * u * 0.25, 3.0 + bob, 0.05), look: v(px, other.height > 5 ? other.height * 0.55 : other.counts ? other.height * 0.85 : other.height * 0.74, other.z), roll: Math.sin(local * 2.5) * 0.02, fov: 66 };
    }
    case 'dutchTilt': {
      const both = partner && Math.abs(px - hx) < 4.6 ? 0.4 : 0;
      const tall = partner && both && partner.height > 5 ? partner.height : 4.6;
      return { pos: v(hx + f * (tall > 5 ? -2.6 : 1.9) * (1 - u * 0.25), 1.4, reach(tall > 5 ? tall * 1.25 : 5.4) - u * 0.4), look: v(mix(hx, px, both), tall > 5 ? tall * 0.48 : 2.5, 0), roll: 0.27 * flip, fov: FOV };
    }
    case 'orbit': {
      const a = mix(-0.95, 0.95, u) * flip;
      return { pos: v(hx + Math.sin(a) * 4.6, 1.5 + u * 0.7, Math.cos(a) * 4.6), look: v(hx, hero.counts ? 2.95 : 2.5, 0), roll: 0, fov: FOV };
    }
    default: {
      // Side tracking: ahead of the hero and to one side, so the street runs away behind them.
      const h = (s.gait === 'run' || s.gait === 'ride' ? 6.5 : 6.1) - 0.4 * u;
      const turn = 0.6 - 0.3 * u;
      const cx = hx + dir * 0.35;
      return { pos: v(cx + dir * Math.sin(turn) * reach(h), 2.3 + (cut.variant % 3) * 0.4, hero.z + Math.cos(turn) * reach(h)), look: v(cx, 2.4, hero.z), roll: 0, fov: FOV };
    }
  }
}
