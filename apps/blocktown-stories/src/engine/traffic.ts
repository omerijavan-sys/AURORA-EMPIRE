import * as THREE from 'three';
import type { Location } from '../../shared/types';
import { STRIDE } from './actions';
import { Walker } from './crowd';
import { Builder, cyl, mat, rand, torus } from './kit';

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
export const LANES: Record<Location, Lanes | null> = {
  town: { walk: [-2.1, 2.3, 15.6, 16.6, -2.7, 2.9], kids: [1.8, 16], cars: [6.6, 10.8], bikes: [5], doors: { x: 2.65, every: 8.4, from: -2.6, to: -5.6 } },
  market: { walk: [-1.9, 2.3, 15.6, 16.4, 1.7, 2.9], kids: [1.8, -1.7], cars: [10.8], bikes: [5.2], doors: { x: 2.65, every: 8.4, from: 16.6, to: 19.4 } },
  richArea: { walk: [-1.9, 2.4, 15.6], kids: [2], cars: [6.6, 10.8, 8.6], bikes: [5.2], doors: null },
  park: { walk: [-1.8, 1.9, 3.1, 9, 12, 5], kids: [6, 7.6, -5.4], cars: [], bikes: [4], doors: null },
  suburb: { walk: [-1.8, 1.9, -1.2, 2.5], kids: [1.7, 5.4], cars: [11, 13.4], bikes: [9.8], doors: null },
  schoolyard: { walk: [-2.3, 2.4, -4.9, 6], kids: [3, 5, 7.5, -3.2], cars: [], bikes: [], doors: null },
  classroom: null,
};
/** Wide shots bring in everyone; closer ones need only the first few. */
const PEOPLE = 48, EXTRA = 12, CLOSE = 24, KIDS = 6, SHOPPERS = 4;
const SPAN = 66;
/** Length of street the walkers share in a wide shot: about what the lens sees. */
const WIDE_SPAN = 38;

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

/** A place where something might stand between the lens and the subject. */
export type Blocked = (x: number, z: number, wide: boolean) => boolean;

export class Traffic {
  readonly group = new THREE.Group();
  private walkers = Array.from({ length: PEOPLE + EXTRA }, (_, i) => new Walker(i + 3));
  private kids = Array.from({ length: KIDS }, (_, i) => new Walker(i + 70, true));
  private shoppers = Array.from({ length: SHOPPERS }, (_, i) => new Walker(i + 40));
  private cars = [0, 1, 2, 3].map((n) => car(n, false));
  private sports = [0, 1, 2].map((n) => car(n, true));
  private bikes = [0, 1].map((n) => ({ frame: bicycle(), rider: new Walker(n + 90) }));
  private birds: THREE.Group[] = [];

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

  /** Everyone's place depends only on time and where the story is. */
  update(place: Location, hx: number, t: number, wide: boolean, blocked: Blocked) {
    const lanes = LANES[place];
    this.group.visible = !!lanes;
    if (!lanes) return;
    const around = (n: number, speed: number, span = SPAN) => ((((n + speed * t - hx) % span) + span * 1.5) % span) - span / 2 + hx;
    // Nobody stands about in the suburb, so more of them walk.
    const people = wide ? PEOPLE + (place === 'suburb' ? EXTRA : 0) : CLOSE, span = wide ? WIDE_SPAN : SPAN;
    // The far pavement is behind a camera that stands in the road.
    const walk = wide ? lanes.walk.filter((z) => z < 8 || z > 14.5).filter((z, i) => z < 8 || i % 2) : lanes.walk;
    const put = (w: Walker, x: number, z: number, yaw: number, phase: number, run: boolean) => {
      w.root.position.set(x, 0, z);
      w.root.rotation.y = yaw;
      w.root.visible = !blocked(x, z, wide);
      if (w.root.visible) w.move(phase, run);
    };
    this.walkers.forEach((w, i) => {
      w.root.visible = false;
      if (i >= people) return;
      const way = i % 2 ? 1 : -1;
      const speed = way * (1.1 + rand(i) * 0.8);
      const x = around(i * (span / people) + rand(i + 9) * 2, speed, span);
      put(w, x, walk[i % walk.length] + (rand(i + 30) - 0.5) * (wide ? 0.9 : 0.4), way * 1.57, (Math.abs(speed) * t * Math.PI * 2) / STRIDE.walk + i, false);
    });
    this.kids.forEach((w, i) => {
      // Children chase each other in twos.
      const pair = Math.floor(i / 2), way = pair % 2 ? 1 : -1;
      const speed = way * (3.6 + pair * 0.4);
      const x = around(pair * (span / 3) + 8 - way * (i % 2) * 1.7, speed, span);
      put(w, x, lanes.kids[pair % lanes.kids.length] + Math.sin(t * 1.3 + pair) * 0.3, way * 1.57, (Math.abs(speed) * t * Math.PI * 2) / (STRIDE.run * 0.7) + i, true);
    });
    this.shoppers.forEach((w, i) => {
      const { doors } = lanes;
      w.root.visible = false;
      if (!doors) return;
      // Along the pavement, then in through the door; a moment later out again.
      const period = 11, u = ((t + i * 2.9) % period) / period;
      const door = doors.x + doors.every * (Math.round(hx / doors.every) + i - 1);
      const inward = Math.sign(doors.to - doors.from), speed = 1.5, depth = Math.abs(doors.to - doors.from);
      const time = u * period, way = i % 2 ? 1 : -1;
      const phase = (speed * t * Math.PI * 2) / STRIDE.walk;
      const deep = depth / speed;
      if (time < 4) put(w, door - way * speed * (4 - time), doors.from, way * 1.57, phase, false);
      else if (time < 4 + deep) put(w, door, doors.from + inward * speed * (time - 4), inward > 0 ? 0 : Math.PI, phase, false);
      else if (time > period - deep) put(w, door, doors.to - inward * speed * (time - period + deep), inward > 0 ? Math.PI : 0, phase, false);
    });
    const rich = place === 'richArea';
    [...this.cars, ...this.sports].forEach((c, i) => {
      const sporty = i >= this.cars.length;
      const n = sporty ? i - this.cars.length : i;
      c.visible = !!lanes.cars.length && sporty === rich;
      if (!c.visible) return;
      const lane = lanes.cars[n % lanes.cars.length], way = n % 2 ? -1 : 1;
      c.position.set(around(n * 17 + 6, way * (6.5 + n * 0.7)), -0.12, lane);
      c.rotation.y = way > 0 ? 0 : Math.PI;
      c.visible = !blocked(c.position.x, c.position.z, wide);
    });
    this.bikes.forEach(({ frame, rider }, i) => {
      frame.visible = !!lanes.bikes.length;
      if (!frame.visible) return;
      const way = i % 2 ? 1 : -1, speed = way * 4.4;
      frame.position.set(around(i * 30 + 14, speed), -0.1, lanes.bikes[0] + i * 0.8);
      frame.rotation.y = way > 0 ? 0 : Math.PI;
      frame.visible = !blocked(frame.position.x, frame.position.z, wide);
      if (frame.visible) rider.move(t * 7, false, true);
    });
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
