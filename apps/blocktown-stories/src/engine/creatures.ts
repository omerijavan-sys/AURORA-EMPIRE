import * as THREE from 'three';
import { creatureSize } from '../../shared/creatures';
import type { Character } from '../../shared/types';
import { CEILING, TextSprite, type Body, type BodyState, type Fx } from './characters';
import { GROWTH } from './talk';
import { clamp01, cone, cyl, ease, mat, mesh, rbox, sphere, torus } from './kit';

/**
 * Non-human bodies. Each kind is its own model with its own way of moving;
 * none of them share parts with the people. All are modelled facing +z,
 * standing on y = 0 and about as tall as the hero, then scaled.
 */
const { sin, cos, abs, max, PI } = Math;
const HERO_HEIGHT = 3.55;

interface Motion {
  s: BodyState;
  /** 0 at rest, 1 at the height of a roar. */
  roar: number;
  /** 0 standing, 1 moving. */
  go: number;
  /** Step phase that also ticks when stomping on the spot. */
  step: number;
  open: number;
  blink: boolean;
}
interface Model { group: THREE.Group; height: number; radius: number; move(m: Motion): void }

const shade = (hex: string, by: number) => {
  const c = new THREE.Color(hex);
  // Darker shades keep some colour instead of falling to black.
  if (by < 0) c.multiplyScalar(1 + by * 3);
  else c.offsetHSL(0, 0, by);
  return `#${c.getHexString()}`;
};
const group = (parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
};
const scaled = (m: THREE.Mesh, x: number, y: number, z: number) => { m.scale.set(x, y, z); return m; };
const turned = <T extends THREE.Object3D>(m: T, x: number, y = 0, z = 0) => { m.rotation.set(x, y, z); return m; };

/** An eyeball looking along +z, with a lid that closes. */
function eyeball(r: number, iris: string, lid: string, slit = false) {
  const g = new THREE.Group();
  g.add(mesh(sphere(r, 32), mat('#ffffff', { rough: 0.15 }), 0, 0, 0, false));
  const look = group(g);
  look.add(scaled(mesh(sphere(r * 0.62, 32), mat(iris, { rough: 0.2, emissive: 0.25 }), 0, 0, r * 0.52, false), 1, 1, 0.9));
  look.add(scaled(mesh(sphere(r * 0.34, 14), mat('#0b0710', { rough: 0.1 }), 0, 0, r * 0.87, false), slit ? 0.42 : 1, slit ? 1.5 : 1, 0.7));
  look.add(mesh(sphere(r * 0.13, 8), mat('#ffffff', { emissive: 1 }), r * 0.2, r * 0.26, r * 1.05, false));
  const cap = new THREE.Mesh(new THREE.SphereGeometry(r * 1.09, 20, 10, 0, PI * 2, 0, PI / 2), mat(lid));
  g.add(cap);
  return {
    g, look,
    /** 0 = wide open, 1 = shut. */
    close(k: number) { cap.rotation.x = -0.75 + k * 2.3; },
  };
}

const spike = (parent: THREE.Object3D, r: number, h: number, color: string, x: number, y: number, z: number, rx = 0, rz = 0) => {
  const m = turned(mesh(cone(r, h, 8), mat(color, { rough: 0.4 }), x, y, z), rx, 0, rz);
  parent.add(m);
  return m;
};

/** A chain of shrinking balls that sways, for tails and necks. */
function chain(parent: THREE.Object3D, n: number, r: number, step: number, material: THREE.Material | string, shrink = 0.84) {
  const joints: THREE.Group[] = [];
  let at = parent;
  for (let i = 0; i < n; i++) {
    const g = group(at, 0, 0, i ? step * shrink ** i : 0);
    g.add(mesh(sphere(r * shrink ** i, 14), material));
    joints.push(g);
    at = g;
  }
  return joints;
}

