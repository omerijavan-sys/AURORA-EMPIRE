import * as THREE from 'three';
import type { Character, Emotion } from '../../shared/types';
import { canvasTexture, cone, heartPath, mat, mesh, sphere } from './kit';

/** The head is a soft box: half width, half height, half depth and corner radius. */
export const HEAD = { x: 0.53, y: 0.45, z: 0.48, r: 0.27 };

/* ---------- faces: small, flat and drawn on ---------- */

const faces = new Map<string, THREE.CanvasTexture>();
const cached = (key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
  let found = faces.get(key);
  if (!found) faces.set(key, (found = canvasTexture(w, h, (g) => { g.lineCap = 'round'; g.lineJoin = 'round'; draw(g); })));
  return found;
};
const INK = '#2a1a16';
const oval = (g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string) => {
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.fill();
};

/** How far the lids are open, brow lift, and brow slant (positive = worried, negative = cross). */
const LOOK: Record<Emotion, [number, number, number]> = {
  happy: [0.92, 6, 4], sad: [0.62, 2, 20], shocked: [1.25, 26, 8], cool: [0.5, -4, 0], angry: [0.62, -14, -22], love: [1, 10, 6], embarrassed: [0.7, 8, 16], scared: [1.3, 24, 20],
};

/** Eyes, brows, cheeks and tears. gaze: -1 left, 0 ahead, 1 right (as seen). */
export function eyesTexture(emotion: Emotion, blink: boolean, gaze: number): THREE.CanvasTexture {
  return cached(`e${emotion}${blink}${gaze}`, 512, 384, (g) => {
    const [open, lift, slant] = LOOK[emotion];
    const blushing = emotion === 'embarrassed' || emotion === 'love';
    for (const x of [96, 416]) oval(g, x, 268, 36, 20, blushing ? 'rgba(255,70,90,0.55)' : 'rgba(255,110,110,0.2)');
    for (const x of [164, 348]) {
      const inner = x < 256 ? 1 : -1;
      const y = 200;
      const rx = 47, ry = 54 * open;
      g.strokeStyle = INK;
      // Brow
      g.lineWidth = 13;
      const by = y - 82 - lift;
      g.beginPath();
      g.moveTo(x - inner * 44, by + slant * 0.5 + 5);
      g.quadraticCurveTo(x, by - 10, x + inner * 42, by - slant * 0.6);
      g.stroke();
      if (emotion === 'love') {
        g.fillStyle = '#ff1f5e';
        heartPath(g, x, y - 4, 42);
        continue;
      }
      if (blink) {
        g.lineWidth = 11;
        g.beginPath(); g.moveTo(x - 44, y + 8); g.quadraticCurveTo(x, y + 26, x + 44, y + 8); g.stroke();
        continue;
      }
      // A half-lidded eye is a full eye cut off by a straight lid.
      const lid = open < 0.85 ? y - 4 : y - ry;
      const eye = () => { g.beginPath(); g.ellipse(x, y + 6, rx, open < 0.85 ? 46 : ry, 0, 0, 7); };
      g.save();
      g.beginPath(); g.rect(x - 80, lid, 160, 200); g.clip();
      eye(); g.fillStyle = '#ffffff'; g.fill();
      eye(); g.clip();
      const px = x + gaze * 14;
      const r = emotion === 'shocked' || emotion === 'scared' ? 17 : 29;
      oval(g, px, y + 8, r, r * 1.16, INK);
      if (emotion !== 'shocked') { oval(g, px, y + 14, r * 0.66, r * 0.7, '#7a4a30'); oval(g, px, y + 9, r * 0.45, r * 0.55, '#160c0a'); }
      oval(g, px + r * 0.34, y - 2, r * 0.32, r * 0.34, '#ffffff');
      g.restore();
      // Thick upper lash line, thin lower one
      g.lineWidth = 13;
      g.beginPath();
      if (open < 0.85) { g.moveTo(x - 52, lid + 3); g.lineTo(x + 52, lid + 3); }
      else g.ellipse(x, y + 6, rx, ry, 0, Math.PI * 1.06, Math.PI * 1.94);
      g.stroke();
      g.lineWidth = 5;
      g.beginPath(); g.ellipse(x, y + 6, rx, open < 0.85 ? 46 : ry, 0, 0.1, Math.PI - 0.1); g.stroke();
      if (emotion === 'sad') oval(g, x - inner * 26, y + 76, 11, 19, '#56c4ff');
    }
  });
}

