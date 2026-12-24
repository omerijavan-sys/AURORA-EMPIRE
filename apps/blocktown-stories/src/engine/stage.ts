import * as THREE from 'three';
import { HERO, type Character, type Location, type Scene as Shot, type ShotList, type Stat, type Word } from '../../shared/types';
import { wordAt, type TimedScene } from '../../shared/timeline';
import { formatDelta, formatStat } from '../../shared/stat';
import { STRIDE } from './actions';
import { covered, heroX, markX, planStory, type Mark, type ScenePlan } from './blocking';
import { Rig, TextSprite, sunglasses, type Body, type BodyState } from './characters';
import { Creature } from './creatures';
import { canvasTexture, clamp01, ease, easeOutBack, plane, rand } from './kit';
import { drawCaption, type CaptionStyle } from './overlay';
import { glowTexture, makeProp, sparkleTexture, wasteBin, type SceneProp } from './props';
import { buildWorld, follow, skyDome, type World } from './worlds';

export interface Story { shots: ShotList; times: TimedScene[]; words: Word[]; duration: number }

interface Change { at: number; delta: number }
interface View { pos: THREE.Vector3; look: THREE.Vector3; roll: number }
/** Where someone is this frame. */
interface Spot { x: number; y: number; z: number; mark: Mark }

const PASSERS: Array<Partial<Character>> = [
  { shirtColor: '#ff7a2f', hairColor: '#2b1b12', hairStyle: 'short', decal: 'plain', skin: '#c98a5e' },
  { shirtColor: '#ff5fa2', hairColor: '#f0b23e', hairStyle: 'long', decal: 'heart' },
  { shirtColor: '#2fbf71', hairColor: '#8b3a2a', hairStyle: 'curly', decal: 'lightning', skin: '#a9714b' },
];