function monster(spec: Character): Model {
  const g = new THREE.Group();
  const skin = mat(spec.shirtColor, { rough: 0.75 });
  const dark = shade(spec.shirtColor, -0.14);
  const light = shade(spec.shirtColor, 0.2);
  const bone = '#fff3d6';
  const body = group(g, 0, 1.75, 0);
  body.add(scaled(mesh(sphere(1.32, 26), skin), 1.04, 1.06, 0.96));
  body.add(scaled(mesh(sphere(1.05, 22), light, 0, -0.42, 0.38), 0.92, 0.8, 0.95));
  // Warts
  for (const [x, y, z, r] of [[-0.95, 0.5, 0.72, 0.16], [1.02, 0.15, 0.7, 0.2], [0.9, 0.75, 0.5, 0.12], [-1.12, -0.1, 0.55, 0.13], [-0.7, 1.05, 0.35, 0.11]]) body.add(mesh(sphere(r, 10), dark, x, y, z));
  const eye = eyeball(0.62, '#ffd21f', dark, true);
  eye.g.position.set(0, 0.62, 0.92);
  body.add(eye.g);
  const brow = mesh(rbox(1.5, 0.26, 0.4, 0.12), dark, 0, 1.2, 1.1);
  body.add(brow);
  // Mouth: a dark hole with a jaw that drops
  const hole = scaled(mesh(sphere(0.72, 20), mat('#3b0716', { rough: 0.9 }), 0, -0.35, 0.72, false), 1.05, 0.3, 0.92);
  body.add(hole);
  const tongue = scaled(mesh(sphere(0.34, 12), '#ff5a78', 0, -0.5, 1.1, false), 1, 0.35, 1);
  body.add(tongue);
  const upper = group(body, 0, -0.22, 0.72);
  const jaw = group(body, 0, -0.48, 0.62);
  for (let i = 0; i < 6; i++) {
    const a = -0.95 + (i / 5) * 1.9;
    spike(upper, 0.115, i % 5 ? 0.3 : 0.5, bone, sin(a) * 0.72, -0.08, cos(a) * 0.68, PI);
  }
  jaw.add(turned(mesh(torus(0.66, 0.15, PI), light, 0, -0.03, 0.08), PI / 2, 0, 0));
  for (let i = 0; i < 5; i++) {
    const a = -0.8 + (i / 4) * 1.6;
    spike(jaw, 0.105, 0.3, bone, sin(a) * 0.66, 0.14, 0.08 + cos(a) * 0.64);
  }
  // Curved horns
  for (const s of [-1, 1]) {
    const h = group(body, s * 0.72, 1.05, 0.05);
    h.rotation.z = -s * 0.65;
    h.add(mesh(cyl(0.2, 0.3, 0.5, 12), bone, 0, 0.2, 0));
    const tip = group(h, 0, 0.42, 0);
    tip.rotation.z = s * 0.75;
    tip.add(mesh(cone(0.2, 0.75, 12), bone, 0, 0.32, 0));
    h.add(turned(mesh(torus(0.27, 0.05), shade(bone, -0.2), 0, 0.12, 0), PI / 2));
  }
  // Spikes from head to tail
  for (let i = 0; i < 6; i++) {
    const a = 0.15 + i * 0.42;
    spike(body, 0.24 - i * 0.012, 0.62, '#ffb52e', 0, cos(a) * 1.4, -sin(a) * 1.3, -a);
  }
  const tail = chain(group(body, 0, -0.85, -1.0), 7, 0.44, 0.42, skin);
  tail[0].parent!.rotation.y = PI;
  spike(tail[6], 0.24, 0.55, '#ffb52e', 0, 0, 0.3, PI / 2);
  // Long arms with claws
  const arms = [-1, 1].map((s) => {
    const arm = group(body, s * 1.18, 0.12, 0.15);
    arm.add(mesh(sphere(0.36, 14), skin));
    arm.add(scaled(mesh(sphere(0.32, 14), skin, 0, -0.5, 0), 0.9, 1.7, 0.9));
    const fore = group(arm, 0, -0.95, 0);
    fore.add(scaled(mesh(sphere(0.34, 14), skin, 0, -0.32, 0.05), 1, 1.5, 1));
    const hand = group(fore, 0, -0.85, 0.12);
    hand.add(mesh(sphere(0.38, 14), dark));
    for (const c of [-1, 0, 1]) spike(hand, 0.11, 0.46, bone, c * 0.22, -0.32, 0.18, PI - 0.35, c * 0.25);
    return { arm, fore, s };
  });
  const legs = [-1, 1].map((s) => {
    const leg = group(g, s * 0.62, 0.95, 0);
    leg.add(scaled(mesh(sphere(0.48, 16), skin, 0, -0.25, 0), 1, 1.25, 1));
    leg.add(mesh(rbox(0.86, 0.42, 1.1, 0.2), dark, 0, -0.74, 0.18));
    for (const c of [-1, 0, 1]) spike(leg, 0.12, 0.34, bone, c * 0.27, -0.82, 0.8, PI / 2);
    return leg;
  });
  return {
    group: g, height: 3.55, radius: 1.35,
    move({ s, roar, go, step, open, blink }) {
      const w = sin(step);
      legs[0].rotation.x = -w * 0.6 * go;
      legs[1].rotation.x = w * 0.6 * go;
      legs[0].position.y = 0.95 + max(0, cos(step)) * 0.3 * go;
      legs[1].position.y = 0.95 + max(0, -cos(step)) * 0.3 * go;
      const breathe = sin(s.t * 2.2) * 0.02;
      body.position.y = 1.75 + abs(w) * 0.16 * go + roar * 0.1;
      body.rotation.set(-0.32 * roar + go * 0.14, 0, w * 0.1 * go + sin(s.t * 46) * 0.03 * roar);
      body.scale.set(1 + breathe + roar * 0.05, 1 - breathe + roar * 0.04, 1 + breathe);
      hole.scale.y = 0.16 + open * 0.95;
      hole.position.y = -0.32 - open * 0.26;
      tongue.visible = open > 0.3;
      tongue.position.y = -0.42 - open * 0.5;
      jaw.position.y = -0.4 - open * 0.66;
      jaw.rotation.x = open * 0.25;
      eye.close(blink ? 1 : 0.16);
      eye.look.rotation.x = 0.3 + roar * 0.2;
      brow.position.y = 1.16 + roar * 0.14;
      brow.rotation.z = sin(s.t * 1.7) * 0.05;
      for (const { arm, fore, s: side } of arms) {
        arm.rotation.set(-0.35 - w * side * 0.55 * go - roar * 1.5, 0, side * (0.3 + roar * 0.95 + breathe * 2));
        fore.rotation.x = -0.55 - roar * 0.4 + sin(s.t * 20) * 0.1 * roar;
      }
      tail.forEach((j, i) => (j.rotation.y = sin(s.t * 3.2 - i * 0.6) * 0.17));
    },
  };
}

