import * as THREE from 'three';
import { type Action, type Emotion, type Location, type Scene as Shot, type ShotList, type Stat, type Word } from '../../shared/types';
import { wordAt, type TimedScene } from '../../shared/timeline';
import { formatDelta, formatStat } from '../../shared/stat';
import { STRIDE } from './actions';
import { covered, heroX, markX, planStory, type Mark, type ScenePlan } from './blocking';
import { Rig, TextSprite, sunglasses, type Body, type BodyState } from './characters';
import { CITY_SHOTS, actionTime, checkCuts, describeCut, editStory, statChanges, type Cut, type CutReport, type Mood } from './cinema';
import { Creature } from './creatures';
import { lookOf } from './crowd';
import { FOV, frame, mix, type Subject, type View } from './lens';
import { Traffic, type Blocked } from './traffic';
import { canvasTexture, clamp01, ease, easeOutBack, mat, mesh, plane, rand, rbox, wind } from './kit';
import { drawCaption, type CaptionStyle } from './overlay';
import { glowTexture, makeProp, sparkleTexture, wasteBin, type SceneProp } from './props';
import { buildWorld, follow, skyDome, type World } from './worlds';

export interface Story { shots: ShotList; times: TimedScene[]; words: Word[]; duration: number }

interface Change { at: number; delta: number }
/** Where someone is this frame. */
interface Spot { x: number; y: number; z: number; mark: Mark }

