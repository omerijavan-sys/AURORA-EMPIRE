import * as THREE from 'three';
import type { Action, Character, Emotion } from '../../shared/types';
import { blendPose, gaitPose, pose, type Pose } from './actions';
import type { Gait } from './blocking';
import { canvasTexture, card, cyl, heartPath, mat, mesh, plane, rbox, sphere, starPath, torus } from './kit';
import { sweatDrop } from './props';

export const HEAD_TOP = 3.6;
export const LABEL_Y = 4.2;

/** What a body is doing this frame. Shared by people and creatures. */
export interface BodyState {
  action: Action;
  /** Seconds since the scene began, scene length, and story time. */
  local: number; length: number; t: number;
  gait: Gait;
  /** Step phase in radians, from distance travelled. */
  phase: number;
  /** Turn from facing the camera: +1.57 looks right along the street. */
  yaw: number;
  /** Extra head turn and tilt on top of the action. */
  lookY: number; lookX: number;
  /** Mouth opening from the voice, 0 to 1, and whether they are the one speaking. */
  talk: number; speaking: boolean;
  emotion: Emotion;
  seed: number;
}

export interface Body {
  readonly root: THREE.Group;
  readonly spec: Character;
  readonly label: TextSprite;
  /** Height in world units, and half width. */
  readonly height: number;
  readonly radius: number;
  update(s: BodyState): void;
  dispose(): void;
}

/* ---------- faces ---------- */

const faces = new Map<string, THREE.CanvasTexture>();
const cachedFace = (key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
  let found = faces.get(key);
  if (!found) faces.set(key, (found = canvasTexture(w, h, (g) => { g.lineCap = 'round'; g.lineJoin = 'round'; draw(g); })));
  return found;
};
const INK = '#23140f';
const oval = (g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string) => {
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  g.fill();
};

/** Eyes, cheeks and tears. gaze: -1 left, 0 ahead, 1 right (as seen). */
export function eyesTexture(emotion: Emotion, blink: boolean, gaze: number): THREE.CanvasTexture {
  return cachedFace(`e${emotion}${blink}${gaze}`, 512, 320, (g) => {
    const blushing = emotion === 'embarrassed' || emotion === 'love';
    for (const x of [58, 454]) oval(g, x, 268, 50, 27, blushing ? 'rgba(255,60,85,0.72)' : 'rgba(255,105,115,0.34)');
    if (blushing) {
      g.strokeStyle = 'rgba(215,30,65,0.75)';
      g.lineWidth = 7;
      for (const x of [34, 58, 82, 430, 454, 478]) { g.beginPath(); g.moveTo(x + 7, 254); g.lineTo(x - 7, 284); g.stroke(); }
    }
    for (const x of [146, 366]) {
      const y = 140;
      g.strokeStyle = INK;
      if (emotion === 'love') {
        g.fillStyle = '#ff1f5e';
        heartPath(g, x, y, 72);
        oval(g, x - 26, y - 26, 13, 9, 'rgba(255,255,255,0.85)');
        continue;
      }
      if (blink || emotion === 'embarrassed') {
        g.lineWidth = 17;
        g.beginPath();
        g.moveTo(x - 62, y + 8); g.quadraticCurveTo(x, y + (emotion === 'embarrassed' ? -48 : 44), x + 62, y + 8);
        g.stroke();
        continue;
      }
      const wide = emotion === 'shocked';
      const rx = wide ? 86 : 76, ry = wide ? 106 : 94;
      oval(g, x, y, rx, ry, '#ffffff');
      g.lineWidth = 10;
      g.stroke();
      g.save();
      g.beginPath(); g.ellipse(x, y, rx - 4, ry - 4, 0, 0, 7); g.clip();
      const px = x + gaze * 26, r = wide ? 27 : 50;
      oval(g, px, y + 6, r, r * 1.2, wide ? INK : '#5a2f17');
      oval(g, px, y + 6, r * 0.68, r * 0.86, INK);
      oval(g, px + r * 0.36, y - r * 0.42, r * 0.34, r * 0.4, '#ffffff');
      oval(g, px - r * 0.38, y + r * 0.62, r * 0.16, r * 0.18, '#ffffff');
      // Lids: heavy when cool, slanted when angry, drooping when sad.
      if (emotion === 'cool' || emotion === 'angry' || emotion === 'sad') {
        const inner = x < 256 ? 1 : -1;
        const drop = emotion === 'cool' ? 0 : emotion === 'angry' ? 34 : -30;
        const base = emotion === 'cool' ? y - 14 : y - 46;
        g.fillStyle = 'rgba(120,62,40,0.95)';
        g.beginPath();
        g.moveTo(x - 110, 0); g.lineTo(x + 110, 0);
        g.lineTo(x + 110, base + drop * inner); g.lineTo(x - 110, base - drop * inner);
        g.fill();
      }
      g.restore();
      if (emotion === 'sad') { oval(g, x - (x < 256 ? 34 : -34), y + 112, 20, 32, '#56c4ff'); oval(g, x - (x < 256 ? 40 : -28), y + 104, 6, 9, '#ffffff'); }
    }
  });
}

