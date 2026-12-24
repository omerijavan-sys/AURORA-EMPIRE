import * as THREE from 'three';
import { THINGS, canDo, thingsIn, type RealProp } from '../../shared/things';
import type { Scene, ShotList, Thing } from '../../shared/types';
import type { ScenePlan } from './blocking';
import { Rig, type Body } from './characters';
import { clamp01, ease, easeOutBack, mat, mesh, rand, rbox, sphere } from './kit';
import { mix, type Box } from './lens';
import { carSize } from './talk';
import { makeThing, type Model } from './things';

/**
 * Moves the things on the stage: held in two hands, thrown and bouncing, eaten bite
 * by bite, ridden, opened, dropped, handed over, put on a head. The poses in
 * actions.ts keep the same time, so hands and things stay together.
 */
export interface Holder { x: number; z: number; facing: number }
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** Things that fill two hands. The rest of the time one hand will do. */
const RESTS = new Set(['sleep', 'sit']);
const IN_HAND = new Set<Thing['use']>(['hold', 'throw', 'eat', 'drop', 'give', 'open', 'wear', 'take', 'catch']);

/** Things of a scene that was not written as dialogue: the hero has them. */
function plainThings(s: Scene, i: number): Thing[] {
  const by = s.actors[0]?.id;
  if (!by) return [];
  return [...new Set([s.prop, ...thingsIn(s.text)])].filter((k): k is RealProp => k !== 'none').slice(0, 2).map((kind, n) => {
    const act = s.actors[0].action, about = THINGS[kind].kind;
    const use: Thing['use'] = about === 'hand' ? (n === 0 && ['throw', 'eat', 'open', 'drop', 'wear'].includes(act) && canDo(act, kind) ? (act as Thing['use']) : 'hold') : act === 'ride' && about === 'ride' ? 'ride' : 'stand';
    return { id: `plain${i}-${n}`, kind, use, by, to: null, from: 1, size: 1, fresh: true };
  });
}

export class Handling {
  readonly group = new THREE.Group();
  private models = new Map<string, Model>();
  private scenes: Thing[][] = [];
  private bubble = new THREE.Group();
  private crumbs: THREE.Mesh[] = [];

  constructor() {
    const white = mat('#ffffff', { rough: 0.9, emissive: 0.35 });
    for (const [x, y, r] of [[0, 0, 1], [-0.8, -0.1, 0.72], [0.8, -0.05, 0.75], [-0.4, 0.55, 0.68], [0.45, 0.55, 0.66], [0, -0.5, 0.7]]) {
      const puff = mesh(sphere(r, 20), white, x, y, 0, false);
      puff.scale.z = 0.35;
      this.bubble.add(puff);
    }
    for (let k = 0; k < 8; k++) this.crumbs.push(mesh(rbox(0.09, 0.09, 0.09, 0.02), k % 2 ? '#d99243' : '#f3d7a4'));
    this.group.add(this.bubble, ...this.crumbs);
  }

  load(shots: ShotList) {
    this.told = !!shots.talk?.told;
    for (const m of this.models.values()) m.group.removeFromParent();
    this.models.clear();
    this.scenes = shots.scenes.map((s, i) => s.things ?? (shots.talk ? [] : plainThings(s, i)));
    this.scenes.forEach((things, i) => things.forEach((t) => {
      if (this.models.has(t.id)) return;
      // A shopping list keeps its title when they talk about "the paper" later.
      const about = shots.scenes.filter((_, k) => k >= i && this.scenes[k].some((x) => x.kind === t.kind)).map((s) => s.text);
      const model = makeThing(t.kind, [shots.scenes[i].text, ...(t.kind === 'paper' ? shots.scenes.slice(0, i).filter((_, k) => this.scenes[k].some((x) => x.kind === t.kind)).map((s) => s.text) : []), ...about].join(' '));
      if (model) { model.group.userData.kind = t.kind; model.group.userData.id = t.id; this.models.set(t.id, model); model.group.visible = false; this.group.add(model.group); }
    }));
  }

