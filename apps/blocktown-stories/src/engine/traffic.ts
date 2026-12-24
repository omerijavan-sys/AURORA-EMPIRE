import * as THREE from 'three';
import type { Location } from '../../shared/types';
import { STRIDE } from './actions';
import { Walker } from './crowd';
import { Builder, cyl, ease, mat, rand, torus } from './kit';

/** Everything in a place that keeps moving: walkers, shoppers, children, cars, bikes and birds. */
interface Lanes {
  /** Lines along the street that people walk on. */
  walk: number[];
  kids: number[];
  cars: number[];
  bikes: number[];
  /** Shop doors: x of the first, distance between them, z of the pavement and of the door. */
  doors: { x: number; every: number; from: number; to: number } | null;
}
/** A walking figure is about 2.1 wide, so lanes keep that far apart. Everyone in a lane goes the same way at the same pace. */
export const LANES: Record<Location, Lanes | null> = {
  town: { walk: [-1.1, 1.4, 15], kids: [3.3], cars: [6.6, 10.8], bikes: [5], doors: { x: 2.65, every: 8.4, from: -1.6, to: -5.6 } },
  market: { walk: [-1, 1.4, 15], kids: [3.4], cars: [10.8], bikes: [5.2], doors: { x: 2.65, every: 8.4, from: 16.8, to: 19.4 } },
  richArea: { walk: [-1.1, 1.4, 15], kids: [3.2], cars: [6.6, 10.8, 8.6], bikes: [5.2], doors: null },
  park: { walk: [-1.1, 1.4, 4.4, 10.5], kids: [6.5], cars: [], bikes: [12.8], doors: null },
  suburb: { walk: [-0.9, 1.4, 4.9], kids: [6.9], cars: [11, 13.4], bikes: [9.8], doors: null },
  schoolyard: { walk: [-1.1, 1.4, 3.6, 5.8, 8], kids: [10.2], cars: [], bikes: [], doors: null },
  townHall: { walk: [-1.1, 1.4, 4.4, 6.8], kids: [8.8], cars: [], bikes: [], doors: null },
  classroom: null, bakery: null, home: null,
};
/** Wide shots bring in everyone; closer ones need only the first few. */
const PEOPLE = 60, CLOSE = 24, KIDS = 6, SHOPPERS = 4;
const SPAN = 66;
/** Length of street the walkers share in a wide shot: about what the lens sees. */
const WIDE_SPAN = 42;

const CAR_COLORS = ['#f0453f', '#ffc61a', '#2f8cff', '#2fb457', '#ffffff'];
function car(n: number, sporty: boolean): THREE.Group {
  const b = new Builder();
  const c = mat(sporty ? ['#e2271f', '#14161d', '#f2b60e'][n % 3] : CAR_COLORS[n % CAR_COLORS.length], { rough: 0.25, metal: 0.15 });
  const glass = mat('#9fd0e2', { rough: 0.1, metal: 0.2 });
  const low = sporty ? 0.75 : 1;
  b.box(4.4, 0.95 * low, 1.95, c, 0, 0.85 * low + 0.1, 0, 0.25);
  b.box(2.4, 0.85 * low, 1.7, c, -0.25, 1.65 * low + 0.12, 0, 0.25);
  b.box(2.1, 0.55 * low, 1.76, glass, -0.25, 1.65 * low + 0.12, 0, 0.1);
  b.box(2.46, 0.5 * low, 1.4, glass, -0.25, 1.65 * low + 0.12, 0, 0.1);
  for (const x of [-1.4, 1.4]) for (const z of [-0.9, 0.9]) {
    b.add(cyl(0.42, 0.42, 0.3, 18), '#1c1f28', x, 0.42, z, [Math.PI / 2, 0, 0]);
    b.add(cyl(0.2, 0.2, 0.33, 12), '#d5d9e0', x, 0.42, z, [Math.PI / 2, 0, 0]);
  }
  for (const z of [-0.65, 0.65]) { b.box(0.1, 0.24, 0.4, '#fff6c9', 2.18, 0.9 * low + 0.1, z, 0.04); b.box(0.1, 0.2, 0.4, '#d8242f', -2.18, 0.9 * low + 0.1, z, 0.04); }
  return b.build();
}
function bicycle(): THREE.Group {
  const b = new Builder();
  for (const x of [-0.85, 0.85]) b.add(torus(0.55, 0.06), '#1c1f28', x, 0.6, 0);
  b.box(1.5, 0.1, 0.1, '#e2271f', 0, 1.05, 0, 0.03, [0, 0, 0.12]);
  b.box(0.1, 0.9, 0.1, '#e2271f', 0.8, 1.1, 0, 0.03, [0, 0, -0.2]);
  b.box(0.1, 0.1, 0.9, '#1c1f28', 0.7, 1.6, 0, 0.03);
  b.box(0.5, 0.12, 0.3, '#1c1f28', -0.4, 1.35, 0, 0.05);
  return b.build();
}

