import * as THREE from 'three';
import type { Location } from '../../shared/types';
import { Builder, canvasTexture, card, cone, cyl, ico, mat, rand, sphere, torus } from './kit';

/** Drawing layers: people and the pavement, blurred background, blurred foreground. */
export const MAIN = 0, BACK = 1, FRONT = 2;

/** Pieces of street that repeat forever as the camera moves along it. */
interface Strip { pieces: THREE.Group[]; width: number }

export interface World {
  group: THREE.Group;
  outdoor: boolean;
  strips: Strip[];
  clouds: Strip | null;
  /** Things that pass close to the lens. */
  front: THREE.Group[];
}

/** Moves every strip so it surrounds x. The street has no end. */
export function follow(world: World, x: number, t: number) {
  const wrap = ({ pieces, width }: Strip, at: number, offset: number) => pieces.forEach((p, i) => {
    p.position.x = (i + pieces.length * Math.round((at / width - i) / pieces.length)) * width + offset;
  });
  for (const strip of world.strips) wrap(strip, x, 0);
  if (world.clouds) { const drift = t * 0.55; wrap(world.clouds, x - drift, drift); }
}

const onLayer = <T extends THREE.Object3D>(o: T, layer: number): T => { o.traverse((c) => c.layers.set(layer)); return o; };

/** Builds n pieces, each with a background part and a ground part. */
function strip(n: number, width: number, draw: (back: Builder, ground: Builder, i: number, extras: THREE.Group) => void): Strip {
  const pieces = Array.from({ length: n }, (_, i) => {
    const back = new Builder();
    const ground = new Builder();
    const extras = new THREE.Group();
    draw(back, ground, i, extras);
    const piece = new THREE.Group();
    piece.add(onLayer(new THREE.Group().add(back.build(), extras), BACK), onLayer(ground.build(), MAIN));
    return piece;
  });
  return { pieces, width };
}

const fronts = (...draws: Array<(b: Builder) => void>) => draws.map((draw) => {
  const b = new Builder();
  draw(b);
  return onLayer(b.build(), FRONT);
});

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

function bunting(b: Builder, y: number, z: number, from: number, to: number, sag = 0.5, span = 6) {
  for (let seg = from; seg < to; seg += span) {
    for (let i = 0; i < 12; i++) {
      const u = (i + 0.5) / 12;
      const x = seg + u * span;
      const yy = y - Math.sin(u * Math.PI) * sag;
      b.box(0.52, 0.035, 0.035, '#ffffff', x, yy + 0.02, z, 0.01, [0, 0, Math.cos(u * Math.PI) * -sag * 0.5], false);
      b.add(cone(0.2, 0.4, 3), BRIGHTS[i % BRIGHTS.length], x, yy - 0.2, z, [Math.PI, 0, 0], [1, 1, 0.2], false);
    }
  }
}

function stringLights(b: Builder, y: number, z: number, from: number, to: number, span = 5) {
  for (let seg = from; seg < to; seg += span) {
    for (let i = 0; i < 9; i++) {
      const u = (i + 0.5) / 9;
      const yy = y - Math.sin(u * Math.PI) * 0.45;
      b.box(span / 9 + 0.02, 0.025, 0.025, '#5b4a44', seg + u * span, yy + 0.08, z, 0.01, [0, 0, Math.cos(u * Math.PI) * -0.22], false);
      b.add(sphere(0.075, 8), mat(i % 2 ? '#fff2a8' : '#ffd25e', { emissive: 0.9 }), seg + u * span, yy, z, undefined, undefined, false);
    }
  }
}

function clouds(): Strip {
  const white = mat('#ffffff', { rough: 1, emissive: 0.5 });
  return strip(3, 52, (b, _g, piece) => {
    for (let i = 0; i < 9; i++) {
      const n = piece * 9 + i;
      const x = -24 + i * 5.6 + rand(n) * 3;
      const y = 9 + rand(n + 40) * 21;
      const s = 0.9 + rand(n + 9) * 1.1;
      for (const [dx, dy, r] of [[0, 0, 1.4], [1.4, -0.2, 1], [-1.4, -0.25, 1.05], [0.6, 0.7, 1], [-0.6, 0.55, 0.85]]) {
        b.add(ico(r, 2), white, x + dx * s, y + dy * s, -46, undefined, [s, s * 0.85, s * 0.5], false);
      }
    }
  });
}