function wing(color: string, side: number) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(0.75, 1.25);
  shape.lineTo(2.5, 1.0);
  shape.quadraticCurveTo(2.0, 0.55, 2.05, -0.2);
  shape.quadraticCurveTo(1.5, 0.1, 1.25, -0.55);
  shape.quadraticCurveTo(0.8, -0.1, 0.1, -0.55);
  const membrane = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 0.7 }));
  membrane.castShadow = true;
  const g = new THREE.Group();
  g.add(membrane);
  const bone = (x0: number, y0: number, x1: number, y1: number) => {
    const m = mesh(cyl(0.05, 0.08, Math.hypot(x1 - x0, y1 - y0), 8), shade(color, -0.2), (x0 + x1) / 2, (y0 + y1) / 2, 0);
    m.rotation.z = -Math.atan2(x1 - x0, y1 - y0);
    g.add(m);
  };
  bone(0, 0, 0.75, 1.25); bone(0.75, 1.25, 2.5, 1); bone(0.75, 1.25, 2.05, -0.2); bone(0.75, 1.25, 1.25, -0.55);
  g.scale.x = side;
  return g;
}

function dragon(spec: Character): Model {
  const g = new THREE.Group();
  const skin = mat(spec.shirtColor, { rough: 0.6 });
  const belly = '#ffd98a';
  const dark = shade(spec.shirtColor, -0.15);
  const bone = '#fff3d6';
  const body = group(g, 0, 1.45, 0);
  body.add(scaled(mesh(sphere(0.92, 22), skin), 0.95, 1.12, 1.05));
  // Belly plates
  for (let i = 0; i < 6; i++) body.add(turned(mesh(rbox(1.05 - abs(i - 2.5) * 0.13, 0.25, 0.22, 0.09), belly, 0, -0.74 + i * 0.29, Math.sqrt(1 - ((-0.74 + i * 0.29) / 1.05) ** 2) * 0.97 - 0.02), (i - 2.5) * -0.3));
  const neck = group(body, 0, 0.75, 0.3);
  for (let i = 0; i < 4; i++) neck.add(mesh(sphere(0.52 - i * 0.045, 16), skin, 0, i * 0.26, i * 0.1));
  const head = group(neck, 0, 1.0, 0.42);
  head.add(scaled(mesh(sphere(0.56, 20), skin), 1, 0.88, 1));
  head.add(mesh(rbox(0.74, 0.36, 0.95, 0.16), skin, 0, -0.06, 0.72));
  for (const s of [-1, 1]) {
    head.add(mesh(sphere(0.11, 10), dark, s * 0.2, 0.16, 1.12));
    head.add(mesh(sphere(0.05, 8), '#1a0a0a', s * 0.2, 0.18, 1.21, false));
    for (let i = 0; i < 4; i++) spike(head, 0.06, 0.2, bone, s * 0.3, -0.3, 0.45 + i * 0.22, PI);
    spike(head, 0.14, 0.75, bone, s * 0.34, 0.6, -0.28, -0.7, -s * 0.2);
    spike(head, 0.12, 0.42, '#ff9b2e', s * 0.58, 0.05, -0.2, -1.1, -s * 0.9);
  }
  const eyes = [-1, 1].map((s) => {
    const e = eyeball(0.23, '#9dff3d', dark, true);
    e.g.position.set(s * 0.33, 0.25, 0.36);
    e.g.rotation.y = s * 0.45;
    head.add(e.g);
    return e;
  });
  const jaw = group(head, 0, -0.24, 0.28);
  jaw.add(mesh(rbox(0.64, 0.17, 0.88, 0.08), belly, 0, -0.06, 0.42));
  jaw.add(mesh(rbox(0.38, 0.06, 0.7, 0.03), '#ff5a78', 0, 0.05, 0.42, false));
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) spike(jaw, 0.05, 0.17, bone, s * 0.25, 0.09, 0.35 + i * 0.2);
  // Fire breath, only at the height of a roar
  const fire = group(head, 0, -0.2, 1.25);
  ['#ff5a1f', '#ff9a1f', '#ffe14a'].forEach((c, i) => {
    const f = turned(mesh(cone(0.42 - i * 0.11, 1.7 - i * 0.35, 24), mat(c, { emissive: 1, opacity: 0.85 }), 0, 0, 0.85 - i * 0.15, false), -PI / 2);
    fire.add(f);
  });
  for (let i = 0; i < 7; i++) spike(body, 0.17, 0.42, '#ff9b2e', 0, 1.0 - i * 0.24, -0.55 - sin(i * 0.5) * 0.45, -0.5 - i * 0.22);
  const tail = chain(group(body, 0, -0.55, -0.75), 8, 0.42, 0.42, skin, 0.87);
  tail[0].parent!.rotation.y = PI;
  spike(tail[7], 0.26, 0.55, '#ff9b2e', 0, 0, 0.28, PI / 2);
  const wings = [-1, 1].map((s) => {
    const w = group(body, s * 0.5, 0.55, -0.55);
    w.add(wing('#ff9b2e', s));
    return { w, s };
  });
  const arms = [-1, 1].map((s) => {
    const a = group(body, s * 0.82, 0.2, 0.45);
    a.add(scaled(mesh(sphere(0.2, 12), skin, 0, -0.22, 0.1), 1, 1.7, 1));
    for (const c of [-1, 0, 1]) spike(a, 0.05, 0.2, bone, c * 0.1, -0.58, 0.2, PI - 0.5);
    return a;
  });
  const legs = [-1, 1].map((s) => {
    const leg = group(g, s * 0.62, 1.0, 0);
    leg.add(scaled(mesh(sphere(0.46, 16), skin, 0, -0.15, 0), 0.9, 1.3, 1.1));
    leg.add(mesh(rbox(0.55, 0.3, 0.95, 0.14), skin, 0, -0.84, 0.2));
    for (const c of [-1, 0, 1]) spike(leg, 0.08, 0.26, bone, c * 0.18, -0.88, 0.74, PI / 2);
    return leg;
  });
  return {
    group: g, height: 3.75, radius: 1.3,
    move({ s, roar, go, step, open, blink }) {
      const w = sin(step);
      const air = s.action === 'fly' ? 1 : 0;
      const beat = sin(s.t * (air || go ? 11 : 4));
      g.position.y = air * (1.1 + beat * -0.18);
      legs.forEach((l, i) => { l.rotation.x = (i ? 1 : -1) * w * 0.6 * go * (1 - air) + air * 0.7; });
      body.position.y = 1.45 + abs(w) * 0.12 * go;
      body.rotation.set(0.12 * go + 0.35 * air - 0.18 * roar, 0, w * 0.06 * go);
      neck.rotation.x = -0.12 - roar * 0.35 + sin(s.t * 1.8) * 0.05;
      head.rotation.set(0.1 + roar * 0.72 + s.lookX, s.lookY * 0.6, sin(s.t * 1.3) * 0.06);
      jaw.rotation.x = open * 0.72;
      fire.visible = roar > 0.55;
      fire.scale.set(0.9 + sin(s.t * 40) * 0.12, 0.9 + cos(s.t * 37) * 0.12, clamp01((roar - 0.5) * 2) * (1 + sin(s.t * 31) * 0.12));
      eyes.forEach((e) => e.close(blink ? 1 : 0.22 - roar * 0.1));
      wings.forEach(({ w: wg, s: side }) => { wg.rotation.set(0, side * (0.35 - beat * 0.15), side * (0.1 + beat * (0.2 + 0.45 * max(air, go, roar)))); });
      arms.forEach((a, i) => (a.rotation.x = -0.5 - roar * 0.7 + (i ? w : -w) * 0.3 * go));
      tail.forEach((j, i) => { j.rotation.y = sin(s.t * 2.8 - i * 0.55) * 0.15; j.rotation.x = -0.05 + i * 0.015; });
    },
  };
}

