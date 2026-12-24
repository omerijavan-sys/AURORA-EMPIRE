import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Action, Character, Effect, Emotion } from '../../shared/types';
import { blendPose, gaitPose, pose, type Pose } from './actions';
import type { Gait } from './blocking';
import { HEAD, eyesTexture, facePatch, hair, mouthTexture } from './head';
import { makeCanvas, canvasTexture, card, cyl, glowTexture, heartPath, mat, mesh, rbox, sphere, starPath, torus } from './kit';
import { sweatDrop } from './props';
import { GROWTH } from './talk';

/** Body measurements: legs and torso are the same length, arms and legs are half as wide as the torso. */
const UNIT = 0.66;
const LIMB = UNIT * 2;
export const LABEL_Y = 4.3;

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

/** What the rule of the town has done to a body so far. k runs from 0 to 1. */
export interface Fx { kind: Effect; k: number }
/** How tall a room lets anybody get. */
export const CEILING = 6.7;

export interface Body {
  fx: Fx | null;
  /** Under a roof there is only so much room to grow. */
  indoors: boolean;
  readonly root: THREE.Group;
  readonly spec: Character;
  readonly label: TextSprite;
  /** Height in world units, and half width. */
  readonly height: number;
  readonly radius: number;
  update(s: BodyState): void;
  dispose(): void;
}