/** Mouth for a feeling, opened 0 (shut) to 3 (wide). */
export function mouthTexture(emotion: Emotion, open: number): THREE.CanvasTexture {
  return cachedFace(`m${emotion}${open}`, 320, 256, (g) => {
    g.strokeStyle = INK;
    g.lineWidth = 15;
    const x = 160, y = 112;
    const curve = (y0: number, mid: number, half = 78) => { g.beginPath(); g.moveTo(x - half, y0); g.quadraticCurveTo(x, mid, x + half, y0); g.stroke(); };
    if (emotion === 'shocked') {
      const ry = 46 + open * 20;
      oval(g, x, y + 14, 42 + open * 7, ry, '#4d0f1a');
      g.stroke();
      oval(g, x, y + 14 + ry * 0.5, 26, ry * 0.32, '#ff6b7f');
      return;
    }
    if (!open) {
      if (emotion === 'sad') curve(y + 34, y - 34);
      else if (emotion === 'angry') {
        g.fillStyle = '#ffffff';
        g.beginPath(); g.roundRect(x - 82, y - 24, 164, 54, 20); g.fill(); g.stroke();
        g.lineWidth = 7;
        g.beginPath();
        g.moveTo(x - 76, y + 3); g.lineTo(x + 76, y + 3);
        for (const dx of [-41, 0, 41]) { g.moveTo(x + dx, y - 20); g.lineTo(x + dx, y + 26); }
        g.stroke();
      } else if (emotion === 'cool') { g.beginPath(); g.moveTo(x - 58, y + 14); g.quadraticCurveTo(x + 30, y + 44, x + 80, y - 20); g.stroke(); }
      else if (emotion === 'embarrassed') { g.beginPath(); g.moveTo(x - 76, y); for (let i = 0; i < 4; i++) g.quadraticCurveTo(x - 57 + i * 38, y + (i % 2 ? 34 : -34), x - 38 + i * 38, y); g.stroke(); }
      else curve(y - 12, y + 72, 88);
      return;
    }
    // Open: a D-shaped grin for good moods, an oval for bad ones.
    const h = 34 + open * 34;
    const w = emotion === 'happy' || emotion === 'love' ? 90 : 66;
    const frown = emotion === 'sad' || emotion === 'angry' || emotion === 'embarrassed';
    const shape = () => {
      g.beginPath();
      if (frown) g.ellipse(x, y + 10, w, h * 0.62, 0, 0, 7);
      else { g.moveTo(x - w, y - 24); g.quadraticCurveTo(x, y - 8, x + w, y - 24); g.quadraticCurveTo(x + w * 0.8, y - 14 + h, x, y - 14 + h); g.quadraticCurveTo(x - w * 0.8, y - 14 + h, x - w, y - 24); }
      g.closePath();
    };
    shape();
    g.fillStyle = '#4d0f1a';
    g.fill();
    g.save();
    shape(); g.clip();
    oval(g, x, y - 8 + h, w * 0.6, h * 0.42, '#ff6b7f');
    g.fillStyle = '#ffffff';
    if (frown) g.fillRect(x - w, y + 10 - h * 0.62, w * 2, h * 0.3);
    else g.fillRect(x - w, y - 34, w * 2, 18 + h * 0.18);
    g.restore();
    shape(); g.stroke();
  });
}

/** [raise, tilt] of the eyebrows; tilt lifts the inner end. */
const BROWS: Record<Emotion, [number, number]> = {
  happy: [0.03, 0.06], sad: [0.02, 0.42], shocked: [0.07, 0.12], cool: [-0.07, -0.08], angry: [-0.11, -0.5], love: [0.05, 0.12], embarrassed: [0.03, 0.34],
};

function angerVein(): THREE.Mesh {
  return card(0.5, 0.5, canvasTexture(128, 128, (g) => {
    g.strokeStyle = '#ff1f3a';
    g.lineWidth = 15;
    g.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      g.save();
      g.translate(64, 64); g.rotate((i * Math.PI) / 2);
      g.beginPath(); g.moveTo(14, -48); g.quadraticCurveTo(14, -14, 48, -14); g.stroke();
      g.restore();
    }
  }), false);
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
    // Sides and sideburns, so the profile is not a bare box
    for (const s of [-1, 1]) { add(0.22, 0.6, 1.04, s * 0.6, 0.36, -0.1, 0, 0, 0.11); add(0.16, 0.4, 0.26, s * 0.61, 0.06, 0.16, 0, 0, 0.08); }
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

