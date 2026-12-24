import * as THREE from 'three';
import { extra, type Extra, type Pose } from './crowd';
import { cone, cyl, ico, mat, rand, sphere, torus, type Builder } from './kit';
import { AWNINGS, BRIGHTS, awning, bunting, chatting, curb, distance, hedge, lawn, road, roofs, sash, sheet, shop, strip, topiary, tree, tulip, paving, type World } from './worlds';

/** The market, the rich area and the park. Each has its own buildings, colours and things to look at. */

const FRUIT = ['#e2322f', '#f29a22', '#8cc63f', '#ffd21f', '#8b5bd6', '#ff6f91'];

function stall(b: Builder, x: number, z: number, n: number) {
  b.box(3.3, 0.95, 1.1, '#b98149', x, 0.5, z, 0.04);
  b.box(3.4, 0.1, 1.2, '#d9a566', x, 1.0, z, 0.03);
  for (let c = 0; c < 4; c++) {
    b.box(0.74, 0.22, 0.95, '#9a6a38', x - 1.2 + c * 0.8, 1.14, z, 0.03);
    for (let k = 0; k < 9; k++) b.add(sphere(0.14, 8), FRUIT[(n + c) % FRUIT.length], x - 1.42 + c * 0.8 + (k % 3) * 0.22, 1.3 + (k > 5 ? 0.06 : 0), z - 0.28 + Math.floor(k / 3) * 0.28);
  }
  for (const sx of [-1.6, 1.6]) for (const sz of [-0.5, 0.55]) b.add(cyl(0.05, 0.05, 3.3, 8), '#f4f0e6', x + sx, 1.65, z + sz);
  awning(b, x, 3.95, z - 0.75, 3.7, AWNINGS[n % AWNINGS.length]);
}

export function market(): World {
  const W = 8.4;
  const people: Extra[] = [];
  const tiles = (w: number, d: number, z: number) => sheet(`tiles${w}${d}`, w, d, 0, 0, z, 1024, paving(Math.round(d / 0.7), Math.round(w / 0.9), ['#e9b98d', '#dfa878', '#efc79f', '#d89d6c'], '#a9764d', 21));
  const near = strip(8, W, people, (b, i, extras, own) => {
    extras.add(tiles(W, 8.4, -0.7), road(W, 9.4, 8.9));
    curb(b, W, 3.55);
    shop(b, extras, i + 3, W, -6.9);
    stall(b, -2.1, -3.7, i); stall(b, 2.1, -3.7, i + 2);
    own.push(extra(i * 9 + 300, (['wave', 'arms', 'phone'] as Pose[])[i % 3], -2.1, -4.75, 0), extra(i * 9 + 301, (['arms', 'think', 'wave'] as Pose[])[i % 3], 2.1, -4.75, 0));
    if (i % 2) own.push(extra(i * 9 + 302, 'think', -1.2, -2.6, 2.8));
    // Lantern strings from side to side
    for (let k = 0; k < 7; k++) { const x = -W / 2 + ((k + 0.5) * W) / 7; b.add(sphere(0.26, 12), mat(BRIGHTS[(k + i) % 6], { emissive: 0.35 }), x, 6.2 - Math.sin(((k + 0.5) / 7) * Math.PI) * 0.7, -2.2, undefined, [1, 1.2, 1], false); }
    b.box(0.7, 0.75, 0.7, '#a8703c', -W / 2 + 0.2, 0.38, -2.9, 0.04);
    for (let k = 0; k < 5; k++) b.add(sphere(0.2, 10), '#58b947', -W / 2 + 0.2 + (rand(k) - 0.5) * 0.4, 0.85, -2.9 + (rand(k + 4) - 0.5) * 0.4);
    bunting(b, 7.4, -4.4, W, 0.8);
    if (i % 2) chatting(own, i + 310, -3.2, 2.9);
  });
  const far = strip(8, W, people, (b, i, extras) => {
    extras.add(tiles(W, 5, 2.4));
    curb(b, W, 4.9);
    shop(b, extras, i + 1, W, 0);
  }, 18.8);
  return { group: new THREE.Group(), outdoor: true, strips: [near, far, distance()], roofs: roofs('#e6cda9'), people, ends: null };
}