/** Mouth for a feeling, opened 0 (shut) to 3 (wide). */
export function mouthTexture(emotion: Emotion, open: number): THREE.CanvasTexture {
  return cached(`m${emotion}${open}`, 256, 192, (g) => {
    g.strokeStyle = INK;
    g.lineWidth = 11;
    const x = 128, y = 84;
    const curve = (half: number, y0: number, mid: number) => { g.beginPath(); g.moveTo(x - half, y0); g.quadraticCurveTo(x, mid, x + half, y0); g.stroke(); };
    if (!open) {
      if (emotion === 'happy' || emotion === 'love') curve(48, y - 6, y + 36);
      else if (emotion === 'sad') curve(38, y + 16, y - 18);
      else if (emotion === 'cool') { g.beginPath(); g.moveTo(x - 34, y + 6); g.quadraticCurveTo(x + 14, y + 18, x + 42, y - 8); g.stroke(); }
      else if (emotion === 'embarrassed') { g.beginPath(); g.moveTo(x - 44, y); for (let i = 0; i < 4; i++) g.quadraticCurveTo(x - 33 + i * 22, y + (i % 2 ? 20 : -20), x - 22 + i * 22, y); g.stroke(); }
      else if (emotion === 'shocked' || emotion === 'scared') { oval(g, x, y + 4, 17, 21, '#4d0f1a'); g.beginPath(); g.ellipse(x, y + 4, 17, 21, 0, 0, 7); g.stroke(); }
      else curve(36, y + 4, y);
      return;
    }
    const smile = emotion === 'happy' || emotion === 'love';
    const h = 14 + open * 17, w = smile ? 52 : emotion === 'shocked' || emotion === 'scared' ? 26 + open * 3 : 34;
    const shape = () => {
      g.beginPath();
      if (smile) { g.moveTo(x - w, y - 14); g.quadraticCurveTo(x, y - 6, x + w, y - 14); g.bezierCurveTo(x + w * 0.9, y - 12 + h * 1.25, x - w * 0.9, y - 12 + h * 1.25, x - w, y - 14); }
      else g.ellipse(x, y + 4, w, h * 0.75, 0, 0, 7);
      g.closePath();
    };
    shape(); g.fillStyle = '#5a1420'; g.fill();
    g.save();
    shape(); g.clip();
    oval(g, x, y + h * 0.75, w * 0.6, h * 0.42, '#f26d7d');
    if (smile || emotion === 'angry') { g.fillStyle = '#ffffff'; g.fillRect(x - w, smile ? y - 20 : y + 4 - h * 0.8, w * 2, 9 + h * 0.18); }
    g.restore();
    shape(); g.lineWidth = 8; g.stroke();
  });
}

/** A patch that hugs the front of the head, so the drawing sits on the skin. */
export function facePatch(w: number, h: number, y0: number, lift: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h, 16, 12);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i) + y0;
    const dx = Math.max(0, Math.abs(x) - (HEAD.x - HEAD.r)), dy = Math.max(0, Math.abs(y) - (HEAD.y - HEAD.r));
    p.setXYZ(i, x, y, HEAD.z - HEAD.r + Math.sqrt(Math.max(0, HEAD.r ** 2 - dx * dx - dy * dy)) + lift);
  }
  g.computeVertexNormals();
  return g;
}

/* ---------- hair: one glossy sculpted piece ---------- */

interface Cut {
  /** Lowest point of the hair at the front, sides and back, from the head centre. */
  front: number; side: number; back: number;
  /** Locks around the head, how deep they are cut, and how far tips hang. */
  locks: number; groove: number; tip: number;
  thick: number;
  /** Extra height on the crown. */
  puff?: number;
  curls?: number;
  /** Shifts the locks so the fringe is not symmetrical. */
  sweep?: number;
}
const CUTS: Record<Exclude<Character['hairStyle'], 'bald'>, Cut> = {
  spiky: { front: 0.3, side: -0.02, back: -0.34, locks: 13, groove: 0.05, tip: 0.14, thick: 0.1, puff: 0.05, sweep: 0.9 },
  short: { front: 0.27, side: 0.02, back: -0.26, locks: 17, groove: 0.035, tip: 0.05, thick: 0.08, puff: 0.03, sweep: 0.3 },
  bun: { front: 0.27, side: -0.2, back: -0.4, locks: 19, groove: 0.045, tip: 0.05, thick: 0.1, puff: 0.04 },
  long: { front: 0.25, side: -0.72, back: -1.0, locks: 21, groove: 0.04, tip: 0.09, thick: 0.1, puff: 0.03, sweep: 0.5 },
  flat: { front: 0.29, side: 0.08, back: -0.25, locks: 9, groove: 0.012, tip: 0, thick: 0.08, puff: 0.24 },
  curly: { front: 0.27, side: 0, back: -0.32, locks: 11, groove: 0.03, tip: 0.04, thick: 0.17, puff: 0.08, curls: 0.05 },
};