/* ---------- floating numbers ---------- */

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
    g.font = '900 112px Nunito, "Arial Rounded MT Bold", Arial, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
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

/** A person: jointed legs and arms, and a face big enough to read. */
export class Rig implements Body {
  readonly root = new THREE.Group();
  readonly body = new THREE.Group();
  readonly torso = new THREE.Group();
  readonly head = new THREE.Group();
  readonly skull = new THREE.Group();
  readonly hands: THREE.Group[] = [];
  readonly label = new TextSprite();
  readonly height = 3.55;
  readonly radius = 0.8;
  private arms: THREE.Group[] = [];
  private forearms: THREE.Group[] = [];
  private legs: THREE.Group[] = [];
  private shins: THREE.Group[] = [];
  private brows: THREE.Mesh[] = [];
  private eyes: THREE.MeshBasicMaterial;
  private mouth: THREE.MeshBasicMaterial;
  private vein = angerVein();
  private sweat = sweatDrop();
  /** Set by the stage: which way the eyes look, and whether to sweat. */
  gaze = 0;
  nervous = false;
  /** Which hand is holding something up: 0, 1 or neither (-1). */
  holding = -1;
  /** Blend from what they were doing in the last scene. */
  from: { state: BodyState; k: number } | null = null;

  constructor(readonly spec: Character, withLabel = true) {
    const shirt = mat(spec.shirtColor, { rough: 0.6 });
    const skin = mat(spec.skin, { rough: 0.6 });
    const pants = mat(spec.pantsColor);
    const dress = spec.decal === 'dress';

    this.root.add(this.body);
    this.torso.position.y = 0.96;
    this.body.add(this.torso);
    this.torso.add(mesh(rbox(1.0, 0.98, 0.62, 0.17), shirt, 0, 0.5, 0));
    if (spec.decal === 'hoodie') this.torso.add(mesh(rbox(0.86, 0.3, 0.34, 0.14), shirt, 0, 0.94, -0.3));
    const d = decal(spec.decal, spec.shirtColor);
    if (d) {
      d.position.set(0, 0.5, 0.318);
      this.torso.add(d);
    }
    if (dress) this.torso.add(mesh(cyl(0.54, 0.76, 0.66, 20), shirt, 0, -0.18, 0));
    else this.torso.add(mesh(rbox(0.97, 0.22, 0.6, 0.07), pants, 0, 0.02, 0));

    this.head.position.set(0, 0.98, 0);
    this.torso.add(this.head);
    const skull = this.skull;
    skull.position.y = 0.68;
    skull.scale.setScalar(1.14);
    this.head.add(skull);
    skull.add(mesh(rbox(1.3, 1.2, 1.18, 0.3), skin));
    for (const s of [-1, 1]) {
      const ear = mesh(sphere(0.15, 14), skin, s * 0.66, -0.08, -0.08);
      ear.scale.set(0.45, 1.05, 0.8);
      skull.add(ear);
    }
    skull.add(mesh(sphere(0.085, 10), skin, 0, -0.13, 0.62));
    const layer = (map: THREE.Texture) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false });
    this.eyes = layer(eyesTexture('happy', false, 0));
    this.mouth = layer(mouthTexture('happy', 0));
    const eyes = new THREE.Mesh(plane(1.2, 0.75), this.eyes);
    eyes.position.set(0, 0.03, 0.598);
    const mouth = new THREE.Mesh(plane(0.68, 0.544), this.mouth);
    mouth.position.set(0, -0.38, 0.6);
    skull.add(eyes, mouth);
    const browColor = spec.hairStyle === 'bald' || spec.hairColor.toLowerCase() === '#f2f2f2' ? '#8d8078' : spec.hairColor;
    for (const s of [-1, 1]) {
      const brow = mesh(rbox(0.36, 0.09, 0.1, 0.04), browColor, s * 0.27, 0.36, 0.62, false);
      this.brows.push(brow);
      skull.add(brow);
    }
    this.vein.position.set(0.42, 0.42, 0.66);
    this.sweat.position.set(0.56, 0.3, 0.56);
    skull.add(hair(spec.hairStyle, spec.hairColor), this.vein, this.sweat);
    accessory(spec.accessory, skull, this.torso, spec.shirtColor);

    for (const s of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(s * 0.65, 0.86, 0);
      arm.add(mesh(rbox(0.33, 0.46, 0.37, 0.13), shirt, 0, -0.14, 0));
      const forearm = new THREE.Group();
      forearm.position.y = -0.36;
      forearm.add(mesh(rbox(0.3, 0.4, 0.34, 0.12), shirt, 0, -0.12, 0));
      const hand = new THREE.Group();
      hand.position.y = -0.42;
      hand.add(mesh(rbox(0.32, 0.29, 0.36, 0.12), skin));
      hand.add(mesh(rbox(0.12, 0.17, 0.14, 0.05), skin, -s * 0.14, 0.02, 0.17));
      forearm.add(hand);
      arm.add(forearm);
      this.torso.add(arm);
      this.arms.push(arm);
      this.forearms.push(forearm);
      this.hands.push(hand);

      const leg = new THREE.Group();
      leg.position.set(s * 0.25, 0.98, 0);
      const cloth = dress ? skin : pants;
      leg.add(mesh(rbox(0.43, 0.52, 0.47, 0.13), cloth, 0, -0.2, 0));
      const shin = new THREE.Group();
      shin.position.y = -0.44;
      shin.add(mesh(rbox(0.4, 0.4, 0.43, 0.11), cloth, 0, -0.13, 0));
      shin.add(mesh(rbox(0.48, 0.25, 0.72, 0.11), '#e8313f', 0, -0.4, 0.1));
      shin.add(mesh(rbox(0.5, 0.09, 0.74, 0.035), '#ffffff', 0, -0.5, 0.1));
      shin.add(mesh(rbox(0.5, 0.07, 0.3, 0.025), '#ffffff', 0, -0.36, 0.24));
      leg.add(shin);
      this.body.add(leg);
      this.legs.push(leg);
      this.shins.push(shin);
    }

    this.label.sprite.visible = false;
    if (withLabel) this.root.add(this.label.sprite);
  }

  private pose(s: BodyState): Pose {
    const p = s.gait === 'stand' ? pose(s.action, s.local, s.length, s.seed, s.speaking ? 1 : 0) : gaitPose(s.gait, s.phase + s.seed);
    if (s.gait === 'walk' && s.speaking) {
      p.armR = [-0.5, 0.15];
      p.elbowR = 1.1 + Math.sin(s.t * 6) * 0.4;
    }
    p.yaw += s.yaw;
    p.headY += s.lookY;
    p.headX += s.lookX;
    return p;
  }

  update(s: BodyState) {
    let p = this.pose(s);
    if (this.from && this.from.k < 1) p = blendPose(this.pose(this.from.state), p, this.from.k);
    if (this.holding === 0) { p.armL = [-0.75, -0.05]; p.elbowL = 1.05; }
    if (this.holding === 1) { p.armR = [-0.75, 0.05]; p.elbowR = 1.05; }

    this.body.position.set(0, p.y, 0);
    this.body.rotation.set(p.pitch, p.yaw, p.roll, 'YXZ');
    this.body.scale.set(1 + p.squash * 0.5, 1 - p.squash, 1 + p.squash * 0.5);
    this.torso.rotation.x = p.lean;
    this.head.rotation.set(p.headX, p.headY, p.headZ, 'YXZ');
    this.head.position.z = p.headPush;
    this.arms[0].rotation.set(p.armL[0], 0, p.armL[1]);
    this.arms[1].rotation.set(p.armR[0], 0, p.armR[1]);
    this.forearms[0].rotation.x = -p.elbowL;
    this.forearms[1].rotation.x = -p.elbowR;
    this.legs[0].rotation.x = p.legL;
    this.legs[1].rotation.x = p.legR;
    this.shins[0].rotation.x = p.kneeL;
    this.shins[1].rotation.x = p.kneeR;
    this.label.sprite.position.y = LABEL_Y + p.y - p.sink;

    const blink = (s.t + s.seed * 1.3) % 3.3 < 0.12;
    const open = Math.max(p.mouth, s.talk);
    this.eyes.map = eyesTexture(s.emotion, blink, this.gaze);
    this.mouth.map = mouthTexture(s.emotion, Math.min(3, Math.round(open * 3)));
    const [raise, tilt] = BROWS[s.emotion];
    const lively = Math.sin(s.t * 3.1 + s.seed) * 0.015 + s.talk * 0.05;
    this.brows.forEach((b, i) => {
      const side = i ? 1 : -1;
      b.position.y = 0.4 + raise + lively;
      b.rotation.z = -side * tilt;
    });
    this.vein.visible = s.emotion === 'angry';
    this.vein.scale.setScalar(1 + Math.sin(s.t * 13) * 0.14);
    this.sweat.visible = this.nervous || s.emotion === 'embarrassed';
    this.sweat.position.y = 0.42 - ((s.t * 0.7) % 1) * 0.5;
    this.sweat.scale.setScalar(0.65 * Math.min(1, ((s.t * 0.7) % 1) * 5));
  }

  dispose() {
    this.label.dispose();
    this.eyes.dispose();
    this.mouth.dispose();
  }
}