  of(i: number): Thing[] { return this.scenes[i] ?? []; }

  /** What somebody has in their hands during a scene. */
  carried(i: number, id: string): Thing | undefined {
    return this.of(i).find((t) => (IN_HAND.has(t.use) && t.by === id && !(t.use === 'open' && THINGS[t.kind as RealProp].kind !== 'hand')) || (t.use === 'give' && t.to === id) || (t.use === 'take' && t.to === id));
  }

  /** How high somebody sits who is on a bed in this scene. */
  seat(i: number, id: string, action: string) { return RESTS.has(action) && this.of(i).some((t) => t.kind === 'bed' && t.by === id) ? 0.98 : 0; }

  hide() { for (const m of this.models.values()) { m.group.visible = false; } this.bubble.visible = false; this.crumbs.forEach((c) => (c.visible = false)); }

  private told = false;

  /** Size of a thing at time t: it grows when the rule strikes. */
  private size(t: Thing, p: ScenePlan, at: number) {
    return t.size === t.from ? t.size : mix(t.from, t.size, easeOutBack(clamp01((at - (p.talk?.strikeAt ?? p.start)) / 0.4)));
  }

  /** Things that have grown too big to hold in front go up over the head: 0 to 1. */
  lifted(t: Thing, p: ScenePlan, at: number) {
    if (!IN_HAND.has(t.use) || THINGS[t.kind as RealProp].kind !== 'hand' || t.use === 'throw' || t.use === 'drop') return 0;
    const high = (s: number) => ease((s - 1.35) / 0.35);
    // It pops to its new size, but arms need a moment to get it up there.
    return t.size === t.from ? high(t.size) : mix(high(t.from), high(t.size), ease((at - (p.talk?.strikeAt ?? p.start)) / 0.55));
  }
  lift(i: number, id: string, p: ScenePlan, at: number) { const t = this.carried(i, id); return t && t.by === id ? this.lifted(t, p, at) : 0; }

  /** About where the hands are, without posing anybody. */
  private static reachOf(b: Body, h: Holder) {
    const rig = b instanceof Rig, s = rig ? b.size : 1;
    return rig ? v(h.x + h.facing * 0.95 * s, 2.15 * s + b.lift, h.z + 0.55 * s) : v(h.x + h.facing * b.radius * 0.95, Math.max(0.7, b.height * 0.42), h.z + b.radius * 0.7);
  }
  /** Exactly where they are. */
  private static grip(b: Body, h: Holder): THREE.Vector3 {
    if (!(b instanceof Rig)) return Handling.reachOf(b, h);
    const at = v(0, 0, 0);
    for (const hand of b.hands) { hand.updateWorldMatrix(true, false); at.addScaledVector(hand.getWorldPosition(v(0, 0, 0)), 0.5); }
    const yaw = b.body.rotation.y;
    return at.add(v(Math.sin(yaw) * 0.22, 0, Math.cos(yaw) * 0.22));
  }

  /** Where a thrown thing comes down. */
  private landing(i: number, t: Thing, p: ScenePlan, holders: Map<string, Holder>) {
    const by = holders.get(t.by)!, to = t.to ? holders.get(t.to) : undefined;
    const spot = p.talk?.spots.get(t.id);
    const bin = this.of(i).find((x) => x.kind === 'trashcan' && x.use !== 'hold');
    const at = bin && (p.talk?.spots.get(bin.id) ?? this.plainSpot(p, holders.get(bin.by)));
    if (at) return { ...at, bin: true };
    return { x: spot?.x ?? (to ? to.x - Math.sign(to.x - by.x) * 0.9 : by.x + by.facing * 2.6), z: spot?.z ?? by.z + 1.1, bin: false };
  }
  /** Standing things in a story without dialogue: at the hero's back, off the path. */
  private plainSpot(p: ScenePlan, by?: Holder) { return { x: (p.heroFrom + p.heroTo) / 2 - (by?.facing ?? 1) * 2.1, z: -0.9 }; }