function palm(b: Builder, x: number, z: number, s = 1) {
  for (let k = 0; k < 7; k++) b.add(cyl(0.17 * s, 0.22 * s, 0.9 * s, 10), k % 2 ? '#a77b4e' : '#96693d', x + k * k * 0.012 * s, (0.4 + k * 0.82) * s, z);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    b.add(cone(0.42 * s, 2.6 * s, 4), k % 2 ? '#2f9e3f' : '#45b84c', x + 0.6 * s + Math.cos(a) * 1.05 * s, 5.95 * s, z + Math.sin(a) * 1.05 * s, [Math.sin(a) * 1.95, 0, -Math.cos(a) * 1.95], [1, 1, 0.35]);
  }
}

function mansion(b: Builder, i: number, z: number) {
  const wall = ['#fbf3e2', '#f6e3e6', '#e6eefb'][i % 3], roof = ['#3b5b8f', '#8a3b4a', '#3f7a6b'][i % 3];
  b.box(12.4, 7.4, 6, wall, 0, 3.7, z - 3, 0.02);
  b.box(13.2, 0.5, 6.8, '#ffffff', 0, 7.5, z - 3, 0.05);
  b.add(cyl(3.4, 8.6, 2.3, 4), roof, 0, 8.85, z - 3, [0, Math.PI / 4, 0], [1, 1, 0.55]);
  // Portico with columns and a golden crest
  b.box(5.4, 0.45, 2.6, '#ffffff', 0, 6.3, z + 1.1, 0.04);
  b.add(cone(3.3, 1.6, 4), '#ffffff', 0, 7.3, z + 1.1, [0, Math.PI / 4, 0], [1, 1, 0.42]);
  b.add(cyl(0.42, 0.42, 0.14, 24), mat('#f2c230', { rough: 0.25, metal: 0.6 }), 0, 7.1, z + 2.05, [Math.PI / 2, 0, 0]);
  for (const x of [-2.2, -0.85, 0.85, 2.2]) { b.add(cyl(0.24, 0.28, 5.8, 18), '#ffffff', x, 3.2, z + 2); b.box(0.75, 0.25, 0.75, '#f0e6d2', x, 0.4, z + 2, 0.03); }
  b.box(1.9, 3.8, 0.2, '#6b3f22', 0, 2.1, z + 0.1, 0.03);
  for (const s of [-1, 1]) b.add(sphere(0.1, 10), mat('#f2c230', { rough: 0.25, metal: 0.6 }), s * 0.2, 2, z + 0.25);
  for (let k = 0; k < 3; k++) b.box(6.2 - k * 0.5, 0.2, 3.2 - k * 0.5, '#eee6d6', 0, 0.1 + k * 0.18, z + 1.6, 0.03);
  for (const x of [-4.7, -3.2, 3.2, 4.7]) { sash(b, x, 5.4, z, 1, 1.7); sash(b, x, 2.2, z, 1, 2.2); }
}

function fountain(b: Builder, x: number, z: number, s = 1) {
  const water = mat('#7fd4f5', { rough: 0.1 });
  b.add(cyl(1.7 * s, 1.8 * s, 0.6 * s, 28), '#efe7d8', x, 0.3 * s, z);
  b.add(cyl(1.5 * s, 1.5 * s, 0.1 * s, 28), water, x, 0.6 * s, z);
  b.add(cyl(0.2 * s, 0.3 * s, 1.6 * s), '#efe7d8', x, 1.2 * s, z);
  b.add(cyl(0.85 * s, 0.3 * s, 0.32 * s, 22), '#efe7d8', x, 2 * s, z);
  b.add(cone(0.26 * s, 1.1 * s, 10), water, x, 2.65 * s, z);
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; b.add(sphere(0.12 * s, 8), water, x + Math.cos(a) * 0.95 * s, (1.35 + (k % 2) * 0.35) * s, z + Math.sin(a) * 0.95 * s, undefined, [1, 2.4, 1], false); }
}