/** A rounded outline through the given points, for spinning into a body. */
const smooth = (points: number[][]) => new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(26).map((p) => new THREE.Vector2(max(0.001, p.x), max(0, p.y)));

function ghost(spec: Character): Model {
  const g = new THREE.Group();
  const float = group(g);
  const material = new THREE.MeshStandardMaterial({ color: spec.shirtColor, emissive: spec.shirtColor, emissiveIntensity: 0.12, transparent: true, opacity: 0.78, roughness: 0.5, side: THREE.DoubleSide });
  const points = smooth([[1.0, 0], [1.02, 0.3], [0.98, 0.9], [0.95, 1.5], [0.88, 2.0], [0.7, 2.45], [0.4, 2.75], [0.001, 2.85]]);
  const sheet = new THREE.LatheGeometry(points, 40);
  const base = sheet.attributes.position.array.slice();
  const cloth = new THREE.Mesh(sheet, material);
  cloth.castShadow = true;
  float.add(cloth);
  const black = mat('#1b1830', { rough: 0.2 });
  const eyes = [-1, 1].map((s) => {
    const e = group(float, s * 0.34, 2.0, 0.78);
    e.add(scaled(mesh(sphere(0.2, 14), black, 0, 0, 0, false), 0.9, 1.35, 0.5));
    e.add(mesh(sphere(0.06, 8), mat('#ffffff', { emissive: 1 }), 0.05, 0.1, 0.09, false));
    float.add(scaled(mesh(sphere(0.15, 10), mat('#ff9fc0', { opacity: 0.7 }), s * 0.6, 1.68, 0.68, false), 1, 0.6, 0.4));
    return e;
  });
  const mouth = scaled(mesh(sphere(0.24, 14), black, 0, 1.52, 0.86, false), 1, 0.4, 0.5);
  float.add(mouth);
  const arms = [-1, 1].map((s) => {
    const a = group(float, s * 0.85, 1.55, 0.15);
    const m = scaled(new THREE.Mesh(sphere(0.24, 14), material), 0.85, 1.7, 0.85);
    m.position.y = -0.25;
    a.add(m);
    return { a, s };
  });
  return {
    group: g, height: 3.5, radius: 1,
    move({ s, roar, go, open, blink }) {
      float.position.y = 0.55 + sin(s.t * 2.4 + s.seed) * 0.17;
      float.rotation.set(go * 0.28 - roar * 0.15, 0, sin(s.t * 1.6) * 0.07);
      // The hem ripples and trails behind.
      const p = sheet.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = base[i * 3], y = base[i * 3 + 1], z = base[i * 3 + 2];
        const low = clamp01(1 - y / 1.4);
        const a = Math.atan2(x, z);
        const r = 1 + low * 0.13 * sin(a * 6 + s.t * 5);
        p.setXYZ(i, x * r + sin(s.t * 3 + y * 2) * 0.05 * low, y + (y < 0.05 ? sin(a * 6 + s.t * 5) * 0.2 : 0), z * r - low * go * 0.5);
      }
      p.needsUpdate = true;
      sheet.computeVertexNormals();
      eyes.forEach((e) => (e.scale.y = blink ? 0.12 : 1 + roar * 0.3));
      mouth.scale.set(1 + open * 0.4, 0.35 + open * 1.4, 0.5);
      arms.forEach(({ a, s: side }) => a.rotation.set(-0.6 - roar * 1.5 - go * 0.5, 0, side * (0.7 + roar * 0.8 + sin(s.t * 3) * 0.15)));
    },
  };
}