  private standAt(t: Thing, p: ScenePlan, by: Holder) {
    // Whoever sleeps or wakes up does it on the bed.
    const mark = t.kind === 'bed' ? [p.hero, ...p.others].find((k) => k.id === t.by) : undefined;
    return mark && RESTS.has(mark.action) ? { x: by.x + 0.35, z: by.z - 0.35 } : p.talk?.spots.get(t.id) ?? this.plainSpot(p, by);
  }

  /** What the camera has to keep in the picture. Only the size of things changes it, not every bounce. */
  boxes(i: number, p: ScenePlan, at: number, holders: Map<string, Holder>, bodies: Map<string, Body>, people: Set<string>, named: string[] = []): Box[] {
    const out: Box[] = [];
    for (const t of this.of(i)) {
      const by = holders.get(t.by), body = bodies.get(t.by), m = this.models.get(t.id);
      if (!by || !body || !m) continue;
      // In a told story things that only stand there do not pull the camera away.
      const mine = (people.has(t.by) && !(this.told && t.kind !== 'bed' && (t.use === 'stand' || t.use === 'lie'))) || (!!t.to && people.has(t.to)) || named.includes(t.kind);
      if (!mine) continue;
      const s = this.size(t, p, at), w = (m.w * s) / 2, h = m.h * s;
      const hold = Handling.reachOf(body, by);
      const box = (x: number, y: number, z: number, hw = w, hh = h / 2) => out.push({ x0: x - hw, x1: x + hw, y0: Math.max(0, y - hh), y1: y + hh, z });
      if (t.use === 'ride') { const k = t.kind === 'car' && body instanceof Rig === false ? carSize(body.spec) : 1; box(by.x + (t.kind === 'car' ? by.facing * (k > 1 ? 1.1 : -0.45) : 0), (h * k) / 2, by.z, w * k); }
      else if (t.use === 'worn') box(by.x, body.height, by.z, 0.6, 0.45);
      else if (t.use === 'thought') box(by.x, body.height + 1.5, by.z, 1.5 * this.cloud(p, i, at), 1.35 * this.cloud(p, i, at));
      else if (t.use === 'stand' || (t.use === 'open' && THINGS[t.kind as RealProp].kind !== 'hand')) { const q = this.standAt(t, p, by); box(q.x, h / 2, q.z); }
      else if (t.use === 'lie') { const q = p.talk?.spots.get(t.id); if (q && Math.abs(q.x - by.x) < 3) box(q.x, h / 2, q.z); }
      else {
        const up = this.lifted(t, p, at);
        // An arm sways: what is named stays in the picture all the same.
        box(mix(hold.x + by.facing * Math.max(0, w - 0.45) * (t.use === 'eat' ? 1 : s > 1 ? 0.6 : 0), by.x, up), mix(Math.max(h / 2, hold.y), body.height + h / 2 + 0.1, up), hold.z, w + (named.includes(t.kind) ? 0.3 : 0));
        if (t.kind === 'balloon') box(hold.x, hold.y + 1.3, hold.z, w, 1.8);
        if (t.use === 'throw') { const q = this.landing(i, t, p, holders); box(q.x, h / 2, q.z); }
        if (t.use === 'drop') { const q = p.talk?.spots.get(t.id) ?? { x: by.x + by.facing * 0.95, z: by.z + 1 }; box(q.x, h / 2, q.z); }
        const to = (t.use === 'give' || t.use === 'take') && t.to ? holders.get(t.to) : undefined;
        if (to) { const far = Handling.reachOf(bodies.get(t.to!)!, to); box(far.x, far.y, far.z); }
        if (t.use === 'open') box(hold.x, hold.y + 0.8, hold.z);
      }
    }
    return out;
  }
  private strikes: Array<Scene['strike']> = [];
  setStrikes(shots: ShotList) { this.strikes = shots.scenes.map((s) => s.strike); }
  private cloud(p: ScenePlan, i: number, at: number) {
    const s = this.strikes[i];
    return s ? 0.75 + 0.6 * mix(s.from, s.to, ease((at - (p.talk?.strikeAt ?? p.start)) / 0.35)) : 0.85;
  }