/** Hills and rooftops far behind the street; they slide past slowly. */
function skyline(tints: string[], hill: string): Strip {
  return strip(3, 48, (b, _g, piece) => {
    for (let i = 0; i < 8; i++) {
      const n = piece * 8 + i;
      const h = 8 + rand(n) * 7;
      b.box(4.6, h, 3, tints[n % tints.length], -21 + i * 6, h / 2 - 1, -20 - rand(n + 4) * 4, 0.3, undefined, false);
      for (let k = 0; k < 6; k++) b.box(0.8, 1, 0.2, '#eaf6ff', -22.1 + i * 6 + (k % 2) * 2, 3 + Math.floor(k / 2) * 2.2, -18.2 - rand(n + 4) * 4, 0.05, undefined, false);
    }
    for (let i = 0; i < 4; i++) b.add(ico(9, 2), hill, -18 + i * 12, -3.5 + rand(i + piece * 4) * 2, -34, undefined, [1.3, 1, 0.5], false);
  });
}

/** Tiles with grout lines. */
function tiles(b: Builder, width: number, z0: number, z1: number, cols: number, colors: string[], grout: string, y = 0) {
  const size = width / cols;
  b.box(width, 0.2, z1 - z0, grout, 0, y - 0.13, (z0 + z1) / 2, 0.01, undefined, false);
  let i = 0;
  for (let c = 0; c < cols; c++) {
    for (let z = z0; z < z1 - 0.01; z += size) {
      const d = Math.min(size, z1 - z);
      b.box(size - 0.07, 0.08, d - 0.07, colors[(i++ * 7 + c) % colors.length], -width / 2 + (c + 0.5) * size, y - 0.03, z + d / 2, 0.025, undefined, false);
    }
  }
}

const lampPost = (b: Builder, x = 0, z = 0, color = '#2f3b54') => {
  b.add(cyl(0.11, 0.2, 5.4), color, x, 2.6, z);
  b.add(cyl(0.3, 0.36, 0.4), color, x, 0.1, z);
  b.box(0.7, 0.14, 0.7, color, x, 5.35, z, 0.05);
  b.box(0.5, 0.65, 0.5, mat('#fff3b0', { emissive: 0.8 }), x, 5.75, z, 0.12);
  b.add(cone(0.55, 0.42, 4), color, x, 6.25, z, [0, Math.PI / 4, 0]);
};
const bush = (b: Builder, leaf: string, leaf2: string, s = 1) => {
  for (const [x, y, z, r] of [[0, 0.35, 0, 0.55], [-0.55, 0.2, 0.1, 0.42], [0.55, 0.22, 0.05, 0.45], [0.1, 0.62, -0.1, 0.4]]) b.add(ico(r * s, 2), r > 0.44 ? leaf : leaf2, x * s, y * s, z * s);
  for (let i = 0; i < 7; i++) b.add(sphere(0.075 * s, 8), BRIGHTS[i % BRIGHTS.length], (rand(i) - 0.5) * 1.5 * s, (0.35 + rand(i + 5) * 0.5) * s, (0.4 + rand(i + 2) * 0.12) * s);
};

