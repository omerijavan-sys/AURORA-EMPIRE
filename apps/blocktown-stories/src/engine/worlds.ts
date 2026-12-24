import * as THREE from 'three';
import type { Location } from '../../shared/types';
import { extra, type Extra, type Pose } from './crowd';
import { market, park, richArea } from './districts';
import { bakery, home, townHall } from './sets';
import { Builder, canvasTexture, card, cone, cube, cyl, ico, mat, plane, rand, sphere, starPath, torus } from './kit';

/** Pieces of street that repeat forever as the camera moves along it. */
interface Strip { pieces: THREE.Group[]; width: number }

export interface World {
  group: THREE.Group;
  outdoor: boolean;
  strips: Strip[];
  /** The rest of the town, only drawn for shots from high up. */
  roofs: Strip | null;
  /** Everyone in the background. */
  people: Extra[];
  /** Left and right walls of a room. */
  ends: [THREE.Group, THREE.Group] | null;
}

/** Moves every strip so it surrounds x. The street has no end. */
export function follow(world: World, x: number) {
  for (const { pieces, width } of world.roofs ? [...world.strips, world.roofs] : world.strips) {
    pieces.forEach((p, i) => { p.position.x = (i + pieces.length * Math.round((x / width - i) / pieces.length)) * width; });
  }
}

type Draw = (b: Builder, i: number, extras: THREE.Group, people: Extra[]) => void;

/** Builds n pieces. A turned strip faces the camera side's other way, z away. */
export function strip(n: number, width: number, people: Extra[], draw: Draw, turned?: number): Strip {
  const pieces = Array.from({ length: n }, (_, i) => {
    const b = new Builder();
    const extras = new THREE.Group();
    const own: Extra[] = [];
    draw(b, i, extras, own);
    const piece = new THREE.Group().add(b.build(), extras, ...own.map((e) => e.root));
    people.push(...own);
    if (turned !== undefined) { piece.rotation.y = Math.PI; piece.position.z = turned; }
    return piece;
  });
  return { pieces, width };
}

export const BRIGHTS = ['#f0453f', '#ffc61a', '#2fb457', '#2f8cff', '#ef6fb5', '#ff8f2a'];

/* ---------- surfaces ---------- */

const surfaces = new Map<string, THREE.Mesh>();
/** A flat textured sheet lying on the ground (or, with up = false, hanging as a ceiling). */
export function sheet(key: string, w: number, d: number, x: number, y: number, z: number, px: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, up = true): THREE.Mesh {
  let made = surfaces.get(key);
  if (!made) {
    const map = canvasTexture(px, Math.round((px * d) / w), draw);
    map.anisotropy = 8;
    made = new THREE.Mesh(plane(w, d), new THREE.MeshStandardMaterial({ map, roughness: 0.85, ...(up ? {} : { emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.35 }) }));
    made.receiveShadow = true;
    surfaces.set(key, made);
  }
  const m = made.clone();
  m.rotation.x = up ? -Math.PI / 2 : Math.PI / 2;
  m.position.set(x, y, z);
  return m;
}
const upright = (m: THREE.Mesh) => { m.rotation.x = 0; return m; };

/** Rows of cut stone in uneven widths. Joins up with itself left to right. */
export function paving(rows: number, across: number, colors: string[], grout: string, seed: number) {
  return (g: CanvasRenderingContext2D, w: number, h: number) => {
    g.fillStyle = grout;
    g.fillRect(0, 0, w, h);
    const rh = h / rows;
    for (let r = 0; r < rows; r++) {
      const cuts = Array.from({ length: across }, (_, i) => (i + (r % 2) * 0.5 + (rand(seed + r * 13 + i) - 0.5) * 0.42) * (w / across));
      cuts.forEach((x0, i) => {
        const x1 = i + 1 < across ? cuts[i + 1] : cuts[0] + w;
        g.fillStyle = colors[Math.floor(rand(seed + r * 7 + i * 3) * colors.length)];
        const j = rh * (0.035 + rand(r * 3 + i) * 0.035);
        for (const shift of [-w, 0, w]) {
          g.beginPath();
          g.roundRect(x0 + shift + j, r * rh + j, x1 - x0 - j * 2, rh - j * 2, rh * 0.06);
          g.fill();
        }
      });
    }
  };
}
const STONE = ['#e9e2d0', '#ddd5c3', '#f0eadb', '#d5cdba', '#e4dccb'];
const stones = (w: number, d: number, z: number) => sheet(`stone${w}${d}`, w, d, 0, 0, z, 1024, paving(Math.round(d / 1.05), Math.round(w / 1.6), STONE, '#9d9484', 3));
export const lawn = (w: number, d: number, z: number) => sheet(`lawn${w}${d}`, w, d, 0, -0.02, z, 256, (g, a, b) => {
  g.fillStyle = '#4fc238';
  g.fillRect(0, 0, a, b);
  for (let i = 0; i < 260; i++) { g.fillStyle = i % 2 ? 'rgba(120,225,80,0.35)' : 'rgba(40,150,45,0.22)'; g.fillRect(rand(i) * a, rand(i + 500) * b, 3, 7); }
});
export const road = (w: number, d: number, z: number) => sheet(`road${w}${d}`, w, d, 0, -0.14, z, 256, (g, a, b) => {
  g.fillStyle = '#4a5570';
  g.fillRect(0, 0, a, b);
  g.fillStyle = '#f4f4f0';
  g.fillRect(0, b * 0.05, a, b * 0.018);
  g.fillRect(0, b * 0.93, a, b * 0.018);
  g.fillRect(a * 0.2, b * 0.49, a * 0.45, b * 0.022);
});
const bricks = (w: number, h: number, x: number, y: number, z: number) => upright(sheet(`brick${w}${h}`, w, h, x, y, z, 1024, paving(Math.round(h / 0.3), Math.round(w / 0.75), ['#c4593a', '#b94e32', '#cf6644', '#b5482d', '#c95f3d'], '#e0b9a0', 5)));

export function curb(b: Builder, W: number, z: number) {
  const n = Math.round(W / 0.62);
  for (let k = 0; k < n; k++) for (const dz of [0, 0.36]) b.box(W / n - 0.05, 0.3, 0.31, (k + (dz ? 1 : 0)) % 2 ? '#d5492b' : '#c63f24', -W / 2 + (k + 0.5) * (W / n), -0.12, z + dz, 0.04, undefined, false);
}

