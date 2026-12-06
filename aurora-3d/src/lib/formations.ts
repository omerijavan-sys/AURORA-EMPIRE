import { mulberry32 } from './math';

export type FormationId =
  | 'galaxy'
  | 'ribbons'
  | 'terrain'
  | 'shell'
  | 'helix'
  | 'torus'
  | 'knot';

/** Four stable random numbers per particle: r1, r2, r3 shape the form, r4 is the shader seed. */
export function makeSeeds(count: number): Float32Array {
  const rand = mulberry32(0xa0a0a0);
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = rand();
  return seeds;
}

type Writer = (i: number, x: number, y: number, z: number) => void;

/**
 * Builds a point-cloud formation of `count` particles. All formations live roughly inside a
 * radius of ~5 world units so the camera framing works for each of them.
 */
export function buildFormation(id: FormationId, seeds: Float32Array, count: number): Float32Array {
  const out = new Float32Array(count * 3);
  const put: Writer = (i, x, y, z) => {
    out[i * 3] = x;
    out[i * 3 + 1] = y;
    out[i * 3 + 2] = z;
  };

  for (let i = 0; i < count; i++) {
    const r1 = seeds[i * 4];
    const r2 = seeds[i * 4 + 1];
    const r3 = seeds[i * 4 + 2];

    switch (id) {
      case 'galaxy': {
        if (r3 < 0.14) {
          // dense glowing bulge
          const rad = Math.pow(r1, 1.6) * 1.6;
          const th = r2 * Math.PI * 2;
          const ph = Math.acos(1 - 2 * seeds[i * 4 + 3]);
          put(i, rad * Math.sin(ph) * Math.cos(th), rad * Math.cos(ph) * 0.6, rad * Math.sin(ph) * Math.sin(th));
        } else {
          const arm = Math.floor(r2 * 3);
          const rad = Math.pow(r1, 0.7) * 6.2 + 0.4;
          const spread = (r3 - 0.5) * (0.9 + rad * 0.12);
          const a = (arm * Math.PI * 2) / 3 + rad * 0.85 + spread * 0.55;
          put(i, Math.cos(a) * rad, (seeds[i * 4 + 3] - 0.5) * 0.7 * (1 - rad / 8), Math.sin(a) * rad);
        }
        break;
      }
      case 'ribbons': {
        // flowing paper-plane trails: five lissajous ribbons
        const k = Math.floor(r2 * 5);
        const t = r1 * Math.PI * 2;
        const w = (r3 - 0.5) * 0.5;
        put(
          i,
          4.7 * Math.sin(t * 2 + k * 1.3) + w,
          2.3 * Math.sin(t * 3 + k * 0.9) + (seeds[i * 4 + 3] - 0.5) * 0.35,
          4.7 * Math.cos(t + k * 0.8) + w,
        );
        break;
      }
      case 'terrain': {
        const x = (r1 - 0.5) * 12;
        const z = (r2 - 0.5) * 12;
        const y =
          Math.sin(x * 0.75) * Math.cos(z * 0.65) * 0.95 +
          Math.sin(x * 0.28 + z * 0.5) * 0.7 -
          1.3 +
          (r3 - 0.5) * 0.12;
        put(i, x, y, z);
        break;
      }
      case 'shell': {
        const th = Math.acos(1 - 2 * r1);
        const ph = r2 * Math.PI * 2;
        const rad = 3.2 + (r3 - 0.5) * 0.5;
        put(i, rad * Math.sin(th) * Math.cos(ph), rad * Math.cos(th), rad * Math.sin(th) * Math.sin(ph));
        break;
      }
      case 'helix': {
        const t = (r1 - 0.5) * 14;
        if (r3 < 0.12) {
          // rungs between the two strands
          const ang = t * 1.25;
          const m = r2 * 2 - 1;
          put(i, Math.cos(ang) * 2.1 * m, t * 0.52, Math.sin(ang) * 2.1 * m);
        } else {
          const strand = r2 < 0.5 ? 0 : Math.PI;
          const j = (seeds[i * 4 + 3] - 0.5) * 0.35;
          put(i, Math.cos(t * 1.25 + strand) * 2.1 + j, t * 0.52 + j, Math.sin(t * 1.25 + strand) * 2.1 + j);
        }
        break;
      }
      case 'torus': {
        const u = r1 * Math.PI * 2;
        const v = r2 * Math.PI * 2;
        const R = 3.2;
        const r = 1.15 + (r3 - 0.5) * 0.25;
        const x = (R + r * Math.cos(v)) * Math.cos(u);
        const z = (R + r * Math.cos(v)) * Math.sin(u);
        const y = r * Math.sin(v);
        // tilt the ring so it reads as a sculpture rather than a flat donut
        const tilt = 0.5;
        put(i, x, y * Math.cos(tilt) - z * Math.sin(tilt) * 0.35, z * Math.cos(tilt) + y * Math.sin(tilt));
        break;
      }
      case 'knot': {
        const t = r1 * Math.PI * 2;
        const cx = (2 + Math.cos(3 * t)) * Math.cos(2 * t);
        const cy = (2 + Math.cos(3 * t)) * Math.sin(2 * t);
        const cz = Math.sin(3 * t);
        const s = 1.45;
        const ang = r2 * Math.PI * 2;
        const tube = 0.18 + r3 * 0.34;
        put(i, cx * s + Math.cos(ang) * tube, cz * s + Math.sin(ang) * tube, cy * s + Math.cos(ang * 2) * tube);
        break;
      }
    }
  }
  return out;
}
