import * as THREE from 'three';
import type { Location } from '../../shared/types';
import { Builder, canvasTexture, card, cone, cyl, ico, mat, rand, sphere, torus } from './kit';

export interface World {
  group: THREE.Group;
  outdoor: boolean;
  /** Spots for background people: [x, z]. */
  npcSpots: Array<[number, number]>;
}

const BRIGHTS = ['#ff4d5e', '#ffd02e', '#38c95a', '#2f8cff', '#ff7ac0', '#ff9a2e'];

function sign(text: string, bg: string, fg = '#ffffff') {
  return card(2.6, 0.62, canvasTexture(520, 124, (g, w, h) => {
    g.fillStyle = bg;
    g.beginPath();
    g.roundRect(4, 4, w - 8, h - 8, 36);
    g.fill();
    g.lineWidth = 8;
    g.strokeStyle = '#ffffff';
    g.stroke();
    g.fillStyle = fg;
    g.font = '900 60px Nunito, "Arial Rounded MT Bold", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 4, w - 50);
  }));
}

/** Striped awning with a scalloped edge. */
function awning(b: Builder, x: number, y: number, z: number, width: number, a: string, c = '#ffffff') {
  const n = 9;
  const w = width / n;
  for (let i = 0; i < n; i++) {
    const sx = x - width / 2 + w * (i + 0.5);
    const color = i % 2 ? c : a;
    b.box(w, 0.12, 1.35, color, sx, y, z + 0.55, 0.05, [0.45, 0, 0]);
    b.add(cyl(w / 2, w / 2, 0.1, 16), color, sx, y - 0.32, z + 1.15, [Math.PI / 2, 0, 0]);
    b.box(w, 0.14, 0.1, color, sx, y - 0.25, z + 1.16, 0.03);
  }
}

function windowUnit(b: Builder, x: number, y: number, z: number, w: number, h: number, shutters?: string) {
  b.box(w + 0.24, h + 0.24, 0.18, '#ffffff', x, y, z, 0.08);
  b.box(w, h, 0.12, mat('#7fd0ff', { rough: 0.15, metal: 0.1, emissive: 0.12 }), x, y, z + 0.08, 0.05);
  b.box(0.08, h, 0.08, '#ffffff', x, y, z + 0.15, 0.02);
  b.box(w, 0.08, 0.08, '#ffffff', x, y, z + 0.15, 0.02);
  b.box(w + 0.4, 0.14, 0.34, '#ffffff', x, y - h / 2 - 0.16, z + 0.1, 0.06);
  if (shutters) for (const s of [-1, 1]) b.box(0.34, h + 0.1, 0.12, shutters, x + s * (w / 2 + 0.34), y, z + 0.02, 0.06);
}

function topiary(b: Builder, x: number, z: number, s = 1) {
  b.add(cyl(0.34 * s, 0.24 * s, 0.55 * s), '#e8734a', x, 0.28 * s, z);
  b.add(torus(0.34 * s, 0.06 * s), '#f08a5d', x, 0.55 * s, z, [Math.PI / 2, 0, 0]);
  b.add(cyl(0.07 * s, 0.07 * s, 0.5 * s), '#8a5a33', x, 0.8 * s, z);
  b.add(ico(0.44 * s, 2), '#35b44a', x, 1.3 * s, z);
  b.add(ico(0.26 * s, 2), '#49c85a', x, 1.85 * s, z);
}

function tree(b: Builder, x: number, z: number, leaf: string, leaf2: string, s = 1) {
  b.add(cyl(0.2 * s, 0.3 * s, 2.2 * s), '#8a5a33', x, 1.1 * s, z);
  const blobs: Array<[number, number, number, number]> = [[0, 3.1, 0, 1.15], [-0.85, 2.6, 0.1, 0.75], [0.85, 2.7, 0.1, 0.8], [0.15, 3.95, 0.1, 0.7]];
  blobs.forEach(([dx, dy, dz, r], i) => b.add(ico(r * s, 1), i % 2 ? leaf2 : leaf, x + dx * s, dy * s, z + dz * s));
}