/* ---------- pieces ---------- */

export const GLASS = mat('#b9dbe6', { rough: 0.12, metal: 0.1 });
const SHOP = mat('#7fa3ad', { rough: 0.08, metal: 0.25 });

/** White sash window with panes, sill and optional shutters. */
export function sash(b: Builder, x: number, y: number, z: number, w: number, h: number, shutters?: string, across = 2) {
  b.box(w, h, 0.05, GLASS, x, y, z + 0.03, 0.01, undefined, false);
  for (const s of [-1, 1]) b.box(0.14, h + 0.26, 0.16, '#ffffff', x + s * (w / 2 + 0.05), y, z + 0.06, 0.03);
  b.box(w + 0.36, 0.17, 0.2, '#ffffff', x, y + h / 2 + 0.07, z + 0.07, 0.03);
  b.box(w + 0.5, 0.17, 0.32, '#ffffff', x, y - h / 2 - 0.08, z + 0.11, 0.03);
  b.box(w, 0.09, 0.1, '#ffffff', x, y, z + 0.08, 0.02);
  for (let i = 1; i < across; i++) b.box(0.07, h, 0.09, '#ffffff', x - w / 2 + (w * i) / across, y, z + 0.07, 0.02);
  if (shutters) for (const s of [-1, 1]) {
    b.box(0.46, h + 0.2, 0.1, shutters, x + s * (w / 2 + 0.37), y, z + 0.05, 0.03);
    for (let k = 0; k < 6; k++) b.box(0.34, 0.05, 0.05, shutters, x + s * (w / 2 + 0.37), y - h / 2 + 0.2 + (k * (h - 0.4)) / 5, z + 0.12, 0.01, undefined, false);
  }
}

/** Deep striped awning ending in round scallops. */
export function awning(b: Builder, x: number, y: number, z: number, width: number, a: string) {
  const n = 9, w = width / n, tilt = 0.5, deep = 1.75;
  for (let i = 0; i < n; i++) {
    const sx = x - width / 2 + w * (i + 0.5);
    const color = i % 2 ? '#fbf7ee' : a;
    b.box(w + 0.004, 0.07, deep, color, sx, y - Math.sin(tilt) * deep * 0.5, z + Math.cos(tilt) * deep * 0.5, 0.01, [tilt, 0, 0]);
    const ey = y - Math.sin(tilt) * deep, ez = z + Math.cos(tilt) * deep;
    b.box(w + 0.004, 0.3, 0.07, color, sx, ey - 0.13, ez, 0.01);
    b.add(cyl(w / 2, w / 2, 0.07, 20), color, sx, ey - 0.28, ez, [Math.PI / 2, 0, 0]);
  }
}

export function topiary(b: Builder, x: number, z: number, s = 1) {
  b.add(cyl(0.4 * s, 0.28 * s, 0.62 * s, 18), '#d2603a', x, 0.31 * s, z);
  b.add(cyl(0.45 * s, 0.45 * s, 0.14 * s, 18), '#e0744c', x, 0.62 * s, z);
  b.add(cyl(0.05 * s, 0.05 * s, 0.6 * s), '#7a4e2c', x, 0.95 * s, z);
  b.add(ico(0.5 * s, 3), '#2f9e3f', x, 1.55 * s, z);
}

export function tree(b: Builder, x: number, z: number, leaf: string, leaf2: string, s = 1) {
  b.add(cyl(0.16 * s, 0.26 * s, 2.4 * s), '#7a4e2c', x, 1.2 * s, z);
  const blobs: Array<[number, number, number, number]> = [[0, 3.1, 0, 1.05], [-0.8, 2.75, 0.2, 0.72], [0.8, 2.85, 0.1, 0.78], [0.2, 3.85, 0, 0.72], [-0.45, 3.6, -0.2, 0.7], [0.35, 2.6, 0.55, 0.6], [-0.3, 2.9, 0.65, 0.6]];
  blobs.forEach(([dx, dy, dz, r], i) => b.add(ico(r * s, 1), i % 2 ? leaf2 : leaf, x + dx * s, dy * s, z + dz * s));
}

export function bunting(b: Builder, y: number, z: number, W: number, sag = 0.5, z2 = z) {
  const n = 14;
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    const x = -W / 2 + u * W, yy = y - Math.sin(u * Math.PI) * sag, zz = z + (z2 - z) * u;
    b.box(W / n + 0.03, 0.025, 0.025, '~#3b3b44', x, yy + 0.02, zz, 0.005, [0, 0, Math.cos(u * Math.PI) * -sag * (Math.PI / W)], false);
    b.add(cone(0.17, 0.4, 3), `~${BRIGHTS[i % BRIGHTS.length]}`, x, yy - 0.19, zz, [Math.PI, 0, 0], [1, 1, 0.12], false);
  }
}

/** Little bulbs strung across the street from the roofs. */
function bulbs(b: Builder, x: number, y0: number, z0: number, y1: number, z1: number) {
  const n = 16;
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    const y = y0 + (y1 - y0) * u - Math.sin(u * Math.PI) * 1.1, z = z0 + (z1 - z0) * u;
    b.box(0.025, 0.025, Math.abs(z1 - z0) / n + 0.1, '#33343c', x, y + 0.1, z, 0.005, [Math.cos(u * Math.PI) * 0.18, 0, 0], false);
    b.add(sphere(0.11, 10), mat(['#fff0a0', '#ffd9ef', '#fff6cf'][i % 3], { emissive: 0.8 }), x, y, z, undefined, undefined, false);
  }
}

function balloonsAt(b: Builder, x: number, y: number, z: number, n: number) {
  for (let k = 0; k < 6; k++) {
    const a = k * 1.05;
    b.add(sphere(0.3, 18), mat(BRIGHTS[(k + n) % BRIGHTS.length], { rough: 0.25 }), x + Math.cos(a) * 0.38, y + Math.sin(a) * 0.42, z + (k % 2) * 0.2, undefined, [1, 1.18, 1]);
  }
  b.add(cyl(0.012, 0.012, y - 0.6, 4), '#ffffff', x, (y - 0.6) / 2, z, undefined, undefined, false);
}

