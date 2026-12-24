import * as THREE from 'three';
import { THINGS, type RealProp } from '../../shared/things';
import type { Prop } from '../../shared/types';
import { Builder, canvasTexture, card, cone, cyl, heartPath, ico, mat, mesh, rand, rbox, sphere, starPath, torus } from './kit';

/** The models of everything people can hold, wear, ride or stand next to. Hand things are centred; standing things stand on y = 0. */
export interface Model {
  group: THREE.Group;
  /** Width and height, for the camera. */
  w: number; h: number;
  /** Opens a lid, a cover or a door, 0 to 1. */
  open?: (k: number) => void;
  /** Turns the wheels, in radians. */
  roll?: (a: number) => void;
  /** Bites taken, 0 to 1. */
  eat?: (k: number) => void;
}

const MONTHS = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;
/** A thin sheet printed on both sides. */
function sheet(w: number, h: number, px: number, draw: Draw): THREE.Group {
  const map = canvasTexture(px, Math.round((px * h) / w), draw);
  const back = card(w, h, map);
  back.rotation.y = Math.PI;
  back.position.z = -0.012;
  const front = card(w, h, map);
  front.position.z = 0.012;
  return new THREE.Group().add(front, back);
}
const page = (title: string, grade: string): Draw => (g, w, h) => {
  g.fillStyle = '#ffffff'; g.strokeStyle = '#8a93ab'; g.lineWidth = 8;
  g.beginPath(); g.roundRect(5, 5, w - 10, h - 10, 18); g.fill(); g.stroke();
  g.fillStyle = '#2b3350'; g.textAlign = 'center'; g.font = '900 50px Nunito, Arial';
  g.fillText(title, w / 2, 70, w - 40);
  g.strokeStyle = '#7d8bb5'; g.lineWidth = 7;
  for (let i = 0; i < 9; i++) { g.beginPath(); for (let x = 36; x < w - 36 - rand(i) * 110; x += 16) g.lineTo(x, 110 + i * 33 + Math.sin(x * 0.19 + i) * 5); g.stroke(); }
  if (grade) { g.fillStyle = '#e3192f'; g.font = '900 250px Nunito, Arial'; g.fillText(grade, w / 2, 330); }
};
const lettering = (text: string, paint: string, ink = '#ffffff'): Draw => (g, w, h) => {
  g.fillStyle = paint; g.beginPath(); g.roundRect(0, 0, w, h, h * 0.14); g.fill();
  g.strokeStyle = ink; g.lineWidth = h * 0.05; g.beginPath(); g.roundRect(h * 0.06, h * 0.06, w - h * 0.12, h * 0.88, h * 0.1); g.stroke();
  g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  const rows = text.split('\n'), size = Math.min(h / (rows.length + 0.7), (w * 1.5) / Math.max(...rows.map((r) => r.length)));
  g.font = `900 ${size}px Nunito, Arial`;
  rows.forEach((r, i) => g.fillText(r, w / 2, h / 2 + (i - (rows.length - 1) / 2) * size * 1.05, w * 0.88));
};
const gold = () => mat('#ffc61a', { rough: 0.25, metal: 0.45 });

type Make = (g: THREE.Group, text: string) => Omit<Model, 'group'>;
const part = (geo: THREE.BufferGeometry, color: THREE.Material | string, x = 0, y = 0, z = 0, rot?: [number, number, number], scale?: [number, number, number]) => {
  const m = mesh(geo, color, x, y, z);
  if (rot) m.rotation.set(...rot);
  if (scale) m.scale.set(...scale);
  return m;
};