function bunting(b: Builder, y: number, z: number, from: number, to: number, sag = 0.5) {
  for (let seg = from; seg < to; seg += 6) {
    for (let i = 0; i < 12; i++) {
      const u = (i + 0.5) / 12;
      const x = seg + u * 6;
      const yy = y - Math.sin(u * Math.PI) * sag;
      b.box(0.52, 0.035, 0.035, '#ffffff', x, yy + 0.02, z, 0.01, [0, 0, Math.cos(u * Math.PI) * -sag * 0.5], false);
      b.add(cone(0.2, 0.4, 3), BRIGHTS[i % BRIGHTS.length], x, yy - 0.2, z, [Math.PI, 0, 0], [1, 1, 0.2], false);
    }
  }
}

function stringLights(b: Builder, y: number, z: number, from: number, to: number) {
  for (let seg = from; seg < to; seg += 5) {
    for (let i = 0; i < 9; i++) {
      const u = (i + 0.5) / 9;
      const yy = y - Math.sin(u * Math.PI) * 0.45;
      b.box(0.58, 0.025, 0.025, '#5b4a44', seg + u * 5, yy + 0.08, z, 0.01, [0, 0, Math.cos(u * Math.PI) * -0.22], false);
      b.add(sphere(0.075, 8), mat(i % 2 ? '#fff2a8' : '#ffd25e', { emissive: 0.9 }), seg + u * 5, yy, z, undefined, undefined, false);
    }
  }
}

function clouds(b: Builder, z: number) {
  const white = mat('#ffffff', { rough: 1, emissive: 0.45 });
  for (let i = 0; i < 16; i++) {
    const x = -60 + i * 8 + rand(i) * 4;
    const y = 12 + rand(i + 40) * 16;
    const s = 0.8 + rand(i + 9) * 0.9;
    for (const [dx, dy, r] of [[0, 0, 1.4], [1.4, -0.2, 1], [-1.4, -0.25, 1.05], [0.6, 0.7, 1], [-0.6, 0.55, 0.85]]) {
      b.add(ico(r, 1), white, x + dx * s, y + dy * s, z - rand(i + 3) * 8, undefined, [s, s * 0.85, s * 0.6], false);
    }
  }
}

/** Cream tiles with grout lines. */
function tiles(b: Builder, x0: number, x1: number, z0: number, z1: number, size: number, colors: string[], grout: string, y = 0) {
  b.box(x1 - x0, 0.2, z1 - z0, grout, (x0 + x1) / 2, y - 0.12, (z0 + z1) / 2, 0.02, undefined, false);
  let i = 0;
  for (let x = x0; x < x1 - 0.01; x += size) {
    for (let z = z0; z < z1 - 0.01; z += size) {
      b.box(size - 0.06, 0.08, Math.min(size, z1 - z) - 0.06, colors[i++ % colors.length], x + size / 2, y - 0.02, z + Math.min(size, z1 - z) / 2, 0.025, undefined, false);
    }
  }
}