export function richArea(): World {
  const W = 14;
  const people: Extra[] = [];
  const gold = mat('#f2c230', { rough: 0.25, metal: 0.6 });
  const marble = (w: number, d: number, z: number) => sheet(`marble${w}${d}`, w, d, 0, 0, z, 1024, paving(Math.round(d / 1.3), Math.round(w / 1.4), ['#faf6ee', '#efe9de', '#ffffff', '#e8dfd0'], '#cbbfa8', 31));
  const near = strip(6, W, people, (b, i, extras, own) => {
    extras.add(marble(W, 7.4, -0.1), lawn(W, 14, -10.8), road(W, 9.4, 8.9));
    b.box(W, 0.3, 0.4, '#f7f2e6', 0, -0.05, 3.75, 0.04);
    b.box(2.6, 0.04, 7, '#c8202f', 0, 0.02, -6.6, 0.01, undefined, false);
    mansion(b, i, -10.4);
    // Golden railings with stone posts and an open gate
    for (let x = -W / 2 + 0.3; x < W / 2; x += 0.5) if (Math.abs(x) > 1.9) { b.add(cyl(0.035, 0.035, 1.9, 6), gold, x, 1, -3.7); b.add(cone(0.08, 0.24, 6), gold, x, 2.05, -3.7); }
    for (const y of [0.35, 1.65]) for (const s of [-1, 1]) b.box(W / 2 - 1.9, 0.07, 0.07, gold, s * (W / 4 + 0.95), y, -3.7, 0.02);
    for (const s of [-1, 1]) { b.box(0.7, 2.6, 0.7, '#fbf6ec', s * 1.85, 1.3, -3.7, 0.05); b.add(sphere(0.34, 18), gold, s * 1.85, 2.95, -3.7); topiary(b, s * 3.1, -3.1, 1.2); }
    palm(b, -W / 2, -4.9, 1.15);
    palm(b, 4.8, -5.4, 1);
    fountain(b, -4.4, -6.3, 0.95);
    hedge(b, 3.6, -7.2, 1); hedge(b, -2.2, -7.6, 1);
    own.push(extra(i * 6 + 400, (['phone', 'arms', 'think'] as Pose[])[i % 3], 3.9, -2.9, -0.4), extra(i * 6 + 401, 'arms', -5.4, -2.9, 0.4));
    if (i % 2) chatting(own, i + 410, 5.2, 2.7);
  });
  const far = strip(6, W, people, (b, i, extras) => {
    extras.add(marble(W, 4, 2.9), lawn(W, 14, -6));
    b.box(W, 0.3, 0.4, '#f7f2e6', 0, -0.05, 4.9, 0.04);
    mansion(b, i + 1, -4);
    palm(b, W / 2, 0.4, 1.1);
    for (let k = 0; k < 6; k++) hedge(b, -W / 2 + 1.2 + k * 2.4, 0.6, 0.9);
  }, 18.8);
  return { group: new THREE.Group(), outdoor: true, strips: [near, far, distance()], roofs: roofs('#5cc04a', true), people, ends: null };
}

function bench(b: Builder, x: number, z: number) {
  for (const [y, dz, h] of [[0.85, 0, 0.12], [1.35, -0.38, 0.5]]) b.box(2.6, h, dz ? 0.12 : 0.8, '#c98744', x, y, z + dz, 0.04);
  for (const s of [-1, 1]) b.box(0.14, 0.85, 0.7, '#2b2f3d', x + s, 0.42, z, 0.03);
}