/** Whether someone at x, z would be in the way: of the lens, or of a character. */
export type Blocked = (x: number, z: number, reach?: number) => boolean;

interface Step { x: number; z: number; yaw: number; phase: number }
/** One thing that moves along the street. `at` is null while it is indoors. */
interface Mover { root: THREE.Object3D; reach: number; at: (t: number) => Step | null; pose: (step: Step, t: number) => void; /** The same person further along, if the first place is taken. */ again?: (n: number) => Mover['at'] }

export class Traffic {
  readonly group = new THREE.Group();
  private walkers = Array.from({ length: PEOPLE }, (_, i) => new Walker(i + 3));
  private kids = Array.from({ length: KIDS }, (_, i) => new Walker(i + 120, true));
  private shoppers = Array.from({ length: SHOPPERS }, (_, i) => new Walker(i + 140));
  private cars = [0, 1, 2, 3].map((n) => car(n, false));
  private sports = [0, 1, 2].map((n) => car(n, true));
  private bikes = [0, 1].map((n) => ({ frame: bicycle(), rider: new Walker(n + 160) }));
  private birds: THREE.Group[] = [];
  private passing: Mover[] = [];
  private center = 0;
  private standing: Array<{ x: number; z: number }> = [];

  constructor() {
    this.group.add(...[...this.walkers, ...this.kids, ...this.shoppers].map((w) => w.root), ...this.cars, ...this.sports);
    for (const { frame, rider } of this.bikes) { rider.root.position.set(-0.3, 0.3, 0); rider.root.rotation.y = Math.PI / 2; frame.add(rider.root); this.group.add(frame); }
    const wing = new THREE.BufferGeometry();
    wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.18, 0, 0, 0.18, 0.75, 0, 0.05], 3));
    wing.computeVertexNormals();
    const white = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide });
    for (let i = 0; i < 9; i++) {
      const bird = new THREE.Group();
      const left = new THREE.Mesh(wing, white), right = new THREE.Mesh(wing, white);
      right.scale.x = -1;
      bird.add(left, right);
      this.birds.push(bird);
      this.group.add(bird);
    }
  }

  /** Everyone out and about right now, for tests. */
  people(): Array<{ root: THREE.Object3D; look: string; id: number }> {
    return [...this.walkers, ...this.kids, ...this.shoppers].map((w, id) => ({ root: w.root, look: w.look, id })).filter((w) => w.root.visible);
  }

  /** How many people are inside the picture: those moving, and `standing` ones. */
  inFrame(camera: THREE.Camera, standing: THREE.Object3D[] = []): { moving: number; all: number } {
    camera.updateMatrixWorld();
    const at = new THREE.Vector3();
    const people = [...this.walkers, ...this.kids, ...this.shoppers].filter((w) => w.root.visible).map((w) => w.root);
    const riders = this.bikes.filter((b) => b.frame.visible).map((b) => b.rider.root);
    const seen = (root: THREE.Object3D) => {
      root.updateWorldMatrix(true, false);
      root.getWorldPosition(at).setY(1.5).project(camera);
      return Math.abs(at.x) < 1 && Math.abs(at.y) < 1 && at.z < 1;
    };
    const moving = [...people, ...riders].filter(seen).length;
    return { moving, all: moving + standing.filter(seen).length };
  }

  /**
   * Works out one shot: who passes by, and who has to stay away. Someone who
   * would block the view, bump into a character or turn round at the end of the
   * street is left out of the whole shot, so nobody ever blinks in or out.
   */
  plan(place: Location, center: number, from: number, to: number, view: 'aerial' | 'city' | 'near', blocked: Blocked, standing: Array<{ x: number; z: number }> = []) {
    this.standing = standing;
    for (const child of this.group.children) child.visible = false;
    this.birds.forEach((b) => (b.visible = true));
    this.center = center;
    const movers = this.moversOf(place, center, view);
    const steps = Math.max(4, Math.ceil((to - from) / 0.2));
    const times = Array.from({ length: steps + 1 }, (_, k) => from + ((to - from) * k) / steps);
    const near = (a: { x: number; z: number }, b: { x: number; z: number }, reach: number) => ((a.x - b.x) / (1.55 + reach)) ** 2 + ((a.z - b.z) / (1.75 + reach * 0.35)) ** 2 < 1;
    this.passing = [];
    const paths: Array<Array<Step | null>> = [];
    const fits = (m: Mover) => {
      const path = times.map(m.at);
      return path.every((s, k) => {
        if (!s) return true;
        const before = path[k - 1];
        if (before && Math.abs(s.x - before.x) > 3) return false;
        if (blocked(s.x, s.z, m.reach) || standing.some((p) => near(s, p, m.reach))) return false;
        return !paths.some((other) => { const o = other[k]; return !!o && near(s, o, m.reach); });
      }) ? path : null;
    };
    for (const first of movers) {
      let m = first, path = fits(m);
      for (let n = 1; !path && first.again && n < 9; n++) path = fits((m = { ...first, at: first.again(n) }));
      if (!path) continue;
      this.passing.push(m);
      paths.push(path);
    }
  }

  private moversOf(place: Location, hx: number, view: 'aerial' | 'city' | 'near'): Mover[] {
    const lanes = LANES[place];
    if (!lanes) return [];
    const around = (n: number, speed: number, t: number, span = SPAN) => ((((n + speed * t - hx) % span) + span * 1.5) % span) - span / 2 + hx;
    const wide = view !== 'near', span = wide ? WIDE_SPAN : SPAN;
    // In a city shot the camera stands in the road, with the far pavement behind it.
    const walk = [...lanes.walk.filter((z) => view !== 'city' || z < 12), ...(wide && lanes.kids[0] < 3.6 ? [lanes.kids[0]] : [])];
    const people = Math.min(wide ? PEOPLE : CLOSE, Math.floor(span / 2.05) * walk.length);
    const gap = (span * walk.length) / people;
    /** Steps around people who are standing in the way. */
    const aside = (x: number, z: number) => {
      let shift = 0;
      for (const p of this.standing) {
        const dx = Math.abs(x - p.x), dz = z - p.z, need = 1.85 - Math.abs(dz);
        if (dx < 3.2 && need > 0) shift += (dz < 0 ? -1 : 1) * need * ease((3.2 - dx) / 1.4);
      }
      return z + Math.max(-0.9, Math.min(0.9, shift));
    };
    const person = (w: Walker, run: boolean, at: Mover['at']): Mover => ({ root: w.root, reach: 0, at, pose: (s) => w.move(s.phase, run) });
    const out: Mover[] = [];
    this.walkers.slice(0, people).forEach((w, i) => {
      const lane = i % walk.length, way = lane % 2 ? 1 : -1, speed = way * (1.25 + rand(lane + 3) * 0.5);
      const start = Math.floor(i / walk.length) * gap + rand(i + 9) * Math.max(0, gap - 1.9);
      const from = (n: number): Mover['at'] => (t) => {
        const x = around(start + n * (span / 9), speed, t, span);
        return { x, z: aside(x, walk[lane]), yaw: way * 1.57, phase: (Math.abs(speed) * t * Math.PI * 2) / STRIDE.walk + i };
      };
      out.push({ ...person(w, false, from(0)), again: from });
    });
    const count = out.length;
    this.kids.forEach((w, i) => {
      // Children chase each other in twos.
      const pair = Math.floor(i / 2), speed = 3.8;
      out.push(person(w, true, (t) => ({
        x: around(pair * (span / 3) + 8 - (i % 2) * 2, speed, t, span), z: lanes.kids[pair % lanes.kids.length],
        yaw: 1.57, phase: (speed * t * Math.PI * 2) / (STRIDE.run * 0.7) + i,
      })));
    });
    const { doors } = lanes;
    if (doors) this.shoppers.forEach((w, i) => {
      // Along the pavement, then in through the door; a moment later out again.
      const period = 11, speed = 1.5, way = i % 2 ? 1 : -1;
      const door = doors.x + doors.every * (Math.round(hx / doors.every) + i - 1);
      const inward = Math.sign(doors.to - doors.from), deep = Math.abs(doors.to - doors.from) / speed;
      out.push(person(w, false, (t) => {
        const time = (((t + i * 2.9) % period) + period) % period;
        const phase = (speed * t * Math.PI * 2) / STRIDE.walk;
        if (time < 4) return { x: door - way * speed * (4 - time), z: doors.from, yaw: way * 1.57, phase };
        if (time < 4 + deep) return { x: door, z: doors.from + inward * speed * (time - 4), yaw: inward > 0 ? 0 : Math.PI, phase };
        if (time > period - deep) return { x: door, z: doors.to - inward * speed * (time - period + deep), yaw: inward > 0 ? Math.PI : 0, phase };
        return null;
      }));
    });
    const cars = lanes.cars.length ? (place === 'richArea' ? this.sports : this.cars) : [];
    cars.forEach((c, n) => {
      const way = n % 2 ? -1 : 1;
      out.push({ root: c, reach: 1.6, pose: () => c.position.setY(-0.12), at: (t) => ({ x: around(n * 17 + 6, way * (6.5 + n * 0.7), t), z: lanes.cars[n % lanes.cars.length], yaw: way > 0 ? 0 : Math.PI, phase: 0 }) });
    });
    if (lanes.bikes.length) this.bikes.forEach(({ frame, rider }, i) => {
      const way = i % 2 ? 1 : -1;
      out.push({ root: frame, reach: 0.6, pose: (_s, t) => { frame.position.setY(-0.1); rider.move(t * 7, false, true); }, at: (t) => ({ x: around(i * 30 + 14, way * 4.4, t), z: lanes.bikes[0] + i * 0.8, yaw: way > 0 ? 0 : Math.PI, phase: 0 }) });
    });
    // First come, first served: ordinary walkers give way to the rest.
    return [...out.slice(count), ...out.slice(0, count)];
  }

  /** Everyone's place depends only on the shot and the time. */
  update(outdoor: boolean, t: number) {
    this.group.visible = outdoor;
    if (!outdoor) return;
    for (const m of this.passing) {
      const s = m.at(t);
      m.root.visible = !!s;
      if (!s) continue;
      m.root.position.set(s.x, 0, s.z);
      m.root.rotation.y = s.yaw;
      m.pose(s, t);
    }
    const hx = this.center;
    this.birds.forEach((bird, i) => {
      const a = t * 0.35 + (i % 3) * 0.13 + Math.floor(i / 3) * 2.1;
      const r = 13 + Math.floor(i / 3) * 5 + (i % 3);
      bird.position.set(hx + Math.cos(a) * r, 12.5 + (i % 3) * 0.8 + Math.floor(i / 3) * 2.4, -4 + Math.sin(a) * r * 0.6);
      bird.rotation.y = -a;
      const flap = Math.sin(t * 13 + i * 1.7) * 0.6;
      bird.children[0].rotation.z = flap;
      bird.children[1].rotation.z = -flap;
    });
  }
}
