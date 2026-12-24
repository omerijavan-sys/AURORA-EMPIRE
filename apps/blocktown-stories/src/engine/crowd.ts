import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HERO, type Action, type Character, type Emotion } from '../../shared/types';
import { LABEL_Y, Rig, TextSprite } from './characters';
import { background, rand } from './kit';

/** Someone in the background: one frozen pose drawn in a few calls, so a full street stays cheap. */
export interface Extra {
  root: THREE.Group;
  label: TextSprite;
  yaw: number;
  seed: number;
}

/** Someone walking or running by. Body, arms and legs are one mesh each. */
export class Walker {
  readonly root = new THREE.Group();
  private inner = new THREE.Group();
  private limbs: THREE.Object3D[];
  /** What they look like, to tell people apart. */
  readonly look: string;
  constructor(n: number, readonly kid = false) {
    this.look = Object.values(uniqueLook(n)).slice(0, 3).join();
    const { body, limbs } = walkerModel(n, kid);
    this.limbs = limbs.map((l) => l.clone());
    this.inner.add(body.clone(), ...this.limbs);
    this.inner.scale.setScalar(kid ? 0.7 : 0.94 + rand(n) * 0.1);
    this.root.add(this.inner);
  }
  /** phase: steps in radians. */
  move(phase: number, run: boolean, sit = false) {
    const swing = Math.sin(phase) * (run ? 0.95 : 0.6);
    const [armL, armR, legL, legR] = this.limbs;
    armL.rotation.x = sit ? -1.1 : swing * 0.9;
    armR.rotation.x = sit ? -1.1 : -swing * 0.9;
    legL.rotation.x = sit ? -0.75 + swing * 0.5 : -swing;
    legR.rotation.x = sit ? -0.75 - swing * 0.5 : swing;
    this.inner.position.y = sit ? 0 : -0.12 * swing * swing + (run ? Math.abs(Math.cos(phase)) * 0.18 : 0);
  }
}
const walkerModels = new Map<string, { body: THREE.Group; limbs: THREE.Object3D[] }>();
function walkerModel(n: number, kid: boolean) {
  const kind = (n * 2 + Math.floor(n / KINDS)) % KINDS;
  const key = `${kind}${kid}`;
  let model = walkerModels.get(key);
  if (!model) {
    const rig = background(() => new Rig({ ...lookOf(kind + 20), ...(kid ? { hairStyle: (['spiky', 'bun', 'curly'] as const)[kind % 3] } : {}) }, false));
    rig.update({ action: 'idle', local: 5, length: 9, t: 1, gait: 'stand', phase: 0, yaw: 0, lookY: 0, lookX: 0, talk: kid ? 0.6 : 0, speaking: false, emotion: kid ? 'happy' : (['cool', 'happy'] as const)[kind % 2], seed: 0 });
    const limbs = [...rig.arms, ...rig.legs].map((limb, i) => {
      const at = new THREE.Vector3(limb.position.x, limb.position.y + (i < 2 ? rig.torso.position.y : 0), 0);
      limb.removeFromParent();
      limb.position.set(0, 0, 0);
      limb.rotation.set(0, 0, i < 2 ? (i ? 0.08 : -0.08) : 0);
      const baked = bake(limb);
      baked.position.copy(at);
      return baked;
    });
    walkerModels.set(key, (model = { body: bake(rig.root), limbs }));
  }
  const base = lookOf(kind + 20), look = uniqueLook(n);
  return { body: tinted(model.body, base, look), limbs: model.limbs.map((l) => tinted(l, base, look)) };
}

export type Pose = 'stand' | 'arms' | 'phone' | 'wave' | 'seat' | 'think';

const SHIRTS = ['#e8433f', '#f3b01c', '#2fa856', '#2f7be8', '#ef5fa0', '#8b5bd6', '#2bb5a8', '#f0f0ee', '#ff8a2b'];
const PANTS = ['#24346b', '#3b3f55', '#5b4636', '#2f7be8'];
const HAIR = ['#2a1c16', '#7a4320', '#f0b428', '#c9532a', '#17171c', '#ececec', '#8b3a2a'];
const SKIN = ['#ffd0a1', '#e8ae7c', '#a9714b', '#7b4a30', '#f6c39a'];
const STYLES: Character['hairStyle'][] = ['short', 'spiky', 'long', 'curly', 'bun', 'flat'];
const DECALS: Character['decal'][] = ['plain', 'hoodie', 'plain', 'lightning', 'heart', 'plain'];
const pick = <T,>(list: T[], n: number) => list[Math.floor(rand(n) * list.length)];

