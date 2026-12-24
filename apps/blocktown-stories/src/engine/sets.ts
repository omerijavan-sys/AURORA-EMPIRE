import * as THREE from 'three';
import { PLACE_SIGNS } from '../../shared/things';
import type { Location } from '../../shared/types';
import { extra, type Extra, type Pose } from './crowd';
import { Builder, canvasTexture, card, cone, cyl, ico, mat, rand, sphere, torus } from './kit';
import { BRIGHTS, GLASS, bunting, distance, hedge, lawn, paving, roofs, sash, sheet, strip, topiary, tree, tulip, type World } from './worlds';

/** The bakery, somebody's living room and the town hall. */
const W = 8, BACK = -6.4, FRONT = 7.4, HIGH = 7.3;
const DEEP = FRONT - BACK, MID = (FRONT + BACK) / 2;

interface Room { key: string; wall: string; low: string; floor: (g: CanvasRenderingContext2D, w: number, h: number) => void; draw: (b: Builder, i: number, extras: THREE.Group, own: Extra[]) => void }
function room({ key, wall, low, floor, draw }: Room): World {
  const people: Extra[] = [];
  const inside = strip(7, W, people, (b, i, extras, own) => {
    extras.add(sheet(`floor-${key}`, W, DEEP, 0, 0, MID, 1024, floor), sheet(`ceiling-${key}`, W, DEEP, 0, HIGH, MID, 64, (g, w, h) => { g.fillStyle = '#f4efe6'; g.fillRect(0, 0, w, h); }, false));
    for (const z of [BACK - 0.15, FRONT + 0.15]) {
      const face = z < 0 ? 1 : -1;
      b.box(W, HIGH, 0.3, wall, 0, HIGH / 2, z, 0.01, undefined, false);
      b.box(W, 1.7, 0.34, low, 0, 0.85, z + face * 0.02, 0.01, undefined, false);
      b.box(W, 0.14, 0.4, '#ffffff', 0, 1.75, z + face * 0.05, 0.02, undefined, false);
    }
    draw(b, i, extras, own);
  });
  const end = (side: 1 | -1) => {
    const b = new Builder();
    b.box(DEEP, HIGH, 0.3, wall, 0, HIGH / 2, -0.15, 0.01, undefined, false);
    b.box(DEEP, 1.7, 0.34, low, 0, 0.85, -0.13, 0.01, undefined, false);
    for (const x of [-4, 0, 4]) sash(b, x, 4, 0, 2.2, 2.5, undefined, 3);
    const g = b.build();
    const turned = new THREE.Group().add(g);
    g.rotation.y = (-side * Math.PI) / 2;
    g.position.z = MID;
    return turned;
  };
  return { group: new THREE.Group(), outdoor: false, strips: [inside], roofs: null, people, ends: [end(-1), end(1)] };
}

function loaf(b: Builder, x: number, y: number, z: number, n: number) {
  if (n % 3 === 0) for (let k = -2; k <= 2; k++) b.add(sphere(0.13 - Math.abs(k) * 0.02, 8), k % 2 ? '#e0983f' : '#c9782a', x + k * 0.11, y + 0.1 - Math.abs(k) * 0.025, z);
  else if (n % 3 === 1) { b.add(sphere(0.2, 10), '#d08a3c', x, y + 0.12, z, undefined, [1.5, 0.8, 0.9]); for (let k = -1; k <= 1; k++) b.box(0.04, 0.03, 0.2, '#f3d7a4', x + k * 0.13, y + 0.27, z, 0.01, [0, 0.5, 0], false); }
  else { b.add(cyl(0.2, 0.16, 0.2, 14), '#ffffff', x, y + 0.1, z); b.add(sphere(0.21, 10), ['#f7a9cb', '#8a4a2a', '#ffe08a'][n % 9 === 2 ? 0 : n % 9 === 5 ? 1 : 2], x, y + 0.24, z, undefined, [1, 0.7, 1]); }
}