function town(): World {
  const b = new Builder();
  const group = new THREE.Group();
  const walls = ['#ffe58a', '#a8ecc9', '#a9d6ff', '#ffc2a1', '#ffd0e4', '#fff0b3'];
  const awnings = ['#ff4d5e', '#ffc61a', '#27b95b', '#2f8cff'];
  const names = ['BAKERY', 'TOY SHOP', 'ICE CREAM', 'BOOKS', 'CANDY', 'PIZZA', 'FLOWERS'];
  for (let i = 0; i < 11; i++) {
    const x = -27.5 + i * 5.5;
    const h = 7 + (i % 3) * 0.9;
    const wall = walls[i % walls.length];
    b.box(5.35, h, 3, wall, x, h / 2, -6.6, 0.18);
    b.box(5.5, 0.4, 3.2, '#ffffff', x, h + 0.1, -6.6, 0.15);
    b.box(5.4, 0.45, 0.25, '#ffffff', x, 3.75, -5.05, 0.1);
    b.box(5.35, 0.45, 0.2, '#d9a77a', x, 0.22, -5.05, 0.08);
    // Glass door and shop window
    b.box(1.45, 2.5, 0.2, '#ffffff', x - 1.55, 1.35, -5.08, 0.1);
    b.box(1.15, 2.25, 0.14, mat('#8fd8ff', { rough: 0.1, metal: 0.15, emissive: 0.1 }), x - 1.55, 1.27, -4.98, 0.06);
    b.add(sphere(0.07, 8), '#ffc61a', x - 1.15, 1.25, -4.86);
    windowUnit(b, x + 0.95, 1.55, -5.08, 2.4, 1.7);
    for (let k = 0; k < 5; k++) b.add(ico(0.22, 1), BRIGHTS[(k + i) % BRIGHTS.length], x + 0.1 + k * 0.42, 0.98, -4.95);
    awning(b, x, 3.25, -5.05, 5, awnings[i % awnings.length]);
    for (const dx of [-1.25, 1.25]) windowUnit(b, x + dx, 5.35, -5.08, 1.15, 1.35, i % 2 ? awnings[(i + 1) % awnings.length] : undefined);
    const s = sign(names[i % names.length], awnings[(i + 2) % awnings.length]);
    s.position.set(x, 4.2, -4.88);
    group.add(s);
    topiary(b, x + 2.55, -4.4, 0.95);
  }
  tiles(b, -32, 32, -5, 3, 1.6, ['#fdeccb', '#f8e2b8', '#fdeccb', '#fff2d6'], '#cda97a');
  // Red brick curb and road
  for (let x = -32; x < 32; x += 0.9) b.box(0.84, 0.34, 0.5, x % 1.8 < 0.9 ? '#d8452f' : '#c43a28', x, -0.06, 3.28, 0.07);
  b.box(64, 0.2, 20, '#77809a', 0, -0.36, 13.5, 0.02, undefined, false);
  for (let x = -30; x < 30; x += 4) b.box(1.8, 0.05, 0.3, '#fff6c9', x, -0.24, 7.4, 0.02, undefined, false);
  bunting(b, 6.4, -3.6, -30, 30, 0.65);
  bunting(b, 8.4, -4.8, -27, 33, 0.8);
  stringLights(b, 5.45, -2.9, -30, 30);
  clouds(b, -30);
  group.add(b.build());
  return { group, outdoor: true, npcSpots: [[-4.6, -3.2], [4.4, -3.6], [-9, -2.4], [8.5, -2.8]] };
}