/** Rolling hills and drifting hot-air balloons, far off. */
export function distance(): Strip {
  return strip(3, 60, [], (b, piece) => {
    for (const side of [-1, 1]) for (let i = 0; i < 5; i++) b.add(ico(11, 3), i % 2 ? '#79c98a' : '#8fd3a6', -24 + i * 12, -5 + rand(i + piece * 5) * 3, side * 62, undefined, [1.4, 1, 0.5], false);
    for (let i = 0; i < 2; i++) {
      const x = -16 + i * 29, y = 24 + rand(i + piece * 3) * 11, c = BRIGHTS[(piece * 2 + i) % BRIGHTS.length];
      for (let k = 0; k < 8; k++) b.add(new THREE.SphereGeometry(2.4, 4, 14, (k * Math.PI) / 4, Math.PI / 4), k % 2 ? '#ffd23a' : c, x, y, -46, undefined, [1, 1.15, 1], false);
      b.box(0.9, 0.7, 0.9, '#a8703c', x, y - 4, -46, 0.1, undefined, false);
    }
  });
}

/* ---------- town ---------- */

const WALLS = ['#a9d8f5', '#f7bd92', '#a4e6b4', '#f6b6cf', '#f5e08e', '#c9b8f2'];
export const AWNINGS = ['#f2b60e', '#1f9d4c', '#e63c4c', '#2f7be8', '#ef6fb5'];

const SIGNS: Array<[string, string]> = [['BAKERY', '#c9622e'], ['TOY SHOP', '#2f7be8'], ['BOOKS', '#2f6b3a'], ['CAFÉ', '#7a4a2a'], ['SWEETS', '#e0498f'], ['PIZZA', '#d5322b'], ['FLOWERS', '#7a3fb8']];

/** Two people having a chat. */
export function chatting(own: Extra[], n: number, x: number, z: number) {
  own.push(extra(n * 2 + 600, n % 2 ? 'wave' : 'arms', x - 0.95, z, 1.25), extra(n * 2 + 601, n % 2 ? 'think' : 'wave', x + 0.95, z, -1.25));
}

/** Row upon row of rooftops and gardens, seen when the camera is up high. */
export function roofs(ground: string, green = false): Strip {
  const W = 40;
  return strip(5, W, [], (b, i) => {
    b.add(cube(W, 0.1, 150), ground, 0, -0.3, 2, undefined, undefined, false);
    [-17, -28, -40, -53, 29, 41, 54].forEach((z, r) => {
      if (r === 1 || r === 3 || r === 5) b.add(cube(W, 0.06, 4), '#4a5570', 0, -0.2, z + 6, undefined, undefined, false);
      for (let k = 0; k < 5; k++) {
        const n = i * 41 + r * 7 + k, x = -W / 2 + (k + 0.5) * (W / 5);
        if (green ? n % 2 : n % 6 === 5) { b.add(ico(2.2, 1), n % 4 === 1 ? '#f7a9cb' : '#3fae48', x - 1.6, 2.4, z, undefined, undefined, false); b.add(ico(1.8, 1), '#58c862', x + 1.8, 2, z + 1, undefined, undefined, false); continue; }
        const h = (green ? 4 : 5) + rand(n) * (green ? 2.5 : 6), w = 5.6 + rand(n + 1) * 1.6, d = 6;
        b.add(cube(w, h, d), WALLS[n % WALLS.length], x, h / 2, z, undefined, undefined, false);
        if (n % 3) b.add(cone(5.1, 2.6, 4), ['#c9532a', '#3b5b8f', '#8a2436', '#2f7a6b'][n % 4], x, h + 1.3, z, [0, Math.PI / 4, 0], [w / 7, 1, d / 7], false);
        else { b.add(cube(w + 0.4, 0.5, d + 0.4), '#ffffff', x, h + 0.1, z, undefined, undefined, false); b.add(cube(1.4, 1, 1.4), '#c5ccd6', x - 1, h + 0.7, z, undefined, undefined, false); b.add(cyl(0.7, 0.7, 1.3, 12), '#b98149', x + 1.4, h + 0.9, z - 1, undefined, undefined, false); }
        for (let q = 0; q < 6; q++) b.add(cube(0.9, 1.2, 0.1), '#dff1f8', x - w / 2 + 1.1 + (q % 3) * (w / 3 - 0.1), 1.8 + Math.floor(q / 3) * 2.4, z + (z > 0 ? -1 : 1) * (d / 2 + 0.05), undefined, undefined, false);
      }
    });
  });
}