  /** Puts everything in its place for time t of scene i. Call after the people have been posed. */
  place(i: number, p: ScenePlan, t: number, holders: Map<string, Holder>, bodies: Map<string, Body>) {
    this.hide();
    const local = t - p.start, u = clamp01(local / Math.max(0.3, p.end - p.start));
    for (const x of this.of(i)) {
      const m = this.models.get(x.id), by = holders.get(x.by), body = bodies.get(x.by);
      if (!m || !by || !body || !body.root.visible) continue;
      const g = m.group, s = this.size(x, p, t), f = by.facing;
      if (g.parent !== this.group) this.group.add(g);
      g.visible = true;
      const standing = THINGS[x.kind as RealProp].kind !== 'hand' && x.use !== 'thought';
      const pop = x.fresh && !(standing && p.newPlace) && x.use !== 'ride' ? Math.max(0.01, easeOutBack(local / 0.28)) : 1;
      g.scale.setScalar(s * pop);
      g.rotation.set(0, f * 0.22, 0);
      const to = x.to ? holders.get(x.to) : undefined, other = x.to ? bodies.get(x.to) : undefined;
      const theirs = to && other?.root.visible ? this.inHands(other, to, i, x, s, m, this.lifted(x, p, t)) : null;
      const mine = this.inHands(body, by, i, x, s, m, this.lifted(x, p, t));
      const floor = (m.h * s) / 2;
      m.open?.(x.kind === 'umbrella' ? 1 : 0);
      m.eat?.(0);

      if (x.use === 'ride') {
        // A guest sits behind the driver, so the middle of the car is between them.
        const big = x.kind === 'car' && !(body instanceof Rig) ? carSize(body.spec) : 1;
        g.scale.setScalar(s * big);
        g.position.set(by.x + (x.kind === 'car' ? f * (big > 1 ? 1.1 : -0.45) : 0), 0, by.z);
        const yaw = body instanceof Rig ? body.body.rotation.y : (f * Math.PI) / 2;
        g.rotation.set(0, yaw - Math.PI / 2, 0);
        m.roll?.(Math.abs(by.x - p.heroFrom) / 0.55);
      } else if (standing) {
        const q = this.standAt(x, p, by);
        g.position.set(q.x, 0, q.z);
        g.rotation.y = x.kind === 'bike' || x.kind === 'car' ? 0.35 : 0;
        if (x.use === 'open') {
          const k = ease((u - 0.3) / 0.22);
          m.open?.(k);
          g.rotation.z = Math.sin(local * 34) * 0.03 * k * (1 - ease((u - 0.5) / 0.3));
        }
      } else if (x.use === 'worn' || x.use === 'wear') {
        const on = x.use === 'worn' ? 1 : ease((u - 0.1) / 0.24);
        this.wear(g, x, body, by, mine, on, s * pop);
      } else if (x.use === 'thought') this.think(g, m, i, p, t, body, by);
      else if (x.use === 'lie') {
        const q = p.talk?.spots.get(x.id) ?? { x: by.x + f * 1, z: by.z + 1 };
        g.position.set(q.x, m.h > 1.3 ? (m.w * s) / 2 : floor, q.z);
        if (m.h > 1.3) g.rotation.z = Math.PI / 2;
      } else if (x.use === 'throw') {
        const q = this.landing(i, x, p, holders);
        const since = local - (p.end - p.start) * 0.38;
        if (since <= 0) g.position.copy(mine);
        else {
          // Through the air, then lower and lower bounces.
          const legs = q.bin ? [[0.6, 1.9]] : [[0.5, 1.5], [0.36, 1.0], [0.26, 0.45], [0.18, 0.15]];
          let at = since, n = 0;
          while (n < legs.length - 1 && at > legs[n][0]) at -= legs[n++][0];
          const k = clamp01(at / legs[n][0]), dir = Math.sign(q.x - by.x) || f;
          const slide = (j: number) => q.x + dir * [0, 0.45, 0.7, 0.8][j];
          const from = n ? slide(n - 1) : mine.x, end = slide(n);
          const low = q.bin ? 1.1 : floor;
          g.position.set(mix(from, end, k), (n ? low : mix(mine.y, low, k * k)) + Math.sin(k * Math.PI) * legs[n][1], mix(n ? q.z : mine.z, q.z, k));
          g.rotation.z = -dir * Math.min(since, 1.3) * 9;
          if (q.bin && k >= 1) g.visible = false;
        }
      } else if (x.use === 'drop') {
        const q = p.talk?.spots.get(x.id) ?? { x: by.x + f * 0.95, z: by.z + 1 };
        const since = local - (p.end - p.start) * 0.38;
        if (since <= 0) g.position.copy(mine);
        else {
          const k = clamp01(since / 0.32), hop = clamp01((since - 0.32) / 0.28);
          const rest = m.h > 1.3 ? (m.w * s) / 2 : floor;
          g.position.set(mix(mine.x, q.x, k), mix(mine.y, rest, k * k) + Math.sin(hop * Math.PI) * 0.35, mix(mine.z, q.z, k));
          g.rotation.z = (m.h > 1.3 ? Math.PI / 2 : 0) * k + Math.sin(hop * Math.PI) * 0.3;
        }
      } else if (x.use === 'catch') {
        const k = clamp01(u / 0.46);
        const from = theirs ?? v(by.x + f * 5, 3, by.z + 0.6);
        g.position.lerpVectors(from, mine, k);
        g.position.y += Math.sin(k * Math.PI) * 1.8;
        g.rotation.z = (1 - k) * f * 8;
      } else if (x.use === 'give' || x.use === 'take') {
        const k = x.use === 'give' ? ease((u - 0.36) / 0.24) : ease((u - 0.2) / 0.24);
        const far = theirs ?? v(by.x + f * 1.6, mine.y, mine.z);
        if (x.use === 'give') g.position.lerpVectors(mine, far, k); else g.position.lerpVectors(far, mine, k);
        g.position.y += Math.sin(k * Math.PI) * 0.35;
      } else {
        g.position.copy(mine);
        if (x.use === 'open') {
          const k = ease((u - 0.3) / 0.22);
          m.open?.(k);
          g.rotation.z = Math.sin(local * 38) * 0.05 * clamp01(u / 0.2) * (1 - k);
        } else if (x.use === 'eat') {
          m.eat?.(clamp01((u - 0.12) / 0.75) * 0.8);
          this.crumbs.forEach((c, n) => {
            const age = (local * 1.7 + n / 8) % 1;
            c.visible = u > 0.12 && u < 0.92;
            c.position.set(g.position.x + (rand(n) - 0.5) * 0.7, g.position.y - age * age * 1.7, g.position.z + 0.25 + rand(n + 3) * 0.3);
            c.rotation.set(age * 5, n, 0);
          });
        } else g.rotation.z = Math.sin(local * 2.3) * 0.05;
      }
    }
  }