function town(): World {
  const W = 6.4;
  const walls = ['#ffe58a', '#a8ecc9', '#ffc2a1', '#a9d6ff', '#ffd0e4', '#fff0b3', '#d9c8ff'];
  const awnings = ['#ff4d5e', '#ffc61a', '#27b95b', '#2f8cff', '#ff7ac0'];
  const names = ['BAKERY', 'TOY SHOP', 'ICE CREAM', 'BOOKS', 'CANDY', 'PIZZA', 'FLOWERS', 'PETS', 'CAFE', 'SHOES', 'MUSIC'];
  const face = -4.7;
  const street = strip(12, W, (b, g, i, extras) => {
    tiles(g, W, -3.5, 3, 4, ['#fdeccb', '#f8e2b8', '#fbe7c0', '#fff2d6'], '#c9a271');
    tiles(b, W, -4.9, -3.4, 4, ['#f3dcae', '#ecd3a2'], '#c9a271');
    for (let k = 0; k < 7; k++) g.box(W / 7 - 0.06, 0.36, 0.5, (k + i) % 2 ? '#d8452f' : '#c43a28', -W / 2 + (k + 0.5) * (W / 7), -0.06, 3.27, 0.07);
    g.box(W, 0.2, 18, '#77809a', 0, -0.36, 12.5, 0.01, undefined, false);
    g.box(2.2, 0.05, 0.3, '#fff6c9', 0, -0.24, 7, 0.02, undefined, false);

    if (i % 4 === 3) {
      // A little park between the shops: trees, a hedge and open sky
      b.box(W, 0.3, 8, '#67cc4a', 0, -0.1, -8.6, 0.02, undefined, false);
      b.box(W, 1.5, 0.8, '#35b44a', 0, 0.75, -5.2, 0.3);
      tree(b, -1.5, -7, '#3fbe52', '#58d063', 1.45);
      tree(b, 1.9, -7.8, '#ff9ecb', '#ffb8da', 1.35);
      b.box(2.4, 0.2, 0.7, '#c98a4b', 0.6, 0.85, -4.1, 0.06);
      b.box(2.4, 0.75, 0.14, '#c98a4b', 0.6, 1.35, -4.42, 0.06);
      for (const x of [-0.3, 1.5]) b.box(0.16, 0.8, 0.6, '#39455c', x, 0.4, -4.1, 0.04);
    } else {
      const tall = i % 3 === 1;
      const h = tall ? 9.8 : 6.7 + (i % 2) * 0.4;
      const a = awnings[i % awnings.length];
      b.box(W - 0.12, h, 3, walls[i % walls.length], 0, h / 2, face - 1.5, 0.16);
      b.box(W + 0.05, 0.45, 3.3, '#ffffff', 0, h + 0.1, face - 1.5, 0.15);
      b.box(W - 0.15, 0.6, 0.22, '#d9a77a', 0, 0.3, face, 0.08);
      // The shade an awning throws on the wall
      b.box(W - 0.5, 0.75, 0.05, mat('#3a2a4a', { opacity: 0.28 }), 0, 4.15, face + 0.04, 0.01, undefined, false);
      // Door, just taller than a person
      b.box(2, 4.2, 0.24, '#ffffff', -1.95, 2.1, face, 0.12);
      b.box(1.6, 3.85, 0.16, awnings[(i + 3) % awnings.length], -1.95, 1.95, face + 0.1, 0.08);
      b.box(1.15, 2.2, 0.12, mat('#9fdcff', { rough: 0.1, metal: 0.15, emissive: 0.15 }), -1.95, 2.55, face + 0.18, 0.06);
      b.add(sphere(0.1, 10), '#ffc61a', -1.32, 1.75, face + 0.26);
      windowUnit(b, 1.1, 2.4, face, 3.2, 2.3);
      for (let k = 0; k < 6; k++) b.add(ico(0.3, 1), BRIGHTS[(k + i) % BRIGHTS.length], -0.2 + k * 0.52, 1.6, face + 0.14);
      awning(b, 0, 4.75, face, W - 0.3, a);
      const s = sign(names[i % names.length], awnings[(i + 2) % awnings.length]);
      s.scale.setScalar(1.45);
      s.position.set(0, 5.75, face + 0.12);
      extras.add(s);
      if (tall) for (const x of [-1.6, 1.6]) windowUnit(b, x, 7.9, face, 1.35, 1.7, awnings[(i + 1) % awnings.length]);
      topiary(b, 3.05, -4.15, 1.35);
      if (i % 2) { b.box(0.95, 1.25, 0.1, '#5a4030', -0.45, 0.72, -4.05, 0.05, [-0.18, 0, 0]); b.box(0.75, 0.95, 0.06, '#2c3d35', -0.45, 0.75, -3.99, 0.02, [-0.18, 0, 0]); }
    }
    bunting(b, 7.3, -3.6, -W / 2, W / 2 - 0.1, 0.7, W);
    stringLights(b, 6.4, -3.3, -W / 2, W / 2 - 0.1, W);
  });
  return {
    group: new THREE.Group(), outdoor: true, clouds: clouds(),
    strips: [street, skyline(['#a9c9ee', '#b9d3f2', '#c7bfe8', '#a7d8e0'], '#8fd0a0')],
    front: fronts(
      (b) => lampPost(b),
      (b) => { b.box(1.5, 0.55, 0.6, '#c65a43', 0, 0.1, 0, 0.1); bush(b, '#2fa844', '#49c85a', 0.75); },
      (b) => { for (let i = 0; i < 9; i++) flower(b, (rand(i) - 0.5) * 1.6, (rand(i + 4) - 0.5) * 0.4, i, 1.45); },
      (b) => { b.add(cyl(0.07, 0.09, 4.4), '#8a93a8', 0, 2, 0); b.box(1.25, 0.5, 0.1, '#1fa35b', 0.35, 4.1, 0, 0.06); },
    ),
  };
}