function slime(spec: Character): Model {
  const g = new THREE.Group();
  const blob = group(g);
  const jelly = new THREE.MeshStandardMaterial({ color: spec.shirtColor, emissive: spec.shirtColor, emissiveIntensity: 0.18, transparent: true, opacity: 0.82, roughness: 0.08 });
  const profile = smooth([[0.001, 0], [1.45, 0], [1.62, 0.22], [1.58, 0.7], [1.36, 1.4], [1.0, 2.1], [0.58, 2.65], [0.25, 3.0], [0.001, 3.1]]);
  const skin = new THREE.Mesh(new THREE.LatheGeometry(profile, 36), jelly);
  skin.castShadow = true;
  blob.add(skin);
  blob.add(scaled(mesh(sphere(0.9, 18), mat(shade(spec.shirtColor, -0.15), { opacity: 0.5 }), 0, 0.95, 0, false), 1, 0.8, 1));
  const bubbles = [0, 1, 2, 3, 4].map((i) => { const b = mesh(sphere(0.12 + (i % 3) * 0.05, 10), mat('#ffffff', { opacity: 0.55 }), 0, 0, 0, false); blob.add(b); return b; });
  blob.add(turned(scaled(mesh(sphere(0.2, 10), mat('#ffffff', { emissive: 0.8, opacity: 0.8 }), -0.62, 2.0, 0.72, false), 1.5, 0.7, 0.4), 0, 0, 0.8));
  const eyes = [-1, 1].map((s) => {
    const e = eyeball(0.34, '#2b2350', shade(spec.shirtColor, -0.12));
    e.g.position.set(s * 0.52, 1.55, 1.12);
    blob.add(e.g);
    return e;
  });
  const mouth = scaled(mesh(sphere(0.36, 16), '#0d4a2a', 0, 0.92, 1.4, false), 1, 0.35, 0.4);
  blob.add(mouth);
  return {
    group: g, height: 3.1, radius: 1.5,
    move({ s, roar, go, open, blink }) {
      // Squash, stretch, hop.
      const busy = max(go, s.action === 'hop' || s.action === 'jump' ? 1 : 0);
      const c = (s.t * 1.9) % 1;
      const air = sin(clamp01((c - 0.25) / 0.6) * PI) * busy;
      const squash = c < 0.25 ? sin((c / 0.25) * PI) * 0.32 * busy : c > 0.85 ? sin(((c - 0.85) / 0.15) * PI) * 0.36 * busy : -air * 0.2;
      const wobble = sin(s.t * 5) * 0.045;
      const k = squash + wobble - roar * 0.22;
      blob.position.y = air * 1.3;
      blob.scale.set(1 + k * 0.7, 1 - k, 1 + k * 0.7);
      blob.rotation.z = sin(s.t * 3) * 0.05;
      bubbles.forEach((b, i) => b.position.set(sin(i * 2.4) * 0.7, 0.3 + ((s.t * 0.3 + i * 0.23) % 1) * 1.7, cos(i * 2.4) * 0.5));
      eyes.forEach((e) => e.close(blink ? 1 : 0.05));
      mouth.scale.set(1 + open * 0.3, 0.25 + open * 1.1, 0.4);
    },
  };
}

