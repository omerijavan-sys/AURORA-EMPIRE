import * as THREE from 'three';
import type { Character, Emotion } from '../../shared/types';
import { canvasTexture, card, cyl, heartPath, mat, mesh, rbox, sphere, starPath, torus } from './kit';
import type { Pose } from './actions';

export const HEAD_TOP = 3.25;
export const LABEL_Y = 3.95;

/* ---------- faces ---------- */

const faces = new Map<string, THREE.CanvasTexture>();

export function faceTexture(emotion: Emotion, mouthOpen: boolean, blink: boolean): THREE.CanvasTexture {
  const key = `${emotion}${mouthOpen}${blink}`;
  const found = faces.get(key);
  if (found) return found;
  const texture = canvasTexture(256, 256, (g) => {
    const ink = '#2a1a14';
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = ink;
    g.fillStyle = ink;
    const line = (pts: number[], w = 9) => {
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(pts[0], pts[1]);
      if (pts.length === 4) g.lineTo(pts[2], pts[3]);
      else g.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]);
      g.stroke();
    };
    const oval = (x: number, y: number, rx: number, ry: number, color: string) => {
      g.fillStyle = color;
      g.beginPath();
      g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      g.fill();
    };
    // Cheeks
    for (const x of [46, 210]) oval(x, 160, 22, 13, emotion === 'embarrassed' || emotion === 'love' ? 'rgba(255,70,90,0.65)' : 'rgba(255,110,120,0.32)');

    for (const [i, x] of [80, 176].entries()) {
      const side = i ? 1 : -1;
      if (emotion === 'love') {
        g.fillStyle = '#ff2d6b';
        heartPath(g, x, 112, 27);
      } else if (blink) line([x - 17, 112, x + 17, 112]);
      else if (emotion === 'shocked') {
        oval(x, 112, 27, 31, '#fff');
        g.lineWidth = 6; g.stroke();
        oval(x, 112, 10, 12, ink);
      } else if (emotion === 'cool') {
        oval(x, 118, 17, 15, ink);
        oval(x + 5, 113, 5, 5, '#fff');
        line([x - 24, 104, x + 24, 104], 10);
      } else {
        oval(x, 112, 17, 23, ink);
        oval(x + 6, 103, 6.5, 8, '#fff');
        oval(x - 5, 123, 3, 3.5, '#fff');
      }
      // Brows: [outer y, inner y]
      const [outer, inner] = ({ happy: [66, 60], sad: [78, 56], shocked: [50, 46], cool: [80, 74], angry: [56, 86], love: [64, 58], embarrassed: [74, 60] } as const)[emotion];
      line([x + side * 26, outer, x - side * 22, inner], 10);
    }

    g.strokeStyle = ink;
    if (emotion === 'shocked') {
      oval(128, 196, 23, mouthOpen ? 34 : 27, '#5a1620');
      oval(128, 209, 13, 9, '#ff6b7f');
    } else if (emotion === 'happy' || emotion === 'love' || (mouthOpen && emotion !== 'sad' && emotion !== 'angry')) {
      if (mouthOpen) {
        g.fillStyle = '#5a1620';
        g.beginPath(); g.moveTo(86, 174); g.quadraticCurveTo(128, 182, 170, 174); g.quadraticCurveTo(128, 248, 86, 174); g.fill();
        oval(128, 205, 20, 9, '#ff6b7f');
        g.fillStyle = '#fff';
        g.fillRect(104, 177, 48, 9);
      } else line([90, 177, 128, 212, 166, 177], 11);
    } else if (emotion === 'sad') {
      line([96, 205, 128, 172, 160, 205], 10);
      oval(68, 152, 9, 15, '#5cc8ff');
    } else if (emotion === 'cool') line([96, 188, 140, 206, 170, 174], 10);
    else if (emotion === 'angry') {
      g.fillStyle = '#fff';
      g.beginPath(); g.roundRect(92, 176, 72, 30, 12); g.fill();
      g.lineWidth = 8; g.stroke();
      line([94, 191, 162, 191], 5);
    } else line([92, 190, 110, 174, 128, 190], 9), line([128, 190, 146, 206, 164, 190], 9);
    if (emotion === 'embarrassed') {
      g.strokeStyle = 'rgba(220,40,70,0.7)';
      for (const x of [40, 52, 64, 196, 208, 220]) line([x, 152, x - 8, 168], 4);
    }
  });
  faces.set(key, texture);
  return texture;
}

/* ---------- shirt decals ---------- */