/** A two-storey shop with its front at z. */
export function shop(b: Builder, extras: THREE.Group, i: number, W: number, z: number) {
  const wall = WALLS[i % WALLS.length];
  const h = 8.7 + (i % 3) * 0.35;
  b.box(W, h, 4, wall, 0, h / 2, z - 2, 0.02);
  b.box(W, 0.5, 0.12, '#cfc6b6', 0, 0.25, z + 0.04, 0.02);
  b.box(W - 0.6, 0.16, 3.2, '#c9c2b4', 0, h + 0.12, z - 2.3, 0.03, undefined, false);
  b.box(1.5, 0.9, 1.3, '#aab2bf', -1.8, h + 0.6, z - 2.6, 0.08);
  // Cornice with a row of little blocks under it
  b.box(W, 0.3, 0.75, '#ffffff', 0, h + 0.1, z + 0.12, 0.05);
  b.box(W, 0.16, 0.45, '#ffffff', 0, h - 0.62, z + 0.06, 0.03);
  for (let k = 0; k < 13; k++) b.box(0.24, 0.26, 0.36, '#ffffff', -W / 2 + (k + 0.5) * (W / 13), h - 0.24, z + 0.14, 0.02);
  for (const x of [-W / 3.2, 0, W / 3.2]) sash(b, x, 6.75, z, 1.25, 1.75);
  // Shopfront: dark frame and big panes
  const sx = 0.75, sw = W - 2.6;
  b.box(sw, 3.5, 0.06, SHOP, sx, 2.0, z + 0.04, 0.01, undefined, false);
  b.box(sw + 0.24, 0.2, 0.22, '#1c2029', sx, 3.8, z + 0.1, 0.02);
  b.box(sw + 0.24, 0.34, 0.24, '#1c2029', sx, 0.3, z + 0.1, 0.02);
  for (let k = 0; k <= 3; k++) b.box(0.15, 3.6, 0.2, '#1c2029', sx - sw / 2 + (k * sw) / 3, 2, z + 0.1, 0.02);
  // Goods on show behind the glass
  for (let k = 0; k < 8; k++) b.add(sphere(0.2, 12), BRIGHTS[(k * 2 + i) % BRIGHTS.length], sx - sw / 2 + 0.45 + k * (sw - 0.8) / 7, 0.72, z + 0.13, undefined, undefined, false);
  awning(b, sx, 5.35, z + 0.02, sw + 0.7, AWNINGS[i % AWNINGS.length]);
  const [name, paint] = SIGNS[i % SIGNS.length];
  const sign = card(3.7, 0.62, canvasTexture(592, 100, (g, w, hh) => {
    g.fillStyle = paint; g.beginPath(); g.roundRect(0, 0, w, hh, 26); g.fill();
    g.strokeStyle = '#ffffff'; g.lineWidth = 7; g.beginPath(); g.roundRect(8, 8, w - 16, hh - 16, 20); g.stroke();
    g.fillStyle = '#ffffff'; g.font = '900 64px Nunito, Arial'; g.textAlign = 'center'; g.fillText(name, w / 2, 73, w - 50);
  }));
  sign.position.set(sx, 5.5, z + 0.24);
  extras.add(sign);
  // The way in, for shoppers
  const dx = sx + sw / 3;
  b.box(1.5, 3.2, 0.1, '#3a2a20', dx, 1.7, z + 0.14, 0.03);
  b.box(1.1, 2.2, 0.06, SHOP, dx, 2.0, z + 0.2, 0.02, undefined, false);
  b.add(sphere(0.08, 8), '#ffd02e', dx - 0.6, 1.5, z + 0.24, undefined, undefined, false);
  // Beside it: a wall calendar, a crate of apples or a menu board
  const px = -W / 2 + 0.95;
  if (i % 3 === 0) {
    const c = card(1.15, 1.45, canvasTexture(230, 290, (g, w, hh) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, hh);
      g.fillStyle = '#d8343a'; g.fillRect(0, 0, w, 74);
      g.fillStyle = '#ffffff'; g.font = '900 44px Nunito, Arial'; g.textAlign = 'center'; g.fillText('TODAY', w / 2, 53);
      for (let k = 0; k < 28; k++) { g.fillStyle = k === 16 ? '#ffd21f' : '#dfe3ea'; g.fillRect(18 + (k % 7) * 29, 96 + Math.floor(k / 7) * 44, 21, 32); }
    }));
    c.position.set(px, 2.7, z + 0.05);
    extras.add(c);
  }
  if (i % 3 !== 1) {
    b.box(1, 0.6, 0.75, '#b98149', px, 0.32, z + 0.65, 0.03);
    for (let k = 0; k < 8; k++) b.add(sphere(0.15, 10), i % 2 ? '#e2322f' : '#f29a22', px - 0.34 + (k % 4) * 0.22, 0.68, z + 0.5 + Math.floor(k / 4) * 0.26);
  } else {
    b.box(0.95, 1.35, 0.09, '#1f6b41', px, 0.75, z + 0.8, 0.04, [-0.2, 0, 0]);
    b.box(0.7, 0.06, 0.02, '#ffffff', px, 1.05, z + 0.78, 0.01, [-0.2, 0, 0], false);
    b.box(0.5, 0.06, 0.02, '#ffffff', px, 0.8, z + 0.84, 0.01, [-0.2, 0, 0], false);
  }
  topiary(b, W / 2 - 0.25, z + 0.85, 1.15);
}

function town(): World {
  const W = 8.4;
  const face = -4.9;
  const people: Extra[] = [];
  const poses: Pose[] = ['arms', 'phone', 'stand', 'think', 'phone', 'wave'];
  const near = strip(8, W, people, (b, i, extras, own) => {
    extras.add(stones(W, 8.4, -0.7), road(W, 9.4, 8.9));
    curb(b, W, 3.55);
    if (i % 5 === 4) {
      // A gap with trees and open sky
      extras.add(lawn(W, 10, -9.9));
      b.box(W, 1.3, 0.8, '#2f9e3f', 0, 0.65, -5.4, 0.25);
      tree(b, -2, -7.4, '#37a845', '#4fc058', 1.5);
      tree(b, 2.2, -8.2, '#f7a9cb', '#ffc4dc', 1.45);
      b.box(3, 0.16, 0.8, '#b8763d', 0.4, 0.85, -4.2, 0.04);
      b.box(3, 0.8, 0.12, '#b8763d', 0.4, 1.4, -4.55, 0.04);
      for (const x of [-0.8, 1.6]) b.box(0.16, 0.85, 0.7, '#2b2f3d', x, 0.42, -4.2, 0.03);
    } else shop(b, extras, i, W, face);
    own.push(extra(i * 3 + 1, poses[i % 6], -2.6 + rand(i) * 1.4, -3.1, 0.5 - rand(i + 4)));
    if (i % 2) own.push(extra(i * 3 + 2, poses[(i + 2) % 6], 1.5 + rand(i + 2) * 1.2, -3.25, -0.7 + rand(i + 9)));
    if (i % 2) bulbs(b, 0, 8.8, face, 8.6, 17);
    if (i % 3 === 2) { b.box(2.6, 0.75, 1.1, '#b9ad98', 1.2, 0.36, -3.7, 0.06); for (let k = 0; k < 5; k++) b.add(ico(0.5, 2), k % 2 ? '#2f9e3f' : '#43b34e', 0.3 + k * 0.45, 0.95, -3.7); }
    if (i % 2) chatting(own, i, -1.2, 2.75);
    bunting(b, 7.9, face + 0.9, W, 0.9);
  });
  const far = strip(8, W, people, (b, i, extras, own) => {
    extras.add(stones(W, 5, 2.4));
    curb(b, W, 4.9);
    if (i % 4 === 3) { extras.add(lawn(W, 8, -4)); tree(b, -1.6, -2, '#37a845', '#4fc058', 1.4); tree(b, 2.4, -2.6, '#37a845', '#58c862', 1.5); }
    else shop(b, extras, i + 2, W, 0);
    own.push(extra(i * 5 + 40, poses[(i + 1) % 6], rand(i + 20) * 4 - 2, 2.2, rand(i) - 0.5));
  }, 18.8);
  return { group: new THREE.Group(), outdoor: true, strips: [near, far, distance()], roofs: roofs('#cfc8b8'), people, ends: null };
}

/* ---------- suburb ---------- */