/** A wide lens, so streets and rooms open up around people. */
const FOV = 62;
/** Camera distance that shows h units of height. */
const reach = (h: number) => h / (2 * Math.tan((FOV * Math.PI) / 360));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export class Stage {
  readonly gl: THREE.WebGLRenderer;
  private out: CanvasRenderingContext2D;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 9 / 16, 0.15, 220);
  private sun = new THREE.DirectionalLight('#fff4de', 2.75);
  private worlds = new Map<Location, World>();
  private passers: Rig[] = [];
  private bodies = new Map<string, Body>();
  private changes = new Map<string, Change[]>();
  private plans: ScenePlan[] = [];
  private story: Story | null = null;
  private sky = skyDome();
  private fog = new THREE.Fog('#c4e0ff', 40, 130);
  /** Where the current visit to each scene's place begins and ends along x. */
  private rooms: Array<[number, number]> = [];
  /** Example number for the crowd, if the story counts something. */
  private counted: Stat | null = null;
  private props: Array<SceneProp | null> = [];
  private pops: TextSprite[] = [];
  private sparkles: THREE.Sprite[] = [];
  private glow: THREE.Sprite;
  private bin = wasteBin();
  private shades = sunglasses();
  private hearts: THREE.Sprite[] = [];
  private blobs: THREE.Mesh[] = [];
  private vignette: CanvasGradient;
  private bloom = document.createElement('canvas');
  captionStyle: CaptionStyle = 'yellow';

  /** target: the 1080x1920 canvas shown to the viewer and recorded. */
  constructor(readonly target: HTMLCanvasElement, renderScale = 1) {
    target.width = 1080;
    target.height = 1920;
    this.out = target.getContext('2d', { alpha: false })!;
    this.gl = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    this.gl.setPixelRatio(1);
    const w = Math.round(1080 * renderScale), h = Math.round(1920 * renderScale);
    this.gl.setSize(w, h, false);
    this.gl.autoClear = false;
    this.gl.setClearColor('#000000', 0);
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.gl.shadowMap.autoUpdate = false;

    const sky = new THREE.HemisphereLight('#eef5ff', '#d9cfc4', 2.25);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.radius = 2;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    Object.assign(this.sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -13, near: 1, far: 60 });
    this.scene.add(sky, this.sun, this.sun.target, this.sky);
    this.scene.fog = this.fog;

    const spark = sparkleTexture('#ffe23b');
    for (let i = 0; i < 16; i++) this.sparkles.push(new THREE.Sprite(new THREE.SpriteMaterial({ map: spark, depthWrite: false, toneMapped: false, fog: false })));
    const love = canvasTexture(96, 96, (g) => {
      g.font = '80px sans-serif';
      g.textAlign = 'center';
      g.fillStyle = '#ff2d6b';
      g.fillText('♥', 48, 76);
    });
    for (let i = 0; i < 6; i++) this.hearts.push(new THREE.Sprite(new THREE.SpriteMaterial({ map: love, depthWrite: false, toneMapped: false, fog: false })));
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }));
    for (let i = 0; i < 4; i++) this.pops.push(new TextSprite(2.5));
    this.pops.forEach((p) => (p.sprite.renderOrder = 11));

    // Soft contact shadows, so feet sit on the ground.
    const dark = canvasTexture(128, 128, (g) => {
      const grad = g.createRadialGradient(64, 64, 6, 64, 64, 63);
      grad.addColorStop(0, 'rgba(40,30,60,0.42)');
      grad.addColorStop(0.55, 'rgba(40,30,60,0.18)');
      grad.addColorStop(1, 'rgba(40,20,40,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
    });
    for (let i = 0; i < 9; i++) {
      const blob = new THREE.Mesh(plane(1, 1), new THREE.MeshBasicMaterial({ map: dark, transparent: true, depthWrite: false }));
      blob.rotation.x = -Math.PI / 2;
      this.blobs.push(blob);
    }
    this.scene.add(...this.sparkles, ...this.hearts, this.glow, this.bin, ...this.blobs, ...this.pops.map((p) => p.sprite));

    PASSERS.forEach((look, i) => {
      const rig = new Rig({ ...HERO, ...look, id: `bg${i}`, name: '', accessory: i === 2 ? 'headphones' : 'none' });
      rig.label.sprite.material.depthTest = true;
      rig.label.sprite.renderOrder = 1;
      this.passers.push(rig);
      this.scene.add(rig.root);
    });

    this.vignette = this.out.createRadialGradient(540, 920, 560, 540, 960, 1260);
    this.vignette.addColorStop(0, 'rgba(10,10,40,0)');
    this.vignette.addColorStop(1, 'rgba(10,10,40,0.1)');
    this.bloom.width = 135;
    this.bloom.height = 240;
  }

  load(story: Story) {
    for (const body of this.bodies.values()) { this.scene.remove(body.root); body.dispose(); }
    this.bodies.clear();
    this.changes.clear();
    for (const p of this.props) p?.object.removeFromParent();
    this.shades.removeFromParent();
    this.story = story;
    this.plans = planStory(story.shots, story.times);
    this.rooms = this.plans.map(() => [0, 0]);
    for (let i = 0, from = 0; i < this.plans.length; i++) {
      if (this.plans[i].newPlace) from = i;
      const visit = this.plans.slice(from, i + 1);
      const xs = visit.flatMap((p) => [p.heroFrom, p.heroTo, ...p.others.flatMap((m) => [markX(p, m, p.start), markX(p, m, p.end)])]);
      const room: [number, number] = [Math.min(...xs) - 7.5, Math.max(...xs) + 7.5];
      for (let k = from; k <= i; k++) this.rooms[k] = room;
    }
    this.counted = story.shots.characters.find((c) => c.stat)?.stat ?? null;
    for (const spec of story.shots.characters) {
      const body = spec.creatureType === 'human' ? new Rig(spec) : new Creature(spec);
      body.root.visible = false;
      this.bodies.set(spec.id, body);
      this.changes.set(spec.id, []);
      this.scene.add(body.root);
    }
    story.shots.scenes.forEach((shot, i) => {
      const { start, end } = story.times[i];
      for (const a of shot.actors) {
        if (a.statDelta !== null) this.changes.get(a.id)?.push({ at: start + Math.min(0.55, (end - start) * 0.3), delta: a.statDelta });
      }
    });
    this.labelCrowd();
    this.props = story.shots.scenes.map((s) => makeProp(s.prop, s.text, s.actors[0]?.emotion === 'sad'));
  }

  /** In a story that counts something, everybody in the street has a number too. */
  private labelCrowd() {
    const { counted, story } = this;
    const known = story?.shots.characters.filter((c) => c.stat).flatMap((c) => [Math.abs(c.stat!.value), ...(this.changes.get(c.id) ?? []).map((x) => Math.abs(x.delta))]) ?? [];
    const top = Math.max(10, ...known);
    const number = (n: number) => { const v = top * (0.15 + rand(n + 77) * 1.6); const step = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 1); return Math.max(1, Math.round(v / step) * step); };
    const people = [...this.worlds.values()].flatMap((w) => w.people.map((p) => ({ label: p.label, n: p.seed })));
    this.passers.forEach((rig, i) => people.push({ label: rig.label, n: i + 900 }));
    for (const { label, n } of people) {
      label.sprite.visible = !!counted;
      if (counted) label.set(formatStat(counted, number(n)), counted.color);
      label.resize(1);
    }
  }

  private world(location: Location): World {
    let w = this.worlds.get(location);
    if (!w) {
      w = buildWorld(location);
      this.worlds.set(location, w);
      this.scene.add(w.group);
      this.labelCrowd();
    }
    return w;
  }

  /** A character's number at time t, counting up or down after each change. */
  statAt(id: string, t: number): number {
    let value = this.story?.shots.characters.find((c) => c.id === id)?.stat?.value ?? 0;
    for (const c of this.changes.get(id) ?? []) value += c.delta * ease((t - c.at) / 0.9);
    return Math.round(value);
  }

  sceneIndex(t: number): number {
    const times = this.story?.times ?? [];
    let i = 0;
    while (i + 1 < times.length && t >= times[i + 1].start) i++;
    return i;
  }

  /** Where the camera is at time t, without drawing, for tests. */
  lens(t: number) {
    if (this.story) this.arrange(this.story, t);
    return this.camera.position.toArray();
  }

  /** The planned shot at time t, for tests. */
  planAt(t: number): ScenePlan {
    return this.plans[this.sceneIndex(t)];
  }

  /** How open the speaker's mouth is, from the word being said. */
  private voice(t: number): number {
    const words = this.story!.words;
    const i = wordAt(words, t);
    if (i < 0) return 0;
    const { text, start, end } = words[i];
    const u = (t - start) / Math.max(0.08, end - start);
    if (u > 1) return 0;
    const syllables = Math.max(1, Math.round(text.length / 3.2));
    return 0.2 + 0.7 * Math.abs(Math.sin(u * syllables * Math.PI));
  }

  /** Draws the frame for time t. Depends only on the story and t, so it can seek. */
  render(t: number) {
    if (!this.story) return;
    const cut = this.arrange(this.story, t);
    this.draw();
    this.compose(t, cut);
  }

  /** Puts everyone, everything and the camera in place for time t. */
  private arrange(story: Story, t: number) {
    const i = this.sceneIndex(t);
    const shot = story.shots.scenes[i];
    const p = this.plans[i];
    const local = Math.max(0, t - p.start);

    const world = this.world(shot.location);
    for (const w of this.worlds.values()) w.group.visible = w === world;
    this.sky.visible = world.outdoor;

    const spots = this.placeActors(shot, i, local, t);
    const roar = Math.max(0, ...p.others.map((m) => { const b = this.bodies.get(m.id); return b instanceof Creature ? b.roar : 0; }));
    const cut = this.placeCamera(i, t, roar);
    const hx = heroX(p, t);
    follow(world, mix(hx, this.camera.position.x, 0.5));
    this.sky.position.set(this.camera.position.x, 0, 0);
    this.sky.rotation.y = t * 0.006;
    this.placeCrowd(world, p, i, t);
    this.placePassers(p, world, hx, t);
    this.placeEffects(shot, i, t, local, spots);
    this.placeLabels(spots, t);

    this.sun.position.set(hx + 6, 15, 11);
    this.sun.target.position.set(hx, 0, -1);
    return cut;
  }

  /* ---------- people and creatures ---------- */

  private stateOf(i: number, mark: Mark, t: number, seed: number): BodyState {
    const p = this.plans[i];
    const local = Math.max(0, t - p.start);
    const length = p.end - p.start;
    const hero = mark.id === p.hero.id;
    const along = p.shot === 'ots' || p.shot === 'reveal';
    // Along the street by default; only a little opened up so the face still reads.
    // Seen past a shoulder, the far person is turned a little to the lens.
    const angle = along ? (hero === (p.shot === 'ots' && p.speaker === p.hero.id && i % 2 === 0) ? 0.95 : 1.38) : mark.gait === 'run' ? 1.12 : mark.gait === 'walk' ? 1.2 : p.others.length ? 1.02 : 0.85;
    const yaw = mark.facing * angle;

    // The head comes round to the lens for a reaction, then goes back.
    const reacts = (p.shot === 'closeup' || p.shot === 'low') && mark.id === p.focus;
    const last = i === this.plans.length - 1;
    const turn = reacts ? ease((local - 0.15) / 0.28) * (last ? 1 : 1 - ease((local - (length - 0.32)) / 0.28)) : 0;
    const face = this.bodies.get(mark.id)!;
    const other = this.bodies.get(hero ? p.others[0]?.id : p.hero.id);
    const up = other && mark.gait === 'stand' ? Math.max(-0.42, Math.min(0.4, (face.height - other.height) * 0.12)) : 0;
    const speaking = p.speaker === mark.id;
    return {
      action: mark.action, emotion: mark.emotion, gait: mark.gait, local, length, t, seed, yaw,
      phase: mark.gait === 'stand' ? 0 : (p.dir * markX(p, mark, t) * Math.PI * 2) / STRIDE[mark.gait],
      lookY: -yaw * 0.8 * turn, lookX: up * (1 - turn),
      talk: speaking ? this.voice(t) : 0, speaking,
    };
  }

  private placeActors(shot: Shot, i: number, local: number, t: number): Map<string, Spot> {
    for (const body of this.bodies.values()) body.root.visible = false;
    const p = this.plans[i];
    const prev = p.newPlace ? undefined : this.plans[i - 1];
    const spots = new Map<string, Spot>();
    const marks = [p.hero, ...p.others];
    const settle = ease(local / 0.5);

    marks.forEach((mark, n) => {
      const body = this.bodies.get(mark.id)!;
      const seed = this.story!.shots.characters.findIndex((c) => c.id === mark.id) * 1.7;
      const state = this.stateOf(i, mark, t, seed);
      let x = markX(p, mark, t);
      let z = mark.z;
      const before = prev && [prev.hero, ...prev.others].find((m) => m.id === mark.id);
      if (n && settle < 1 && !p.newPlace && i > 0) {
        // Walk to the new mark from the old one, or in from the side.
        const target = markX(p, mark, p.start);
        const side = Math.sign(target - p.heroFrom) || 1;
        const from = before && prev ? markX(prev, before, prev.end) : p.gait === 'stand' ? target + side * 2.8 : target;
        x += (from - target) * (1 - settle);
        z = mix(before?.z ?? mark.z, mark.z, settle);
        if (Math.abs(from - target) > 0.4 && state.gait === 'stand') Object.assign(state, { gait: 'walk', phase: local * 9 });
      }
      if (before && prev) {
        const old = this.stateOf(i - 1, before, prev.end, seed);
        const k = ease(local / 0.3);
        if (body instanceof Rig) body.from = { state: { ...old, t, local: old.local + local, talk: 0, phase: old.phase + local * 7 }, k };
        else state.yaw = mix(old.yaw, state.yaw, k);
      } else if (body instanceof Rig) body.from = null;

      if (body instanceof Rig) {
        const watching = Math.abs(state.lookY) < 0.4;
        body.gaze = watching ? mark.facing : 0;
        body.nervous = mark.emotion === 'shocked' || !!this.recentLoss(mark.id, t);
        const hand = n === 0 && this.props[i]?.mode === 'hand' && ['idle', 'walk', 'point', 'shrug'].includes(mark.action);
        body.holding = hand ? (mark.facing > 0 ? 0 : 1) : -1;
      }
      body.update(state);
      body.root.position.set(x, 0, z);
      body.root.visible = true;
      spots.set(mark.id, { x, y: 0, z, mark });
    });

    // People the story has moved on from walk off instead of blinking out.
    for (const m of prev?.others ?? []) {
      if (spots.has(m.id) || local > 3) continue;
      const body = this.bodies.get(m.id)!;
      const from = markX(prev!, m, prev!.end);
      const away = (Math.sign(from - prev!.heroTo) || 1) as 1 | -1;
      const old = this.stateOf(i - 1, m, prev!.end, 1);
      if (body instanceof Rig) body.from = null;
      body.update({ ...old, action: 'walk', gait: 'walk', yaw: away * 1.25, lookX: 0, lookY: 0, talk: 0, speaking: false, t, phase: local * 7 });
      body.root.position.set(from + away * covered(2.4, local), 0, mix(m.z, -1.3, settle));
      body.root.visible = true;
    }

    const visible = [...this.bodies.values(), ...this.passers].filter((b) => b.root.visible);
    this.blobs.forEach((blob, n) => {
      const body = visible[n];
      blob.visible = !!body;
      if (!body) return;
      blob.position.set(body.root.position.x, 0.025 + n * 0.002, body.root.position.z);
      blob.scale.set(body.radius * 2.9, body.radius * 2.1, 1);
    });
    const worn = this.bodies.get(p.hero.id)?.root.getObjectByName('worn-shades');
    if (worn) worn.visible = shot.actors[0]?.emotion !== 'love';
    return spots;
  }

  private recentLoss(id: string, t: number) {
    return this.changes.get(id)?.some((c) => c.delta < 0 && t >= c.at && t - c.at < 1.6);
  }

  private placePassers(p: ScenePlan, world: World, hx: number, t: number) {
    const busy = !!p.beast || p.shot === 'chase' || p.others.length > 1;
    this.passers.forEach((rig, n) => {
      const speed = [1.25, -1.05, -1.4][n];
      const span = 30;
      const x = ((((n * 9 + 5 + speed * t - hx) % span) + span) % span) - 7 + hx;
      rig.root.visible = !busy && world.outdoor;
      if (!rig.root.visible) return;
      rig.root.position.set(x, 0, -2.05);
      rig.gaze = Math.sign(speed);
      rig.update({
        action: 'walk', gait: 'walk', emotion: n === 1 ? 'happy' : 'cool', local: 0, length: 9, t, seed: n * 2,
        phase: (Math.abs(speed) * t * Math.PI * 2) / STRIDE.walk, yaw: Math.sign(speed) * 1.3, lookX: 0, lookY: 0, talk: 0, speaking: false,
      });
    });
  }

  /** The crowd breathes and looks about. Nobody stands where a big creature is. */
  private placeCrowd(world: World, p: ScenePlan, i: number, t: number) {
    if (world.ends) world.ends.forEach((e, k) => (e.position.x = this.rooms[i][k]));
    const beast = p.others.find((m) => m.id === p.beast);
    const bx = beast ? markX(p, beast, t) : 0;
    const from = new THREE.Vector3();
    for (const { root, yaw, seed } of world.people) {
      root.rotation.y = yaw + Math.sin(t * 0.7 + seed) * 0.13;
      root.scale.y = 1 + Math.sin(t * 2.4 + seed * 2) * 0.007;
      const { x } = root.getWorldPosition(from);
      root.visible = !(beast && Math.abs(x - bx) < 4.5) && (!world.ends || (x > this.rooms[i][0] + 1 && x < this.rooms[i][1] - 1));
    }
  }

  /* ---------- camera ---------- */

  /** The camera for one planned shot. Everything hangs off the hero, so it travels with them. */
  private view(i: number, t: number): View {
    const p = this.plans[i];
    const local = Math.max(0, Math.min(t, p.end) - p.start);
    const length = Math.max(0.1, p.end - p.start);
    const u = clamp01(local / length);
    const hx = heroX(p, t);
    const partner = p.others[0];
    const px = partner ? markX(p, partner, t) : hx;
    const mate = partner && this.bodies.get(partner.id)!;
    const s = Math.sign(px - hx) || p.hero.facing;
    const f = p.hero.facing;
    const focusMark = [p.hero, ...p.others].find((m) => m.id === p.focus) ?? p.hero;
    const fx = markX(p, focusMark, t);
    const body = this.bodies.get(focusMark.id)!;
    const counts = !!body.spec.stat;
    const sway = u - 0.5;
    let pos: THREE.Vector3;
    let look: THREE.Vector3;

    switch (p.shot) {
      case 'closeup': {
        const push = 0.75 * ease(local / 0.6) + 0.25 * u;
        const small = body.height < 2.6;
        const tight = body.height > 5 ? body.height * 0.75 : small ? 3 : counts ? 3.7 : 2.7;
        const h = mix(tight * 1.5, tight, push);
        const y = body.height > 5 ? body.height * 0.6 : small ? body.height * 0.65 : counts ? 3.15 : 2.95;
        look = v(fx + focusMark.facing * 0.12, y, focusMark.z);
        pos = v(fx + focusMark.facing * (1.0 - sway * 0.6), y - 0.2, focusMark.z + reach(h));
        break;
      }
      case 'low':
        look = v(fx - focusMark.facing * 0.1, 2.6, 0);
        pos = v(fx + focusMark.facing * (2.0 - u * 1.2), this.story!.shots.scenes[i].location === 'suburb' ? 1.7 : 0.75, reach(5.4 - 0.7 * ease(u * 1.4)));
        break;
      case 'ots': {
        if (mate!.height > 5) {
          pos = v(hx - s * (4.9 - u * 0.7), 1.7, 4.9 - u * 0.3);
          look = v(mix(hx, px, 0.62), mate!.height * 0.52, -0.3);
        } else {
          // See whoever is talking, past the other one's shoulder.
          const onHero = p.speaker === p.hero.id && i % 2 === 0;
          const [ax, bx, side] = onHero ? [px, hx, -s] : [hx, px, s];
          const h = onHero ? 3.6 : mate!.height;
          pos = v(ax - side * (1.5 - u * 0.3), 3.35, 3.5 - u * 0.3);
          look = v(bx - side * 0.35, Math.min(2.5, h * 0.7), 0);
        }
        break;
      }
      case 'reveal': {
        // Start on the hero's shoulder, then fall back as the thing towers up.
        const k = ease((local - 0.1) / 0.9);
        const h = mate?.height ?? 4;
        if (h < 5) {
          // Small animals are filmed from their own side, clear of the hero's arm.
          pos = v(hx + (h < 2.6 ? s * mix(1.4, 1.1, k) : -s * mix(0.9, 1.8, k)), mix(2.8, 2.3, k), mix(3.4, 4.7, k));
          look = v(mix(hx, px, mix(0.8, 0.6, k)), mix(h * 0.6, Math.max(1.9, h * 0.55), k), 0);
          break;
        }
        pos = v(hx - s * mix(2.2, 5.2, k), mix(2.9, 1.1, k), mix(3.4, 5.4, k));
        look = v(mix(hx, px, mix(0.3, 0.58, k)), mix(2.9, h * 0.53, k), -0.2);
        break;
      }
      case 'chase':
        look = v(hx + s * 0.9, 2.7, -0.3);
        pos = v(hx - s * (3.0 - u * 1.2), 1.3, 5.7);
        break;
      case 'high':
        look = v((hx + px) / 2, 1.6, 0);
        pos = v((hx + px) / 2 + f * (1.2 - 2 * sway), 7.4, 2.9);
        break;
      default: {
        // Ahead of the hero and to one side, so the street runs away behind them.
        const gap = Math.abs(px - hx);
        const both = partner ? ease((4.2 - gap) / 1.9) : 0;
        const falls = p.hero.action === 'fall';
        const reachOut = mate ? Math.max(1, mate.radius) : 0;
        const cx = falls ? hx - f * 1.35 * ease((local - 0.2) / 0.5) : mix(hx, (hx + px + s * (reachOut - 1)) / 2, both);
        const h = mix(6.3, falls ? 6 : Math.max(6.6, Math.min(8.6, (gap + 1 + reachOut + 0.3) / 0.5625)), both) - 0.5 * u + (p.gait === 'run' ? 0.5 : 0);
        // Two people talking are filmed nearly square on, or one would hide the other.
        const turn = (p.gait === 'stand' ? 0.42 - 0.35 * u : 0.62 - 0.3 * u) * (1 - 0.7 * both);
        const ahead = p.gait === 'stand' ? (i % 2 ? f : -f) : p.dir;
        look = v(cx + (p.gait === 'stand' ? 0 : p.dir * 0.35), 2.35, 0);
        pos = v(cx + ahead * Math.sin(turn) * reach(h), 2.15 + (i % 3) * 0.45, Math.cos(turn) * reach(h));
      }
    }

    // First look at a new place: down the length of the street, then swing in.
    if (p.newPlace && p.shot !== 'reveal') {
      const w = 1 - ease((local - 0.7) / 1.1);
      // With company it opens wide and square on, so nobody blocks the view.
      const company = Math.abs(px - hx) > 0 && Math.abs(px - hx) < 5;
      pos.lerp(company ? v(hx - s * 1.6, 3, 7.6) : v(hx + p.dir * 5.4, 2.5, 2.9), w);
      look.lerp(company ? v((hx + px) / 2, 3, 0) : v(hx - p.dir * 1.2, 2.9, -0.4), w);
    }
    const [from, to] = this.rooms[i];
    if (!this.world(this.story!.shots.scenes[i].location).outdoor) pos.set(Math.max(from + 0.7, Math.min(to - 0.7, pos.x)), Math.min(6.7, pos.y), Math.min(6.9, pos.z));
    // A slightly tilted frame now and then keeps it lively.
    const roll = p.shot === 'reveal' || p.newPlace ? 0 : [-0.035, 0.03, 0.055, -0.05, 0][i % 5] * (p.shot === 'high' ? 3 : 1);
    return { pos, look, roll };
  }

  /** Points the camera. Returns how fresh a hard cut is (1 to 0). */
  private placeCamera(i: number, t: number, roar: number): number {
    const p = this.plans[i];
    const local = Math.max(0, t - p.start);
    const view = this.view(i, t);
    const { pos, look } = view;
    let { roll } = view;
    let cut = 0;
    if (i > 0) {
      const prev = this.plans[i - 1];
      const old = this.view(i - 1, prev.end);
      const shift = heroX(p, t) - prev.heroTo;
      old.pos.x += shift;
      old.look.x += shift;
      // Same place and a reachable angle: glide there. Otherwise it is a cut.
      if (!p.newPlace && old.pos.distanceTo(pos) < 6.2) {
        const k = ease(local / 0.55);
        pos.lerpVectors(old.pos, pos, k);
        look.lerpVectors(old.look, look, k);
        roll = mix(old.roll, roll, k);
      } else {
        cut = 1 - ease(local / 0.24);
        pos.lerp(look, 0.1 * cut);
      }
    }

    // Handheld, plus footsteps when running and the ground shaking under a roar.
    const run = p.gait === 'run' ? 1 : 0;
    pos.x += Math.sin(t * 1.9) * 0.045 + Math.sin(t * 5.7) * 0.012 + Math.sin(t * 61) * 0.1 * roar;
    pos.y += Math.sin(t * 2.6 + 1) * 0.035 + Math.abs(Math.sin(t * 10.3)) * 0.07 * run + Math.sin(t * 73 + 1) * 0.1 * roar;
    pos.y = Math.max(0.3, pos.y);
    look.y += Math.sin(t * 67) * 0.09 * roar;
    this.camera.position.copy(pos);
    this.camera.lookAt(look);
    this.camera.rotateZ(roll);
    this.camera.updateMatrixWorld();
    return cut;
  }

  /* ---------- numbers, props, sparkles ---------- */

  /** Numbers keep the same size on screen however close the camera is. */
  private labelScale(at: THREE.Vector3) {
    return Math.max(0.4, Math.min(1.7, this.camera.position.distanceTo(at) / 5.6));
  }

  private placeLabels(spots: Map<string, Spot>, t: number) {
    for (const [id, body] of this.bodies) {
      const stat = body.spec.stat;
      const spot = spots.get(id);
      body.label.sprite.visible = !!stat && !!spot;
      if (!stat || !spot) continue;
      // Better no number than half of one at the edge of the frame.
      const edge = v(spot.x, body.height + 0.65, spot.z).project(this.camera);
      if (Math.abs(edge.x) > 0.8 || edge.y > 0.94) { body.label.sprite.visible = false; continue; }
      const value = this.statAt(id, t);
      let bounce = 1;
      let color = value < 0 ? '#ff4545' : stat.color;
      for (const c of this.changes.get(id) ?? []) {
        const age = t - c.at;
        if (age >= 0 && age < 0.9) {
          bounce = 1 + Math.abs(Math.sin(age * 11)) * 0.35 * (1 - age / 0.9);
          if (c.delta < 0) color = '#ff4545';
        }
      }
      body.label.set(formatStat(stat, value), color);
      body.label.resize(bounce * this.labelScale(v(spot.x, body.height, spot.z)));
    }
  }

  private placeEffects(shot: Shot, i: number, t: number, local: number, spots: Map<string, Spot>) {
    const p = this.plans[i];
    const length = p.end - p.start;
    const at = spots.get(p.hero.id)!;
    const f = p.hero.facing;

    this.pops.forEach((x) => (x.sprite.visible = false));
    this.sparkles.forEach((s) => (s.visible = false));
    this.glow.visible = false;
    let pop = 0;
    for (const [id, spot] of spots) {
      const body = this.bodies.get(id)!;
      const stat = body.spec.stat;
      if (!stat) continue;
      const top = body.height;
      const size = this.labelScale(v(spot.x, top, spot.z));
      for (const c of this.changes.get(id) ?? []) {
        const age = t - c.at;
        if (age < 0 || age > 1.7) continue;
        const sprite = this.pops[pop++ % this.pops.length];
        sprite.set(formatDelta(stat, c.delta), c.delta > 0 ? '#5dff4f' : '#ff3b3b');
        sprite.sprite.visible = age < 1.4;
        sprite.sprite.position.set(spot.x, top + 0.55 + (0.6 + age * 0.45) * size, spot.z + 0.3);
        sprite.resize(Math.max(0.01, easeOutBack(age / 0.3)) * size);
        sprite.sprite.material.opacity = 1 - clamp01((age - 1) / 0.4);
        if (c.delta > 0) {
          this.glow.visible = true;
          this.glow.position.set(spot.x, top * 0.7, spot.z - 0.8);
          this.glow.scale.setScalar(4.6 + Math.sin(t * 12) * 0.25);
          this.glow.material.opacity = 1 - clamp01(age / 1.7);
          this.sparkles.forEach((s, k) => {
            const a = (k / this.sparkles.length) * Math.PI * 2 + age * 2;
            const r = 0.8 + age * 0.9 + rand(k) * 0.4;
            s.visible = age < 1.3;
            s.position.set(spot.x + Math.cos(a) * r, top * 0.72 + Math.sin(a) * r, spot.z + 0.8);
            s.scale.setScalar((0.2 + rand(k + 5) * 0.22) * (1 - age / 1.5) * (0.75 + 0.25 * Math.sin(t * 25 + k)));
          });
        }
      }
    }

    // Floating hearts for love.
    const lover = [p.hero, ...p.others].find((m) => m.emotion === 'love');
    this.hearts.forEach((h, k) => {
      h.visible = !!lover;
      if (!lover) return;
      const spot = spots.get(lover.id)!;
      const u = (local * 0.6 + k / 6) % 1;
      h.position.set(spot.x + Math.sin(k * 9 + local * 2) * 0.95, 2.2 + u * 2.2, spot.z + 0.9);
      h.scale.setScalar(0.42 * Math.sin(u * Math.PI));
    });

    // Sunglasses drop onto a face at a cool moment.
    this.shades.removeFromParent();
    const cool = p.shot === 'low' ? [p.hero, ...p.others].find((m) => m.id === p.focus && m.emotion === 'cool') : undefined;
    const rig = cool && this.bodies.get(cool.id);
    if (rig instanceof Rig && rig.spec.accessory !== 'sunglasses' && rig.spec.accessory !== 'glasses') {
      const k = ease((local - 0.25) / 0.55);
      this.shades.scale.setScalar(0.83);
      this.shades.position.set(0, 0.02 + (1 - k) * 2, 0.55);
      this.shades.rotation.z = (1 - k) * 0.5;
      this.shades.visible = local > 0.2;
      rig.skull.add(this.shades);
    }

    // Props sit in front of the hero, on the side they are facing.
    for (const x of this.props) x?.object.removeFromParent();
    this.bin.visible = false;
    const prop = this.props[i];
    const throws = p.hero.action === 'throw';
    if (throws) {
      this.bin.visible = true;
      this.bin.position.set(at.x + f * 1.75, 0, at.z + 0.5);
    }
    const holder = this.bodies.get(p.hero.id)!;
    if (!prop || p.gait === 'run' || p.shot === 'reveal') return;
    if (prop.mode === 'hand' && holder instanceof Rig) {
      holder.hands[f > 0 ? 0 : 1].add(prop.object);
      return;
    }
    this.scene.add(prop.object);
    const obj = prop.object;
    const appear = Math.max(0.01, easeOutBack(local / 0.3));
    const close = p.shot === 'closeup';
    obj.scale.setScalar(appear * (close ? 0.72 : 1.1));
    obj.rotation.set(0, f * 0.18, Math.sin(t * 2.2) * 0.05);
    if (throws) {
      const k = clamp01((local / length - 0.36) / 0.3);
      obj.position.set(at.x + f * (0.5 + k * 1.25), 2.4 + Math.sin(k * Math.PI) * 1.9 - k * 1.5, at.z + 0.6);
      obj.rotation.z = -f * k * 9;
      obj.scale.setScalar(appear * (1 - clamp01((k - 0.85) / 0.15)) * (1 - k * 0.35) + 0.001);
    } else obj.position.set(at.x + f * (close ? 0.72 : 1.0), (close ? 1.75 : 1.85) + Math.sin(t * 2.3) * 0.05, at.z + 0.85);
  }

  /* ---------- drawing ---------- */

  private draw() {
    this.gl.shadowMap.needsUpdate = true;
    this.gl.clear();
    this.gl.render(this.scene, this.camera);
  }

  private compose(t: number, cut: number) {
    const g = this.out;
    const src = this.gl.domElement;
    g.globalAlpha = 1;
    g.drawImage(src, 0, 0, 1080, 1920);
    // Soft bloom from a tiny copy of the frame.
    const b = this.bloom.getContext('2d')!;
    b.drawImage(src, 0, 0, 135, 240);
    g.globalCompositeOperation = 'soft-light';
    g.globalAlpha = 0.26;
    g.drawImage(this.bloom, 0, 0, 1080, 1920);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.fillStyle = this.vignette;
    g.fillRect(0, 0, 1080, 1920);
    // Flash on a gain, and a blink of white on a hard cut.
    let flash = cut * 0.22;
    for (const changes of this.changes.values()) {
      for (const c of changes) {
        const age = t - c.at;
        if (c.delta > 0 && age >= 0 && age < 0.28) flash = Math.max(flash, (1 - age / 0.28) * 0.3);
      }
    }
    if (flash > 0.01) {
      g.fillStyle = `rgba(255,255,240,${flash})`;
      g.fillRect(0, 0, 1080, 1920);
    }
    drawCaption(g, this.story!.words, t, this.captionStyle);
  }

  dispose() {
    this.gl.dispose();
    this.gl.forceContextLoss();
  }
}