/* ---------- small extras ---------- */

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
  return card(0.86, 0.86, canvasTexture(256, 256, (g) => {
    g.lineCap = 'round';
    g.lineJoin = 'round';
    if (kind === 'star') {
      g.fillStyle = '#ffd60a';
      starPath(g, 128, 130, 88);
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

/* ---------- accessories ---------- */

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
      torso.add(mesh(sphere(0.07, 8), mat('#fffaf0', { rough: 0.2, metal: 0.15 }), Math.cos(a) * 0.4, 1.3 - Math.sin(a) * 0.3, 0.35));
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
  private canvas = makeCanvas(512, 160);
  /** Share of the sprite's width that the text covers. */
  fill = 1;
  private texture: THREE.CanvasTexture;
  private last = '';
  /** solid: hidden by whatever stands in front of it. */
  constructor(private width = 2.2, solid = false) {
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.texture, transparent: true, depthTest: solid, depthWrite: false, toneMapped: false }));
    this.sprite.renderOrder = solid ? 1 : 10;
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
    g.lineWidth = 24;
    g.strokeStyle = `#${new THREE.Color(color).multiplyScalar(0.2).getHexString()}`;
    g.strokeText(text, 256, 84, 480);
    g.fillStyle = color;
    g.fillText(text, 256, 84, 480);
    this.fill = Math.min(480, g.measureText(text).width + 24) / 512;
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

const SHOES = ['#2b2f3d', '#36b34a', '#e8313f', '#2f7be8', '#f0a020', '#e85fa0'];
const GREEN = new THREE.Color('#46c94a');
/** A big dark shape with horns and eyes, thrown on the air behind somebody. */
function monsterShadow(): THREE.Mesh {
  return card(4.4, 4, canvasTexture(440, 400, (g) => {
    g.fillStyle = 'rgba(28,14,52,0.86)';
    g.beginPath(); g.moveTo(40, 400); g.quadraticCurveTo(10, 190, 96, 120); g.lineTo(70, 18); g.lineTo(150, 84); g.quadraticCurveTo(220, 58, 290, 84); g.lineTo(370, 18); g.lineTo(344, 120); g.quadraticCurveTo(430, 190, 400, 400); g.fill();
    g.fillStyle = '#ffe14a';
    for (const s of [-1, 1]) { g.beginPath(); g.ellipse(220 + s * 62, 165, 25, 15, s * 0.45, 0, 7); g.fill(); }
    g.beginPath(); g.moveTo(130, 225); for (let i = 0; i <= 8; i++) g.lineTo(130 + i * 22.5, 225 + (i % 2) * 26); g.lineTo(310, 250); g.quadraticCurveTo(220, 300, 130, 225); g.fill();
  }), false);
}
const hash = (text: string) => [...text].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);

/** A toy-like person: solid block arms and legs, square body, small soft head. */
export class Rig implements Body {
  readonly root = new THREE.Group();
  readonly body = new THREE.Group();
  readonly torso = new THREE.Group();
  readonly head = new THREE.Group();
  readonly skull = new THREE.Group();
  readonly hands: THREE.Group[] = [];
  readonly label = new TextSprite();
  fx: Fx | null = null;
  indoors = false;
  private skin: THREE.MeshStandardMaterial;
  private skinColor: THREE.Color;
  private tower: THREE.Group | null = null;
  private nose: THREE.Group | null = null;
  private ice: THREE.Mesh | null = null;
  private aura: THREE.Sprite | null = null;
  private dark: THREE.Mesh | null = null;
  /** Off the ground, for floating. */
  get lift() { return this.fx?.kind === 'float' ? this.fx.k * 1.7 : 0; }
  /** How much bigger than normal. */
  get size() {
    const kind = this.fx?.kind, k = this.fx?.k ?? 0;
    const grown = kind === 'giant' || kind === 'monster' ? 1 + GROWTH.giant * k : kind === 'tiny' ? 1 - GROWTH.tiny * k : 1;
    return this.indoors ? Math.min(grown, CEILING / 3.75) : grown;
  }
  /** How far the nose sticks out of the middle of the head. */
  get snout() { return this.fx?.kind === 'nose' ? 0.65 + 1.55 * this.fx.k : 0; }
  get height() { const k = this.fx?.k ?? 0; return 3.6 * this.size + this.lift + (this.fx?.kind === 'bighead' ? 1.15 * k : this.fx?.kind === 'hair' ? 2.35 * k : 0); }
  get radius() { return Math.max(0.7, this.size); }
  readonly arms: THREE.Group[] = [];
  readonly legs: THREE.Group[] = [];
  private eyes: THREE.MeshStandardMaterial;
  private mouth: THREE.MeshStandardMaterial;
  private vein = angerVein();
  private sweat = sweatDrop();
  /** Set by the stage: which way the eyes look, and whether to sweat. */
  gaze = 0;
  nervous = false;
  /** Which hand is holding something up: 0, 1 or neither (-1). */
  holding = -1;
  /** How far that hand has got from holding with both, 0 to 1. */
  grasp = 1;
  /** Lifts something too big to hold over their head, 0 to 1. */
  lifting = 0;
  /** How high the seat under them is. */
  perch = 0;
  /** Blend from what they were doing in the last scene. */
  from: { state: BodyState; k: number } | null = null;

  constructor(readonly spec: Character, withLabel = true) {
    const shirt = mat(spec.shirtColor, { rough: 0.55 });
    // Their own skin, because it may turn green.
    const skin = (this.skin = mat(spec.skin, { rough: 0.6 }).clone());
    this.skinColor = skin.color.clone();
    const pants = mat(spec.pantsColor, { rough: 0.65 });
    const dress = spec.decal === 'dress';
    const hoodie = spec.decal === 'hoodie';

    this.root.add(this.body);
    this.torso.position.y = LIMB;
    this.body.add(this.torso);
    this.torso.add(mesh(rbox(LIMB, LIMB, UNIT + 0.02, 0.09), shirt, 0, LIMB / 2, 0));
    this.torso.add(mesh(cyl(0.34, 0.42, 0.12, 20), hoodie ? shirt : skin, 0, LIMB + 0.03, 0));
    const collar = mesh(torus(0.36, 0.05), shirt, 0, LIMB + 0.01, 0);
    collar.rotation.x = Math.PI / 2;
    this.torso.add(collar);
    if (hoodie) this.torso.add(mesh(rbox(0.95, 0.42, 0.34, 0.16), shirt, 0, LIMB - 0.06, -0.38));
    const d = decal(spec.decal, spec.shirtColor);
    if (d) {
      d.position.set(0, 0.76, UNIT / 2 + 0.016);
      this.torso.add(d);
    }
    if (dress) {
      const skirt = mesh(cyl(0.8, 1.02, 0.95, 28), shirt, 0, -0.36, 0);
      skirt.scale.z = 0.82;
      this.torso.add(skirt);
    }
    if (!dress && !hoodie) {
      this.torso.add(mesh(rbox(LIMB + 0.02, 0.13, UNIT + 0.04, 0.03), '#22242e', 0, 0.06, 0));
      this.torso.add(mesh(rbox(0.2, 0.15, 0.05, 0.02), mat('#f2c230', { rough: 0.3, metal: 0.4 }), 0, 0.06, UNIT / 2 + 0.03));
    }

    this.head.position.set(0, LIMB + 0.05, 0);
    this.torso.add(this.head);
    const skull = this.skull;
    skull.position.y = HEAD.y;
    skull.scale.setScalar(1.06);
    this.head.add(skull);
    const block = new RoundedBoxGeometry(HEAD.x * 2, HEAD.y * 2, HEAD.z * 2, 6, HEAD.r);
    skull.add(mesh(block, skin));
    const layer = (map: THREE.Texture) => new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 0.8 });
    this.eyes = layer(eyesTexture('happy', false, 0));
    this.mouth = layer(mouthTexture('happy', 0));
    skull.add(new THREE.Mesh(EYES, this.eyes), new THREE.Mesh(MOUTH, this.mouth));
    this.vein.position.set(0.34, 0.3, 0.52);
    this.sweat.position.set(0.42, 0.2, 0.46);
    // Accessories were modelled for a head 1.3 wide.
    const worn = new THREE.Group();
    worn.scale.set(0.83, 0.8, 0.83);
    accessory(spec.accessory, worn, this.torso, spec.shirtColor);
    skull.add(hair(spec.hairStyle, spec.hairColor), this.vein, this.sweat, worn);

    const shoe = spec.id === 'hero' ? '#e2271f' : SHOES[hash(spec.id + spec.shirtColor) % SHOES.length];
    for (const s of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(s * (LIMB / 2 + UNIT / 2 - 0.02), LIMB - 0.2, 0);
      arm.add(mesh(rbox(UNIT - 0.06, LIMB - 0.02, UNIT - 0.06, 0.13), skin, 0, -0.44, 0));
      const sleeve = hoodie || dress ? 0.98 : 0.6;
      arm.add(mesh(rbox(UNIT + 0.02, sleeve, UNIT + 0.02, 0.1), shirt, 0, 0.23 - sleeve / 2, 0));
      const hand = new THREE.Group();
      hand.position.y = -0.98;
      arm.add(hand);
      this.torso.add(arm);
      this.arms.push(arm);
      this.hands.push(hand);

      const leg = new THREE.Group();
      leg.position.set(s * (UNIT / 2), LIMB, 0);
      leg.add(mesh(rbox(UNIT - 0.01, LIMB - 0.16, UNIT - 0.02, 0.07), dress ? skin : pants, 0, -0.56, 0));
      leg.add(mesh(rbox(UNIT + 0.05, 0.27, UNIT + 0.26, 0.1), dress ? '#a3202c' : '#f7f7f5', 0, -LIMB + 0.2, 0.09));
      leg.add(mesh(rbox(UNIT + 0.08, 0.12, UNIT + 0.31, 0.04), dress ? '#7c1620' : shoe, 0, -LIMB + 0.06, 0.09));
      this.body.add(leg);
      this.legs.push(leg);
    }

    this.label.sprite.visible = false;
    if (withLabel) this.root.add(this.label.sprite);
  }

  private pose(s: BodyState): Pose {
    const p = s.gait === 'stand' ? pose(s.action, s.local, s.length, s.seed, s.speaking ? 1 : 0) : gaitPose(s.gait, s.phase + s.seed);
    if (s.gait === 'walk' && s.speaking) {
      p.armR = [-0.55, 0.12];
      p.elbowR = 0.6 + Math.sin(s.t * 6) * 0.4;
    }
    p.yaw += s.yaw;
    p.headY += s.lookY;
    p.headX += s.lookX;
    return p;
  }

  /** The rule of the town at work on this body. */
  private transform(t: number) {
    const kind = this.fx?.kind, k = this.fx?.k ?? 0;
    this.head.scale.setScalar(kind === 'bighead' ? 1 + 0.95 * k : 1);
    // Hair grows up into a tower, not down over the eyes.
    if (kind === 'hair' && !this.tower) {
      this.tower = new THREE.Group();
      const m = mat(this.spec.hairColor, { rough: 0.3 });
      for (let n = 0; n < 7; n++) this.tower.add(mesh(sphere(0.5 - n * 0.035, 20), m, n % 2 ? 0.07 : -0.07, 0.25 + n * 0.36, 0));
      this.tower.position.y = 0.3;
      this.skull.add(this.tower);
    }
    if (this.tower) { this.tower.visible = kind === 'hair'; this.tower.scale.set(0.7 + 0.45 * k, Math.max(0.05, k), 0.7 + 0.45 * k); }
    this.skin.color.copy(this.skinColor).lerp(GREEN, kind === 'green' ? k * 0.9 : 0);
    this.skin.emissive.set(kind === 'glow' ? '#ffd94a' : '#000000');
    this.skin.emissiveIntensity = kind === 'glow' ? k * 0.55 : 0;
    if (kind === 'nose' && !this.nose) {
      this.nose = new THREE.Group();
      this.nose.position.set(0, -0.06, 0.46);
      const stick = mesh(cyl(0.12, 0.15, 1, 18), this.skin, 0, 0, 0.5);
      stick.rotation.x = Math.PI / 2;
      this.nose.add(stick);
      this.skull.add(this.nose, mesh(sphere(0.17, 18), mat('#ff7a6b', { rough: 0.5 }), 0, -0.06, 0.6));
    }
    if (this.nose) {
      const long = 0.12 + 1.4 * k;
      this.nose.scale.set(1 + k * 0.25, 1 + k * 0.25, long);
      const tip = this.skull.children.at(-1)!;
      tip.position.z = 0.46 + long;
      this.nose.visible = tip.visible = kind === 'nose';
    }
    if (kind === 'freeze' && !this.ice) this.root.add((this.ice = mesh(rbox(2.5, 1, 1.7, 0.12), mat('#9fe3ff', { rough: 0.08, opacity: 0.5, emissive: 0.12 }), 0, 0, 0, false)));
    if (this.ice) { const h = 0.05 + 4.3 * k; this.ice.scale.set(1, h, 1); this.ice.position.y = h / 2; this.ice.visible = kind === 'freeze' && k > 0.02; }
    if (kind === 'glow' && !this.aura) this.root.add((this.aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }))));
    if (this.aura) { this.aura.position.set(0, 2.1, -0.9); this.aura.scale.setScalar(0.01 + k * (7.4 + Math.sin(t * 7) * 0.4)); this.aura.visible = kind === 'glow'; }
    if (kind === 'shadow' && !this.dark) this.root.add((this.dark = monsterShadow()));
    if (this.dark) { const h = 0.6 + 1.25 * k; this.dark.scale.set(h * (1 + Math.sin(t * 5) * 0.02), h, 1); this.dark.position.set(0, 2 * h, -1.7); this.dark.visible = kind === 'shadow' && k > 0.02; }
  }

  update(s: BodyState) {
    this.transform(s.t);
    let p = this.pose(s);
    if (this.from && this.from.k < 1) p = blendPose(this.pose(this.from.state), p, this.from.k);
    const g = this.grasp, ease = (a: number, b: number) => a + (b - a) * g;
    if (this.holding === 0) { p.armL = [ease(p.armL[0], -1.35), ease(p.armL[1], 0.1)]; p.elbowL = ease(p.elbowL, 0); }
    if (this.holding === 1) { p.armR = [ease(p.armR[0], -1.35), ease(p.armR[1], -0.1)]; p.elbowR = ease(p.elbowR, 0); }
    if (this.lifting > 0) {
      const k = this.lifting, to = (a: [number, number], x: number, y: number): [number, number] => [a[0] + (x - a[0]) * k, a[1] + (y - a[1]) * k];
      p.armL = to(p.armL, -2.95, -0.12); p.armR = to(p.armR, -2.95, 0.12);
      p.elbowL *= 1 - k; p.elbowR *= 1 - k;
    }

    // Straight legs reach less far down when they swing, so the hips dip to keep the feet on the ground.
    const dip = LIMB * (1 - Math.cos(Math.min(Math.abs(p.legL), Math.abs(p.legR), 1.5))) * 0.92;
    this.body.position.set(0, (p.y - dip) * this.size + this.perch + this.lift + (this.lift ? Math.sin(s.t * 2.2) * 0.1 : 0), 0);
    this.body.rotation.set(p.pitch, p.yaw, p.roll, 'YXZ');
    this.body.scale.set(1 + p.squash * 0.5, 1 - p.squash, 1 + p.squash * 0.5).multiplyScalar(this.size);
    this.torso.rotation.x = p.lean;
    this.head.rotation.set(p.headX, p.headY, p.headZ, 'YXZ');
    this.head.position.z = p.headPush;
    // One solid arm: what an elbow would do goes into the shoulder.
    this.arms[0].rotation.set(p.armL[0] - p.elbowL * 0.55, 0, p.armL[1]);
    this.arms[1].rotation.set(p.armR[0] - p.elbowR * 0.55, 0, p.armR[1]);
    this.legs[0].rotation.x = p.legL;
    this.legs[1].rotation.x = p.legR;
    this.label.sprite.position.y = LABEL_Y + (this.height - 3.6) + p.y - dip - p.sink;

    const blink = s.action === 'sleep' || (s.t + s.seed * 1.3) % 3.3 < 0.12;
    const open = Math.max(p.mouth, s.talk);
    this.eyes.map = eyesTexture(s.emotion, blink, this.gaze);
    this.mouth.map = mouthTexture(s.emotion, Math.min(3, Math.round(open * 3)));
    this.vein.visible = s.emotion === 'angry';
    this.vein.scale.setScalar(0.7 + Math.sin(s.t * 13) * 0.1);
    this.sweat.visible = this.nervous;
    this.sweat.position.y = 0.3 - ((s.t * 0.7) % 1) * 0.4;
    this.sweat.scale.setScalar(0.42 * Math.min(1, ((s.t * 0.7) % 1) * 5));
  }

  dispose() {
    this.label.dispose();
    this.skin.dispose();
    this.eyes.dispose();
    this.mouth.dispose();
  }
}

const EYES = facePatch(0.92, 0.69, 0.0, 0.004);
const MOUTH = facePatch(0.42, 0.315, -0.235, 0.006);