function spider(spec: Character): Model {
  const g = new THREE.Group();
  const fur = mat(spec.shirtColor, { rough: 0.95 });
  const dark = shade(spec.shirtColor, -0.08);
  const body = group(g, 0, 1.75, 0);
  body.add(scaled(mesh(sphere(1.2, 24), fur, 0, 0.45, -1.25), 1, 0.95, 1.08));
  for (let i = 0; i < 3; i++) body.add(scaled(mesh(sphere(0.32 - i * 0.05, 12), '#ff4d5e', 0, 1.45 - i * 0.2, -1.0 - i * 0.52, false), 1, 0.4, 1));
  const head = group(body, 0, 0.1, 0.35);
  head.add(mesh(sphere(0.74, 20), fur));
  const eyes = ([[-0.27, 0.22, 0.58, 0.25], [0.27, 0.22, 0.58, 0.25], [-0.58, 0.36, 0.34, 0.15], [0.58, 0.36, 0.34, 0.15], [-0.2, 0.58, 0.42, 0.12], [0.2, 0.58, 0.42, 0.12]] as const).map(([x, y, z, r]) => {
    const e = eyeball(r, '#ff2f4d', dark);
    e.g.position.set(x, y, z);
    e.g.rotation.y = x * 0.9;
    head.add(e.g);
    return e;
  });
  const fangs = [-1, 1].map((s) => {
    const f = group(head, s * 0.2, -0.32, 0.6);
    f.add(mesh(sphere(0.15, 10), dark));
    spike(f, 0.09, 0.42, '#fff3d6', 0, -0.26, 0.05, PI);
    return { f, s };
  });
  const legs = Array.from({ length: 8 }, (_, i) => {
    const s = i % 2 ? 1 : -1;
    const row = i >> 1;
    const hip = group(body, s * 0.5, 0, 0.35 - row * 0.32);
    hip.rotation.y = s * (-0.75 + row * 0.5);
    const up = group(hip);
    up.add(turned(mesh(cyl(0.12, 0.17, 1.55, 8), fur, s * 0.6, 0.45, 0), 0, 0, -s * 0.95));
    const knee = group(up, s * 1.22, 0.9, 0);
    knee.add(mesh(sphere(0.17, 10), '#ff4d5e'));
    knee.add(turned(mesh(cyl(0.12, 0.03, 2.75, 8), fur, s * 0.27, -1.3, 0), 0, 0, s * 0.2));
    return { hip, up, s, row, base: hip.rotation.y, odd: (row + (i % 2)) % 2 };
  });
  return {
    group: g, height: 3.4, radius: 2,
    move({ s, roar, go, step, open, blink }) {
      const w = step * 1.6;
      body.position.y = 1.75 + sin(s.t * 3) * 0.05 + abs(sin(w)) * 0.08 * go + roar * 0.35;
      body.rotation.x = -roar * 0.45;
      legs.forEach((l) => {
        const a = w + l.odd * PI;
        l.hip.rotation.y = l.base + sin(a) * 0.35 * go;
        l.up.rotation.z = l.s * (max(0, cos(a)) * 0.4 * go + (l.row === 0 ? roar * 0.9 : 0) + sin(s.t * 2.5 + l.row) * 0.03);
      });
      eyes.forEach((e, i) => e.close(blink && i % 2 === 0 ? 1 : 0.1));
      fangs.forEach(({ f, s: side }) => (f.rotation.z = side * open * 0.6));
    },
  };
}

function robot(spec: Character): Model {
  const g = new THREE.Group();
  const metal = mat(spec.shirtColor, { rough: 0.32, metal: 0.45 });
  const dark = mat('#39455c', { rough: 0.4, metal: 0.5 });
  const lamp = (color: string) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.4 });
  const body = group(g, 0, 1.0, 0);
  body.add(mesh(rbox(1.5, 1.25, 1.05, 0.09), metal, 0, 0.62, 0));
  body.add(mesh(rbox(1.0, 0.62, 0.08, 0.05), dark, 0, 0.68, 0.53));
  const lights = ['#ff4d5e', '#ffd02e', '#38e06a'].map((c, i) => { const m = lamp(c); body.add(mesh(sphere(0.1, 10), m, -0.3 + i * 0.3, 0.82, 0.58, false)); return m; });
  body.add(mesh(rbox(0.75, 0.13, 0.05, 0.02), mat('#7ff0ff', { emissive: 0.8 }), 0, 0.53, 0.58, false));
  for (const x of [-0.64, 0.64]) for (const y of [0.12, 1.12]) body.add(mesh(sphere(0.055, 8), dark, x, y, 0.54));
  body.add(mesh(cyl(0.2, 0.2, 0.25, 12), dark, 0, 1.35, 0));
  const head = group(body, 0, 1.45, 0);
  head.add(mesh(rbox(1.3, 0.88, 0.95, 0.08), metal, 0, 0.44, 0));
  head.add(mesh(rbox(1.08, 0.42, 0.08, 0.06), mat('#10182a', { rough: 0.1 }), 0, 0.55, 0.47));
  const glow = lamp('#38f2ff');
  const eyes = [-1, 1].map((s) => { const e = mesh(rbox(0.24, 0.24, 0.06, 0.06), glow, s * 0.27, 0.55, 0.53, false); head.add(e); return e; });
  const bars = Array.from({ length: 7 }, (_, i) => { const b = mesh(rbox(0.07, 0.2, 0.05, 0.015), lamp('#ffb52e'), -0.27 + i * 0.09, 0.17, 0.49, false); head.add(b); return b; });
  for (const s of [-1, 1]) head.add(turned(mesh(cyl(0.19, 0.19, 0.16, 14), dark, s * 0.72, 0.45, 0), 0, 0, PI / 2));
  const antenna = group(head, 0, 0.88, 0);
  antenna.add(mesh(cyl(0.035, 0.05, 0.5, 8), dark, 0, 0.24, 0));
  const bulb = lamp('#ff3347');
  antenna.add(mesh(sphere(0.13, 12), bulb, 0, 0.55, 0, false));
  const arms = [-1, 1].map((s) => {
    const a = group(body, s * 0.95, 1.02, 0);
    a.add(mesh(sphere(0.24, 12), dark));
    a.add(mesh(cyl(0.13, 0.13, 0.75, 10), metal, 0, -0.42, 0));
    const claw = group(a, 0, -0.88, 0);
    claw.add(mesh(rbox(0.36, 0.2, 0.36, 0.05), dark));
    for (const c of [-1, 1]) claw.add(mesh(rbox(0.1, 0.34, 0.24, 0.03), metal, c * 0.14, -0.22, 0));
    return { a, claw };
  });
  const legs = [-1, 1].map((s) => {
    const l = group(g, s * 0.42, 1.02, 0);
    l.add(mesh(cyl(0.15, 0.15, 0.8, 10), dark, 0, -0.42, 0));
    l.add(mesh(rbox(0.56, 0.24, 0.85, 0.06), metal, 0, -0.88, 0.1));
    return l;
  });
  return {
    group: g, height: 3.95, radius: 1.1,
    move({ s, roar, go, step, open, blink }) {
      // Moves in clicks, not curves.
      const snap = (v: number) => Math.round(v * 3.5) / 3.5;
      const w = snap(sin(step));
      legs[0].rotation.x = -w * 0.5 * go;
      legs[1].rotation.x = w * 0.5 * go;
      body.position.y = 1.0 + abs(w) * 0.07 * go;
      body.rotation.z = w * 0.05 * go + sin(s.t * 50) * 0.012 * roar;
      head.rotation.y = snap(sin(s.t * 1.1 + s.seed)) * 0.28 * (1 - go);
      arms[0].a.rotation.x = w * 0.55 * go - roar * 2.6 - (s.action === 'point' ? 1.55 : 0);
      arms[1].a.rotation.x = -w * 0.55 * go - roar * 2.6;
      arms.forEach(({ claw }) => (claw.rotation.y = snap(sin(s.t * 2)) * 0.5));
      eyes.forEach((e) => (e.scale.y = blink ? 0.15 : 1));
      const mad = s.emotion === 'angry' || roar > 0.2;
      glow.color.set(mad ? '#ff3b3b' : '#38f2ff');
      glow.emissive.copy(glow.color);
      bars.forEach((b, i) => (b.scale.y = 0.3 + open * (0.6 + 0.8 * abs(sin(s.t * 19 + i * 1.7)))));
      bulb.emissiveIntensity = 0.4 + (sin(s.t * 7) > 0 ? 1.6 : 0);
      lights.forEach((l, i) => (l.emissiveIntensity = Math.floor(s.t * 3) % 3 === i ? 2 : 0.25));
      antenna.rotation.z = sin(s.t * 9) * 0.08;
    },
  };
}