const HOMES: Array<[string, string, string, string]> = [
  ['#7fdcd6', '#1f4fa8', '#7a3fb8', '#8a2436'], ['#b4dd62', '#1d3b72', '#e2433c', '#2f6b3a'], ['#ff9ec4', '#ffffff', '#2f7be8', '#c23a62'], ['#c7a4f0', '#4d2f8f', '#f2b60e', '#5b3aa0'], ['#ffe08a', '#2f7be8', '#2fa856', '#c9622e'],
];

function gable(w: number, h: number, d: number): THREE.BufferGeometry {
  const s = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
  return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
}

function house(b: Builder, i: number, z: number) {
  const [wall, shutter, door, trim] = HOMES[i % HOMES.length];
  const w = 7.2, h = 6.4, d = 6, rise = 2.9;
  const darker = `#${new THREE.Color(wall).multiplyScalar(0.8).getHexString()}`;
  b.box(w, h, d, wall, 0, h / 2, z - d / 2, 0.02);
  b.add(gable(w, rise, d), wall, 0, h, z - d);
  for (let y = 0.4; y < h; y += 0.42) b.box(w, 0.035, 0.03, darker, 0, y, z + 0.01, 0.005, undefined, false);
  // Roof slabs, with white edges at the front
  const slope = Math.atan2(rise, w / 2), long = Math.hypot(rise, w / 2) + 0.7;
  for (const s of [-1, 1]) {
    const x = (s * w) / 4 + s * 0.15, y = h + rise / 2 + 0.1;
    b.box(long, 0.22, d + 1, trim, x, y, z - d / 2 + 0.2, 0.03, [0, 0, -s * slope]);
    b.box(long, 0.34, 0.14, '#ffffff', x, y - 0.03, z + 0.72, 0.03, [0, 0, -s * slope]);
    b.box(0.26, h, 0.12, '#ffffff', s * (w / 2 - 0.1), h / 2, z + 0.04, 0.02);
  }
  b.add(torus(0.5, 0.09), '#ffffff', 0, h + 1.05, z + 0.05);
  b.add(cyl(0.48, 0.48, 0.05, 24), GLASS, 0, h + 1.05, z + 0.02, [Math.PI / 2, 0, 0]);
  for (const x of [-2.1, 2.1]) { sash(b, x, 4.9, z, 1.2, 1.6, shutter); sash(b, x, 2.1, z, 1.2, 1.7, shutter); }
  sash(b, 0, 4.9, z, 0.9, 1.5);
  // Door under a small porch roof
  b.box(1.5, 3.1, 0.16, '#ffffff', 0, 1.6, z + 0.04, 0.03);
  b.box(1.16, 2.85, 0.14, door, 0, 1.5, z + 0.1, 0.03);
  b.add(sphere(0.08, 10), '#ffd02e', 0.4, 1.45, z + 0.22);
  b.box(2.3, 0.2, 1.4, trim, 0, 3.4, z + 0.65, 0.04, [0.15, 0, 0]);
  for (const s of [-1, 1]) b.add(cyl(0.08, 0.08, 3.3), '#ffffff', s * 0.98, 1.65, z + 1.15);
  b.box(2.4, 0.24, 1.4, '#d8cfbf', 0, 0.12, z + 0.65, 0.03);
  b.box(0.8, 2.2, 0.8, '#b5563a', 2.1, h + 2.3, z - 3.4, 0.03);
}

function picket(b: Builder, W: number, z: number, gate: boolean) {
  for (let x = -W / 2 + 0.22; x < W / 2; x += 0.44) {
    if (gate && Math.abs(x) < 0.95) continue;
    b.box(0.24, 1.25, 0.09, '#ffffff', x, 0.64, z, 0.02);
    b.add(cone(0.17, 0.22, 4), '#ffffff', x, 1.37, z, [0, Math.PI / 4, 0], [1, 1, 0.38]);
  }
  for (const y of [0.4, 0.98]) for (const [x, w] of gate ? [[-W / 4 - 0.45, W / 2 - 0.9], [W / 4 + 0.45, W / 2 - 0.9]] : [[0, W]]) b.box(w, 0.13, 0.07, '#ffffff', x, y, z - 0.07, 0.02);
}

export const hedge = (b: Builder, x: number, z: number, s = 1) => { for (const [dx, y, r] of [[0, 0.4, 0.6], [-0.6, 0.3, 0.45], [0.6, 0.32, 0.48]]) b.add(ico(r * s, 2), r > 0.5 ? '#38ab41' : '#45bb4c', x + dx * s, y * s, z); };

/** Tulip on a stem with leaves at its foot. */
export function tulip(b: Builder, x: number, z: number, n: number, s = 1) {
  const h = (0.55 + rand(n + 2) * 0.35) * s;
  b.add(cyl(0.022 * s, 0.026 * s, h, 6), '#2f8f38', x, h / 2, z);
  b.add(sphere(0.115 * s, 10), ['#ffffff', '#ffc61a', '#ef5fa8', '#ffb01f', '#ff86c0', '#f0453f'][n % 6], x, h + 0.08 * s, z, undefined, [0.95, 1.35, 0.95]);
  if (n % 2) b.add(ico(0.17 * s, 1), '#2f9a3a', x + 0.1, 0.1 * s, z + 0.05, undefined, [1.2, 0.9, 1]);
}