  /** In somebody's hands: both if they are free, else the one that is. Big things go out to the side, off the ground. */
  private inHands(b: Body, h: Holder, i: number, t: Thing, s: number, m: Model, up: number): THREE.Vector3 {
    const one = b instanceof Rig && b.holding >= 0 && this.carried(i, b.spec.id)?.id === t.id;
    let at: THREE.Vector3;
    if (one || (t.use === 'throw' && b instanceof Rig)) { const hand = (b as Rig).hands[one ? (b as Rig).holding : 1]; hand.updateWorldMatrix(true, false); at = hand.getWorldPosition(v(0, 0, 0)); at.z += 0.2; at.y += 0.15; if (one && (b as Rig).grasp < 1) at.lerpVectors(Handling.grip(b, h), at.clone(), (b as Rig).grasp); } else at = Handling.grip(b, h);
    // Food is eaten from the side, so the face stays free.
    at.x += h.facing * (Math.max(0, (m.w * s) / 2 - 0.45) * (t.use === 'eat' ? 1 : s > 1 ? 0.6 : 0));
    at.y = Math.max(at.y - (t.use === 'eat' ? 0.12 : 0), (m.h * s) / 2 + 0.05);
    if (up > 0) at.lerp(v(h.x, b.height + (m.h * s) / 2 + (b instanceof Rig ? 0.1 : -0.1), h.z + 0.1), up);
    return at;
  }