function suburb(): World {
  const W = 9;
  const walls = ['#ffd9a8', '#bfe8ff', '#ffc9dd', '#d6f5b8', '#fff1a6', '#dccbff'];
  const roofs = ['#ff5a4d', '#3b82f6', '#9b5de5', '#18a999', '#ff8c2e'];
  const street = strip(9, W, (b, g, i) => {
    const wall = walls[i % walls.length];
    const roof = roofs[i % roofs.length];
    const z = -7;
    b.box(6.4, 4.9, 3.4, wall, -0.6, 2.45, z - 1.7, 0.2);
    for (const s of [-1, 1]) b.box(4.35, 0.38, 4.2, roof, -0.6 + s * 1.82, 6.15, z - 1.7, 0.15, [0, 0, -s * 0.62]);
    b.add(cyl(3.4, 3.4, 3.3, 3), wall, -0.6, 5.7, z - 1.72, [Math.PI / 2, Math.PI, 0], [1.02, 1, 0.55]);
    b.box(0.7, 1.7, 0.7, '#c65a43', 1.4, 7, z - 2, 0.08);
    b.box(1.95, 4.05, 0.2, '#ffffff', -0.6, 2.0, z + 0.05, 0.1);
    b.box(1.6, 3.75, 0.16, roof, -0.6, 1.88, z + 0.14, 0.08);
    b.add(sphere(0.1, 10), '#ffd02e', -0.05, 1.7, z + 0.28);
    b.box(2.6, 0.3, 1.2, '#e8d9c0', -0.6, 0.1, z + 0.6, 0.06);
    for (const dx of [-2.75, 1.55]) windowUnit(b, dx, 2.6, z + 0.03, 1.25, 1.7, roof);
    windowUnit(b, -0.6, 5.6, z + 0.03, 1.0, 0.95);
    if (i % 2) tree(b, 3.7, -6.3, '#3fbe52', '#55cf60', 1.45);
    else tree(b, 3.7, -6.3, '#ff9ecb', '#ffb8da', 1.45);
    b.box(W, 0.3, 12, '#67cc4a', 0, -0.17, -9.6, 0.01, undefined, false);
    // Picket fence with a gap for the path
    for (let x = -W / 2 + 0.3; x < W / 2; x += 0.6) {
      if (Math.abs(x + 0.6) < 0.9) continue;
      b.box(0.3, 1.5, 0.13, '#ffffff', x, 0.78, -4.1, 0.05);
      b.add(cone(0.22, 0.32, 4), '#ffffff', x, 1.67, -4.1, [0, Math.PI / 4, 0], [1, 1, 0.5]);
    }
    for (const y of [0.5, 1.15]) for (const [x, w] of [[-3, 3], [2.4, 4.2]]) b.box(w, 0.15, 0.1, '#ffffff', x, y, -4.18, 0.03);
    // Mailbox
    b.box(0.14, 1.5, 0.14, '#8a5a33', -2, 0.75, -3.75, 0.03);
    b.box(0.55, 0.48, 0.85, roof, -2, 1.65, -3.7, 0.18);
    for (let k = 0; k < 16; k++) flower(b, -W / 2 + rand(k + i * 20) * W, -3.85 + rand(k + 7 + i * 20) * 0.3, k + i);
    b.box(W, 0.2, 1, '#67cc4a', 0, -0.12, -3.75, 0.01, undefined, false);
    if (i % 2) lampPost(b, 4.2, -3.8, '#35415a');
    tiles(g, W, -3.3, 2.7, 6, ['#f4dfbd', '#eacfa6', '#f9e8c9'], '#b99a72');
    g.box(W, 0.24, 14, '#5fc445', 0, -0.12, 9.7, 0.01, undefined, false);
    for (let k = 0; k < 9; k++) flower(g, -W / 2 + rand(k + i * 31) * W, 3 + rand(k + 3 + i * 31) * 0.4, k);
  });
  return {
    group: new THREE.Group(), outdoor: true, clouds: clouds(),
    strips: [street, skyline(['#b9d9c0', '#c7dff2', '#d3c9ee', '#bfe3d3'], '#7fcf8a')],
    front: fronts(
      (b) => { for (const x of [-0.75, -0.25, 0.25, 0.75]) { b.box(0.32, 1.1, 0.12, '#ffffff', x, 0.35, 0, 0.05); b.add(cone(0.23, 0.3, 4), '#ffffff', x, 1.03, 0, [0, Math.PI / 4, 0], [1, 1, 0.5]); } b.box(2.1, 0.14, 0.1, '#ffffff', 0, 0.45, -0.08, 0.03); },
      (b) => { b.add(cyl(0.34, 0.46, 7), '#8a5a33', 0, 3.2, 0); b.add(ico(0.7, 1), '#3fbe52', 0.6, 5.7, 0); },
      (b) => bush(b, '#2fa844', '#5ad06a', 0.65),
      (b) => { for (let i = 0; i < 9; i++) flower(b, (rand(i) - 0.5) * 1.6, (rand(i + 4) - 0.5) * 0.4, i, 1.45); },
    ),
  };
}