export const bakery = (): World => room({
  key: 'bakery', wall: '#ffe2bd', low: '#d9764a',
  floor: (g, w, h) => { const n = 8, s = w / n; for (let y = 0; y * s < h; y++) for (let x = 0; x < n; x++) { g.fillStyle = (x + y) % 2 ? '#fff6e6' : '#eab68a'; g.fillRect(x * s, y * s, s, s); } },
  draw: (b, i, extras, own) => {
    // Shelves of bread along the wall
    for (const y of [2.5, 3.55, 4.6]) {
      b.box(6.4, 0.12, 0.8, '#a8703c', 0, y, BACK + 0.45, 0.03);
      for (let k = 0; k < 11; k++) loaf(b, -2.9 + k * 0.58, y + 0.06, BACK + 0.45, k + i + Math.round(y));
    }
    for (const x of [-3.2, 3.2]) b.box(0.14, 3.2, 0.8, '#8a5a34', x, 3.4, BACK + 0.45, 0.03);
    // The counter, glass on top, cakes inside
    b.box(W, 1.35, 1.1, '#c9622e', 0, 0.68, -4.0, 0.03);
    b.box(W, 0.12, 1.3, '#fff2dc', 0, 1.42, -4.0, 0.03);
    for (let k = 0; k < 7; k++) b.box(0.5, 0.9, 0.05, k % 2 ? '#e27b45' : '#f6d3a8', -3.4 + k * 1.13, 0.7, -3.43, 0.02, undefined, false);
    for (let k = 0; k < 9; k++) loaf(b, -3.5 + k * 0.86, 1.48, -3.85, k * 2 + i);
    b.box(1.2, 0.8, 0.7, '#4a5570', 2.6, 1.9, -4.2, 0.06);
    for (const x of [-2, 2]) { b.add(cyl(0.02, 0.02, 1.4, 5), '#3b3b44', x, 6.6, -2.6, undefined, undefined, false); b.add(cone(0.5, 0.45, 18), BRIGHTS[(i + (x > 0 ? 1 : 0)) % 6], x, 5.8, -2.6, undefined, undefined, false); b.add(sphere(0.18, 10), mat('#fff0a0', { emissive: 0.9 }), x, 5.58, -2.6, undefined, undefined, false); }
    const menu = card(2.5, 1.2, canvasTexture(500, 240, (g, w, h) => { g.fillStyle = '#2b2320'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffe08a'; g.textAlign = 'center'; g.font = '900 60px Nunito, Arial'; g.fillText('FRESH TODAY', w / 2, 74); g.fillStyle = '#fff'; g.font = '700 44px Nunito, Arial'; g.fillText('croissant  $2', w / 2, 142); g.fillText('cake  $5', w / 2, 200); }));
    menu.position.set(0, 5.75, BACK + 0.08);
    extras.add(menu);
    own.push(extra(i * 6 + 700, (['wave', 'arms', 'think'] as Pose[])[i % 3], -1.4, -5.15, 0));
    if (i % 2) own.push(extra(i * 6 + 701, 'phone', 2.9, -2.6, -0.9));
  },
});

export const home = (): World => room({
  key: 'home', wall: '#bfe3e8', low: '#ffffff',
  floor: paving(20, 2, ['#c98f56', '#d39a62', '#bf854d', '#d8a26c'], '#946033', 17),
  draw: (b, i, extras, own) => {
    const c = ['#e2574c', '#4f8fe0', '#f2b84b'][i % 3];
    // Sofa with cushions
    b.box(4, 0.75, 1.5, c, -0.4, 0.62, -4.7, 0.2);
    b.box(4, 1.5, 0.5, c, -0.4, 1.45, -5.4, 0.2);
    for (const s of [-1, 1]) b.box(0.55, 1.2, 1.6, c, -0.4 + s * 2.1, 0.85, -4.7, 0.2);
    for (const s of [-1, 1]) b.box(0.8, 0.75, 0.3, s < 0 ? '#ffe14a' : '#ffffff', -0.4 + s * 1.2, 1.4, -4.95, 0.14, [-0.2, 0, s * 0.15]);
    // Lamp, plant, pictures, window
    b.add(cyl(0.05, 0.05, 3, 8), '#6b4423', 2.7, 1.5, -5.2); b.add(cyl(0.4, 0.65, 0.75, 18), mat('#ffe9a8', { emissive: 0.5 }), 2.7, 3.2, -5.2);
    b.add(cyl(0.34, 0.26, 0.6, 14), '#d2603a', 3.6, 0.3, -5.3); for (let k = 0; k < 6; k++) b.add(ico(0.34, 1), k % 2 ? '#2f9e3f' : '#4fc058', 3.6 + Math.cos(k) * 0.3, 1.1 + (k % 3) * 0.3, -5.3 + Math.sin(k) * 0.2);
    if (i % 2) { sash(b, -0.4, 4.2, BACK, 2.6, 2.1, undefined, 3); for (const s of [-1, 1]) b.box(0.6, 2.9, 0.14, '#f7a9cb', -0.4 + s * 1.75, 4.1, BACK + 0.14, 0.06); }
    else for (const [x, y, k] of [[-1.7, 4.3, 0], [-0.3, 4.6, 1], [1.1, 4.2, 2]]) {
      b.box(1.1, 1.3, 0.1, '#a8703c', x, y, BACK + 0.06, 0.03);
      const p = card(0.9, 1.1, canvasTexture(90, 110, (g) => { g.fillStyle = ['#ffd9a8', '#cfeaff', '#ffe0ee'][k]; g.fillRect(0, 0, 90, 110); g.fillStyle = BRIGHTS[(k + i) % 6]; g.beginPath(); g.arc(45, 92, 30, Math.PI, 0); g.fill(); g.fillStyle = '#e8ae7c'; g.fillRect(27, 32, 36, 34); g.fillStyle = '#2a1c16'; g.fillRect(25, 24, 40, 13); g.fillRect(36, 48, 5, 6); g.fillRect(50, 48, 5, 6); }));
      p.position.set(x, y, BACK + 0.12);
      extras.add(p);
    }
    extras.add(sheet('rug', 6.4, 4.2, 0, 0.015, -0.6, 512, (g, w, h) => { g.fillStyle = '#e2574c'; g.beginPath(); g.roundRect(0, 0, w, h, 40); g.fill(); g.strokeStyle = '#fff2dc'; g.lineWidth = 16; for (const k of [30, 70]) { g.beginPath(); g.roundRect(k, k, w - k * 2, h - k * 2, 26); g.stroke(); } }));
    void own;
  },
});

export function townHall(): World {
  const wide = 15, face = -6.4;
  const people: Extra[] = [];
  const near = strip(6, wide, people, (b, i, extras, own) => {
    extras.add(sheet('hall-stone', wide, 14, 0, 0, 2.6, 1024, paving(12, 9, ['#e9e2d0', '#ddd5c3', '#f0eadb', '#d5cdba'], '#9d9484', 23)), lawn(wide, 14, -11));
    const wall = '#fbf3e2', stone = '#ffffff', blue = '#3b5b8f';
    b.box(11, 6.6, 5, wall, 0, 3.7, face - 2.6, 0.03);
    b.box(11.6, 0.45, 5.6, stone, 0, 7.05, face - 2.6, 0.05);
    for (let k = 0; k < 4; k++) b.box(7 - k * 0.35, 0.2, 2 - k * 0.42, '#d8cfbf', 0, 0.1 + k * 0.2, face + 1.1 - k * 0.2, 0.03);
    for (const x of [-2.7, -0.95, 0.95, 2.7]) { b.add(cyl(0.26, 0.3, 5, 18), stone, x, 3.2, face + 0.75); b.box(0.8, 0.25, 0.8, stone, x, 5.8, face + 0.75, 0.03); b.box(0.8, 0.22, 0.8, stone, x, 0.85, face + 0.75, 0.03); }
    const gable = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-3.6, 0), new THREE.Vector2(3.6, 0), new THREE.Vector2(0, 1.7)]), { depth: 1.5, bevelEnabled: false });
    b.box(7, 0.4, 1.7, stone, 0, 6.1, face + 0.6, 0.03);
    b.add(gable, stone, 0, 6.3, face - 0.2);
    b.box(1.7, 3.2, 0.16, '#7a4e2c', 0, 2.3, face + 0.02, 0.03); b.box(0.06, 3.1, 0.2, '#4a2f1a', 0, 2.3, face + 0.04, 0.01);
    for (const x of [-4.4, 4.4]) for (const y of [2.4, 5]) sash(b, x, y, face - 0.08, 1.2, 1.6, blue);
    // Clock tower
    b.box(2.4, 3.4, 2.4, wall, 0, 8.9, face - 2.4, 0.03); b.add(cone(2.1, 2.2, 4), blue, 0, 11.7, face - 2.4, [0, Math.PI / 4, 0]);
    b.add(cyl(0.8, 0.8, 0.12, 28), stone, 0, 9.2, face - 1.16, [Math.PI / 2, 0, 0]); b.add(torus(0.8, 0.08), '#ffc61a', 0, 9.2, face - 1.1); b.box(0.08, 0.6, 0.05, '#23262f', 0, 9.45, face - 1.05, 0.01); b.box(0.45, 0.08, 0.05, '#23262f', 0.18, 9.2, face - 1.05, 0.01);
    const name = card(4.6, 0.72, canvasTexture(640, 100, (g, w, h) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.fillStyle = '#23437a'; g.font = '900 82px Nunito, Arial'; g.textAlign = 'center'; g.fillText('TOWN HALL', w / 2, 79, w - 20); }));
    name.position.set(0, 6.1, face + 1.47);
    extras.add(name);
    b.box(0.3, 0.5, 0.05, GLASS, 0, 7, face + 1.4, 0.02);
    for (const s of [-1, 1]) { tree(b, s * 6.8, -5.2, '#37a845', '#4fc058', 1.4); topiary(b, s * 3.9, face + 1.5, 1.2); hedge(b, s * 5.2, face + 0.9, 1.1); for (let k = 0; k < 8; k++) tulip(b, s * (4.4 + rand(k + i) * 2.4), -4.3 - rand(k + 9) * 0.6, k); }
    bunting(b, 7.6, face + 2.6, wide, 0.7);
    own.push(extra(i * 5 + 800, 'arms', -3.4, -4.2, 0.5), extra(i * 5 + 801, 'phone', 3.6, -4.1, -0.6), extra(i * 5 + 802, 'wave', 6.2, -3.9, -0.4));
  });
  const far = strip(6, wide, people, (b, i, extras) => {
    extras.add(lawn(wide, 16, -4));
    for (let k = 0; k < 4; k++) tree(b, -5.6 + k * 3.8, -1.5 - (k % 2) * 2, ...((k + i) % 3 ? ['#37a845', '#4fc058'] : ['#f7a9cb', '#ffc4dc']) as [string, string], 1.6);
    hedge(b, 0, 2.6, 1.2); hedge(b, -4, 2.6, 1.2); hedge(b, 4, 2.6, 1.2);
  }, 17.6);
  return { group: new THREE.Group(), outdoor: true, strips: [near, far, distance()], roofs: roofs('#cfc8b8'), people, ends: null };
}