function suburb(): World {
  const b = new Builder();
  const walls = ['#ffd9a8', '#bfe8ff', '#ffc9dd', '#d6f5b8', '#fff1a6', '#dccbff'];
  const roofs = ['#ff5a4d', '#3b82f6', '#9b5de5', '#18a999', '#ff8c2e'];
  for (let i = 0; i < 8; i++) {
    const x = -28 + i * 8;
    const wall = walls[i % walls.length];
    const roof = roofs[i % roofs.length];
    b.box(5.4, 4.3, 3.4, wall, x, 2.15, -9, 0.2);
    // Gable roof
    for (const s of [-1, 1]) b.box(3.75, 0.34, 4, roof, x + s * 1.55, 5.45, -9, 0.14, [0, 0, -s * 0.62]);
    b.add(cyl(2.9, 2.9, 3.3, 3), wall, x, 5.02, -9.02, [Math.PI / 2, Math.PI, 0], [1.02, 1, 0.55]);
    b.box(0.55, 1.4, 0.6, '#c65a43', x + 1.7, 6.1, -9.4, 0.08);
    b.box(1.25, 2.2, 0.18, '#ffffff', x, 1.15, -7.28, 0.1);
    b.box(0.98, 1.98, 0.14, roof, x, 1.08, -7.2, 0.08);
    b.add(sphere(0.08, 8), '#ffd02e', x + 0.3, 1.05, -7.08);
    for (const dx of [-1.75, 1.75]) windowUnit(b, x + dx, 2.1, -7.26, 1.05, 1.15, roof);
    windowUnit(b, x, 3.55, -7.26, 0.9, 0.75);
    if (i % 2 === 0) tree(b, x + 4, -7.4, '#ff9ecb', '#ffb8da', 1);
    else tree(b, x + 4, -7.8, '#3fbe52', '#55cf60', 1.05);
  }
  b.box(70, 0.3, 40, '#67cc4a', 0, -0.2, -15, 0.02, undefined, false);
  tiles(b, -32, 32, -2.6, 2.6, 1.3, ['#f4dfbd', '#eacfa6', '#f9e8c9'], '#b99a72', 0.02);
  b.box(70, 0.3, 20, '#5fc445', 0, -0.2, 12.6, 0.02, undefined, false);
  // White picket fence
  for (let x = -32; x < 32; x += 0.55) {
    b.box(0.22, 1.15, 0.12, '#ffffff', x, 0.6, -4.6, 0.05);
    b.add(cone(0.16, 0.25, 4), '#ffffff', x, 1.28, -4.6, [0, Math.PI / 4, 0], [1, 1, 0.55]);
  }
  for (const y of [0.4, 0.95]) b.box(64, 0.12, 0.1, '#ffffff', 0, y, -4.68, 0.03);
  // Tulips
  for (let i = 0; i < 170; i++) {
    const front = i % 3 === 0;
    const x = -30 + rand(i) * 60;
    const z = front ? 2.95 + rand(i + 7) * 0.9 : -3.9 + rand(i + 7) * 1;
    const h = 0.34 + rand(i + 2) * 0.22;
    b.add(cyl(0.025, 0.025, h, 6), '#2f9e3a', x, h / 2, z, undefined, undefined, false);
    b.add(sphere(0.12, 8), BRIGHTS[i % BRIGHTS.length], x, h + 0.08, z, undefined, [1, 1.25, 1], false);
    b.add(cone(0.07, 0.3, 5), '#43b84d', x + 0.08, 0.14, z, [0, 0, -0.5], undefined, false);
  }
  tree(b, -7.6, -3.4, '#ff8fc4', '#ffabd4', 1.15);
  // Lamp posts
  for (const x of [-12, 4.3, 18]) {
    b.add(cyl(0.09, 0.14, 3.8), '#35415a', x, 1.9, -3.1);
    b.box(0.55, 0.12, 0.55, '#35415a', x, 3.85, -3.1, 0.05);
    b.box(0.4, 0.5, 0.4, mat('#fff3b0', { emissive: 0.8 }), x, 4.18, -3.1, 0.12);
    b.add(cone(0.42, 0.34, 4), '#35415a', x, 4.6, -3.1, [0, Math.PI / 4, 0]);
  }
  clouds(b, -32);
  return { group: new THREE.Group().add(b.build()), outdoor: true, npcSpots: [[-4.8, -3], [5.6, -3.2], [-10, -1.8], [9, -2]] };
}

function chalkboard() {
  return card(8.4, 3.2, canvasTexture(1050, 400, (g, w, h) => {
    g.fillStyle = '#1f7a52';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.07)';
    for (let i = 0; i < 60; i++) g.fillRect(rand(i) * w, rand(i + 3) * h, 90 * rand(i + 5), 14);
    g.fillStyle = '#ffffff';
    g.font = '700 74px "Comic Sans MS", "Chalkboard", cursive';
    g.textAlign = 'center';
    g.fillText('Welcome, class!', w / 2, 110);
    g.font = '600 62px "Comic Sans MS", cursive';
    g.fillText('2 + 2 = 4      A B C', w / 2, 230);
    g.fillStyle = '#ffe66b';
    g.fillText('☆ Be kind ☆', w / 2, 335);
  }));
}