function flower(b: Builder, x: number, z: number, n: number, s = 1.2) {
  const h = (0.34 + rand(n + 2) * 0.22) * s;
  b.add(cyl(0.025 * s, 0.025 * s, h, 6), '#2f9e3a', x, h / 2, z, undefined, undefined, false);
  b.add(sphere(0.12 * s, 8), BRIGHTS[n % BRIGHTS.length], x, h + 0.08, z, undefined, [1, 1.25, 1], false);
  b.add(cone(0.07 * s, 0.3 * s, 5), '#43b84d', x + 0.08, 0.14 * s, z, [0, 0, -0.5], undefined, false);
}

function board(lines: string[]) {
  return card(6.6, 2.9, canvasTexture(1050, 460, (g, w, h) => {
    g.fillStyle = '#1f7a52';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.07)';
    for (let i = 0; i < 60; i++) g.fillRect(rand(i) * w, rand(i + 3) * h, 90 * rand(i + 5), 14);
    g.textAlign = 'center';
    lines.forEach((line, i) => {
      g.fillStyle = i === lines.length - 1 ? '#ffe66b' : '#ffffff';
      g.font = `700 ${i ? 68 : 84}px "Comic Sans MS", "Chalkboard", cursive`;
      g.fillText(line, w / 2, 125 + i * 120, w - 60);
    });
  }));
}