function decal(kind: Character['decal'], shirt: string): THREE.Mesh | null {
  if (kind === 'plain') return null;
  return card(0.82, 0.82, canvasTexture(256, 256, (g) => {
    g.lineCap = 'round';
    g.lineJoin = 'round';
    if (kind === 'star') {
      g.fillStyle = '#ffd60a';
      g.strokeStyle = '#ffffff';
      g.lineWidth = 14;
      starPath(g, 128, 130, 84);
      g.stroke();
      starPath(g, 128, 130, 84);
    } else if (kind === 'lightning') {
      g.fillStyle = '#ffe23b';
      g.beginPath();
      [[150, 24], [70, 142], [122, 142], [98, 232], [190, 108], [134, 108], [178, 24]].forEach(([x, y]) => g.lineTo(x, y));
      g.closePath(); g.fill();
    } else if (kind === 'heart') {
      g.fillStyle = '#ffffff';
      heartPath(g, 128, 130, 66);
    } else if (kind === 'hoodie') {
      g.strokeStyle = 'rgba(255,255,255,0.92)';
      g.lineWidth = 11;
      for (const s of [-1, 1]) {
        g.beginPath(); g.moveTo(128 + s * 28, 10); g.quadraticCurveTo(128 + s * 40, 70, 128 + s * 30, 112); g.stroke();
        g.fillStyle = '#fff'; g.beginPath(); g.arc(128 + s * 30, 122, 12, 0, 7); g.fill();
      }
      g.strokeStyle = 'rgba(0,0,0,0.28)';
      g.lineWidth = 9;
      g.beginPath(); g.moveTo(40, 230); g.lineTo(78, 162); g.lineTo(178, 162); g.lineTo(216, 230); g.stroke();
    } else {
      g.fillStyle = shirt === '#ffffff' ? '#ffd6ec' : '#ffffff';
      for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(40 + (i % 3) * 88 + (Math.floor(i / 3) % 2) * 22, 60 + Math.floor(i / 3) * 72, 9, 0, 7); g.fill(); }
    }
  }));
}

/* ---------- hair and accessories ---------- */

function hair(style: Character['hairStyle'], color: string): THREE.Group {
  const g = new THREE.Group();
  const m = mat(color, { rough: 0.55 });
  const add = (w: number, h: number, d: number, x: number, y: number, z: number, rz = 0, rx = 0, r = 0.1) => {
    const part = mesh(rbox(w, h, d, r), m, x, y, z);
    part.rotation.set(rx, 0, rz);
    g.add(part);
  };
  if (style === 'bald') return g;
  // Coordinates are relative to the head centre (head is 1.3 wide, 1.2 tall).
  add(1.38, 0.34, 1.24, 0, 0.55, -0.02, 0, 0, 0.16);
  add(1.36, 0.85, 0.24, 0, 0.2, -0.57);
  if (style === 'spiky') {
    [[-0.52, 0.76, 0.1, 0.55], [-0.24, 0.87, 0.18, 0.28], [0.06, 0.92, 0.14, -0.05], [0.36, 0.85, 0.2, -0.38], [0.58, 0.72, 0.02, -0.68], [-0.15, 0.82, -0.3, 0.2], [0.3, 0.8, -0.32, -0.25]]
      .forEach(([x, y, z, rz]) => add(0.34, 0.48, 0.42, x, y, z, rz, -0.15, 0.09));
    add(0.55, 0.22, 0.2, -0.22, 0.5, 0.58, 0.28);
    add(0.45, 0.2, 0.18, 0.22, 0.52, 0.6, -0.2);
  } else if (style === 'short') {
    add(1.3, 0.22, 0.3, 0.02, 0.56, 0.5, -0.06);
    for (const s of [-1, 1]) add(0.16, 0.5, 0.8, s * 0.65, 0.3, -0.15);
  } else if (style === 'bun') {
    g.add(mesh(sphere(0.33), m, 0, 0.94, -0.22));
    add(1.2, 0.2, 0.3, 0, 0.56, 0.48);
    for (const s of [-1, 1]) add(0.2, 0.7, 0.9, s * 0.64, 0.2, -0.12);
  } else if (style === 'long') {
    add(1.46, 1.55, 0.3, 0, -0.18, -0.6, 0, 0, 0.14);
    for (const s of [-1, 1]) add(0.24, 1.35, 0.8, s * 0.68, -0.1, -0.1, s * 0.05, 0, 0.11);
    add(1.0, 0.26, 0.24, -0.12, 0.54, 0.56, 0.14);
  } else if (style === 'flat') {
    add(1.34, 0.36, 1.18, 0, 0.82, -0.05);
  } else if (style === 'curly') {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      g.add(mesh(sphere(0.25, 10), m, Math.cos(a) * 0.55, 0.68 + (i % 2) * 0.1, Math.sin(a) * 0.45 - 0.05));
    }
    for (const [x, z] of [[0, 0], [0.3, 0.1], [-0.3, 0.1]]) g.add(mesh(sphere(0.32, 10), m, x, 0.82, z));
  }
  return g;
}