/** What the crowd does when the camera turns to them. */
const MOODS: Record<Mood, Array<[Action, Emotion]>> = {
  laugh: [['laugh', 'happy'], ['point', 'happy'], ['laugh', 'happy'], ['facepalm', 'embarrassed'], ['laugh', 'happy'], ['point', 'happy']],
  gasp: [['idle', 'shocked'], ['point', 'shocked'], ['idle', 'shocked'], ['jump', 'shocked'], ['idle', 'shocked'], ['point', 'shocked']],
  cheer: [['celebrate', 'happy'], ['jump', 'happy'], ['point', 'love'], ['celebrate', 'cool'], ['dance', 'happy'], ['celebrate', 'happy']],
  mixed: [['armsCrossed', 'cool'], ['point', 'happy'], ['mew', 'cool'], ['shrug', 'shocked'], ['laugh', 'happy'], ['idle', 'angry']],
};
/** The hero's face is the subject of these shots, so they look round to the lens. */
const FACE = new Set(['closeup', 'pushIn', 'lowAngle', 'statInsert', 'highAngle']);
const FROM_ABOVE = new Set(['aerial', 'craneReveal', 'highAngle', 'cityWide']);
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export class Stage {
  readonly gl: THREE.WebGLRenderer;
  private out: CanvasRenderingContext2D;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 9 / 16, 0.15, 220);
  private sun = new THREE.DirectionalLight('#fff4de', 2.75);
  private worlds = new Map<Location, World>();
  /** Six townsfolk who can act: they gasp, laugh, point and cheer. */
  private squad: Rig[] = [];
  private traffic = new Traffic();
  private cuts: Cut[] = [];
  /** Who has to step aside for each shot, worked out when it comes on. */
  private hidden = new Map<object | string, boolean>();
  private hiddenFor = -1;
  /** The hero's own hands, for looking through their eyes. */
  private hands = new THREE.Group();
  private smear = 0;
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

    for (let i = 0; i < 6; i++) {
      const rig = new Rig(lookOf(i * 7 + 11));
      rig.label.sprite.material.depthTest = true;
      rig.label.sprite.renderOrder = 1;
      this.squad.push(rig);
      this.scene.add(rig.root);
    }
    this.scene.add(this.traffic.group, this.hands);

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
    this.cuts = editStory(story.shots, story.times, this.plans, story.words);
    this.hiddenFor = -1;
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
    for (const { id, at, delta } of statChanges(story.shots, story.times, story.words)) this.changes.get(id)?.push({ at, delta });
    const { skin, shirtColor } = story.shots.characters[0];
    this.hands.clear();
    for (const s of [-1, 1]) {
      const arm = new THREE.Group().add(mesh(rbox(0.36, 0.36, 1.1, 0.1), mat(skin, { rough: 0.6 }), 0, 0, -0.5, false), mesh(rbox(0.4, 0.4, 0.6, 0.08), mat(shirtColor, { rough: 0.55 }), 0, 0, 0.15, false));
      arm.position.set(s * 0.52, -0.82, -1.05);
      arm.rotation.set(0.42, s * 0.3, 0);
      this.hands.add(arm);
    }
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
    this.squad.forEach((rig, i) => people.push({ label: rig.label, n: i + 900 }));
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

  cutIndex(t: number): number {
    let i = 0;
    while (i + 1 < this.cuts.length && t >= this.cuts[i + 1].start) i++;
    return i;
  }

  /** Where the camera is at time t, without drawing, for tests. */
  lens(t: number) {
    if (this.story) this.arrange(this.story, t);
    return this.camera.position.toArray();
  }

  get edit(): readonly Cut[] { return this.cuts; }

  /** The shot list as text, checked against the editing rules by looking through the camera. */
  report(): CutReport & { lines: string[]; /** Townsfolk inside the picture, three times in every wide shot. */ crowds: { shot: string; moving: number; all: number }[] } {
    const crowds: { shot: string; moving: number; all: number }[] = [];
    const away = this.cuts.map((c) => {
      this.arrange(this.story!, (c.start + c.end) / 2);
      if (this.world(c.place).outdoor && (c.type === 'cityWide' || c.type === 'aerial')) for (const u of [0.1, 0.5, 0.9]) {
        this.arrange(this.story!, c.start + (c.end - c.start) * u);
        const standing = [...this.world(c.place).people, ...this.squad].map((x) => x.root).filter((r) => r.visible);
        crowds.push({ shot: `${c.type} in ${c.place} at ${u}`, ...this.traffic.inFrame(this.camera, standing) });
      }
      this.arrange(this.story!, (c.start + c.end) / 2);
      const hero = this.bodies.get(this.story!.shots.characters[0].id)!;
      if (!hero.root.visible) return true;
      this.camera.updateMatrixWorld();
      const { x, z } = hero.root.position;
      const feet = v(x, 0, z).project(this.camera), top = v(x, hero.height, z).project(this.camera), mid = v(x, 2.9, z).project(this.camera);
      return Math.abs(mid.x) > 1.05 || Math.abs(mid.y) > 1.05 || mid.z > 1 || Math.abs(top.y - feet.y) / 2 < 0.25;
    });
    return { ...checkCuts(this.cuts, away), lines: this.cuts.map((c, i) => `${describeCut(c)}${away[i] && CITY_SHOTS.has(c.type) ? '  [city or others]' : ''}`), crowds };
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
    this.arrange(this.story, t);
    this.draw();
    this.compose(t);
  }

  /** Puts everyone, everything and the camera in place for time t. */
  private arrange(story: Story, t: number) {
    const n = this.cutIndex(t);
    const cut = this.cuts[n];
    const i = cut.scene;
    const shot = story.shots.scenes[i];
    const p = this.plans[i];
    // Slow motion slows the people, not the voice or the camera.
    const m = Math.max(p.start, actionTime(cut, t));
    wind.value = m;

    const world = this.world(cut.place);
    for (const w of this.worlds.values()) w.group.visible = w === world;
    this.sky.visible = world.outdoor;
    if (world.roofs) for (const piece of world.roofs.pieces) piece.visible = FROM_ABOVE.has(cut.type);

    const spots = this.placeActors(shot, cut, m - p.start, m, t);
    const roar = Math.max(0, ...p.others.map((x) => { const b = this.bodies.get(x.id); return b instanceof Creature ? b.roar : 0; }));
    if (this.hiddenFor !== n) this.clearView(n, world);
    this.placeCamera(n, t, m, roar);
    const hx = heroX(p, m);
    follow(world, mix(hx, this.camera.position.x, 0.5));
    this.sky.position.set(this.camera.position.x, 0, 0);
    this.sky.rotation.y = t * 0.012;
    this.placeSquad(cut, p, world, m);
    this.placeCrowd(world, cut, p, m);
    // From outside the school, or when looking through their own eyes, the hero is not in the picture.
    const absent = cut.place !== shot.location;
    if (absent) for (const b of this.bodies.values()) b.root.visible = false;
    if (cut.type === 'pov') this.bodies.get(p.hero.id)!.root.visible = false;
    this.placeShadows();
    this.placeEffects(shot, cut, t, m - p.start, spots, absent);
    this.placeLabels(absent ? new Map() : spots, cut, t);

    const far = cut.type === 'aerial' || cut.type === 'cityWide' ? 1.9 : 1;
    const lamp = this.sun.shadow.camera;
    if (lamp.right !== 15 * far) { Object.assign(lamp, { left: -15 * far, right: 15 * far, top: 15 * far, bottom: -13 * far }); lamp.updateProjectionMatrix(); }
    this.sun.position.set(hx + 6, 15 * far, 11 * far);
    this.sun.target.position.set(hx, 0, -1);
  }

  /* ---------- people and creatures ---------- */

  private stateOf(i: number, mark: Mark, t: number, seed: number, cut: Cut, voice = t): BodyState {
    const p = this.plans[i];
    const local = Math.max(0, t - p.start);
    const length = p.end - p.start;
    const hero = mark.id === p.hero.id;
    const facing = cut.type === 'overShoulder' || cut.type === 'craneReveal' || cut.type === 'pov' || cut.type === 'twoShot';
    // Along the street by default; only a little opened up so the face still reads.
    // Seen past a shoulder, the far person is turned a little to the lens.
    const angle = facing ? (cut.type === 'pov' ? 1.45 : cut.type === 'twoShot' ? 1.1 : mark.id === cut.focus ? 0.95 : 1.38) : mark.gait === 'run' ? 1.12 : mark.gait === 'walk' ? 1.2 : p.others.length ? 1.02 : 0.85;
    const yaw = mark.facing * angle;

    // The head comes round to the lens for a reaction, then goes back.
    const reacts = (FACE.has(cut.type) || cut.type === 'reaction') && mark.id === cut.focus;
    const turn = reacts ? ease((t - cut.start + 0.05) / 0.25) : 0;
    const face = this.bodies.get(mark.id)!;
    const other = this.bodies.get(hero ? p.others[0]?.id : p.hero.id);
    const up = other && mark.gait === 'stand' ? Math.max(-0.42, Math.min(0.4, (face.height - other.height) * 0.12)) : 0;
    const speaking = p.speaker === mark.id;
    return {
      action: mark.action, emotion: mark.emotion, gait: mark.gait, local, length, t, seed, yaw,
      phase: mark.gait === 'stand' ? 0 : (p.dir * markX(p, mark, t) * Math.PI * 2) / STRIDE[mark.gait],
      lookY: -yaw * 0.8 * turn, lookX: up * (1 - turn) + (cut.type === 'lowAngle' && reacts ? 0.22 : 0),
      talk: speaking ? this.voice(voice) : 0, speaking,
      // Whoever the shot cuts to for a reaction gives one, line or no line.
      // A pointing arm would cover the face.
      ...(['closeup', 'pushIn', 'lowAngle', 'orbit', 'statInsert'].includes(cut.type) && mark.id === cut.focus && (mark.action === 'point' || mark.action === 'handPaper') ? { action: 'idle' as const } : {}),
      ...(reacts && cut.type === 'reaction' && !hero && face instanceof Rig ? { action: MOODS[cut.mood][0][0], emotion: MOODS[cut.mood][0][1], gait: 'stand' as const } : {}),
    };
  }

  private placeActors(shot: Shot, cut: Cut, local: number, t: number, voice: number): Map<string, Spot> {
    const i = cut.scene;
    for (const body of this.bodies.values()) body.root.visible = false;
    const p = this.plans[i];
    const prev = p.newPlace ? undefined : this.plans[i - 1];
    const spots = new Map<string, Spot>();
    const marks = [p.hero, ...p.others];
    const settle = ease(local / 0.5);

    marks.forEach((mark, n) => {
      const body = this.bodies.get(mark.id)!;
      const seed = this.story!.shots.characters.findIndex((c) => c.id === mark.id) * 1.7;
      const state = this.stateOf(i, mark, t, seed, cut, voice);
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
        const old = this.stateOf(i - 1, before, prev.end, seed, cut);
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
      const old = this.stateOf(i - 1, m, prev!.end, 1, cut);
      if (body instanceof Rig) body.from = null;
      body.update({ ...old, action: 'walk', gait: 'walk', yaw: away * 1.25, lookX: 0, lookY: 0, talk: 0, speaking: false, t, phase: local * 7 });
      body.root.position.set(from + away * covered(2.4, local), 0, mix(m.z, -1.3, settle));
      body.root.visible = true;
    }

    const worn = this.bodies.get(p.hero.id)?.root.getObjectByName('worn-shades');
    if (worn) worn.visible = shot.actors[0]?.emotion !== 'love';
    return spots;
  }

  private recentLoss(id: string, t: number) {
    return this.changes.get(id)?.some((c) => c.delta < 0 && t >= c.at && t - c.at < 1.6);
  }

  /** Soft contact shadows under everyone who matters. */
  private placeShadows() {
    const visible = [...this.bodies.values(), ...this.squad].filter((b) => b.root.visible);
    this.blobs.forEach((blob, n) => {
      const body = visible[n];
      blob.visible = !!body;
      if (!body) return;
      blob.position.set(body.root.position.x, 0.025 + n * 0.002, body.root.position.z);
      blob.scale.set(body.radius * 2.9, body.radius * 2.1, 1);
    });
  }

  /** Where the crowd gathers for a shot. */
  private crowdSpot(cut: Cut, p: ScenePlan) {
    const outdoor = this.world(cut.place).outdoor;
    const hx = heroX(p, cut.start);
    const s = p.others[0] ? Math.sign(markX(p, p.others[0], cut.start) - hx) || p.dir : p.dir;
    return { x: hx - s * (outdoor ? 7 : 4.6), z: outdoor ? -1.9 : -1.6 };
  }

  /** The townsfolk come in where the shot needs faces: a reaction, a pan along the crowd, a ring of onlookers. */
  private placeSquad(cut: Cut, p: ScenePlan, world: World, t: number) {
    const at = this.crowdSpot(cut, p);
    const hx = heroX(p, t), hx0 = heroX(p, cut.start), hx1 = heroX(p, cut.end);
    this.squad.forEach((rig, k) => {
      let x = 0, z = 0, yaw = 0;
      let [action, emotion] = MOODS[cut.mood][(k + cut.variant) % 6];
      let on = true;
      if (cut.type === 'reaction' && cut.focus === 'crowd') {
        const back = k > 2 ? 1 : 0;
        x = at.x + ((k % 3) - 1) * 1.75 + back * 0.85;
        z = at.z - back * 1.55 + (k % 3 === 1 ? 0.25 : 0);
        yaw = (1 - (k % 3)) * 0.2;
      } else if (cut.type === 'crowdPan') {
        x = hx1 + p.dir * ((world.outdoor ? 3.4 : 2.6) + k * (world.outdoor ? 1.55 : 1.05));
        z = (world.outdoor ? -2.05 : -1.7) - (k % 2) * 0.5;
        yaw = (rand(k + cut.variant) - 0.5) * 0.7;
        [action, emotion] = MOODS.mixed[(k + cut.variant) % 6];
      } else if (cut.type === 'frontTracking' && world.outdoor && !p.beast) {
        // Making room on both sides, all eyes on the hero.
        x = hx0 + p.dir * (-4 + k * 1.05);
        z = k % 2 ? 1.9 : -1.9;
        yaw = Math.atan2(hx - x, -z);
      } else if (cut.type === 'highAngle' && !p.others.length) {
        const a = -2.2 + (k / 5) * 4.4 + Math.PI;
        x = hx + Math.sin(a) * 2.7;
        z = Math.cos(a) * 2.5;
        yaw = a + Math.PI;
      } else on = false;
      rig.root.visible = on && Math.abs(hx1 - hx0) < 14;
      if (!rig.root.visible) return;
      rig.root.position.set(x, 0, z);
      rig.gaze = cut.type === 'crowdPan' || cut.type === 'reaction' ? 0 : Math.sign(hx - x);
      rig.nervous = emotion === 'shocked';
      rig.update({ action, emotion, gait: 'stand', local: t - cut.start + 0.4 + rand(k) * 0.4, length: 3, t, seed: k * 1.9, phase: 0, yaw, lookX: 0, lookY: 0, talk: emotion === 'shocked' ? 0.8 : cut.mood === 'laugh' || cut.mood === 'cheer' ? 0.55 + Math.sin(t * 17 + k) * 0.35 : 0, speaking: false });
    });
  }

  /** The crowd breathes and looks about, and never stands in front of the lens. */
  private placeCrowd(world: World, cut: Cut, p: ScenePlan, t: number) {
    const i = cut.scene;
    if (world.ends) world.ends.forEach((e, k) => (e.position.x = this.rooms[i][k]));
    const beast = p.others.find((m) => m.id === p.beast);
    const bx = beast ? markX(p, beast, t) : 0;
    const wide = cut.type === 'aerial' || cut.type === 'cityWide';
    const from = new THREE.Vector3();
    const squad = this.squad.filter((r) => r.root.visible).map((r) => r.root.position);
    for (const { root, yaw, seed } of world.people) {
      root.rotation.y = yaw + Math.sin(t * 0.7 + seed) * 0.13;
      root.scale.y = 1 + Math.sin(t * 2.4 + seed * 2) * 0.007;
      root.updateWorldMatrix(true, false);
      const { x, z } = root.getWorldPosition(from);
      root.visible = !(beast && Math.abs(x - bx) < 4.5) && (!world.ends || (x > this.rooms[i][0] + 1 && x < this.rooms[i][1] - 1))
        && !this.inTheWay(x, z, wide) && !squad.some((q) => Math.abs(q.x - x) < 1.4 && Math.abs(q.z - z) < 1.2);
    }
    this.traffic.group.visible = world.outdoor;
    if (!world.outdoor) return;
    const near = (x: number, z: number) => (beast && Math.abs(x - bx) < 3.6 && Math.abs(z) < 4) || squad.some((q) => Math.abs(q.x - x) < 1.3 && Math.abs(q.z - z) < 1);
    const blocked: Blocked = (x, z) => this.inTheWay(x, z, wide) || near(x, z);
    this.traffic.update(cut.place, heroX(p, t), t, wide, blocked);
  }

  /** The lines of sight of this shot, from start to end. */
  private sight: Array<{ cx: number; cz: number; lx: number; lz: number }> = [];
  private clearView(n: number, _world: World) {
    const cut = this.cuts[n];
    this.hiddenFor = n;
    this.sight = [0, 0.25, 0.5, 0.75, 1].map((k) => {
      const t = mix(cut.start, cut.end - 0.001, k);
      const { pos, look } = this.view(cut, t, actionTime(cut, t));
      return { cx: pos.x, cz: pos.z, lx: look.x, lz: look.z };
    });
  }
  private inTheWay(x: number, z: number, wide: boolean): boolean {
    return this.sight.some(({ cx, cz, lx, lz }) => {
      const dx = lx - cx, dz = lz - cz, d = Math.hypot(dx, dz);
      const along = ((x - cx) * dx + (z - cz) * dz) / d;
      const off = Math.abs((x - cx) * dz - (z - cz) * dx) / d;
      if (wide) return Math.hypot(x - cx, z - cz) < 2.6;
      return along > -1 && along < d - 0.3 && off < 1 + along * 0.32;
    });
  }

  /* ---------- camera ---------- */

  /** The camera for one shot at time t, with the action at time m. */
  private view(cut: Cut, t: number, m: number): View {
    const p = this.plans[cut.scene];
    const subject = (mark: Mark): Subject => {
      const body = this.bodies.get(mark.id)!;
      // A number shot follows the number, also when its owner has fallen over.
      const height = cut.type === 'statInsert' && body instanceof Rig ? Math.min(body.height, body.label.sprite.position.y - 0.7) : body.height;
      return { x: markX(p, mark, m), z: mark.z, facing: mark.facing, height, radius: body.radius, counts: !!body.spec.stat, creature: body.spec.creatureType !== 'human', down: mark.action === 'fall' && mark.gait === 'stand' && cut.start - p.start > 0.9 };
    };
    const hero = subject(p.hero);
    const partner = p.others[0] ? subject(p.others[0]) : null;
    const seen = p.others.findIndex((x) => x.id === cut.focus);
    const outdoor = this.world(cut.place).outdoor;
    const view = frame(cut, {
      hero, partner, focus: seen === 0 ? partner! : seen > 0 ? subject(p.others[seen]) : hero,
      dir: p.dir, gait: p.gait, outdoor, crowd: this.crowdSpot(cut, p),
    }, t - cut.start);
    const [from, to] = this.rooms[cut.scene];
    if (!outdoor) view.pos.set(Math.max(from + 0.7, Math.min(to - 0.7, view.pos.x)), Math.min(6.7, view.pos.y), Math.min(6.9, view.pos.z));
    return view;
  }

  /** Points the camera. */
  private placeCamera(n: number, t: number, m: number, roar: number) {
    const cut = this.cuts[n];
    const p = this.plans[cut.scene];
    const { pos, look, roll, fov } = this.view(cut, t, m);
    // A whip pan: the old shot is thrown aside and the new one lands.
    const next = this.cuts[n + 1];
    const into = cut.transition === 'whip' ? 1 - ease((t - cut.start) / 0.22) : 0;
    const out = next?.transition === 'whip' ? ease((t - (next.start - 0.13)) / 0.13) : 0;
    this.smear = Math.max(into * 0.999, out);
    const swing = out * 0.9 - into * 1.0;
    if (swing) look.sub(pos).applyAxisAngle(v(0, 1, 0), -swing).add(pos);

    // Handheld, plus footsteps when running and the ground shaking under a roar.
    const calm = cut.type === 'aerial' || cut.type === 'statInsert' ? 0.2 : 1;
    const run = p.gait === 'run' && calm === 1 ? 1 : 0;
    pos.x += (Math.sin(t * 1.9) * 0.04 + Math.sin(t * 5.7) * 0.01) * calm + Math.sin(t * 61) * 0.1 * roar;
    pos.y += Math.sin(t * 2.6 + 1) * 0.03 * calm + Math.abs(Math.sin(t * 10.3)) * 0.07 * run + Math.sin(t * 73 + 1) * 0.1 * roar;
    pos.y = Math.max(0.3, pos.y);
    look.y += Math.sin(t * 67) * 0.09 * roar;
    if (this.camera.fov !== fov) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    this.camera.position.copy(pos);
    this.camera.lookAt(look);
    this.camera.rotateZ(roll);
    this.camera.updateMatrixWorld();
    this.hands.visible = cut.type === 'pov';
    this.hands.position.copy(this.camera.position);
    this.hands.quaternion.copy(this.camera.quaternion);
    this.hands.position.y += Math.sin(t * 5) * 0.02;
  }

  /* ---------- numbers, props, sparkles ---------- */

  /** Numbers keep the same size on screen however close the camera is. */
  private labelScale(at: THREE.Vector3) {
    return Math.max(0.4, Math.min(1.7, this.camera.position.distanceTo(at) / 5.6));
  }

  private placeLabels(spots: Map<string, Spot>, cut: Cut, t: number) {
    for (const [id, body] of this.bodies) {
      const stat = body.spec.stat;
      const spot = spots.get(id);
      body.label.sprite.visible = !!stat && !!spot && body.root.visible;
      if (!stat || !spot || !body.root.visible) continue;
      // Better no number than half of one at the edge of the frame.
      const edge = v(spot.x, body.height + 0.65, spot.z).project(this.camera);
      if (cut.type !== 'statInsert' && (Math.abs(edge.x) > 0.8 || edge.y > 0.94)) { body.label.sprite.visible = false; continue; }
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
      const text = formatStat(stat, value);
      body.label.set(text, color);
      // In its own shot the number fills the frame.
      const insert = cut.type === 'statInsert' && id === cut.focus;
      const lift = insert ? 0.25 : cut.type === 'lowAngle' ? 0.45 : 0;
      body.label.sprite.position.y = (body instanceof Rig ? body.label.sprite.position.y : body.height + 0.6) + lift;
      body.label.resize(insert ? (0.55 + (bounce - 1) * 0.25) * Math.max(1, Math.min(2.1, 9 / text.length)) : bounce * this.labelScale(v(spot.x, body.height, spot.z)));
    }
  }

  private placeEffects(shot: Shot, cut: Cut, t: number, local: number, spots: Map<string, Spot>, absent: boolean) {
    const i = cut.scene;
    const p = this.plans[i];
    const length = p.end - p.start;
    const at = spots.get(p.hero.id)!;
    const f = p.hero.facing;

    this.pops.forEach((x) => (x.sprite.visible = false));
    this.sparkles.forEach((s) => (s.visible = false));
    this.glow.visible = false;
    for (const x of this.props) x?.object.removeFromParent();
    this.bin.visible = false;
    if (absent) { this.hearts.forEach((h) => (h.visible = false)); this.shades.removeFromParent(); return; }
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
        sprite.sprite.visible = age < 1.4 && cut.type !== 'statInsert';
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
    const cool = cut.type === 'lowAngle' || cut.type === 'orbit' ? [p.hero, ...p.others].find((m) => m.id === cut.focus && m.emotion === 'cool') : undefined;
    const rig = cool && this.bodies.get(cool.id);
    if (rig instanceof Rig && rig.spec.accessory !== 'sunglasses' && rig.spec.accessory !== 'glasses') {
      const since = t - cut.start;
      const k = ease((since - 0.15) / 0.45);
      this.shades.scale.setScalar(0.83);
      this.shades.position.set(0, 0.02 + (1 - k) * 2, 0.55);
      this.shades.rotation.z = (1 - k) * 0.5;
      this.shades.visible = since > 0.12;
      rig.skull.add(this.shades);
    }

    // Props sit in front of the hero, on the side they are facing.
    const prop = this.props[i];
    const throws = p.hero.action === 'throw';
    if (throws) {
      this.bin.visible = true;
      this.bin.position.set(at.x + f * 1.75, 0, at.z + 0.5);
    }
    const holder = this.bodies.get(p.hero.id)!;
    if (!prop || p.gait === 'run' || cut.type === 'craneReveal' || cut.type === 'pov' || cut.type === 'statInsert') return;
    if (prop.mode === 'hand' && holder instanceof Rig) {
      holder.hands[f > 0 ? 0 : 1].add(prop.object);
      return;
    }
    this.scene.add(prop.object);
    const obj = prop.object;
    const appear = Math.max(0.01, easeOutBack(local / 0.3));
    const close = cut.type === 'closeup' || cut.type === 'pushIn';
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

  private compose(t: number) {
    const g = this.out;
    const src = this.gl.domElement;
    g.globalAlpha = 1;
    g.drawImage(src, 0, 0, 1080, 1920);
    if (this.smear > 0.03) {
      // Motion blur for a whip pan: the frame dragged sideways over itself.
      for (let k = 1; k <= 7; k++) {
        g.globalAlpha = 1 / (k + 1);
        g.drawImage(src, (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 78 * this.smear, 0, 1080, 1920);
      }
      g.globalAlpha = 1;
    }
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
    // Flash on a gain.
    let flash = 0;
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