  private wear(g: THREE.Group, x: Thing, body: Body, by: Holder, mine: THREE.Vector3, k: number, s: number) {
    const face = x.kind === 'sunglasses';
    if (body instanceof Rig) {
      if (k >= 1) {
        body.skull.add(g);
        g.position.set(0, face ? -0.01 : body.spec.hairStyle === 'bald' ? 0.55 : 0.72, face ? 0.55 : 0);
        g.scale.setScalar((face ? 0.86 : 1) * s);
        g.rotation.set(0, 0, 0);
        return;
      }
      body.skull.updateWorldMatrix(true, false);
      const top = body.skull.localToWorld(v(0, face ? 0.04 : 0.75, face ? 0.6 : 0));
      g.position.lerpVectors(mine, top, k);
      g.position.y += Math.sin(k * Math.PI) * 0.9;
      g.rotation.y = mix(by.facing * 0.22, body.body.rotation.y, k);
    } else g.position.set(by.x, mix(mine.y, body.height + 0.1, k), by.z + (face ? body.radius : 0));
  }

  /** Takes what somebody only happens to hold out of the picture. Call after place. */
  putAway(i: number, who: string, about: string[]) {
    for (const t of this.of(i)) if (t.by === who && t.use === 'hold' && !about.includes(t.kind)) { const m = this.models.get(t.id); if (m) m.group.visible = false; }
  }

  private think(g: THREE.Group, m: Model, i: number, p: ScenePlan, t: number, body: Body, by: Holder) {
    const s = this.cloud(p, i, t), pop = Math.max(0.01, easeOutBack((t - (p.talk?.strikeAt ?? p.start) + 0.25) / 0.35));
    const y = body.height + 0.35 + 1.1 * s + Math.sin(t * 2) * 0.05;
    this.bubble.visible = pop > 0.02;
    this.bubble.scale.setScalar(s * pop);
    this.bubble.position.set(by.x, y, by.z + 0.2);
    g.position.set(by.x, y - (THINGS[g.userData.kind as RealProp]?.kind === 'stand' ? m.h * 0.3 : 0), by.z + 0.2 + 0.45 * s);
    g.scale.setScalar((1.25 / Math.max(m.w, m.h)) * s * pop);
  }

  /** Whether a kind of thing can be seen through this lens right now, and not only its edge or the back of whoever stands before it. For tests. */
  shown(i: number, kind: string, eye: THREE.PerspectiveCamera, before: THREE.Object3D[]): boolean {
    const ray = new THREE.Raycaster();
    return this.of(i).some((t) => {
      const m = this.models.get(t.id);
      if (t.kind !== kind || !m?.group.visible) return false;
      const box = new THREE.Box3().setFromObject(m.group), c = box.getCenter(v(0, 0, 0)), size = box.getSize(v(0, 0, 0));
      const at = c.clone().project(eye);
      if (Math.abs(at.x) > 0.95 || Math.abs(at.y) > 0.95 || at.z > 1) return false;
      return [[0, 0], [0.3, 0.3], [-0.3, 0.3], [0, 0.4], [0.35, 0], [-0.35, 0]].some(([x, y]) => {
        const to = c.clone().add(v(size.x * x, size.y * y, size.z * 0.3)), from = eye.position, far = from.distanceTo(to);
        ray.set(from.clone(), to.sub(from).normalize());
        ray.far = far - 0.25;
        ray.camera = eye;
        return !ray.intersectObjects(before, true).some((h) => h.object.visible);
      });
    });
  }
}