function classroom(): World {
  const W = 9;
  const face = -4.8;
  const colors = ['#ff6b5e', '#3b9cff', '#ffc93c', '#4cd06a', '#b07cf7'];
  const desk = (b: Builder, x: number, z: number, n: number) => {
    const c = colors[n % colors.length];
    b.box(2, 0.18, 1.1, c, x, 1.6, z, 0.07);
    for (const sx of [-0.85, 0.85]) for (const sz of [-0.42, 0.42]) b.add(cyl(0.06, 0.06, 1.55, 8), '#8b93a7', x + sx, 0.78, z + sz);
    b.box(0.6, 0.06, 0.46, '#ffffff', x - 0.3, 1.72, z, 0.02, [0, rand(n) - 0.5, 0]);
    b.box(0.5, 0.2, 0.36, colors[(n + 2) % colors.length], x + 0.5, 1.8, z, 0.04);
  };
  const room = strip(8, W, (b, g, i, extras) => {
    for (let k = 0; k < 16; k++) for (let c = 0; c < 2; c++) g.box(W / 2 - 0.05, 0.1, 0.56, ['#d9964f', '#e3a35b', '#cf8c46'][(k + c + i) % 3], -W / 4 + (c * W) / 2, -0.06, -3.2 + k * 0.6, 0.02, undefined, false);
    b.box(W, 0.1, 2, '#c98a48', 0, -0.06, -4.2, 0.01, undefined, false);
    b.box(W, 11, 0.4, '#ffedba', 0, 5.4, face - 0.3, 0.01, undefined, false);
    b.box(W, 1.7, 0.46, '#7fd1c4', 0, 0.85, face - 0.25, 0.02, undefined, false);
    b.box(W, 0.16, 0.5, '#ffffff', 0, 1.75, face - 0.23, 0.02, undefined, false);
    if (i % 2 === 0) {
      b.box(7, 3.3, 0.2, '#b06a33', 0, 4, face - 0.04, 0.1);
      b.box(7, 0.2, 0.5, '#b06a33', 0, 2.3, face + 0.12, 0.06);
      const c = board([['Welcome, class!', '2 + 2 = 4     A B C', '☆ Be kind ☆'], ['Today: SCIENCE', 'water + ice = cold', '☆ No running ☆'], ['MATH QUIZ', '7 × 8 = ?', '☆ Good luck ☆']][(i / 2) % 3]);
      c.position.set(0, 4, face + 0.09);
      extras.add(c);
      desk(b, -3.1, -3.95, i); desk(b, 3.1, -3.95, i + 1);
    } else {
      windowUnit(b, -2, 4.1, face, 2.7, 3);
      // Shelves full of books
      b.box(3.4, 3.6, 0.7, '#b97a45', 2.2, 1.9, face + 0.2, 0.08);
      for (let row = 0; row < 3; row++) {
        b.box(3.1, 0.95, 0.1, '#7d4d28', 2.2, 0.85 + row * 1.12, face + 0.52, 0.02);
        for (let k = 0; k < 9; k++) b.box(0.24, 0.55 + rand(k + row * 9 + i) * 0.3, 0.3, BRIGHTS[(k * 3 + row + i) % BRIGHTS.length], 0.95 + k * 0.31, 0.75 + row * 1.12, face + 0.6, 0.03);
      }
      b.add(sphere(0.42), '#3b9cff', 1.4, 4.2, face + 0.25);
      b.add(sphere(0.25, 8), '#4cd06a', 1.5, 4.32, face + 0.5, undefined, [1, 0.8, 0.6]);
      desk(b, -2, -3.95, i + 2);
    }
    for (let k = 0; k < 9; k++) b.box(0.78, 0.9, 0.06, BRIGHTS[(k + i) % BRIGHTS.length], -4 + k, 6.6, face - 0.06, 0.08, [0, 0, (rand(k + i) - 0.5) * 0.12]);
    b.box(W, 0.2, 0.3, '#ffffff', 0, 9.3, -3.4, 0.02, undefined, false);
    b.box(3, 0.18, 1.3, mat('#ffffff', { emissive: 1 }), 0, 9.1, -3.4, 0.06, undefined, false);
  });
  return {
    group: new THREE.Group(), outdoor: false, clouds: null, strips: [room],
    front: fronts(
      (b) => { b.box(1.3, 0.14, 0.7, '#3b9cff', 0, 0.75, 0, 0.06); b.box(0.45, 0.3, 0.34, '#ff6b5e', -0.2, 0.95, 0, 0.04); b.add(cyl(0.09, 0.09, 0.32), '#ffc93c', 0.35, 0.96, 0); },
      (b) => { b.add(cyl(0.36, 0.26, 0.55), '#e8734a', 0, 0.2, 0); for (let i = 0; i < 7; i++) b.add(cone(0.13, 1.1, 5), i % 2 ? '#35b44a' : '#49c85a', Math.sin(i) * 0.22, 0.85, Math.cos(i) * 0.15, [0, 0, -Math.sin(i) * 0.6]); },
      (b) => { b.box(0.9, 1.0, 0.12, '#ffc93c', 0, 0.75, 0, 0.06); for (const x of [-0.38, 0.38]) b.add(cyl(0.05, 0.05, 1.6, 8), '#8b93a7', x, 0.2, 0); },
    ),
  };
}

