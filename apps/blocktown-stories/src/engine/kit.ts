import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const mats = new Map<string, THREE.MeshStandardMaterial>();
export function mat(color: string, extra: { rough?: number; metal?: number; emissive?: number; opacity?: number } = {}): THREE.MeshStandardMaterial {
  const key = `${color}|${JSON.stringify(extra)}`;
  let m = mats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color, roughness: extra.rough ?? 0.72, metalness: extra.metal ?? 0,
      emissive: extra.emissive ? color : '#000000', emissiveIntensity: extra.emissive ?? 0,
      transparent: extra.opacity !== undefined, opacity: extra.opacity ?? 1,
    });
    mats.set(key, m);
  }
  return m;
}

const geos = new Map<string, THREE.BufferGeometry>();
const cached = (key: string, make: () => THREE.BufferGeometry) => {
  let g = geos.get(key);
  if (!g) geos.set(key, (g = make()));
  return g;
};
/** True while something for the background is built. */
let plain = false;
/** Whatever `make` builds gets edges with one step instead of two: a third of the triangles, and from a few metres nobody can tell. */
export function background<T>(make: () => T): T {
  const before = plain;
  plain = true;
  try { return make(); } finally { plain = before; }
}
/** Soft-edged box. */
export const rbox = (w: number, h: number, d: number, r = 0.08) => {
  const steps = plain ? 1 : 2;
  return cached(`b${w},${h},${d},${r},${steps}`, () => new RoundedBoxGeometry(w, h, d, steps, Math.min(r, w / 2.01, h / 2.01, d / 2.01)));
};
export const sphere = (r: number, size = 14) => { const seg = plain ? Math.min(size, 10) : size; return cached(`s${r},${seg}`, () => new THREE.SphereGeometry(r, seg, Math.max(plain ? 6 : 8, seg - 4))); };
export const ico = (r: number, detail = 1) => cached(`i${r},${detail}`, () => new THREE.IcosahedronGeometry(r, detail));
export const cyl = (top: number, bottom: number, h: number, seg = 14) => cached(`c${top},${bottom},${h},${seg}`, () => new THREE.CylinderGeometry(top, bottom, h, seg));
export const cone = (r: number, h: number, seg = 10) => cached(`k${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg));
export const plane = (w: number, h: number) => cached(`p${w},${h}`, () => new THREE.PlaneGeometry(w, h));
export const torus = (r: number, t: number, arc = Math.PI * 2) => cached(`t${r},${t},${arc}`, () => new THREE.TorusGeometry(r, t, 8, 24, arc));

export function mesh(geo: THREE.BufferGeometry, material: THREE.Material | string, x = 0, y = 0, z = 0, shadow = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, typeof material === 'string' ? mat(material) : material);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

/** One material for all plain scenery; the colour is stored per vertex, so a whole block draws at once. */
const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.74 });

/** Seconds, for anything that moves in the wind. */
export const wind = { value: 0 };
/** Like paint, but it flutters. */
const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.74, side: THREE.DoubleSide });
cloth.onBeforeCompile = (shader) => {
  shader.uniforms.wind = wind;
  shader.vertexShader = `uniform float wind;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
    transformed.z += sin(wind * 3.4 + position.x * 1.7 + position.y * 2.0) * 0.13;
    transformed.y += sin(wind * 2.3 + position.x * 0.9) * 0.06;`);
};
/** Plain box without soft edges, for things far away. */
export const cube = (w: number, h: number, d: number) => cached(`q${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));

/** Collects static scenery and merges it per material, to keep draw calls low. */
export class Builder {
  private parts = new Map<THREE.Material, { cast: THREE.BufferGeometry[]; flat: THREE.BufferGeometry[] }>();
  add(geo: THREE.BufferGeometry, material: THREE.Material | string, x = 0, y = 0, z = 0, rot?: [number, number, number], scale?: [number, number, number], castShadow = true) {
    // A colour that starts with ~ is painted on fluttering cloth.
    const flutter = typeof material === 'string' && material[0] === '~';
    const m = typeof material === 'string' ? (flutter ? cloth : paint) : material;
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (typeof material === 'string') {
      const c = new THREE.Color(flutter ? material.slice(1) : material);
      const colors = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < colors.length; i += 3) colors.set([c.r, c.g, c.b], i);
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
    g.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot ?? [0, 0, 0]))),
      new THREE.Vector3(...(scale ?? [1, 1, 1])),
    ));
    let p = this.parts.get(m);
    if (!p) this.parts.set(m, (p = { cast: [], flat: [] }));
    (castShadow ? p.cast : p.flat).push(g);
  }
  box(w: number, h: number, d: number, color: THREE.Material | string, x: number, y: number, z: number, r = 0.08, rot?: [number, number, number], castShadow = true) {
    // Big round edges are seen, small ones are not.
    this.add(r > 0.12 ? rbox(w, h, d, r) : background(() => rbox(w, h, d, r)), color, x, y, z, rot, undefined, castShadow);
  }
  build(): THREE.Group {
    const group = new THREE.Group();
    for (const [material, p] of this.parts) {
      for (const [list, cast] of [[p.cast, true], [p.flat, false]] as const) {
        if (!list.length) continue;
        const merged = new THREE.Mesh(mergeGeometries(list, false), material);
        merged.castShadow = cast;
        merged.receiveShadow = true;
        group.add(merged);
        list.forEach((g) => g.dispose());
      }
    }
    return group;
  }
}

/** A drawing surface that also exists in a worker, where there is no page. */
export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = typeof document === 'undefined' ? new OffscreenCanvas(w, h) : document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c as HTMLCanvasElement;
}

export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
  const c = makeCanvas(w, h);
  draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A textured flat plane (signs, decals, paper). */
export function card(w: number, h: number, texture: THREE.Texture, lit = true): THREE.Mesh {
  const m = lit
    ? new THREE.MeshStandardMaterial({ map: texture, transparent: true, roughness: 0.8, alphaTest: 0.02 })
    : new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false });
  return new THREE.Mesh(plane(w, h), m);
}

export const rand = (seed: number) => {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
export const ease = (v: number) => { const t = clamp01(v); return t * t * (3 - 2 * t); };
export const easeOutBack = (v: number) => { const t = clamp01(v) - 1; return 1 + 2.70158 * t ** 3 + 1.70158 * t ** 2; };

export function heartPath(g: CanvasRenderingContext2D, x: number, y: number, s: number) {
  g.beginPath();
  g.moveTo(x, y + s * 0.9);
  g.bezierCurveTo(x - s * 1.5, y - s * 0.1, x - s * 0.7, y - s * 1.1, x, y - s * 0.35);
  g.bezierCurveTo(x + s * 0.7, y - s * 1.1, x + s * 1.5, y - s * 0.1, x, y + s * 0.9);
  g.fill();
}
export function starPath(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
  g.fill();
}

/** A soft round light. */
export function glowTexture(): THREE.CanvasTexture {
  return canvasTexture(128, 128, (g) => {
    const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,200,0.95)');
    grad.addColorStop(0.4, 'rgba(160,255,120,0.45)');
    grad.addColorStop(1, 'rgba(120,255,120,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  });
}