function suburb(): World {
  const W = 10.5;
  const people: Extra[] = [];
  const near = strip(7, W, people, (b, i, extras, own) => {
    extras.add(stones(W, 4.6, 0), lawn(W, 16, -10.3), lawn(W, 6.4, 5.5));
    house(b, i, -8.4);
    for (let k = 0; k < 4; k++) b.box(1.7, 0.08, 1.1, STONE[k], 0, 0, -3.1 - k * 1.25, 0.05, undefined, false);
    picket(b, W, -2.95, true);
    hedge(b, -3.7, -7.3, 1.1); hedge(b, 3.7, -7.3, 1.1); hedge(b, -2.4, -3.6, 0.8);
    tree(b, W / 2, -6.2, ...((i % 2 ? ['#37a845', '#4fc058'] : ['#f7a9cb', '#ffc4dc']) as [string, string]), 1.35);
    for (let k = 0; k < 10; k++) tulip(b, 2 + rand(k + i * 9) * 2.6, -3.5 - rand(k + 60 + i) * 0.8, k, 0.9);
    // Flower beds between the path and the lens
    for (let k = 0; k < 26; k++) tulip(b, -W / 2 + rand(k + i * 31) * W * 0.62, 2.75 + rand(k + 3 + i * 31) * 1.1, k, 1.05);
    if (i % 3 === 1) { b.box(0.95, 1.4, 0.95, '#1f7a43', -4.4, 0.72, -2.3, 0.08); b.box(1.05, 0.16, 1.05, '#165c32', -4.4, 1.48, -2.3, 0.05); }
    b.box(0.12, 1.2, 0.12, '#7a4e2c', 1.35, 0.6, -2.55, 0.02);
    b.box(0.42, 0.42, 0.75, HOMES[i % 5][2], 1.35, 1.35, -2.5, 0.12);
    if (i % 2) own.push(extra(i * 7 + 80, (['wave', 'arms', 'phone'] as Pose[])[i % 3], 2.6, -4.9, -0.4));
  });
  const far = strip(7, W, people, (b, i, extras) => {
    extras.add(road(W, 7, 6), lawn(W, 14, -4.8));
    b.box(W, 0.2, 0.35, '#d9d4c8', 0, -0.05, 2.35, 0.03, undefined, false);
    house(b, i + 3, -2);
    picket(b, W, 1.6, true);
    tree(b, W / 2, 0, '#37a845', '#4fc058', 1.3);
  }, 18.2);
  return { group: new THREE.Group(), outdoor: true, strips: [near, far, distance()], roofs: roofs('#5cc04a', true), people, ends: null };
}

/* ---------- classroom ---------- */

const ROOM = { back: -9.6, front: 7.4, high: 7.3 };

function board(lines: string[]) {
  return card(6.4, 2.7, canvasTexture(1024, 432, (g, w, h) => {
    g.fillStyle = '#23563f';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.05)';
    for (let i = 0; i < 40; i++) g.fillRect(rand(i) * w, rand(i + 3) * h, 120 * rand(i + 5), 16);
    g.textAlign = 'center';
    lines.forEach((line, i) => {
      g.fillStyle = i === lines.length - 1 ? '#ffe66b' : '#ffffff';
      g.font = `700 ${i ? 62 : 78}px Nunito, "Comic Sans MS", cursive`;
      g.fillText(line, w / 2, 115 + i * 115, w - 60);
    });
  }));
}

/** Children's pictures pinned to a cork board. */
const corkboard = () => card(4.6, 2, canvasTexture(920, 400, (g, w, h) => {
  g.fillStyle = '#b97a45'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#e0ae74'; g.fillRect(16, 16, w - 32, h - 32);
  for (let i = 0; i < 21; i++) {
    const x = 42 + (i % 7) * 122, y = 34 + Math.floor(i / 7) * 114;
    g.fillStyle = ['#ffffff', '#fff4c4', '#e2f3ff'][i % 3]; g.fillRect(x, y, 98, 94);
    g.fillStyle = BRIGHTS[i % 6];
    if (i % 3 === 0) { g.beginPath(); g.arc(x + 49, y + 47, 26, 0, 7); g.fill(); } else if (i % 3 === 1) starPath(g, x + 49, y + 50, 32); else g.fillRect(x + 24, y + 28, 50, 40);
  }
}));
const rainbow = () => card(1.8, 1.4, canvasTexture(360, 280, (g, w, h) => {
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
  g.lineWidth = 19;
  ['#f0453f', '#ff8f2a', '#ffd02e', '#2fb457', '#2f8cff', '#8b5bd6'].forEach((c, i) => { g.strokeStyle = c; g.beginPath(); g.arc(w / 2, 220, 142 - i * 18, Math.PI, 0); g.stroke(); });
}));
const space = () => card(2, 1.5, canvasTexture(400, 300, (g, w, h) => {
  g.fillStyle = '#16244f'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 40; i++) { g.fillStyle = '#ffffff'; g.fillRect(rand(i) * w, rand(i + 9) * h, 3, 3); }
  [[90, 90, 40, '#ff9a2e'], [230, 170, 56, '#38a0ff'], [330, 70, 28, '#f0453f']].forEach(([x, y, r, c]) => { g.fillStyle = c as string; g.beginPath(); g.arc(x as number, y as number, r as number, 0, 7); g.fill(); });
}));

function desk(b: Builder, x: number, z: number, n: number) {
  b.box(2, 0.13, 1.15, '#f3dfae', x, 1.78, z, 0.04);
  b.box(1.8, 0.55, 0.05, ['#ffffff', '#2f5fc4', '#2b2f3d'][n % 3], x, 1.4, z + 0.42, 0.02);
  for (const sx of [-0.88, 0.88]) for (const sz of [-0.46, 0.46]) b.add(cyl(0.045, 0.045, 1.75, 8), '#a9b0bd', x + sx, 0.88, z + sz);
  b.box(0.55, 0.03, 0.42, '#ffffff', x - 0.3, 1.86, z + 0.1, 0.01, [0, rand(n) - 0.5, 0], false);
  b.box(0.45, 0.1, 0.34, BRIGHTS[(n + 2) % 6], x + 0.55, 1.9, z + 0.1, 0.02);
  const c = ['#ffd21f', '#2fa856', '#f0453f', '#2f7be8'][n % 4];
  b.box(1.05, 0.12, 0.95, c, x, 0.98, z - 1.05, 0.05);
  b.box(1.05, 0.7, 0.1, c, x, 1.75, z - 1.6, 0.05);
  for (const sx of [-0.45, 0.45]) for (const sz of [-1.45, -0.65]) b.add(cyl(0.04, 0.04, 0.95, 8), '#a9b0bd', x + sx, 0.48, z + sz);
}