function schoolyard(): World {
  const W = 9;
  const face = -5.4;
  const yard = strip(8, W, (b, g, i, extras) => {
    const main = i % 4 === 0;
    const h = main ? 9.5 : 7.2;
    if (i % 4 === 2) {
      // Playground: slide and climbing frame against the sky
      b.box(W, 0.3, 9, '#67cc4a', 0, -0.12, -8.2, 0.01, undefined, false);
      for (const x of [-2.6, -0.8]) for (const z of [-7.4, -6]) b.add(cyl(0.11, 0.11, 4.6), '#2f8cff', x, 2.3, z);
      b.box(2.2, 0.2, 1.8, '#ffd02e', -1.7, 2.9, -6.7, 0.06);
      b.add(cone(1.8, 1.4, 4), '#ff4d5e', -1.7, 5.2, -6.7, [0, Math.PI / 4, 0]);
      b.box(3.6, 0.16, 1.1, '#ff9a2e', 0.75, 1.55, -6.7, 0.06, [0, 0, -0.75]);
      tree(b, 3.4, -7.5, '#3fbe52', '#58d063', 1.4);
    } else {
      b.box(W, h, 3, '#d96a4a', 0, h / 2, face - 1.5, 0.1);
      for (let row = 0; row < Math.floor(h / 0.5) - 1; row++) for (let k = 0; k < 6; k++) b.box(1.36, 0.4, 0.1, ['#e3775a', '#cf5f43', '#dd6e50'][(row * 7 + k * 2) % 3], -W / 2 + 0.75 + k * 1.5 + (row % 2) * 0.55 - 0.25, 0.35 + row * 0.5, face + 0.02, 0.03, undefined, false);
      b.box(W + 0.05, 0.5, 3.4, '#ffffff', 0, h + 0.1, face - 1.5, 0.12);
      if (main) {
        b.box(3.7, 4.4, 0.26, '#ffffff', 0, 2.2, face + 0.08, 0.12);
        for (const s of [-1, 1]) { b.box(1.6, 4, 0.2, '#2f8cff', s * 0.84, 2.05, face + 0.2, 0.1); b.box(0.9, 1.5, 0.1, mat('#9fdcff', { emissive: 0.15 }), s * 0.84, 2.9, face + 0.3, 0.05); }
        const s = sign('BLOCKTOWN SCHOOL', '#2f62d9');
        s.scale.setScalar(2.1);
        s.position.set(0, 5.6, face + 0.3);
        extras.add(s);
        for (const x of [-3.4, 3.4]) windowUnit(b, x, 3, face + 0.05, 1.5, 2.1);
      } else for (const x of [-2.9, 0, 2.9]) windowUnit(b, x, 3.1, face + 0.05, 1.8, 2.2);
      if (i % 2) topiary(b, -4.2, -4.4, 1.3);
    }
    if (i % 3 === 1) for (let k = 0; k < 4; k++) b.add(sphere(0.46), mat(BRIGHTS[(k + i) % BRIGHTS.length], { rough: 0.25 }), 3.2 + (k - 1.5) * 0.55, 4.7 + rand(k + i) * 0.9, -4.4, undefined, [1, 1.2, 1]);
    b.box(W, 0.2, 2.2, '#e0c594', 0, -0.12, -4.4, 0.01, undefined, false);
    tiles(g, W, -3.4, 4, 4, ['#f0d9ac', '#eacf9e', '#f5e1b9'], '#cfae77');
    g.box(W, 0.2, 12, '#e3c893', 0, -0.13, 10, 0.01, undefined, false);
    if (i % 2) [[-1.1, 0], [0, 0], [1.1, -0.55], [1.1, 0.55], [2.2, 0]].forEach(([x, z], k) => g.box(1.02, 0.05, 1.0, BRIGHTS[k % BRIGHTS.length], x, 0.01, 1.9 + z, 0.02, undefined, false));
    bunting(b, 7.4, -3.7, -W / 2, W / 2 - 0.1, 0.8, W / 2);
  });
  return {
    group: new THREE.Group(), outdoor: true, clouds: clouds(),
    strips: [yard, skyline(['#b9d3f2', '#c9d9ee', '#d8cdea', '#bcdfe6'], '#8fd0a0')],
    front: fronts(
      (b) => bush(b, '#2fa844', '#5ad06a', 0.65),
      (b) => { b.add(cyl(0.08, 0.1, 6.4), '#c9d2e3', 0, 3, 0); b.box(1.6, 0.95, 0.06, '#ff4d5e', 0.85, 5.4, 0, 0.03); },
      (b) => { for (let i = 0; i < 3; i++) b.add(torus(0.42, 0.06), '#2f8cff', (i - 1) * 0.55, 0.35, 0); },
    ),
  };
}

export function buildWorld(location: Location): World {
  const w = { town, suburb, classroom, schoolyard }[location]();
  for (const s of w.strips) w.group.add(...s.pieces);
  if (w.clouds) w.group.add(...w.clouds.pieces);
  w.group.add(...w.front);
  return w;
}