function classroom(): World {
  const b = new Builder();
  const group = new THREE.Group();
  // Wood floor
  for (let i = 0; i < 46; i++) {
    const z = -6 + i * 0.5;
    for (let k = 0; k < 8; k++) {
      const off = (i % 2) * 2.2;
      b.box(5.45, 0.1, 0.47, ['#d9964f', '#e3a35b', '#cf8c46'][(i + k) % 3], -22 + k * 5.5 + off, -0.06, z, 0.02, undefined, false);
    }
  }
  b.box(44, 11, 0.4, '#ffedba', 0, 5.4, -6.3, 0.02, undefined, false);
  b.box(44, 1.5, 0.45, '#7fd1c4', 0, 0.75, -6.2, 0.04, undefined, false);
  for (const s of [-1, 1]) {
    b.box(0.4, 11, 30, '#ffe2a3', s * 14, 5.4, 6, 0.02, undefined, false);
    for (const z of [-3, 2]) b.box(0.25, 2.8, 3, mat('#aee3ff', { emissive: 0.5 }), s * 13.75, 4.4, z, 0.08, undefined, false);
  }
  // Board
  b.box(8.8, 3.6, 0.2, '#b06a33', 0, 4, -6.05, 0.1);
  b.box(8.8, 0.18, 0.5, '#b06a33', 0, 2.12, -5.85, 0.06);
  for (let i = 0; i < 5; i++) b.add(cyl(0.05, 0.05, 0.36, 8), i % 2 ? '#ffffff' : '#ffe66b', -2 + i, 2.28, -5.7, [0, 0, Math.PI / 2]);
  const board = chalkboard();
  board.position.set(0, 4, -5.9);
  group.add(board);
  // Alphabet cards
  'ABCDEFGHIJKLMN'.split('').forEach((letter, i) => {
    const c = card(0.72, 0.85, canvasTexture(128, 150, (g, w, h) => {
      g.fillStyle = BRIGHTS[i % BRIGHTS.length];
      g.beginPath();
      g.roundRect(2, 2, w - 4, h - 4, 22);
      g.fill();
      g.fillStyle = '#fff';
      g.font = '900 96px Arial';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(letter, w / 2, h / 2 + 4);
    }));
    c.position.set(-5.85 + i * 0.9, 6.45, -6.08);
    group.add(c);
  });
  // Clock
  const clock = card(1.3, 1.3, canvasTexture(256, 256, (g) => {
    g.fillStyle = '#ff5a4d';
    g.beginPath(); g.arc(128, 128, 124, 0, 7); g.fill();
    g.fillStyle = '#fff';
    g.beginPath(); g.arc(128, 128, 104, 0, 7); g.fill();
    g.strokeStyle = '#222';
    g.lineWidth = 10;
    g.lineCap = 'round';
    g.beginPath(); g.moveTo(128, 128); g.lineTo(128, 56); g.moveTo(128, 128); g.lineTo(178, 150); g.stroke();
  }));
  clock.position.set(5.7, 4.9, -6.05);
  group.add(clock);
  // Bulletin board
  b.box(3.4, 2.4, 0.16, '#d9a05b', -6.6, 3.7, -6.05, 0.08);
  for (let i = 0; i < 9; i++) b.box(0.72, 0.56, 0.06, BRIGHTS[(i + 1) % BRIGHTS.length], -7.6 + (i % 3), 3.05 + Math.floor(i / 3) * 0.68, -5.93, 0.02, [0, 0, (rand(i) - 0.5) * 0.3]);
  // Desks and chairs
  const colors = ['#ff6b5e', '#3b9cff', '#ffc93c', '#4cd06a', '#b07cf7'];
  let n = 0;
  for (const z of [-3.9, -1.9]) {
    for (const x of z < -3 ? [-9, -6, -3.4, -1.15, 1.15, 3.4, 6, 9] : [-9, -6, -3.4, 3.4, 6, 9]) {
      const c = colors[n++ % colors.length];
      b.box(1.7, 0.16, 1, c, x, 1.15, z, 0.07);
      for (const sx of [-0.72, 0.72]) for (const sz of [-0.38, 0.38]) b.add(cyl(0.055, 0.055, 1.1, 8), '#8b93a7', x + sx, 0.55, z + sz);
      b.box(0.9, 0.12, 0.7, c, x, 0.65, z - 0.85, 0.05);
      b.box(0.9, 0.75, 0.12, c, x, 1.2, z - 1.18, 0.05);
      b.box(0.55, 0.05, 0.42, '#ffffff', x - 0.2, 1.26, z, 0.02, [0, rand(n) - 0.5, 0]);
    }
  }
  // Teacher desk, globe and waste bin
  b.box(2.4, 1.3, 1, '#b97a45', -4.2, 0.65, -5.1, 0.1);
  b.add(sphere(0.34), '#3b9cff', -4.7, 1.68, -5.1);
  b.add(sphere(0.2, 8), '#4cd06a', -4.6, 1.78, -4.85, undefined, [1, 0.8, 0.6]);
  // Ceiling beams and lights
  for (const z of [-4.6, -2]) {
    b.box(30, 0.2, 0.3, '#ffffff', 0, 8.75, z, 0.05, undefined, false);
    for (const x of [-9, -3, 3, 9]) b.box(2.4, 0.18, 1.1, mat('#ffffff', { emissive: 1 }), x, 8.6, z, 0.06, undefined, false);
  }
  group.add(b.build());
  return { group, outdoor: false, npcSpots: [[-4.8, -2.8], [4.7, -2.9], [-7.5, -1], [7.5, -1]] };
}