export const lookOf = (n: number): Character => ({
  ...HERO, id: `extra${n}`, name: '', shirtColor: pick(SHIRTS, n), pantsColor: pick(PANTS, n + 0.3),
  hairColor: pick(HAIR, n + 0.6), hairStyle: pick(STYLES, n + 0.9), skin: pick(SKIN, n + 1.2), decal: pick(DECALS, n + 1.5),
  accessory: pick(['none', 'none', 'none', 'glasses', 'cap', 'headphones'] as Character['accessory'][], n + 1.8),
});

/** Shirt, hair and skin in a combination nobody else within 315 people has. */
function uniqueLook(n: number): Colours {
  const k = Math.abs(Math.round(n));
  return { shirtColor: SHIRTS[(k * 5) % 9], hairColor: HAIR[(k * 3) % 7], skin: SKIN[(k * 2) % 5], pantsColor: PANTS[(k + Math.floor(k / 4)) % PANTS.length] };
}
type Colours = Pick<Character, 'shirtColor' | 'hairColor' | 'skin' | 'pantsColor'>;

/** A copy in other colours. The shape is shared, so a street of different people costs little. */
function tinted(source: THREE.Object3D, from: Colours, to: Colours): THREE.Object3D {
  const swap = (['shirtColor', 'hairColor', 'skin', 'pantsColor'] as const).map((k) => [new THREE.Color(from[k]), new THREE.Color(to[k])] as const);
  const copy = source.clone();
  copy.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o.material !== painted) return;
    const old = o.geometry as THREE.BufferGeometry;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', old.attributes.position);
    g.setAttribute('normal', old.attributes.normal);
    const c = new Float32Array(old.attributes.color.array);
    for (let i = 0; i < c.length; i += 3) {
      const hit = swap.find(([a]) => Math.abs(a.r - c[i]) + Math.abs(a.g - c[i + 1]) + Math.abs(a.b - c[i + 2]) < 0.004);
      if (hit) c.set([hit[1].r, hit[1].g, hit[1].b], i);
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    o.geometry = g;
  });
  return copy;
}

const painted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });

/** Merges everything plain in a posed figure into one mesh; faces and shirt pictures stay separate. */
function bake(source: THREE.Object3D): THREE.Group {
  const out = new THREE.Group();
  const parts: THREE.BufferGeometry[] = [];
  source.updateMatrixWorld(true);
  source.traverseVisible((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.MeshStandardMaterial;
    if (m.map) {
      const copy = new THREE.Mesh(o.geometry, m);
      copy.applyMatrix4(o.matrixWorld);
      out.add(copy);
      return;
    }
    const g: THREE.BufferGeometry = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    g.applyMatrix4(o.matrixWorld);
    const color = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < color.length; i += 3) color.set([m.color.r, m.color.g, m.color.b], i);
    g.setAttribute('color', new THREE.BufferAttribute(color, 3));
    parts.push(g);
  });
  const body = new THREE.Mesh(mergeGeometries(parts, false), painted);
  body.castShadow = body.receiveShadow = true;
  parts.forEach((g) => g.dispose());
  return out.add(body);
}

const ACTIONS: Record<Pose, Action> = { stand: 'idle', arms: 'armsCrossed', phone: 'idle', wave: 'point', seat: 'sit', think: 'mew' };
const KINDS = 9;
const made = new Map<string, THREE.Group>();

/** n picks the looks. A few figures are shared by everyone in the crowd. */
export function extra(n: number, pose: Pose, x: number, z: number, yaw: number, y = 0): Extra {
  const kind = Math.floor(rand(n * 1.7) * KINDS);
  const key = `${kind}${pose}`;
  let model = made.get(key);
  if (!model) {
    const rig = background(() => new Rig(lookOf(kind + 3), false));
    rig.holding = pose === 'phone' ? 0 : -1;
    rig.update({
      action: ACTIONS[pose], local: 5, length: 9, t: 1, gait: 'stand', phase: 0, yaw: 0, lookY: pose === 'phone' ? 0.15 : 0, lookX: pose === 'phone' ? 0.15 : 0,
      talk: 0, speaking: false, emotion: (['cool', 'happy', 'cool', 'happy'] as Emotion[])[kind % 4], seed: 0,
    });
    made.set(key, (model = bake(rig.root)));
  }
  const root = new THREE.Group();
  root.add(tinted(model, lookOf(kind + 3), uniqueLook(n)));
  root.position.set(x, y, z);
  root.rotation.y = yaw;
  const label = new TextSprite(2.2, true);
  label.sprite.position.y = LABEL_Y - (pose === 'seat' ? 1.0 : 0.05);
  label.sprite.visible = false;
  root.add(label.sprite);
  return { root, label, yaw, seed: n };
}