const MODELS: Record<RealProp, Make> = {
  paper: (g, t) => { g.add(sheet(0.95, 1.2, 330, page(/rule/i.test(t) ? 'RULES' : /list/i.test(t) ? 'THE LIST' : /test/i.test(t) ? 'TEST' : 'NOTES', /fail|wrong|test/i.test(t) ? 'F' : ''))); return { w: 0.95, h: 1.2 }; },
  homework: (g, t) => { g.add(sheet(0.95, 1.2, 330, page('HOMEWORK', /best|perfect|a\+|good/i.test(t) ? 'A+' : 'F'))); return { w: 0.95, h: 1.2 }; },
  calendar: (g, t) => {
    const month = MONTHS.find((m) => t.toUpperCase().includes(m) && m !== 'MAY') ?? 'TODAY';
    g.add(sheet(1.15, 1.2, 384, (c, w, h) => {
      c.fillStyle = '#fff'; c.beginPath(); c.roundRect(6, 6, w - 12, h - 12, 30); c.fill();
      c.fillStyle = '#ee3146'; c.beginPath(); c.roundRect(6, 6, w - 12, 108, [30, 30, 0, 0]); c.fill();
      c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '900 64px Nunito, Arial'; c.fillText(month, w / 2, 66, w - 40);
      c.font = '700 32px Nunito, Arial';
      for (let i = 0; i < 31; i++) { const x = 46 + (i % 7) * 49, y = 152 + Math.floor(i / 7) * 50; if (i === 16) { c.fillStyle = '#ffd21f'; c.beginPath(); c.arc(x, y, 25, 0, 7); c.fill(); } c.fillStyle = '#2b3350'; c.fillText(String(i + 1), x, y); }
    }));
    return { w: 1.15, h: 1.2 };
  },
  letter: (g) => {
    g.add(sheet(1.15, 0.8, 420, (c, w, h) => {
      c.fillStyle = '#ffd3e2'; c.strokeStyle = '#ff5a93'; c.lineWidth = 12; c.beginPath(); c.roundRect(8, 8, w - 16, h - 16, 26); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(16, 24); c.lineTo(w / 2, 170); c.lineTo(w - 16, 24); c.stroke(); c.fillStyle = '#ff1f66'; heartPath(c, w / 2, 172, 52);
    }));
    return { w: 1.15, h: 0.8 };
  },
  pen: (g) => {
    g.add(part(cyl(0.09, 0.09, 0.95), '#2f6bff'), part(cone(0.09, 0.24), '#ffd02e', 0, 0.59, 0), part(cyl(0.1, 0.1, 0.18), '#ffffff', 0, -0.52, 0));
    g.rotation.z = -0.5;
    return { w: 0.7, h: 1.1 };
  },
  phone: (g) => {
    g.add(part(rbox(0.58, 1.02, 0.12, 0.08), '#171a26'));
    for (const s of [1, -1]) {
      const screen = card(0.48, 0.88, canvasTexture(128, 240, (c, w, h) => { const grad = c.createLinearGradient(0, 0, 0, h); grad.addColorStop(0, '#36d1ff'); grad.addColorStop(1, '#a35cff'); c.fillStyle = grad; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; heartPath(c, 64, 110, 26); c.fillRect(20, 180, 88, 12); }), false);
      screen.position.z = 0.066 * s;
      if (s < 0) screen.rotation.y = Math.PI;
      g.add(screen);
    }
    return { w: 0.6, h: 1.05 };
  },
  apple: (g) => { g.add(part(sphere(0.4, 20), mat('#e8202f', { rough: 0.3 })), part(cyl(0.035, 0.035, 0.22, 6), '#6b4423', 0, 0.46, 0), part(sphere(0.15, 8), '#38b84a', 0.16, 0.48, 0, undefined, [1.4, 0.4, 0.8])); return { w: 0.85, h: 1 }; },
  mailbox: (g) => {
    g.add(part(cyl(0.1, 0.12, 1.5), '#7a4e2c', 0, 0.75, 0), part(rbox(1.05, 0.8, 1.3, 0.12), '#2f6fe0', 0, 1.85, 0), part(cyl(0.52, 0.52, 1.3, 24), '#2f6fe0', 0, 2.2, 0, [Math.PI / 2, 0, 0]));
    const label = card(0.85, 0.34, canvasTexture(256, 102, lettering('MAIL', '#ffffff', '#1c3f8c')));
    label.position.set(0, 1.72, 0.665);
    const flag = part(rbox(0.08, 0.6, 0.3, 0.03), '#f0453f', 0.57, 2.35, 0.1);
    const lid = new THREE.Group();
    lid.position.set(0, 1.95, 0.67);
    lid.add(part(rbox(0.86, 0.12, 0.05, 0.02), '#16337a', 0, 0.12, 0.01));
    const post = MODELS_letter(0.6);
    post.position.set(0, 1.98, 0.55);
    post.visible = false;
    g.add(label, flag, lid, post);
    return { w: 1.25, h: 2.75, open: (k) => { lid.rotation.x = k * 1.2; flag.rotation.z = k * 0.9; post.visible = k > 0.1; post.position.z = 0.5 + k * 0.5; post.position.y = 1.98 + k * 0.12; } };
  },
  croissant: (g) => {
    for (let k = -3; k <= 3; k++) { const a = k * 0.36, r = 0.27 - Math.abs(k) * 0.05; g.add(part(sphere(r, 14), mat(k % 2 ? '#e0983f' : '#c9782a', { rough: 0.45 }), Math.sin(a) * 0.62, 0.42 - Math.cos(a) * 0.62 + 0.12, 0, [0, 0, a], [0.72, 1.12, 1])); }
    return { w: 1.25, h: 0.7 };
  },
  bike: (g) => {
    const wheels = [-0.95, 0.95].map((x) => { const w = new THREE.Group(); w.position.set(x, 0.62, 0); w.add(part(torus(0.55, 0.075), '#1c1f28')); for (let k = 0; k < 4; k++) w.add(part(cyl(0.02, 0.02, 1.05, 5), '#d5d9e0', 0, 0, 0, [0, 0, (k * Math.PI) / 4])); g.add(w); return w; });
    const bar = (x0: number, y0: number, x1: number, y1: number) => part(cyl(0.065, 0.065, Math.hypot(x1 - x0, y1 - y0), 10), mat('#e2271f', { rough: 0.3 }), (x0 + x1) / 2, (y0 + y1) / 2, 0, [0, 0, -Math.atan2(x1 - x0, y1 - y0)]);
    g.add(bar(-0.95, 0.62, -0.3, 1.45), bar(-0.3, 1.45, 0.72, 1.45), bar(0, 0.6, -0.3, 1.45), bar(0, 0.6, 0.72, 1.45), bar(-0.95, 0.62, 0, 0.6), bar(0.95, 0.62, 0.68, 1.85));
    g.add(part(rbox(0.55, 0.14, 0.36, 0.06), '#1c1f28', -0.32, 1.52, 0), part(cyl(0.05, 0.05, 1.3, 8), '#1c1f28', 0.62, 1.95, 0, [Math.PI / 2, 0, 0]), part(rbox(0.4, 0.35, 0.5, 0.06), '#b98149', 0.98, 1.7, 0));
    return { w: 3, h: 2.1, roll: (a) => wheels.forEach((w) => { w.rotation.z = -a; }) };
  },
  ball: (g) => {
    g.add(part(sphere(0.45, 24), mat('#ff7a1f', { rough: 0.4 })));
    for (const r of [[0, 0, 0], [Math.PI / 2, 0, 0], [0, Math.PI / 2, 0]] as Array<[number, number, number]>) g.add(part(torus(0.452, 0.018), '#2a1a16', 0, 0, 0, r));
    return { w: 0.9, h: 0.9 };
  },
  feather: (g) => {
    g.add(part(cyl(0.025, 0.035, 1.5, 6), '#ffffff'));
    for (let k = 0; k < 11; k++) for (const s of [-1, 1]) { const y = -0.4 + k * 0.11, l = 0.36 * Math.sin(((k + 1.6) / 13) * Math.PI); g.add(part(rbox(l, 0.1, 0.04, 0.02), k > 7 ? '#2f8cff' : '#6fc3ff', s * l * 0.45, y + l * 0.2, 0, [0, 0, s * 0.6])); }
    g.rotation.z = -0.35;
    return { w: 1, h: 1.4 };
  },
  money: (g) => {
    for (let k = 0; k < 4; k++) { const bill = part(rbox(1.15, 0.6, 0.05, 0.02), k % 2 ? '#3fae5a' : '#55c46f', (k - 1.5) * 0.08, (k - 1.5) * 0.09, -k * 0.06, [0, 0, (k - 1.5) * 0.16]); g.add(bill); }
    const face = card(1.05, 0.5, canvasTexture(256, 122, lettering('$100', '#4cbf68', '#0f4d22')));
    face.position.set(-0.12, -0.135, 0.03); face.rotation.z = -0.24;
    g.add(face);
    return { w: 1.3, h: 0.95 };
  },
  coin: (g) => { g.add(part(cyl(0.45, 0.45, 0.12, 28), gold(), 0, 0, 0, [Math.PI / 2, 0, 0])); for (const s of [1, -1]) { const f = card(0.6, 0.6, canvasTexture(128, 128, (c) => { c.fillStyle = '#b27a00'; c.font = '900 110px Nunito, Arial'; c.textAlign = 'center'; c.fillText('$', 64, 102); })); f.position.z = s * 0.066; if (s < 0) f.rotation.y = Math.PI; g.add(f); } return { w: 0.9, h: 0.9 }; },
  book: (g, t) => {
    const title = /diary/i.test(t) ? 'MY\nDIARY' : /rule/i.test(t) ? 'RULES' : /note/i.test(t) ? 'NOTES' : /joke/i.test(t) ? 'JOKES' : 'MY\nBOOK';
    g.add(part(rbox(0.95, 1.2, 0.05, 0.02), '#7a1f2b', 0, 0, -0.12), part(rbox(0.88, 1.12, 0.2, 0.02), '#fff8e6', 0.02, 0, 0), part(rbox(0.07, 1.2, 0.28, 0.03), '#7a1f2b', -0.46, 0, 0));
    const cover = new THREE.Group();
    cover.position.set(-0.46, 0, 0.12);
    const front = card(0.86, 1.1, canvasTexture(200, 256, lettering(title, '#c22f45', '#ffe08a')));
    front.position.set(0.47, 0, 0.03);
    cover.add(part(rbox(0.95, 1.2, 0.05, 0.02), '#a3283a', 0.47, 0, 0), front);
    g.add(cover);
    return { w: 1, h: 1.2, open: (k) => { cover.rotation.y = -k * 2.4; } };
  },
  door: (g) => {
    g.add(part(rbox(0.22, 4.3, 0.4, 0.04), '#ffffff', -1.02, 2.15, 0), part(rbox(0.22, 4.3, 0.4, 0.04), '#ffffff', 1.02, 2.15, 0), part(rbox(2.26, 0.24, 0.4, 0.04), '#ffffff', 0, 4.3, 0), part(rbox(1.84, 4.15, 0.05, 0.01), '#241a3a', 0, 2.1, -0.14));
    const leaf = new THREE.Group();
    leaf.position.set(-0.9, 0, 0.05);
    leaf.add(part(rbox(1.8, 4.1, 0.14, 0.03), '#e2433c', 0.9, 2.08, 0), part(sphere(0.12, 12), gold(), 1.6, 2, 0.14));
    for (const y of [1.15, 3]) leaf.add(part(rbox(1.2, 1.35, 0.05, 0.03), '#c4342e', 0.9, y, 0.08));
    g.add(leaf);
    return { w: 2.4, h: 4.5, open: (k) => { leaf.rotation.y = -k * 1.9; } };
  },
  trashcan: (g) => {
    g.add(part(cyl(0.62, 0.5, 1.4, 20), '#6b7a99', 0, 0.7, 0));
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; g.add(part(rbox(0.08, 1.2, 0.06, 0.02), '#55627f', Math.cos(a) * 0.58, 0.7, Math.sin(a) * 0.58, [0, -a, 0])); }
    const label = card(0.8, 0.3, canvasTexture(256, 96, lettering('TRASH', '#ffffff', '#2f7a46')));
    label.position.set(0, 0.85, 0.64);
    const lid = new THREE.Group();
    lid.position.set(-0.62, 1.42, 0);
    lid.add(part(cyl(0.5, 0.68, 0.2, 20), '#4a5570', 0.62, 0.1, 0), part(rbox(0.36, 0.12, 0.12, 0.04), '#39435a', 0.62, 0.26, 0));
    g.add(label, lid);
    return { w: 1.4, h: 1.8, open: (k) => { lid.rotation.z = k * 1.5; } };
  },
  sign: (g, t) => {
    // The sign says what the line says it says.
    const quoted = t.match(/["“']([^"”']{2,26})["”']/)?.[1] ?? t.match(/\bsign (?:says|said|reads):? (.{2,26}?)[.!?]?$/i)?.[1];
    const text = (quoted ?? (/no\b/i.test(t) ? 'NO LYING' : 'LOOK!')).toUpperCase().replace(/ (?=\S+$)/, '\n');
    g.add(part(cyl(0.09, 0.09, 2.2), '#8a5a34', 0, 1.1, 0), part(rbox(2.3, 1.35, 0.14, 0.06), '#8a5a34', 0, 2.55, 0));
    const f = card(2.16, 1.2, canvasTexture(432, 240, lettering(text, '#ffe14a', '#23201a')));
    f.position.set(0, 2.55, 0.08);
    g.add(f);
    return { w: 2.4, h: 3.3 };
  },
  gift: (g) => {
    g.add(part(rbox(1, 0.72, 1, 0.05), '#ef3f6e', 0, -0.1, 0), part(rbox(0.2, 0.74, 1.03, 0.02), '#ffe14a', 0, -0.1, 0), part(rbox(1.03, 0.74, 0.2, 0.02), '#ffe14a', 0, -0.1, 0));
    const lid = new THREE.Group();
    lid.add(part(rbox(1.12, 0.22, 1.12, 0.05), '#d92c5a', 0, 0.36, 0), part(rbox(0.22, 0.24, 1.14, 0.02), '#ffe14a', 0, 0.36, 0), part(torus(0.17, 0.06), '#ffe14a', -0.17, 0.58, 0, [0, 0.4, 0.5]), part(torus(0.17, 0.06), '#ffe14a', 0.17, 0.58, 0, [0, -0.4, -0.5]));
    g.add(lid);
    return { w: 1.1, h: 1.2, open: (k) => { lid.position.set(0.25 * k, k * 1.25, 0); lid.rotation.z = -k * 0.7; } };
  },
  key: (g) => { g.add(part(torus(0.27, 0.085), gold(), 0, 0.42, 0), part(cyl(0.07, 0.07, 0.85, 10), gold(), 0, -0.22, 0), part(rbox(0.26, 0.11, 0.1, 0.02), gold(), 0.16, -0.55, 0), part(rbox(0.2, 0.11, 0.1, 0.02), gold(), 0.13, -0.33, 0)); g.rotation.z = 0.5; return { w: 0.8, h: 1.3 }; },
  crown: (g) => {
    g.add(part(cyl(0.56, 0.5, 0.32, 24), gold(), 0, -0.1, 0));
    for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI * 2; g.add(part(cone(0.16, 0.44, 8), gold(), Math.sin(a) * 0.47, 0.24, Math.cos(a) * 0.47), part(sphere(0.075, 10), ['#f0453f', '#2f8cff', '#2fb457'][k % 3], Math.sin(a) * 0.47, 0.48, Math.cos(a) * 0.47), part(sphere(0.07, 10), '#e8202f', Math.sin(a + 0.45) * 0.545, -0.1, Math.cos(a + 0.45) * 0.545)); }
    return { w: 1.15, h: 0.8 };
  },
  sunglasses: (g) => {
    const black = mat('#0d0e14', { rough: 0.15 });
    for (const s of [-1, 1]) g.add(part(rbox(0.52, 0.36, 0.09, 0.1), black, s * 0.31, 0, 0), part(rbox(0.06, 0.07, 0.6, 0.02), black, s * 0.56, 0.08, -0.3), part(rbox(0.16, 0.05, 0.02, 0.01), '#ffffff', s * 0.31 - 0.1, 0.09, 0.05, [0, 0, 0.5]));
    g.add(part(rbox(0.18, 0.08, 0.08, 0.03), black, 0, 0.08, 0));
    return { w: 1.2, h: 0.4 };
  },
  cake: (g) => {
    g.add(part(cyl(0.72, 0.72, 0.07, 28), '#ffffff', 0, -0.4, 0), part(cyl(0.6, 0.6, 0.42, 28), '#f7a9cb', 0, -0.16, 0), part(cyl(0.61, 0.61, 0.12, 28), '#fff8ee', 0, 0.08, 0), part(cyl(0.36, 0.36, 0.3, 24), '#f7a9cb', 0, 0.26, 0), part(cyl(0.37, 0.37, 0.1, 24), '#fff8ee', 0, 0.43, 0), part(cyl(0.035, 0.035, 0.26, 8), '#2f8cff', 0, 0.6, 0), part(sphere(0.06, 8), mat('#ffb01f', { emissive: 0.9 }), 0, 0.77, 0));
    for (let k = 0; k < 8; k++) g.add(part(sphere(0.09, 10), '#e8202f', Math.cos((k * Math.PI) / 4) * 0.5, 0.18, Math.sin((k * Math.PI) / 4) * 0.5));
    return { w: 1.45, h: 1.25 };
  },
  pizza: (g) => {
    const s = new THREE.Shape([new THREE.Vector2(-0.6, 0.5), new THREE.Vector2(0.6, 0.5), new THREE.Vector2(0, -0.75)]);
    const slab = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: false });
    g.add(part(slab, '#ffd34d', 0, 0, -0.05), part(cyl(0.13, 0.13, 1.3, 12), '#c9782a', 0, 0.55, 0, [0, 0, Math.PI / 2]));
    for (const [x, y] of [[-0.25, 0.25], [0.25, 0.2], [0, -0.15], [0.02, 0.36], [0, -0.42]]) g.add(part(cyl(0.12, 0.12, 0.16, 16), '#d5322b', x, y, 0, [Math.PI / 2, 0, 0]));
    return { w: 1.3, h: 1.45 };
  },
  icecream: (g) => { g.add(part(cone(0.32, 0.85, 16), '#dca35a', 0, -0.35, 0, [Math.PI, 0, 0]), part(sphere(0.36, 18), '#ff9ec4', 0, 0.2, 0), part(sphere(0.29, 18), '#fff4d6', 0, 0.6, 0), part(sphere(0.1, 10), '#e8202f', 0, 0.92, 0)); return { w: 0.75, h: 1.75 }; },
  banana: (g) => { for (let k = -4; k <= 4; k++) { const a = k * 0.24; g.add(part(sphere(0.19 - Math.abs(k) * 0.013, 12), Math.abs(k) === 4 ? '#6b4423' : '#ffdc2e', Math.sin(a) * 0.75, 0.55 - Math.cos(a) * 0.75 + 0.1, 0, [0, 0, a], [1.05, 0.9, 0.9])); } return { w: 1.4, h: 0.8 }; },
  burger: (g) => { g.add(part(cyl(0.55, 0.5, 0.2, 24), '#d99243', 0, -0.32, 0), part(cyl(0.6, 0.6, 0.16, 24), '#6b3a20', 0, -0.13, 0), part(rbox(1.05, 0.06, 1.05, 0.02), '#ffc61a', 0, -0.02, 0, [0, 0.5, 0]), part(cyl(0.63, 0.63, 0.08, 14), '#58b947', 0, 0.05, 0), part(sphere(0.56, 22), '#e0a050', 0, 0.12, 0, undefined, [1, 0.72, 1])); for (let k = 0; k < 9; k++) g.add(part(sphere(0.04, 6), '#fff4d6', Math.cos(k * 2.4) * 0.3, 0.46 - (k % 3) * 0.02, Math.sin(k * 2.4) * 0.3)); return { w: 1.25, h: 1 }; },
  cookie: (g) => { g.add(part(cyl(0.5, 0.5, 0.16, 24), '#c98545', 0, 0, 0, [Math.PI / 2, 0, 0])); for (let k = 0; k < 9; k++) for (const s of [1, -1]) g.add(part(sphere(0.075, 8), '#4a2a18', Math.cos(k * 2.4) * (0.1 + k * 0.035), Math.sin(k * 2.4) * (0.1 + k * 0.035), s * 0.08)); return { w: 1, h: 1 }; },
  egg: (g) => { g.add(part(sphere(0.4, 22), mat('#fff3df', { rough: 0.4 }), 0, 0, 0, undefined, [0.85, 1.15, 0.85])); return { w: 0.75, h: 0.95 }; },
  candy: (g) => { g.add(part(cyl(0.42, 0.42, 0.16, 26), '#ff4f9a', 0, 0.3, 0, [Math.PI / 2, 0, 0]), part(torus(0.27, 0.05), '#ffffff', 0, 0.3, 0.07), part(torus(0.11, 0.05), '#ffffff', 0, 0.3, 0.07), part(cyl(0.04, 0.04, 0.85, 8), '#ffffff', 0, -0.4, 0)); return { w: 0.85, h: 1.5 }; },
  balloon: (g) => { g.add(part(sphere(0.55, 24), mat('#f0353f', { rough: 0.2 }), 0, 2.35, 0, undefined, [1, 1.2, 1]), part(cone(0.1, 0.14, 8), '#c4242e', 0, 1.68, 0), part(cyl(0.015, 0.015, 2.1, 5), '#ffffff', 0, 0.6, 0)); return { w: 1.1, h: 2.4 }; },
  backpack: (g) => {
    g.add(part(rbox(1, 1.15, 0.5, 0.2), '#2f7be8'), part(rbox(0.74, 0.5, 0.18, 0.08), '#1f5fc4', 0, -0.25, 0.3), part(torus(0.15, 0.04), '#ffc61a', 0, 0.62, 0));
    const lid = new THREE.Group();
    lid.position.set(0, 0.42, -0.2);
    lid.add(part(rbox(1.02, 0.34, 0.6, 0.12), '#ffc61a', 0, 0.08, 0.24));
    g.add(lid);
    return { w: 1.05, h: 1.35, open: (k) => { lid.rotation.x = -k * 1.5; } };
  },
  mirror: (g) => { g.add(part(torus(0.46, 0.07), gold(), 0, 0.25, 0, undefined, [0.86, 1.1, 1]), part(cyl(0.42, 0.42, 0.05, 28), mat('#cfeaf6', { rough: 0.05, metal: 0.5 }), 0, 0.25, 0, [Math.PI / 2, 0, 0], [0.86, 1, 1.1]), part(cyl(0.07, 0.09, 0.62, 10), gold(), 0, -0.55, 0)); return { w: 0.95, h: 1.65 }; },
  clock: (g) => {
    g.add(part(cyl(0.52, 0.52, 0.25, 28), '#f0453f', 0, 0, 0, [Math.PI / 2, 0, 0]), part(sphere(0.17, 14), gold(), -0.33, 0.52, 0), part(sphere(0.17, 14), gold(), 0.33, 0.52, 0), part(cyl(0.05, 0.05, 0.3, 8), '#1c1f28', -0.3, -0.52, 0, [0, 0, -0.4]), part(cyl(0.05, 0.05, 0.3, 8), '#1c1f28', 0.3, -0.52, 0, [0, 0, 0.4]));
    const f = card(0.88, 0.88, canvasTexture(256, 256, (c) => { c.fillStyle = '#fff'; c.beginPath(); c.arc(128, 128, 126, 0, 7); c.fill(); c.fillStyle = '#1c1f28'; c.font = '900 44px Nunito, Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; [12, 3, 6, 9].forEach((n, k) => c.fillText(String(n), 128 + Math.sin((k * Math.PI) / 2) * 94, 128 - Math.cos((k * Math.PI) / 2) * 94)); c.lineWidth = 14; c.lineCap = 'round'; c.beginPath(); c.moveTo(128, 128); c.lineTo(128, 62); c.stroke(); c.beginPath(); c.moveTo(128, 128); c.lineTo(176, 146); c.stroke(); }));
    f.position.z = 0.135;
    g.add(f);
    return { w: 1.1, h: 1.35 };
  },
  flower: (g) => { g.add(part(cyl(0.04, 0.04, 1, 8), '#2f8f38', 0, -0.3, 0), part(sphere(0.16, 12), '#ffc61a', 0, 0.35, 0.04), part(sphere(0.16, 8), '#38b84a', 0.16, -0.3, 0, undefined, [1.4, 0.4, 0.8])); for (let k = 0; k < 7; k++) g.add(part(sphere(0.18, 12), '#ff4f7a', Math.cos((k / 7) * Math.PI * 2) * 0.27, 0.35 + Math.sin((k / 7) * Math.PI * 2) * 0.27, 0, undefined, [1, 1, 0.5])); return { w: 0.9, h: 1.5 }; },
  trophy: (g) => { g.add(part(cyl(0.42, 0.2, 0.62, 24), gold(), 0, 0.28, 0), part(torus(0.24, 0.055), gold(), -0.42, 0.32, 0), part(torus(0.24, 0.055), gold(), 0.42, 0.32, 0), part(cyl(0.07, 0.07, 0.35, 10), gold(), 0, -0.18, 0), part(rbox(0.6, 0.24, 0.6, 0.04), '#5b3a26', 0, -0.44, 0)); const s = card(0.36, 0.36, canvasTexture(96, 96, (c) => { c.fillStyle = '#fff'; starPath(c, 48, 50, 44); })); s.position.set(0, 0.32, 0.37); g.add(s); return { w: 1.3, h: 1.25 }; },
  camera: (g) => { g.add(part(rbox(1.05, 0.7, 0.4, 0.1), '#23262f'), part(cyl(0.26, 0.3, 0.3, 24), '#454b5a', 0, 0, 0.3, [Math.PI / 2, 0, 0]), part(cyl(0.18, 0.18, 0.05, 20), mat('#7fd0ff', { rough: 0.05 }), 0, 0, 0.45, [Math.PI / 2, 0, 0]), part(rbox(0.26, 0.16, 0.1, 0.03), mat('#ffffff', { emissive: 0.5 }), 0.32, 0.24, 0.2), part(cyl(0.09, 0.09, 0.1, 12), '#f0453f', -0.32, 0.39, 0)); return { w: 1.1, h: 0.9 }; },
  bell: (g) => { g.add(part(cyl(0.18, 0.5, 0.62, 24), gold(), 0, 0, 0), part(sphere(0.2, 16), gold(), 0, 0.3, 0), part(cyl(0.54, 0.54, 0.08, 24), gold(), 0, -0.32, 0), part(sphere(0.12, 12), '#8a5a00', 0, -0.42, 0), part(torus(0.11, 0.04), gold(), 0, 0.55, 0)); return { w: 1.1, h: 1.2 }; },
  hat: (g) => { g.add(part(cyl(0.44, 0.48, 0.75, 26), '#1c1d26', 0, 0.2, 0), part(cyl(0.8, 0.8, 0.08, 28), '#1c1d26', 0, -0.18, 0), part(cyl(0.49, 0.5, 0.16, 26), '#e2271f', 0, -0.04, 0)); return { w: 1.6, h: 0.9 }; },
  umbrella: (g) => {
    const top = new THREE.Group();
    for (let k = 0; k < 8; k++) top.add(part(new THREE.SphereGeometry(1.05, 5, 8, (k * Math.PI) / 4, Math.PI / 4, 0, Math.PI / 2.4), mat(k % 2 ? '#ffffff' : '#f0453f', { rough: 0.5 })));
    top.position.y = 0.3;
    g.add(top, part(cyl(0.045, 0.045, 1.9, 8), '#5b3a26', 0, 0.35, 0), part(torus(0.13, 0.045, Math.PI), '#5b3a26', 0.13, -0.6, 0, [Math.PI, 0, 0]));
    return { w: 2, h: 2, open: (k) => { top.scale.set(0.25 + 0.75 * k, 1.3 - 0.3 * k, 0.25 + 0.75 * k); } };
  },
  microphone: (g) => { g.add(part(cyl(0.1, 0.07, 0.8, 14), '#23262f', 0, -0.25, 0), part(sphere(0.24, 18), mat('#c5ccd6', { rough: 0.35, metal: 0.5 }), 0, 0.3, 0), part(torus(0.2, 0.035), '#ffc61a', 0, 0.13, 0, [Math.PI / 2, 0, 0])); return { w: 0.5, h: 1.2 }; },
  potion: (g) => { g.add(part(sphere(0.42, 22), mat('#8b5bd6', { rough: 0.1, emissive: 0.3 }), 0, -0.2, 0), part(cyl(0.14, 0.17, 0.45, 14), mat('#d9c8f7', { rough: 0.1 }), 0, 0.33, 0), part(cyl(0.15, 0.13, 0.18, 12), '#a8703c', 0, 0.62, 0), part(sphere(0.07, 8), '#e6d6ff', 0.15, -0.05, 0.35), part(sphere(0.05, 8), '#e6d6ff', -0.1, -0.25, 0.38)); return { w: 0.9, h: 1.35 }; },
  bench: (g) => { const wood = '#b8763d'; for (const z of [-0.25, 0.05, 0.35]) g.add(part(rbox(2.8, 0.13, 0.26, 0.04), wood, 0, 1.05, z)); for (const y of [1.5, 1.85]) g.add(part(rbox(2.8, 0.26, 0.12, 0.04), wood, 0, y, -0.42)); for (const x of [-1.15, 1.15]) g.add(part(rbox(0.16, 1.05, 0.8, 0.04), '#2b2f3d', x, 0.52, 0), part(rbox(0.16, 1.1, 0.12, 0.04), '#2b2f3d', x, 1.5, -0.45)); return { w: 2.9, h: 2.1 }; },
  tree: (g) => {
    const b = new Builder();
    b.add(cyl(0.2, 0.32, 2.8), '#7a4e2c', 0, 1.4, 0);
    [[0, 3.7, 0, 1.15], [-0.85, 3.3, 0.2, 0.8], [0.85, 3.4, 0.1, 0.85], [0.2, 4.5, 0, 0.8], [-0.45, 4.2, -0.2, 0.75], [0.35, 3.1, 0.55, 0.65]].forEach(([x, y, z, r], i) => b.add(ico(r, 1), i % 2 ? '#4fc058' : '#37a845', x, y, z));
    g.add(b.build());
    return { w: 3.2, h: 5.3 };
  },
  car: (g) => {
    // Open at the top, so everybody sees who drives.
    const red = mat('#e8433f', { rough: 0.25, metal: 0.1 }), dark = '#2b3044';
    for (const z of [-1.05, 1.05]) g.add(part(rbox(6.4, 1.15, 0.24, 0.1), red, 0, 1.15, z));
    g.add(part(rbox(1.7, 1.2, 2.3, 0.22), red, 2.4, 1.15, 0), part(rbox(0.9, 1.1, 2.3, 0.2), red, -2.8, 1.15, 0), part(rbox(6, 0.2, 2.1, 0.05), dark, 0, 0.55, 0), part(rbox(0.4, 1.5, 1.8, 0.12), dark, -2.2, 1.55, 0));
    g.add(part(rbox(0.1, 0.75, 2, 0.04), mat('#bfe6f5', { rough: 0.05, opacity: 0.45 }), 1.62, 2.05, 0, [0, 0, 0.35]), part(torus(0.32, 0.06), '#17181f', 1.3, 1.85, 0, [0, Math.PI / 2, 0]));
    for (const z of [-0.75, 0.75]) g.add(part(rbox(0.1, 0.28, 0.42, 0.05), mat('#fff6c9', { emissive: 0.6 }), 3.24, 1.3, z), part(rbox(0.1, 0.22, 0.42, 0.05), '#8f0f1a', -3.24, 1.3, z));
    const wheels = [-2, 2.1].flatMap((x) => [-1.12, 1.12].map((z) => { const w = new THREE.Group(); w.position.set(x, 0.55, z); w.add(part(cyl(0.55, 0.55, 0.34, 22), '#1c1f28', 0, 0, 0, [Math.PI / 2, 0, 0]), part(rbox(0.62, 0.16, 0.38, 0.03), '#d5d9e0'), part(rbox(0.16, 0.62, 0.38, 0.03), '#d5d9e0')); g.add(w); return w; }));
    return { w: 6.6, h: 2.2, roll: (a) => wheels.forEach((w) => { w.rotation.z = -a; }) };
  },
  bed: (g) => {
    g.add(part(rbox(4.1, 0.45, 2.1, 0.08), '#a86a35', 0, 0.42, 0), part(rbox(3.9, 0.4, 1.95, 0.16), '#ffffff', 0, 0.78, 0), part(rbox(2.5, 0.42, 2.05, 0.16), '#4a8df0', 0.72, 0.84, 0), part(rbox(0.85, 0.32, 1.5, 0.15), '#fff4d6', -1.42, 1.08, 0));
    g.add(part(rbox(0.25, 2, 2.2, 0.1), '#8a5327', -2.05, 1, 0), part(rbox(0.22, 1.1, 2.2, 0.1), '#8a5327', 2.05, 0.55, 0));
    return { w: 4.2, h: 2 };
  },
  chest: (g) => {
    const wood = mat('#9a5a28', { rough: 0.6 });
    g.add(part(rbox(1.8, 0.95, 1.15, 0.06), wood, 0, 0.5, 0), part(rbox(0.16, 1, 1.2, 0.03), gold(), -0.65, 0.5, 0), part(rbox(0.16, 1, 1.2, 0.03), gold(), 0.65, 0.5, 0));
    const lid = new THREE.Group();
    lid.position.set(0, 0.98, -0.55);
    lid.add(part(cyl(0.57, 0.57, 1.8, 24), wood, 0, 0.02, 0.55, [0, 0, Math.PI / 2], [0.8, 1, 1]), part(rbox(0.34, 0.4, 0.12, 0.04), gold(), 0, 0.02, 1.14));
    for (const x of [-0.65, 0.65]) lid.add(part(cyl(0.6, 0.6, 0.16, 24), gold(), x, 0.02, 0.55, [0, 0, Math.PI / 2], [0.8, 1, 1]));
    for (let k = 0; k < 16; k++) g.add(part(cyl(0.19, 0.19, 0.07, 16), gold(), (rand(k) - 0.5) * 1.35, 0.92 + rand(k + 9) * 0.22, (rand(k + 20) - 0.5) * 0.75, [rand(k + 3) * 1.2, 0, rand(k + 6)]));
    g.add(lid);
    return { w: 1.9, h: 1.7, open: (k) => { lid.rotation.x = -k * 1.7; } };
  },
  sword: (g) => {
    g.add(part(rbox(0.2, 1.35, 0.07, 0.03), mat('#dfe7f2', { rough: 0.15, metal: 0.6 }), 0, 0.4, 0), part(rbox(0.72, 0.14, 0.18, 0.05), gold(), 0, -0.3, 0), part(cyl(0.075, 0.075, 0.42, 10), '#5b3a26', 0, -0.55, 0), part(sphere(0.12, 12), gold(), 0, -0.78, 0));
    g.rotation.z = -0.35;
    return { w: 0.8, h: 1.95 };
  },
  fire: (g) => {
    for (const a of [0, 1.05, 2.1]) g.add(part(cyl(0.13, 0.13, 1.5, 10), '#6b4423', 0, 0.16, 0, [Math.PI / 2, 0, a]));
    ([['#ff5a1f', 0.5, 1.5, 0, 0], ['#ff8a1f', 0.36, 1.2, 0.26, 0.2], ['#ff8a1f', 0.34, 1.1, -0.28, 0.12], ['#ffd21f', 0.28, 0.95, 0, 0.36]] as const).forEach(([c, r, h, x, z]) => g.add(part(cone(r, h, 9), mat(c, { rough: 0.6, emissive: 0.9 }), x, 0.2 + h / 2, z)));
    return { w: 1.5, h: 1.7 };
  },
  bread: (g) => { g.add(part(rbox(1.2, 0.5, 0.55, 0.22), '#d99243')); for (const x of [-0.3, 0, 0.3]) g.add(part(rbox(0.09, 0.06, 0.42, 0.02), '#f7deb0', x, 0.25, 0, [0, 0.4, 0])); return { w: 1.2, h: 0.55 }; },
  fish: (g) => { g.add(part(sphere(0.4, 20), mat('#4aa8f0', { rough: 0.25 }), 0, 0, 0, undefined, [1.35, 0.8, 0.45]), part(cone(0.32, 0.45, 4), '#2f7be8', -0.68, 0, 0, [0, 0, -Math.PI / 2], [1, 1, 0.35])); for (const z of [0.15, -0.15]) g.add(part(sphere(0.06, 8), '#101218', 0.34, 0.08, z)); return { w: 1.4, h: 0.65 }; },
};
/** The letter that slides out of the mailbox. */
function MODELS_letter(size: number) { const g = new THREE.Group(); MODELS.letter(g, ''); g.scale.setScalar(size); return g; }

export function makeThing(kind: Prop, text: string): Model | null {
  if (kind === 'none') return null;
  const group = new THREE.Group();
  const model = { group, ...MODELS[kind](group, text) };
  if (THINGS[kind].food) {
    // Bites: the thing gets smaller from the top, in jumps.
    const inner = new THREE.Group();
    inner.add(...group.children);
    group.add(inner);
    model.eat = (k) => { const left = 1 - Math.floor(k * 4) / 4; inner.scale.set(0.55 + left * 0.45, Math.max(0.001, 0.25 + left * 0.75), 0.55 + left * 0.45); inner.visible = k < 0.98; };
  }
  model.open?.(kind === 'umbrella' ? 1 : 0);
  return model;
}