export function sunglasses(): THREE.Group {
  const g = new THREE.Group();
  const dark = mat('#0c0c12', { rough: 0.15, metal: 0.5 });
  for (const s of [-1, 1]) {
    g.add(mesh(rbox(0.46, 0.27, 0.08, 0.08), dark, s * 0.3, 0, 0));
    g.add(mesh(rbox(0.12, 0.05, 0.02, 0.01), '#ffffff', s * 0.3 - 0.09, 0.06, 0.05, false));
    g.add(mesh(rbox(0.06, 0.07, 0.65, 0.02), dark, s * 0.63, 0.04, -0.32));
    g.add(mesh(rbox(0.16, 0.07, 0.07, 0.02), dark, s * 0.57, 0.06, 0));
  }
  g.add(mesh(rbox(0.2, 0.06, 0.06, 0.02), dark, 0, 0.06, 0));
  return g;
}

function accessory(kind: Character['accessory'], head: THREE.Group, torso: THREE.Group, shirt: string) {
  if (kind === 'sunglasses') {
    const s = sunglasses();
    s.position.set(0, 0.04, 0.67);
    s.name = 'worn-shades';
    head.add(s);
  } else if (kind === 'pearls') {
    for (let i = 0; i < 11; i++) {
      const a = Math.PI * (0.08 + (i / 10) * 0.84);
      torso.add(mesh(sphere(0.07, 8), mat('#fffaf0', { rough: 0.2, metal: 0.15 }), Math.cos(a) * 0.38, 0.95 - Math.sin(a) * 0.28, 0.33));
    }
  } else if (kind === 'glasses') {
    for (const s of [-1, 1]) head.add(mesh(torus(0.2, 0.032), mat('#33384a'), s * 0.3, 0.04, 0.67));
    head.add(mesh(rbox(0.2, 0.045, 0.045, 0.01), '#33384a', 0, 0.08, 0.67));
  } else if (kind === 'cap') {
    head.add(mesh(rbox(1.44, 0.45, 1.3, 0.2), shirt, 0, 0.72, -0.02));
    head.add(mesh(rbox(0.9, 0.12, 0.6, 0.05), shirt, 0, 0.55, 0.78));
  } else if (kind === 'bow') {
    for (const s of [-1, 1]) {
      const wing = mesh(rbox(0.36, 0.27, 0.16, 0.09), '#ff3d8b', 0.42 + s * 0.2, 0.82, 0.3);
      wing.rotation.z = s * 0.35;
      head.add(wing);
    }
    head.add(mesh(sphere(0.1, 8), '#d81e68', 0.42, 0.82, 0.36));
  } else if (kind === 'headphones') {
    head.add(mesh(torus(0.74, 0.07, Math.PI), mat('#222633'), 0, 0.1, 0));
    for (const s of [-1, 1]) head.add(mesh(rbox(0.2, 0.46, 0.4, 0.09), '#ff4d5e', s * 0.72, 0.02, 0));
  }
}

/* ---------- floating score ---------- */