function pet(spec: Character, cat: boolean): Model {
  const g = new THREE.Group();
  const fur = mat(spec.shirtColor, { rough: 0.9 });
  const pale = cat ? '#fff1dc' : '#ffe6c4';
  const dark = shade(spec.shirtColor, -0.17);
  const body = group(g, 0, 1.55, 0);
  body.add(mesh(rbox(1.15, 1.1, 2.2, 0.42), fur, 0, 0, -0.25));
  body.add(mesh(rbox(0.8, 0.75, 0.5, 0.24), pale, 0, -0.18, 0.72));
  if (cat) for (let i = 0; i < 3; i++) body.add(mesh(rbox(1.18, 0.5, 0.16, 0.07), dark, 0, 0.33, 0.1 - i * 0.48));
  else body.add(mesh(rbox(1.19, 0.65, 0.8, 0.2), dark, 0, 0.25, -0.5));
  body.add(turned(mesh(torus(0.5, 0.09), '#ff3d55', 0, 0.42, 0.85), 0.9));
  body.add(mesh(sphere(0.13, 10), mat('#ffd02e', { metal: 0.4, rough: 0.3 }), 0, 0.02, 1.2));
  const head = group(body, 0, 1.0, 1.05);
  head.add(mesh(rbox(1.35, 1.15, 1.05, 0.38), fur));
  head.add(mesh(rbox(cat ? 0.62 : 0.72, cat ? 0.36 : 0.46, cat ? 0.32 : 0.66, 0.17), pale, 0, -0.24, cat ? 0.6 : 0.74));
  head.add(scaled(mesh(sphere(cat ? 0.09 : 0.16, 12), cat ? '#ff7a94' : '#1d1418', 0, cat ? -0.1 : -0.05, cat ? 0.78 : 1.08), 1.2, 0.8, 0.8));
  const eyes = [-1, 1].map((s) => {
    const e = eyeball(0.21, cat ? '#7be04a' : '#6b3a1c', dark, cat);
    e.g.position.set(s * 0.33, 0.13, 0.48);
    head.add(e.g);
    return e;
  });
  const jaw = group(head, 0, -0.42, 0.45);
  jaw.add(mesh(rbox(cat ? 0.4 : 0.55, 0.13, cat ? 0.3 : 0.55, 0.06), pale, 0, 0, 0.2));
  const tongue = mesh(rbox(0.26, 0.06, 0.45, 0.03), '#ff6b8a', 0, 0.07, 0.35, false);
  jaw.add(tongue);
  const ears = [-1, 1].map((s) => {
    const e = group(head, s * (cat ? 0.42 : 0.62), cat ? 0.5 : 0.42, -0.05);
    if (cat) {
      e.add(turned(mesh(cone(0.3, 0.62, 4), fur, 0, 0.24, 0), 0, PI / 4));
      e.add(turned(mesh(cone(0.17, 0.4, 4), '#ff9fb2', 0, 0.2, 0.1, false), 0, PI / 4));
    } else e.add(mesh(rbox(0.24, 0.95, 0.55, 0.11), dark, s * 0.1, -0.38, 0));
    return { e, s };
  });
  if (cat) for (const s of [-1, 1]) for (const k of [-1, 0, 1]) head.add(turned(mesh(cyl(0.014, 0.014, 0.75, 5), '#ffffff', s * 0.62, -0.22 + k * 0.1, 0.72, false), 0, 0, PI / 2 + s * k * 0.16));
  const tail = chain(group(body, 0, 0.35, -1.3), 7, cat ? 0.18 : 0.22, 0.3, cat ? dark : fur, 0.95);
  tail[0].parent!.rotation.set(-(cat ? 0.9 : 0.75), PI, 0);
  const legs = ([[-0.36, 0.55], [0.36, 0.55], [-0.36, -1.0], [0.36, -1.0]] as const).map(([x, z]) => {
    const l = group(g, x, 1.2, z);
    l.add(mesh(rbox(0.38, 0.85, 0.42, 0.15), fur, 0, -0.35, 0));
    const low = group(l, 0, -0.68, 0);
    low.add(mesh(rbox(0.33, 0.5, 0.36, 0.13), fur, 0, -0.1, 0));
    low.add(mesh(rbox(0.44, 0.24, 0.56, 0.11), pale, 0, -0.39, 0.09));
    return { l, low };
  });
  return {
    group: g, height: 3.35, radius: 1.95,
    move({ s, roar, go, step, open, blink }) {
      // Diagonal pairs: a trot.
      const w = step * 1.5;
      legs.forEach(({ l, low }, i) => {
        const a = w + (i === 1 || i === 2 ? PI : 0);
        l.rotation.x = -sin(a) * 0.62 * go;
        low.rotation.x = max(0, -cos(a)) * 0.9 * go;
      });
      const jump = s.action === 'jump' || s.action === 'hop' || s.action === 'celebrate' ? abs(sin(s.t * 6)) * 0.7 : 0;
      g.position.y = jump + abs(sin(w)) * 0.12 * go;
      body.rotation.set(sin(w * 2) * 0.05 * go - roar * 0.08, 0, 0);
      head.rotation.set(s.lookX * 0.8 - roar * 0.38, s.lookY * 0.6, sin(s.t * 1.7) * 0.12 * (1 - go));
      jaw.rotation.x = 0.08 + open * 0.55;
      tongue.visible = !cat;
      eyes.forEach((e) => e.close(blink ? 1 : cat ? 0.22 : 0.08));
      ears.forEach(({ e, s: side }) => (e.rotation.z = cat ? -side * 0.12 + sin(s.t * 4 + side) * 0.05 : side * (0.12 + abs(sin(w)) * 0.35 * go)));
      tail.forEach((j, i) => { j.rotation.y = sin(s.t * (cat ? 2.2 : 13) - i * 0.4) * (cat ? 0.2 : 0.16); j.rotation.x = cat ? -0.17 + i * 0.05 : -0.05; });
    },
  };
}