function classroom(): World {
  const W = 8;
  const { back, front, high } = ROOM;
  const deep = front - back, mid = (front + back) / 2;
  const wall = '#f3cf9f', low = '#4f9fe0';
  const people: Extra[] = [];
  const room = strip(7, W, people, (b, i, extras, own) => {
    extras.add(
      sheet('planks', W, deep, 0, 0, mid, 1024, paving(26, 2, ['#d59a5a', '#dba464', '#cd9050', '#e0ab6c', '#d39656'], '#a56f3a', 11)),
      sheet('ceiling', W, deep, 0, high, mid, 1024, (g, w, h) => {
        g.fillStyle = '#b9b4ab'; g.fillRect(0, 0, w, h);
        const n = 6, s = w / n;
        for (let y = 0; y * s < h; y++) for (let x = 0; x < n; x++) {
          g.fillStyle = y % 3 === 1 && x % 3 === 1 ? '#ffffff' : ['#efe9df', '#ebe4d9'][(x + y) % 2];
          g.fillRect(x * s + 4, y * s + 4, s - 8, s - 8);
        }
      }, false),
    );
    b.box(W, high, 0.3, wall, 0, high / 2, back - 0.15, 0.01, undefined, false);
    b.box(W, 1.7, 0.34, low, 0, 0.85, back - 0.13, 0.01, undefined, false);
    b.box(W, 0.14, 0.4, '#ffffff', 0, 1.75, back - 0.1, 0.02, undefined, false);
    const wallCard = (c: THREE.Mesh, x: number, y: number) => { c.position.set(x, y, back + 0.03); extras.add(c); };
    if (i % 2) { wallCard(corkboard(), 0, 4); wallCard(rainbow(), -3.1, 4.1); } else { wallCard(space(), -2.6, 4.1); sash(b, 1.2, 4, back, 2.6, 2.4, undefined, 3); }
    // The teacher's end, behind the camera most of the time
    b.box(W, high, 0.3, wall, 0, high / 2, front + 0.15, 0.01, undefined, false);
    b.box(W, 1.7, 0.34, low, 0, 0.85, front + 0.13, 0.01, undefined, false);
    const c = board([['Welcome, class!', '2 + 2 = 4     A B C', '☆ Be kind ☆'], ['Today: SCIENCE', 'water + ice = cold', '☆ No running ☆'], ['MATH QUIZ', '7 × 8 = ?', '☆ Good luck ☆']][i % 3]);
    c.position.set(0, 3.9, front - 0.05);
    c.rotation.y = Math.PI;
    extras.add(c);
    // Three rows of pupils facing the front
    for (let row = 0; row < 3; row++) for (const s of [-1, 1]) {
      const n = i * 6 + row * 2 + (s > 0 ? 1 : 0);
      const x = s * 1.95 + (row % 2) * 0.25, z = -3.3 - row * 2.35;
      desk(b, x, z, n);
      if (rand(n + 50) > 0.16) own.push(extra(n + 200, 'seat', x, z - 1.1, (rand(n) - 0.5) * 0.5, 0.75));
    }
    for (let k = 0; k < 3; k++) {
      const star = card(0.6, 0.6, canvasTexture(96, 96, (g) => { g.fillStyle = BRIGHTS[(i + k * 2) % 6]; starPath(g, 48, 50, 44); }));
      star.position.set(-2.6 + k * 2.6, high - 0.75 - rand(k + i) * 0.5, -3.5 - k * 1.5);
      b.add(cyl(0.01, 0.01, 0.8, 4), '#ffffff', star.position.x, high - 0.3, star.position.z, undefined, undefined, false);
      extras.add(star);
    }
  });
  const end = (side: 1 | -1) => {
    // Built facing +z, then turned to face into the room
    const b = new Builder();
    b.box(deep, high, 0.3, wall, 0, high / 2, -0.15, 0.01, undefined, false);
    b.box(deep, 1.7, 0.34, low, 0, 0.85, -0.13, 0.01, undefined, false);
    b.box(deep, 0.14, 0.4, '#ffffff', 0, 1.75, -0.1, 0.02, undefined, false);
    for (let k = 0; k < 4; k++) {
      const x = -6.2 + k * 4;
      sash(b, x, 4, 0, 2.6, 2.7, undefined, 3);
      b.add(cyl(0.2, 0.14, 0.3), '#d2603a', x + 0.7, 2.75, 0.3);
      for (let q = 0; q < 5; q++) b.add(cone(0.06, 0.5, 5), '#37a845', x + 0.7 + (q - 2) * 0.05, 3.1, 0.3, [0, 0, (2 - q) * 0.25]);
      b.add(sphere(0.12, 8), BRIGHTS[k], x - 0.5, 4.6, 0.1);
      b.add(sphere(0.12, 8), BRIGHTS[(k + 2) % 6], x + 0.2, 3.7, 0.1);
    }
    const g = b.build();
    const turned = new THREE.Group().add(g);
    g.rotation.y = (-side * Math.PI) / 2;
    g.position.z = mid;
    return turned;
  };
  return { group: new THREE.Group(), outdoor: false, strips: [room], roofs: null, people, ends: [end(-1), end(1)] };
}

/* ---------- schoolyard ---------- */