const shells = new Map<string, THREE.BufferGeometry>();
function shell(style: keyof typeof CUTS): THREE.BufferGeometry {
  const done = shells.get(style);
  if (done) return done;
  const c = CUTS[style];
  const AROUND = 156, DOWN = 16, P = 3.4;
  const { sin, cos, abs, pow, PI, max, min } = Math;
  /** The head's outline in one direction. */
  const skin = (phi: number, th: number) => {
    const d = [sin(phi) * sin(th), cos(phi), sin(phi) * cos(th)];
    const k = pow(pow(abs(d[0] / HEAD.x), P) + pow(abs(d[1] / HEAD.y), P) + pow(abs(d[2] / HEAD.z), P), -1 / P);
    return { d, at: d.map((q) => q * k) };
  };
  const points: number[] = [];
  const index: number[] = [];
  for (let j = 0; j < AROUND; j++) {
    const th = (j / AROUND) * PI * 2 - PI;
    const a = abs(th);
    // Fringe, then down past the temple, then the nape
    const s1 = max(0, min(1, (a - 0.72) / 0.45)), s2 = max(0, min(1, (a - 1.7) / 0.7));
    const mixed = c.front + (c.side - c.front) * s1 * s1 * (3 - 2 * s1);
    const lock = abs(cos((th * c.locks) / 2 + (c.sweep ?? 0)));
    const hem = mixed + (c.back - c.side) * s2 * s2 * (3 - 2 * s2) - c.tip * lock * (0.75 + 0.25 * sin(th * 5 + 1));
    // The angle at which the skin reaches the hem
    let lo = 0.2, hi = PI / 2;
    for (let n = 0; n < 18; n++) { const m = (lo + hi) / 2; if (skin(m, th).at[1] > max(0, hem)) lo = m; else hi = m; }
    const end = (lo + hi) / 2;
    const fall = hem < 0 ? min(0.62, -hem / (0.9 - hem)) : 0;
    for (let i = 0; i <= DOWN + 1; i++) {
      const u = min(1, i / DOWN);
      const phi = end * min(1, u / (1 - fall));
      const { d, at } = skin(phi, th);
      const down = fall ? max(0, (u - (1 - fall)) / fall) * hem : 0;
      let t = c.thick + c.groove * (lock - 0.5) * 2 * min(1, u * 2.2) + (c.puff ?? 0) * max(0, d[1]);
      if (c.curls) t += c.curls * sin(th * 9) * sin(phi * 9 + down * 12);
      t *= 1 - 0.35 * max(0, u - 0.75) * 4 * (hem > -0.5 ? 1 : 0.4);
      if (i > DOWN) t = -0.03;
      points.push(at[0] + d[0] * t, at[1] + d[1] * t + down, at[2] + d[2] * t);
    }
  }
  const rows = DOWN + 2;
  for (let j = 0; j < AROUND; j++) for (let i = 0; i < rows - 1; i++) {
    const a = j * rows + i, b = ((j + 1) % AROUND) * rows + i;
    index.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  shells.set(style, g);
  return g;
}

export function hair(style: Character['hairStyle'], color: string): THREE.Group {
  const g = new THREE.Group();
  if (style === 'bald') return g;
  const m = mat(color, { rough: 0.3 });
  g.add(mesh(shell(style), m));
  if (style === 'spiky') {
    // Loose tufts on the crown
    for (const [x, y, z, rz, rx, s] of [[-0.3, 0.55, 0.12, 0.75, 0.2, 1], [-0.1, 0.63, 0.02, 0.3, -0.2, 1.15], [0.16, 0.62, 0.1, -0.45, 0.25, 1.05], [0.36, 0.52, -0.06, -0.95, 0, 0.95], [0.02, 0.6, -0.26, 0.1, -0.8, 1.1], [-0.36, 0.46, -0.22, 0.95, -0.5, 0.95]]) {
      const tuft = mesh(cone(0.18, 0.36, 14), m, x, y, z);
      tuft.rotation.set(rx, 0, rz);
      tuft.scale.set(s, s, s * 0.75);
      g.add(tuft);
    }
  } else if (style === 'bun') {
    const bun = mesh(sphere(0.25, 18), m, 0, 0.66, -0.22);
    bun.scale.set(1.1, 0.85, 1);
    g.add(bun);
  }
  return g;
}