/** A banner over the scene that says where we are. It hangs from above, so nobody walks into a post. */
export function placeBanner(place: Location): THREE.Group {
  const paint: Record<Location, string> = { town: '#2f7be8', market: '#c9622e', richArea: '#7a3fb8', park: '#1f8a45', suburb: '#d5322b', schoolyard: '#1f5fc4', classroom: '#23563f', bakery: '#c9622e', townHall: '#23437a', home: '#c23a62' };
  const g = new THREE.Group();
  const board = card(4.9, 1.05, canvasTexture(784, 168, (c, w, h) => {
    c.fillStyle = paint[place]; c.beginPath(); c.roundRect(0, 0, w, h, 34); c.fill();
    c.strokeStyle = '#ffffff'; c.lineWidth = 9; c.beginPath(); c.roundRect(11, 11, w - 22, h - 22, 26); c.stroke();
    c.fillStyle = '#ffffff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '900 104px Nunito, Arial'; c.fillText(PLACE_SIGNS[place], w / 2, h / 2 + 6, w - 70);
  }));
  g.add(board);
  for (const x of [-2, 2]) { const cord = new THREE.Mesh(cyl(0.025, 0.025, 6, 5), mat('#5b4636')); cord.position.set(x, 3.5, -0.02); g.add(cord); }
  return g;
}