function schoolyard(): World {
  const b = new Builder();
  const group = new THREE.Group();
  // Brick school
  b.box(30, 8, 3, '#d96a4a', 0, 4, -9.5, 0.2);
  for (let row = 0; row < 19; row++) {
    for (let i = 0; i < 26; i++) {
      const x = -14.6 + i * 1.15 + (row % 2) * 0.55;
      b.box(1.02, 0.3, 0.1, ['#e3775a', '#cf5f43', '#dd6e50'][(row * 7 + i) % 3], x, 0.3 + row * 0.41, -7.98, 0.03, undefined, false);
    }
  }
  b.box(30.6, 0.5, 3.4, '#ffffff', 0, 8.15, -9.5, 0.15);
  b.box(7, 2.4, 3.2, '#e3775a', 0, 9.4, -9.4, 0.15);
  b.box(7.6, 0.4, 3.6, '#ffffff', 0, 10.75, -9.4, 0.12);
  for (const x of [-11.5, -8, -4.5, 4.5, 8, 11.5]) for (const y of [2.3, 5.5]) windowUnit(b, x, y, -7.9, 1.8, 1.7);
  b.box(3.4, 3.4, 0.25, '#ffffff', 0, 1.7, -7.92, 0.15);
  for (const s of [-1, 1]) b.box(1.45, 3, 0.2, '#2f8cff', s * 0.76, 1.55, -7.8, 0.1);
  const s = sign('BLOCKTOWN SCHOOL', '#2f62d9');
  s.scale.setScalar(2);
  s.position.set(0, 4.5, -7.75);
  group.add(s);
  // Ground, path and hopscotch
  b.box(70, 0.3, 50, '#e9cfa0', 0, -0.2, 6, 0.02, undefined, false);
  for (let x = -30; x < 30; x += 2.4) for (let z = -7; z < 8; z += 2.4) b.box(2.3, 0.05, 2.3, (x + z) % 4.8 < 2.4 ? '#f0d9ac' : '#eacf9e', x, -0.05, z, 0.02, undefined, false);
  const hop: Array<[number, number]> = [[0, 2.7], [0, 1.6], [-0.56, 0.5], [0.56, 0.5], [0, -0.6], [-0.56, -1.7], [0.56, -1.7], [0, -2.8]];
  hop.forEach(([x, z], i) => b.box(1.04, 0.06, 1.02, BRIGHTS[i % BRIGHTS.length], 3.1 + x, -0.01, z, 0.02, undefined, false));
  for (let x = -26; x <= 26; x += 6.5) tree(b, x + 2, -5.8, '#3fbe52', '#58d063', 0.95);
  bunting(b, 6.5, -4, -30, 30, 0.7);
  // Balloons
  for (const bx of [-6.2, 6.4, -14, 13]) {
    for (let i = 0; i < 4; i++) {
      const x = bx + (i - 1.5) * 0.5;
      const y = 4 + rand(i + bx) * 0.9;
      b.add(sphere(0.42), mat(BRIGHTS[(i + 2) % BRIGHTS.length], { rough: 0.25 }), x, y, -4.6, undefined, [1, 1.2, 1]);
      b.box(0.02, y - 1, 0.02, '#ffffff', (x + bx) / 2, (y + 0.6) / 2, -4.6, 0.005, [0, 0, -Math.atan((x - bx) / (y - 0.6))], false);
    }
    b.box(0.5, 0.7, 0.5, '#2f8cff', bx, 0.35, -4.6, 0.1);
  }
  clouds(b, -34);
  group.add(b.build());
  return { group, outdoor: true, npcSpots: [[-4.5, -3.4], [5.4, -3.2], [-9, -1.8], [8.6, -2.2]] };
}

export function buildWorld(location: Location): World {
  return { town, suburb, classroom, schoolyard }[location]();
}