export function formatScore(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

/** A canvas sprite whose text can be redrawn. */
export class TextSprite {
  readonly sprite: THREE.Sprite;
  private canvas = document.createElement('canvas');
  private texture: THREE.CanvasTexture;
  private last = '';
  constructor(private width = 2.2) {
    this.canvas.width = 512;
    this.canvas.height = 160;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.texture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    this.sprite.renderOrder = 10;
    this.sprite.scale.set(width, width * 0.3125, 1);
  }
  set(text: string, color: string) {
    const key = text + color;
    if (key === this.last) return;
    this.last = key;
    const g = this.canvas.getContext('2d')!;
    g.clearRect(0, 0, 512, 160);
    g.font = '900 112px Nunito, "Arial Rounded MT Bold", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 26;
    g.strokeStyle = '#0d2410';
    g.strokeText(text, 256, 84, 480);
    g.fillStyle = color;
    g.fillText(text, 256, 84, 480);
    this.texture.needsUpdate = true;
  }
  resize(scale: number) {
    this.sprite.scale.set(this.width * scale, this.width * 0.3125 * scale, 1);
  }
  dispose() {
    this.texture.dispose();
    this.sprite.material.dispose();
  }
}

/* ---------- the rig ---------- */

export class Rig {
  readonly root = new THREE.Group();
  readonly body = new THREE.Group();
  readonly torso = new THREE.Group();
  readonly head = new THREE.Group();
  readonly arms: THREE.Group[] = [];
  readonly hands: THREE.Group[] = [];
  readonly legs: THREE.Group[] = [];
  readonly label = new TextSprite();
  private face: THREE.Mesh;
  private faceMat: THREE.MeshBasicMaterial;

  constructor(readonly spec: Character, withLabel = true) {
    const shirt = mat(spec.shirtColor, { rough: 0.6 });
    const skin = mat(spec.skin, { rough: 0.6 });
    const pants = mat(spec.pantsColor);
    const dress = spec.decal === 'dress';

    this.root.add(this.body);
    this.torso.position.y = 0.92;
    this.body.add(this.torso);
    this.torso.add(mesh(rbox(1.04, 1.02, 0.62, 0.16), shirt, 0, 0.51, 0));
    if (spec.decal === 'hoodie') this.torso.add(mesh(rbox(0.86, 0.3, 0.34, 0.14), shirt, 0, 0.96, -0.3));
    const d = decal(spec.decal, spec.shirtColor);
    if (d) {
      d.position.set(0, 0.52, 0.318);
      this.torso.add(d);
    }
    if (dress) this.torso.add(mesh(cyl(0.56, 0.78, 0.66, 20), shirt, 0, -0.18, 0));
    else this.torso.add(mesh(rbox(1.0, 0.2, 0.6, 0.07), pants, 0, 0.02, 0));

    this.head.position.set(0, 1.04, 0);
    this.torso.add(this.head);
    const headCentre = new THREE.Group();
    headCentre.position.y = 0.6;
    this.head.add(headCentre);
    headCentre.add(mesh(rbox(1.3, 1.2, 1.18, 0.3), skin));
    for (const s of [-1, 1]) headCentre.add(mesh(sphere(0.13, 10), skin, s * 0.66, -0.06, 0));
    this.faceMat = new THREE.MeshBasicMaterial({ map: faceTexture('happy', false, false), transparent: true, depthWrite: false, toneMapped: false });
    this.face = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 1.08), this.faceMat);
    this.face.position.set(0, -0.06, 0.596);
    headCentre.add(this.face);
    headCentre.add(hair(spec.hairStyle, spec.hairColor));
    accessory(spec.accessory, headCentre, this.torso, spec.shirtColor);

    for (const s of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(s * 0.68, 0.88, 0);
      arm.add(mesh(rbox(0.34, 0.72, 0.38, 0.13), shirt, 0, -0.27, 0));
      const hand = new THREE.Group();
      hand.position.y = -0.74;
      hand.add(mesh(rbox(0.31, 0.27, 0.35, 0.11), skin));
      arm.add(hand);
      this.torso.add(arm);
      this.arms.push(arm);
      this.hands.push(hand);

      const leg = new THREE.Group();
      leg.position.set(s * 0.26, 0.93, 0);
      leg.add(mesh(rbox(0.44, 0.68, 0.48, 0.12), dress ? skin : pants, 0, -0.34, 0));
      leg.add(mesh(rbox(0.5, 0.26, 0.68, 0.11), '#e8313f', 0, -0.76, 0.08));
      leg.add(mesh(rbox(0.52, 0.09, 0.7, 0.035), '#ffffff', 0, -0.87, 0.08));
      leg.add(mesh(rbox(0.52, 0.07, 0.3, 0.025), '#ffffff', 0, -0.73, 0.2));
      this.body.add(leg);
      this.legs.push(leg);
    }

    if (withLabel) {
      this.label.sprite.position.y = LABEL_Y;
      this.root.add(this.label.sprite);
    }
  }

  setFace(emotion: Emotion, mouthOpen: boolean, blink: boolean) {
    this.faceMat.map = faceTexture(emotion, mouthOpen, blink);
  }

  apply(p: Pose) {
    this.body.position.set(0, p.y, p.z);
    this.body.rotation.set(p.pitch, p.yaw, p.roll, 'YXZ');
    this.body.scale.set(1 + p.squash * 0.5, 1 - p.squash, 1 + p.squash * 0.5);
    this.torso.rotation.x = p.lean;
    this.head.rotation.set(p.headX, p.headY, p.headZ);
    this.head.position.z = p.headPush;
    this.arms[0].rotation.set(p.armL[0], 0, p.armL[1]);
    this.arms[1].rotation.set(p.armR[0], 0, p.armR[1]);
    this.legs[0].rotation.x = p.legL;
    this.legs[1].rotation.x = p.legR;
    this.label.sprite.position.y = LABEL_Y + p.y - p.sink;
  }

  dispose() {
    this.label.dispose();
    this.face.geometry.dispose();
    this.faceMat.dispose();
  }
}