export function park(): World {
  const W = 12;
  const people: Extra[] = [];
  const water = mat('#4db9ee', { rough: 0.08, metal: 0.1 });
  const near = strip(7, W, people, (b, i, extras, own) => {
    extras.add(lawn(W, 60, -4), sheet('path', W, 4.4, 0, 0.005, 0.2, 1024, paving(4, 9, ['#f0dcb0', '#e8d1a0', '#f5e5c0'], '#c9ae7a', 41)), sheet('path', W, 4.4, 0, 0.005, 10.5, 1024, () => {}));
    for (const z of [-2.1, 2.45]) for (let k = 0; k < 12; k++) b.add(ico(0.2, 1), '#e9e4d8', -W / 2 + k + 0.5, 0.05, z, undefined, [1.2, 0.7, 0.9], false);
    if (i % 3 === 0) {
      // Pond with ducks and reeds
      b.add(cyl(4.3, 4.3, 0.06, 40), '#e9dcb8', 0.4, 0.02, -7.2, undefined, [1.1, 1, 0.72], false);
      b.add(cyl(4, 4, 0.08, 40), water, 0.4, 0.04, -7.2, undefined, [1.1, 1, 0.72], false);
      for (let k = 0; k < 3; k++) { const x = -1.4 + k * 1.7, z = -6.6 - (k % 2) * 1.2; b.add(sphere(0.34, 12), '#ffffff', x, 0.28, z, undefined, [1.3, 0.8, 0.9]); b.add(sphere(0.2, 10), '#ffffff', x + 0.34, 0.68, z); b.box(0.2, 0.07, 0.14, '#ff9a2e', x + 0.56, 0.66, z, 0.02); }
      for (let k = 0; k < 7; k++) b.add(cone(0.06, 1.3, 5), '#2f8f38', -3.6 + rand(k) * 0.9, 0.65, -6.4 - rand(k + 2) * 1.6);
    } else if (i % 3 === 1) {
      // Swings and a slide
      for (const s of [-1, 1]) for (const d of [-1, 1]) b.add(cyl(0.09, 0.09, 4.4), '#2f7be8', -2 + s * 1.9, 2.05, -6.6 + d * 0.75, [d * -0.34, 0, 0]);
      b.box(4, 0.16, 0.16, '#2f7be8', -2, 4.1, -6.6, 0.04);
      for (const s of [-1, 1]) { for (const d of [-0.32, 0.32]) b.add(cyl(0.02, 0.02, 2.9, 5), '#33343c', -2 + s * 0.85 + d, 2.6, -6.6); b.box(0.8, 0.1, 0.45, '#f0453f', -2 + s * 0.85, 1.15, -6.6, 0.03); }
      for (const s of [-0.7, 0.7]) b.add(cyl(0.09, 0.09, 3.4), '#ffc61a', 1.9 + s, 1.7, -7.6);
      b.box(1.7, 0.16, 1.5, '#ffc61a', 1.9, 2.5, -7.4, 0.04);
      b.box(1.2, 0.12, 3.6, '#f0453f', 1.9, 1.3, -5.3, 0.05, [0.68, 0, 0]);
      b.add(cone(1.4, 1.1, 4), '#8b5bd6', 1.9, 4, -7.4, [0, Math.PI / 4, 0]);
    } else {
      // Picnic
      b.box(3, 0.03, 2.4, '#f0453f', -1.6, 0.03, -5.2, 0.01, undefined, false);
      for (let k = 0; k < 6; k++) b.box(0.5, 0.035, 0.6, '#ffffff', -2.8 + (k % 3), 0.035, -5.8 + Math.floor(k / 3) * 1.2, 0.01, undefined, false);
      b.box(0.8, 0.45, 0.55, '#b98149', -1, 0.28, -5.2, 0.08);
      for (let k = 0; k < 3; k++) b.add(sphere(0.13, 8), FRUIT[k], -2 + k * 0.35, 0.16, -4.8);
      fountain(b, 3, -6.6, 1.05);
    }
    bench(b, 4.2, -3);
    b.add(cyl(0.07, 0.1, 3.8), '#2b2f3d', -4.6, 1.9, -2.7);
    b.add(sphere(0.32, 16), mat('#fff3b8', { emissive: 0.7 }), -4.6, 3.95, -2.7);
    tree(b, -W / 2, -5.4, '#37a845', '#4fc058', 1.55);
    tree(b, 5.2, -10.5, '#f7a9cb', '#ffc4dc', 1.7);
    tree(b, -2.4, -13, '#2f9e3f', '#4fc058', 1.9);
    tree(b, 2.2, -16, '#37a845', '#7ed957', 2.1);
    tree(b, i % 2 ? -3 : 3.5, 15.5, '#37a845', '#4fc058', 1.7);
    tree(b, 0, 20, '#f7a9cb', '#ffc4dc', 1.8);
    for (let k = 0; k < 14; k++) tulip(b, -W / 2 + rand(k + i * 17) * W, 2.9 + rand(k + 7) * 0.8, k + i, 0.8);
    own.push(extra(i * 5 + 500, (['wave', 'phone', 'arms'] as Pose[])[i % 3], -3.2, -3.2, 0.3));
    chatting(own, i + 510, 1.6, -3.5);
    if (i % 2) chatting(own, i + 520, -2.6, 8.2);
    bunting(b, 5.2, -4.2, W, 0.8);
  });
  return { group: new THREE.Group(), outdoor: true, strips: [near, distance()], roofs: roofs('#5cc04a', true), people, ends: null };
}