const MODELS = { monster, dragon, ghost, slime, spider, robot, dog: (c: Character) => pet(c, false), cat: (c: Character) => pet(c, true) };

export class Creature implements Body {
  readonly root = new THREE.Group();
  readonly label = new TextSprite();
  fx: Fx | null = null;
  indoors = false;
  private base: number;
  private model: Model;
  /** Its size now: some monsters grow. */
  private get scale() {
    const grown = this.base * (this.fx?.kind === 'monster' ? 1 + GROWTH.monster * this.fx.k : this.fx?.kind === 'giant' ? 1 + GROWTH.giant * this.fx.k : this.fx?.kind === 'tiny' ? 1 - GROWTH.tiny * this.fx.k : 1);
    return this.indoors ? Math.min(grown, CEILING / this.model.height) : grown;
  }
  get height() { return this.model.height * this.scale; }
  get radius() { return this.model.radius * this.scale; }
  private turn = new THREE.Group();
  /** How loud the current roar is, for shaking the camera. */
  roar = 0;

  constructor(readonly spec: Character) {
    if (spec.creatureType === 'human') throw new Error('Not a creature');
    this.model = MODELS[spec.creatureType](spec);
    this.base = (creatureSize(spec.creatureType, `${spec.id} ${spec.name}`) * HERO_HEIGHT) / this.model.height;
    this.turn.add(this.model.group);
    this.turn.scale.setScalar(this.scale);
    this.label.sprite.visible = false;
    this.label.sprite.position.y = this.height + 0.6;
    this.root.add(this.turn, this.label.sprite);
  }

  /** Roars swell, hold and fade; a long scene gets a second one. */
  static roarAt(local: number, length: number): number {
    const one = (t: number) => ease(t / 0.3) * (1 - ease((t - 1.15) / 0.35));
    return max(one(local - 0.45), length > 3.4 ? one(local - 2.4) : 0);
  }

  update(s: BodyState) {
    this.turn.scale.setScalar(this.scale);
    this.label.sprite.position.y = this.height + 0.6;
    this.roar = s.action === 'roar' ? Creature.roarAt(s.local, s.length) : 0;
    const go = s.gait !== 'stand' || s.action === 'stomp' || s.action === 'chase' ? 1 : 0;
    const step = s.gait !== 'stand' ? s.phase / max(0.75, this.turn.scale.x) : s.t * 5;
    this.turn.rotation.y = s.yaw;
    this.model.move({
      s, go, step, roar: this.roar,
      open: max(this.roar, s.talk, s.action === 'laugh' ? 0.4 + sin(s.t * 16) * 0.3 : 0, s.action === 'chase' ? 0.55 : 0),
      blink: s.action === 'sleep' || (s.t + s.seed) % 3.9 < 0.13,
    });
  }

  dispose() {
    this.label.dispose();
  }
}