function schoolyard(): World {
  const W = 10;
  const face = -6.6;
  const people: Extra[] = [];
  const near = strip(8, W, people, (b, i, extras, own) => {
    extras.add(sheet('asphalt', W, 22, 0, 0, 3.6, 512, (g, w, h) => {
      g.fillStyle = '#5c6885'; g.fillRect(0, 0, w, h);
      for (let k = 0; k < 900; k++) { g.fillStyle = k % 2 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.07)'; g.fillRect(rand(k) * w, rand(k + 999) * h, 3, 3); }
    }));
    const h = 8.4;
    if (i % 5 === 3) {
      extras.add(lawn(W, 14, -14));
      b.box(W, 0.1, 0.4, '#d9d4c8', 0, 0.02, -7, 0.02, undefined, false);
      tree(b, -2.6, -9, '#37a845', '#4fc058', 1.7);
      tree(b, 2.4, -10, '#f7a9cb', '#ffc4dc', 1.6);
      for (const x of [-0.8, 0.8]) b.add(cyl(0.1, 0.1, 4), '#2f7be8', x, 2, -7.8);
      b.box(1.9, 0.16, 1.6, '#ffc61a', 0, 2.3, -8.2, 0.04);
      b.box(3.6, 0.12, 1, '#f0453f', 2.3, 1.2, -8.2, 0.04, [0, 0, -0.62]);
    } else {
      b.box(W, h, 4, '#b94e32', 0, h / 2, face - 2.03, 0.01);
      extras.add(bricks(W, h, 0, h / 2, face));
      b.box(W, 0.55, 0.7, '#f0e4c8', 0, h + 0.1, face - 0.05, 0.05);
      b.box(W, 0.2, 0.2, '#f0e4c8', 0, 4.35, face + 0.05, 0.03);
      b.box(W, 0.6, 0.2, '#cfc6b6', 0, 0.3, face + 0.05, 0.03);
      for (const x of [-3.3, 0, 3.3]) {
        sash(b, x, 6.2, face, 1.9, 2, undefined, 3);
        if (x || i % 5) sash(b, x, 2.4, face, 1.9, 2.1, undefined, 3);
      }
      if (i % 5 === 0) {
        for (const s of [-1, 1]) { b.box(1.05, 3.1, 0.12, '#1f5fc4', s * 0.55, 1.55, face + 0.1, 0.03); b.box(0.6, 1.3, 0.06, GLASS, s * 0.55, 2.1, face + 0.18, 0.02); b.add(cyl(0.13, 0.13, 3.6), '#ffffff', s * 1.6, 1.8, face + 1.5); }
        b.box(4, 0.4, 2, '#1f5fc4', 0, 3.75, face + 0.9, 0.05);
        balloonsAt(b, 2.3, 3.3, face + 1.6, i);
      }
      bunting(b, 7.6, face + 0.35, W, 0.9);
      bunting(b, 4.9, face + 0.5, W, 0.6);
      topiary(b, -4.9, face + 0.8, 1.25);
    }
    // Painted games on the ground
    if (i % 2 === 0) {
      [[0, 0], [1, -0.5], [1, 0.5], [2, 0], [3, -0.5], [3, 0.5], [4, 0]].forEach(([c, r], k) => {
        const x = -3.6 + c * 1.55, z = 1.1 + r * 1.55;
        b.box(1.55, 0.02, 1.55, '#ffffff', x, 0.005, z, 0.01, undefined, false);
        b.box(1.38, 0.03, 1.38, ['#f2c61f', '#1fa35b', '#e8433f', '#2f8cff', '#8b5bd6', '#ef6fb5', '#ff8f2a'][k], x, 0.01, z, 0.01, undefined, false);
      });
    } else {
      ['#ffffff', '#c79bee', '#ffffff', '#ff8f2a', '#ffffff', '#1fa35b'].forEach((c, k) => b.add(cyl(2.9 - Math.floor(k / 2) * 0.85 - (k % 2) * 0.1, 2.9, 0.012, 40), c, 0, 0.004 + k * 0.004, 0.9, undefined, undefined, false));
    }
    b.add(torus(1.6, 0.06), '#f2c61f', 3.2, 0.0, -3.6, [Math.PI / 2, 0, 0], [1, 1, 0.3], false);
    own.push(extra(i * 4 + 120, (['stand', 'phone', 'arms', 'wave'] as Pose[])[i % 4], -3.4 + rand(i) * 2, -4, rand(i + 5) - 0.5));
    if (i % 2) own.push(extra(i * 4 + 121, 'arms', 2.4, -4.3, -0.6), extra(i * 4 + 122, 'wave', 3.9, -4.4, -1.3));
  });
  const far = strip(8, W, people, (b, i, extras) => {
    extras.add(lawn(W, 16, -4));
    picket(b, W, 3.6, false);
    tree(b, -2.5, 0, ...((i % 2 ? ['#37a845', '#4fc058'] : ['#f7a9cb', '#ffc4dc']) as [string, string]), 1.6);
    tree(b, 2.6, -2.5, '#37a845', '#58c862', 1.8);
  }, 18);
  return { group: new THREE.Group(), outdoor: true, strips: [near, far, distance()], roofs: roofs('#cfc8b8'), people, ends: null };
}

export function buildWorld(location: Location): World {
  const w = { town, market, richArea, park, suburb, schoolyard, classroom, bakery, townHall, home }[location]();
  for (const s of w.strips) w.group.add(...s.pieces);
  if (w.roofs) w.group.add(...w.roofs.pieces);
  if (w.ends) w.group.add(...w.ends);
  return w;
}

/** Deep blue sky with streaky, sunlit clouds, wrapped around everything. */
export function skyDome(): THREE.Mesh {
  const texture = canvasTexture(1024, 512, (g, w, h) => {
    const image = g.createImageData(w, h), data = image.data;
    // Smooth noise that wraps around horizontally, in six layers. The random values are looked up: working each one out again for
    // every pixel took phones seconds.
    const layers = Array.from({ length: 6 }, (_, o) => {
      const period = 14 * 2 ** o, first = o * 17, rows = Math.ceil(period * 1.1) + 2, table = new Float64Array(rows * period);
      for (let b = 0; b < rows; b++) for (let a = 0; a < period; a++) table[b * period + a] = rand(a * 57.3 + (b + first) * 131.7);
      const left = new Int32Array(w), blend = new Float64Array(w);
      for (let x = 0; x < w; x++) { const at = (x / w) * period, u = at - Math.floor(at); left[x] = Math.floor(at); blend[x] = u * u * (3 - 2 * u); }
      return { period, first, table, left, blend };
    });
    for (let y = 0; y < h; y++) {
      const up = 1 - y / (h / 2), r = 18 + 85 * (1 - up) ** 2, gr = 88 + 100 * (1 - up) ** 2, bl = 214 + 36 * (1 - up);
      const rows = layers.map(({ period, first }) => { const at = (y / h) * period * 1.1 + first, yi = Math.floor(at), v = at - yi; return { row: (yi - first) * period, q: v * v * (3 - 2 * v) }; });
      for (let x = 0; x < w; x++) {
        let n = 0, amp = 0.5;
        for (let o = 0; o < 6; o++) {
          const { period, table, left, blend } = layers[o], { row, q } = rows[o], a = left[x], next = a + 1 === period ? 0 : a + 1, s = blend[x];
          n += amp * ((table[row + a] * (1 - s) + table[row + next] * s) * (1 - q) + (table[row + period + a] * (1 - s) + table[row + period + next] * s) * q);
          amp *= 0.5;
        }
        const c = Math.max(0, Math.min(1, (n - 0.5) * 7)) * 0.92;
        const lit = 205 + Math.min(50, (n - 0.45) * 240);
        const i = (y * w + x) * 4;
        data[i] = r + (lit - r) * c; data[i + 1] = gr + (lit + 3 - gr) * c; data[i + 2] = bl + (Math.min(255, lit + 14) - bl) * c; data[i + 3] = 255;
      }
    }
    g.putImageData(image, 0, 0);
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(140, 32, 20), new THREE.MeshBasicMaterial({ map: texture, side: THREE.BackSide, fog: false, depthWrite: false }));
  dome.renderOrder = -1;
  return dome;
}
