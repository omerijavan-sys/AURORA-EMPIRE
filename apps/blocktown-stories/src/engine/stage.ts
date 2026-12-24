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
import { canvasTexture, clamp01, ease, easeOutBack, makeCanvas, mat, mesh, plane, rand, rbox, wind } from './kit';
import { FRAME, drawCaption, type CaptionStyle } from './overlay';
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

/** One person's way through the start of a scene: to their mark from x = from (null: already there), or off to one side. */
type Route = { mark: Mark; before?: Mark; depth: number } & ({ from: number | null; leaving: 0 } | { from: number; leaving: 1 | -1; pace: number });
/** gap: how far there was to walk, with sign; settle: the share done. */
type Place = { mark: Mark; x: number; z: number; leaving: 1 | -1 | 0; gap: number; settle: number; before?: Mark; pace?: number; /** Ground covered so far, while on the way. */ walked?: number };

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
  /** How everybody gets to their mark, for each scene. */
  private routes: Route[][] = [];
  /** For each shot, how far every onlooker steps aside; null: not in this shot. */
  private squadFree = new Map<Cut, Array<number | null>>();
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
  private bloom = makeCanvas(135, 240);
  /** Where captions sit in this shot, as a share of the height: clear of faces. */
  private captionY = 0.67;
  /** Where the characters are during this shot, so passers-by keep clear of them. */
  private avoid: Array<{ x: number; z: number; r: number }> = [];
  captionStyle: CaptionStyle = 'yellow';

  /** target: the 9:16 canvas to draw on. It may be on the page or in a worker. */
  constructor(readonly target: HTMLCanvasElement | OffscreenCanvas, width = FRAME.width) {
    this.out = target.getContext('2d', { alpha: false }) as CanvasRenderingContext2D;
    this.gl = new THREE.WebGLRenderer({ canvas: makeCanvas(2, 2), antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    this.gl.setPixelRatio(1);
    this.resize(width);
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
  }

  /** Sets the size of the picture. Everything is drawn at exactly this size, so nothing is blurred by scaling. */
  resize(width: number) {
    const w = Math.max(180, Math.min(FRAME.width, Math.round(width / 18) * 18)), h = (w / 9) * 16;
    // Each canvas on its own: the target may arrive in the right size while the 3D one is still new.
    if (this.target.width !== w || this.target.height !== h) Object.assign(this.target, { width: w, height: h });
    if (this.gl.domElement.width !== w || this.gl.domElement.height !== h) this.gl.setSize(w, h, false);
  }

  /** The system took the graphics memory away, for example while the app was in the background. */
  get lost(): boolean { return this.gl.getContext().isContextLost(); }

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
    this.routes = [];
    this.squadFree.clear();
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

  /** Everyone and everything that can go wrong at time t, for tests. */
  audit(t: number) {
    this.arrange(this.story!, t);
    this.camera.updateMatrixWorld();
    const cut = this.cuts[this.cutIndex(t)], p = this.plans[cut.scene], world = this.world(cut.place);
    const sees = (at: THREE.Vector3) => { const c = at.clone().project(this.camera); return Math.abs(c.x) < 1 && Math.abs(c.y) < 1.1 && c.z < 1; };
    const people: Array<{ who: string; x: number; z: number; yaw: number; seen: boolean; small: number; look: string }> = [];
    const add = (who: string, root: THREE.Object3D, yaw: number, small = 1, look = '') => {
      if (!root.visible) return;
      root.updateWorldMatrix(true, false);
      const at = root.getWorldPosition(v(0, 0, 0));
      people.push({ who, x: at.x, z: at.z, yaw, small, look, seen: sees(at.clone().setY(1.6)) });
    };
    for (const [id, b] of this.bodies) add(`cast ${id}`, b.root, b instanceof Rig ? b.body.rotation.y : 0, b.height > 5 ? 2.2 : b.radius);
    this.squad.forEach((r, i) => add(`squad ${i}`, r.root, r.body.rotation.y));
    if (world.outdoor) this.traffic.people().forEach(({ root, look, id }) => add(`walker ${id}`, root, root.rotation.y, 1, look));
    world.people.forEach((x, i) => add(`standing ${i}`, x.root, x.root.rotation.y, 1));
    const labels = [...this.bodies].filter(([, b]) => b.label.sprite.visible && b.root.visible).map(([id, b]) => ({ id, ...this.onScreen(b.label) }));
    const faces = [...[...this.bodies].filter(([, b]) => b instanceof Rig && b.root.visible).map(([id, b]) => ({ id, rig: b as Rig })), ...this.squad.filter((r) => r.root.visible && cut.type === 'reaction').map((rig, i) => ({ id: `squad ${i}`, rig }))]
      .filter(({ id }) => !(cut.type === 'pov' && id === p.hero.id)).map(({ id, rig }) => {
        const c = rig.skull.getWorldPosition(v(0, 0, 0));
        const top = c.clone().setY(c.y + 0.6).project(this.camera), at = c.project(this.camera);
        return { id, x: at.x, y: (1 - at.y) / 2, h: Math.abs(top.y - at.y) / 2, z: at.z };
      }).filter((f) => f.z < 1 && Math.abs(f.x) < 0.85 && f.y > 0 && f.y < 1);
    const crowded = cut.type === 'pov' || faces.length > 0 || people.some((q) => [0.8, 1.6, 2.6, 4.5].some((y) => { const c = v(q.x, y, q.z).project(this.camera); return Math.abs(c.x) < 0.8 && Math.abs(c.y) < 0.95 && c.z < 1; }));
    return { crowded, scene: cut.scene, cut: this.cutIndex(t), type: cut.type, place: cut.place, focus: cut.focus, people, labels, faces, captionY: this.captionY, word: wordAt(this.story!.words, t), hero: p.hero, others: p.others, heroX: heroX(p, t), gait: p.gait, talk: this.story!.shots.scenes[cut.scene].text };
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
  render(t: number, captions = true) {
    if (!this.story) return;
    this.arrange(this.story, t);
    this.draw();
    this.compose(t, captions);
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
    if (this.hiddenFor !== n) {
      this.clearView(n, world);
      this.placeActors(shot, cut, m - p.start, m, t); // measuring the captions moved them
    }
    this.placeCamera(n, t, m, roar);
    const hx = heroX(p, m);
    follow(world, mix(hx, this.camera.position.x, 0.5));
    this.sky.position.set(this.camera.position.x, 0, 0);
    this.sky.rotation.y = t * 0.012;
    this.placeSquad(cut, p, m);
    this.placeCrowd(world, cut, m);
    // From outside the school, or when looking through their own eyes, the hero is not in the picture.
    const absent = cut.place !== shot.location;
    if (absent) for (const b of this.bodies.values()) b.root.visible = false;
    if (cut.type === 'pov') this.bodies.get(p.hero.id)!.root.visible = false;
    this.placeShadows();
    this.placeEffects(shot, cut, t, m - p.start, spots, absent);
    this.placeLabels(absent ? new Map() : spots, cut, t, world);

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
      // The narration is a voice-over while they walk; mouths move when people stand and talk.
      talk: speaking && mark.gait === 'stand' ? this.voice(voice) : 0, speaking: speaking && mark.gait === 'stand',
      // Whoever the shot cuts to for a reaction gives one, line or no line.
      // A pointing arm would cover the face.
      ...(['closeup', 'pushIn', 'lowAngle', 'orbit', 'statInsert'].includes(cut.type) && mark.id === cut.focus && (mark.action === 'point' || mark.action === 'handPaper') ? { action: 'idle' as const } : {}),
      ...(reacts && cut.type === 'reaction' && !hero && face instanceof Rig ? { action: MOODS[cut.mood][0][0], emotion: MOODS[cut.mood][0][1], gait: 'stand' as const } : {}),
    };
  }

  /**
   * Where everybody in a scene is at time t: on their mark, on the way to it, or
   * walking off. Nobody blinks in or out while they can be seen.
   */
  private positions(i: number, cut: Cut, t: number): Place[] {
    const local = t - this.plans[i].start;
    const routes = (this.routes[i] ??= this.planRoutes(i));
    return routes.filter((r) => !r.leaving || cut.start - this.plans[i].start < 2.5).map((r) => this.along(i, r, local));
  }

  private along(i: number, r: Route, local: number): Place {
    const p = this.plans[i], { mark, before, leaving } = r;
    if (leaving) return { mark, x: r.from + leaving * covered(r.pace, local), z: mix(mark.z, r.depth, ease(local / Math.max(0.3, Math.abs(mark.z - r.depth) * 0.35))), leaving, gap: 0, settle: 1, pace: r.pace };
    const x = markX(p, mark, p.start + local);
    if (r.from === null) return { mark, x, z: mark.z, leaving: 0, gap: 0, settle: 1, before };
    const gap = r.from - markX(p, mark, p.start);
    const pace = p.gait === 'run' ? 3 : Math.abs(gap) > 3.2 ? 4.6 : 2.6;
    // Step back first, step forward last: at the hero's side there is only room behind.
    const start = before?.z ?? mark.z;
    const aside = Math.max(0.3, Math.abs(start - mark.z) * 0.35);
    const round = r.depth < Math.min(start, mark.z) ? Math.max(0.3, (Math.max(start, mark.z) - r.depth) * 0.35) : 0;
    const out = round || (mark.z < start ? aside : 0), back = round || (mark.z > start ? aside : 0);
    const time = Math.max(0.6, aside, (out + back) * 0.6 + Math.min(3, Math.abs(gap) / pace));
    const settle = clamp01((local - out * 0.6) / (time - (out + back) * 0.6));
    const straight = mix(start, mark.z, ease(mark.z < start ? local / aside : 1 - (time - local) / aside));
    const z = round ? mix(straight, r.depth, Math.min(ease(local / round), ease((time - local) / round))) : straight;
    const far = round ? r.depth : Math.min(start, mark.z);
    const steps = local < time / 2 ? start - z : start - far + Math.abs(z - far);
    return { mark, x: x + gap * (1 - settle), z, leaving: 0, gap, settle, before, walked: local < time ? Math.abs(gap) * settle + Math.abs(steps) : undefined };
  }

  /** Tries several ways in and out for everybody and takes the first set in which nobody walks through anybody. */
  private planRoutes(i: number): Route[] {
    const p = this.plans[i], prev = p.newPlace ? undefined : this.plans[i - 1];
    const still = (mark: Mark): Route[] => [{ mark, from: null, depth: mark.z, leaving: 0 }];
    if (!prev) return [p.hero, ...p.others].flatMap(still);
    const all: Route[][] = [still(p.hero)];
    // Elsewhere there are stalls, hedges and lamps this far back.
    const deep = this.story!.shots.scenes[i].location === 'town' ? [-3.6] : [];
    p.others.forEach((mark, n) => {
      const before = [prev.hero, ...prev.others].find((m) => m.id === mark.id);
      const target = markX(p, mark, p.start);
      const near = Math.sign(target - p.heroFrom) || 1;
      // Whoever stands behind the hero comes from behind.
      const starts = before ? [markX(prev, before, prev.end)] : [2.8, 4.6, 6.6].flatMap((far) => (n ? [-near, near] : [near]).map((side) => target + side * far));
      all.push([mark.z, -2.05, ...deep].filter((z, k) => !k || z < mark.z - 0.5).flatMap((depth) => starts.map((from): Route => ({ mark, before, from, depth, leaving: 0 }))));
    });
    // People the story has moved on from walk off. They go between two shots.
    for (const mark of prev.others) {
      if (p.others.some((o) => o.id === mark.id)) continue;
      const from = markX(prev, mark, prev.end);
      const away = (Math.sign(from - prev.heroTo) || 1) as 1 | -1;
      const back = this.bodies.get(mark.id)!.height > 5 ? [-1] : [-2.05, -0.1, ...deep];
      all.push([2.4, 4.4].flatMap((pace) => [away, -away as 1 | -1].flatMap((leaving) => back.map((depth): Route => ({ mark, from, depth, leaving, pace })))));
    }

    const gone = Math.max(...this.cuts.filter((c) => c.scene === i && c.start - p.start < 2.5).map((c) => c.end)) - p.start;
    const times = Array.from({ length: 45 }, (_, k) => k * 0.08).filter((t) => t <= p.end - p.start);
    const size = (m: Mark) => { const b = this.bodies.get(m.id)!; return b.height > 5 ? 2.2 : Math.max(0.8, b.radius); };
    const paths = all.map((routes) => routes.map((r) => times.map((t) => (r.leaving && t > gone ? null : this.along(i, r, t)))));
    // Shoulders are wider than bodies are deep, and people on the move are turned sideways.
    const body = (o: Place) => (p.gait !== 'stand' || o.leaving || (Math.abs(o.gap) > 0.3 && o.walked !== undefined) ? [0.66, 0.89] : [0.8, 0.75]);
    const hits = (a: Array<Place | null>, b: Array<Place | null>) => {
      const both = (size(a[0]!.mark) + size(b[0]!.mark)) / 2;
      return a.reduce((n, q, k) => {
        const o = b[k];
        if (!q || !o) return n;
        const [m, w] = [body(q), body(o)];
        return n + (Math.abs(q.x - o.x) < (m[0] + w[0]) * both - 0.1 && Math.abs(q.z - o.z) < (m[1] + w[1]) * both - 0.1 ? 1 : 0);
      }, 0);
    };
    // Nor through the onlookers of a shot, who would have to leave the picture for it.
    const onlookers = times.map((t) => {
      const cut = this.cuts.find((c) => c.scene === i && p.start + t >= c.start && p.start + t < c.end);
      return cut && cut.place === this.story!.shots.scenes[i].location ? this.squad.flatMap((_, k) => this.squadMark(k, cut, p, p.start + t) ?? []) : [];
    });
    const pushes = paths.map((of) => of.map((path) => path.reduce((n, o, k) => n + (o ? onlookers[k].filter((q) => Math.abs(q.x - o.x) < 1.6 && Math.abs(q.z - o.z) < 1.6).length * 0.4 : 0), 0)));
    let best: number[] = all.map(() => 0), least = Infinity;
    const pick = (chosen: number[], cost: number) => {
      if (cost >= least) return;
      const n = chosen.length;
      if (n === all.length) { [best, least] = [chosen, cost]; return; }
      // A bump counts for more than an unusual way round.
      paths[n].forEach((path, k) => pick([...chosen, k], cost + k * 0.01 + pushes[n][k] + chosen.reduce((sum, c, m) => sum + hits(paths[m][c], path), 0)));
    };
    pick([], 0);
    return best.map((k, n) => all[n][k]);
  }

  private placeActors(shot: Shot, cut: Cut, local: number, t: number, voice: number): Map<string, Spot> {
    const i = cut.scene;
    for (const body of this.bodies.values()) body.root.visible = false;
    const p = this.plans[i];
    const prev = p.newPlace ? undefined : this.plans[i - 1];
    const spots = new Map<string, Spot>();
    const everyone = this.positions(i, cut, t);

    everyone.filter((o) => !o.leaving).forEach(({ mark, x, z, gap, walked, before }, n) => {
      const body = this.bodies.get(mark.id)!;
      const seed = this.story!.shots.characters.findIndex((c) => c.id === mark.id) * 1.7;
      const state = this.stateOf(i, mark, t, seed, cut, voice);
      // They get there on their feet: the steps match the ground they cover.
      if (Math.abs(gap) > 0.3 && walked !== undefined && state.gait === 'stand') {
        const gait = Math.abs(gap) > 3.2 ? 'run' : 'walk';
        Object.assign(state, { gait, phase: (walked * Math.PI * 2) / STRIDE[gait], yaw: -Math.sign(gap) * 1.2, talk: 0, speaking: false });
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

    for (const { mark, x, z, leaving, pace = 2.4 } of everyone) {
      if (!leaving) continue;
      const body = this.bodies.get(mark.id)!;
      const old = this.stateOf(i - 1, mark, prev!.end, 1, cut);
      if (body instanceof Rig) body.from = null;
      const gait = pace > 3 ? 'run' : 'walk';
      body.update({ ...old, action: 'walk', gait, yaw: leaving * 1.25, lookX: 0, lookY: 0, talk: 0, speaking: false, t, phase: (covered(pace, local) * Math.PI * 2) / STRIDE[gait] });
      body.root.position.set(x, 0, z);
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

  /** Where one of the acting townsfolk stands, or null if this shot does without them. */
  private squadMark(k: number, cut: Cut, p: ScenePlan, t: number): { x: number; z: number; yaw: number } | null {
    const outdoor = this.world(cut.place).outdoor;
    const hx = heroX(p, t), hx0 = heroX(p, cut.start), hx1 = heroX(p, cut.end);
    if (Math.abs(hx1 - hx0) >= 14) return null;
    if (cut.type === 'reaction' && cut.focus === 'crowd') {
      const at = this.crowdSpot(cut, p), back = k > 2 ? 1 : 0, side = (k % 3) - 1;
      // Three in front, three looking through the gaps behind them.
      return { x: at.x + side * 2.05 + back * 1.02, z: at.z - back * 1.7 + (side ? 0 : 0.25), yaw: -side * 0.2 };
    }
    if (cut.type === 'crowdPan') {
      return { x: hx1 + p.dir * ((outdoor ? 3.4 : 2.6) + k * (outdoor ? 1.75 : 1.3)), z: (outdoor ? -2.05 : -1.7) - (k % 2) * 1.1, yaw: (rand(k + cut.variant) - 0.5) * 0.7 };
    }
    if (cut.type === 'frontTracking' && outdoor && !p.beast) {
      // Making room on both sides, all eyes on the hero.
      const x = hx0 + p.dir * (-4 + k * 1.2), z = k % 2 ? 2.1 : -2.1;
      return { x, z, yaw: Math.atan2(hx - x, -z) };
    }
    if (cut.type === 'highAngle' && !p.others.length) {
      const a = -2.2 + (k / 5) * 4.4 + Math.PI;
      const x = hx + Math.sin(a) * 3, z = Math.cos(a) * 2.8;
      return { x, z, yaw: a + Math.PI };
    }
    return null;
  }

  /** Whoever would stand in the way of the cast stays out of the shot, from its first frame to its last. */
  private squadSpot(k: number, cut: Cut, p: ScenePlan, t: number) {
    let spots = this.squadFree.get(cut);
    if (!spots) {
      const times = Array.from({ length: 13 }, (_, n) => Math.max(p.start, actionTime(cut, mix(cut.start, cut.end - 0.001, n / 12))));
      const inTown = cut.place === this.story!.shots.scenes[cut.scene].location;
      const cast = times.map((at) => (inTown ? this.positions(cut.scene, cut, at) : []));
      const taken: Array<Array<{ x: number; z: number } | null>> = [];
      // In their place, else a step to the side, else not at all.
      spots = this.squad.map((_, n) => {
        for (const step of cut.type === 'crowdPan' || cut.type === 'reaction' ? [0, 1, -1, 2, -2] : [0]) {
          const at = times.map((x) => { const q = this.squadMark(n, cut, p, x); return q && { x: q.x + step, z: q.z }; });
          const fits = at.every((q, m) => !q || (!cast[m].some((o) => Math.abs(o.x - q.x) < 1.5 && Math.abs(o.z - q.z) < 1.5) && (!step || !taken.some((other) => { const o = other[m]; return !!o && Math.abs(o.x - q.x) < 1.7 && Math.abs(o.z - q.z) < 1; }))));
          if (fits) { taken.push(at); return step; }
        }
        return null;
      });
      this.squadFree.set(cut, spots);
    }
    const step = spots[k], spot = step === null ? null : this.squadMark(k, cut, p, t);
    return spot && { ...spot, x: spot.x + step! };
  }

  /** The townsfolk come in where the shot needs faces: a reaction, a pan along the crowd, a ring of onlookers. */
  private placeSquad(cut: Cut, p: ScenePlan, t: number) {
    const hx = heroX(p, t);
    this.squad.forEach((rig, k) => {
      const spot = this.squadSpot(k, cut, p, t);
      rig.root.visible = !!spot;
      if (!spot) return;
      const { x, z, yaw } = spot;
      const [action, emotion] = (cut.type === 'crowdPan' ? MOODS.mixed : MOODS[cut.mood])[(k + cut.variant) % 6];
      rig.root.position.set(x, 0, z);
      rig.gaze = cut.type === 'crowdPan' || cut.type === 'reaction' ? 0 : Math.sign(hx - x);
      rig.nervous = emotion === 'shocked';
      rig.update({ action, emotion, gait: 'stand', local: t - cut.start + 0.4 + rand(k) * 0.4, length: 3, t, seed: k * 1.9, phase: 0, yaw, lookX: 0, lookY: 0, talk: emotion === 'shocked' ? 0.8 : cut.mood === 'laugh' || cut.mood === 'cheer' ? 0.55 + Math.sin(t * 17 + k) * 0.35 : 0, speaking: false });
    });
  }

  /** The crowd breathes and looks about, and never stands in front of the lens. */
  private placeCrowd(world: World, cut: Cut, t: number) {
    const i = cut.scene;
    if (world.ends) world.ends.forEach((e, k) => (e.position.x = this.rooms[i][k]));
    const from = new THREE.Vector3();
    for (const { root, yaw, seed } of world.people) {
      root.rotation.y = yaw + Math.sin(t * 0.7 + seed) * 0.13;
      root.scale.y = 1 + Math.sin(t * 2.4 + seed * 2) * 0.007;
      root.updateWorldMatrix(true, false);
      const { x, z } = root.getWorldPosition(from);
      root.visible = (!world.ends || (x > this.rooms[i][0] + 1 && x < this.rooms[i][1] - 1)) && !this.blocked(x, z);
    }
    this.traffic.update(world.outdoor, t);
  }

  /** The lines of sight of this shot, from start to end. */
  private sight: Array<{ cx: number; cz: number; lx: number; lz: number }> = [];
  private clearView(n: number, world: World) {
    const cut = this.cuts[n];
    this.hiddenFor = n;
    this.sight = [0, 0.25, 0.5, 0.75, 1].map((k) => {
      const t = mix(cut.start, cut.end - 0.001, k);
      const { pos, look } = this.view(cut, t, actionTime(cut, t));
      return { cx: pos.x, cz: pos.z, lx: look.x, lz: look.z };
    });
    this.avoid = this.occupied(cut);
    this.captionY = this.roomForCaption(cut);
    if (world.outdoor) {
      const p = this.plans[cut.scene];
      const center = heroX(p, (cut.start + cut.end) / 2);
      follow(world, center);
      const standing = world.people.map(({ root }) => { root.updateWorldMatrix(true, false); return root.getWorldPosition(v(0, 0, 0)); }).filter((s) => !this.blocked(s.x, s.z));
      this.traffic.plan(cut.place, center, cut.start - 0.05, cut.end, cut.type === 'aerial' ? 'aerial' : cut.type === 'cityWide' ? 'city' : 'near', this.blocked, standing);
    }
  }

  /** Every spot a character or one of the acting townsfolk stands on during a shot. */
  private occupied(cut: Cut) {
    const p = this.plans[cut.scene];
    const out: Array<{ x: number; z: number; r: number }> = [];
    if (cut.place !== this.story!.shots.scenes[cut.scene].location) return out;
    for (let k = 0; k <= 16; k++) {
      const t = Math.max(p.start, actionTime(cut, mix(cut.start, cut.end - 0.001, k / 16)));
      for (const { mark, x, z } of this.positions(cut.scene, cut, t)) {
        const body = this.bodies.get(mark.id)!;
        out.push({ x, z, r: body.height > 5 ? 3.6 : Math.max(1.75, body.radius + 0.9) });
      }
      this.squad.forEach((_, i) => { const s = this.squadSpot(i, cut, p, t); if (s) out.push({ x: s.x, z: s.z, r: 1.85 }); });
    }
    return out;
  }

  /** Whether a passer-by at x, z would block the lens or stand inside somebody. */
  private blocked: Blocked = (x, z, reach = 0) => {
    const cut = this.cuts[this.hiddenFor];
    return this.inTheWay(x, z, cut.type === 'aerial' || cut.type === 'cityWide') || this.avoid.some((a) => Math.hypot(a.x - x, a.z - z) < a.r + reach);
  };

  /** Picks a height for the captions where they cover no face in this shot. */
  private roomForCaption(cut: Cut): number {
    const eye = new THREE.PerspectiveCamera(FOV, 9 / 16, 0.15, 220);
    const p = this.plans[cut.scene], shot = this.story!.shots.scenes[cut.scene];
    if (cut.place !== shot.location) return 0.67;
    const faces: Array<{ x: number; y: number; h: number }> = [];
    const looks = Math.min(16, Math.ceil((cut.end - cut.start) / 0.15) + 1);
    for (let n = 0; n < looks; n++) {
      const k = mix(0.02, 0.98, n / (looks - 1));
      const t = mix(cut.start, cut.end - 0.001, k), m = Math.max(p.start, actionTime(cut, t));
      this.placeActors(shot, cut, m - p.start, m, t);
      this.placeSquad(cut, p, m);
      const { pos, look, roll, fov } = this.view(cut, t, m);
      eye.fov = fov;
      eye.updateProjectionMatrix();
      eye.position.copy(pos);
      eye.lookAt(look);
      eye.rotateZ(roll);
      eye.updateMatrixWorld();
      const add = (at: THREE.Vector3, size: number) => {
        const top = at.clone().setY(at.y + size).project(eye);
        at.project(eye);
        if (at.z < 1 && Math.abs(at.x) < 0.9) faces.push({ x: Math.abs(at.x), y: (1 - at.y) / 2, h: Math.abs(top.y - at.y) / 2 });
      };
      for (const [id, body] of this.bodies) {
        if (!body.root.visible || (cut.type === 'pov' && id === p.hero.id)) continue;
        if (body instanceof Rig) { body.skull.updateWorldMatrix(true, false); add(body.skull.getWorldPosition(v(0, 0, 0)), 0.62); }
        else add(v(body.root.position.x, body.height * 0.66, body.root.position.z + body.radius * 0.6), body.height * 0.2);
      }
      if (cut.type === 'reaction') for (const r of this.squad) if (r.root.visible) { r.skull.updateWorldMatrix(true, false); add(r.skull.getWorldPosition(v(0, 0, 0)), 0.62); }
    }
    // Usual place first, then lower, then across the chest, then the top.
    const cost = (y: number) => faces.reduce((n, f) => { const over = f.h + 0.045 - Math.abs(f.y - y); return n + Math.max(0, over) + (f.x < 0.55 && over > f.h * 0.22 + 0.02 ? 1 : 0); }, 0);
    let best = 0.67, least = cost(0.67);
    for (const y of [0.72, 0.77, 0.8, 0.61, 0.55, 0.49, 0.2, 0.14]) if (cost(y) < least - 0.004) [best, least] = [y, cost(y)];
    return best;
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
    const now = this.positions(cut.scene, cut, m);
    const subject = (mark: Mark): Subject => {
      const body = this.bodies.get(mark.id)!;
      // A number shot follows the number, also when its owner has fallen over.
      const height = cut.type === 'statInsert' && body instanceof Rig ? Math.min(body.height, body.label.sprite.position.y - 0.7) : body.height;
      return { x: markX(p, mark, m), z: now.find((o) => o.mark === mark)?.z ?? mark.z, facing: mark.facing, height, radius: body.radius, counts: !!body.spec.stat, creature: body.spec.creatureType !== 'human', down: mark.action === 'fall' && mark.gait === 'stand' && cut.start - p.start > 0.9 };
    };
    const hero = subject(p.hero);
    const partner = p.others[0] ? subject(p.others[0]) : null;
    const seen = p.others.findIndex((x) => x.id === cut.focus);
    const outdoor = this.world(cut.place).outdoor;
    const view = frame(cut, {
      hero, partner, focus: seen === 0 ? partner! : seen > 0 ? subject(p.others[seen]) : hero,
      dir: p.dir, gait: p.gait, outdoor, crowd: this.crowdSpot(cut, p),
    }, t - cut.start);
    // Close to a walking face the camera goes up and down with it, like a hand-held one would.
    const face = this.bodies.get(cut.focus);
    if (p.gait !== 'stand' && face instanceof Rig && ['closeup', 'pushIn', 'lowAngle', 'dutchTilt'].includes(cut.type)) {
      const dip = face.body.position.y * 0.8;
      view.pos.y += dip;
      view.look.y += dip;
    }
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
    // Close up, a small shake already feels big.
    roar *= Math.min(1, pos.distanceTo(look) / 8);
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

  /** A floating text on screen: middle and half size, where the picture runs from -1 to 1. */
  private onScreen(text: TextSprite) {
    const at = text.sprite.getWorldPosition(v(0, 0, 0));
    const depth = -at.clone().applyMatrix4(this.camera.matrixWorldInverse).z;
    const h = Math.tan((this.camera.fov * Math.PI) / 360) * depth, w = h * this.camera.aspect;
    const c = at.project(this.camera);
    return { x: c.x, y: c.y, hw: (text.sprite.scale.x * text.fill) / 2 / w, hh: (text.sprite.scale.y * 0.42) / h, w, h, depth };
  }

  /** Slides a number back into the picture if part of it would be cut off. Returns how far it moved. */
  private keepInside(text: TextSprite): number {
    let s = this.onScreen(text);
    if (s.hw > 0.9) { text.sprite.scale.multiplyScalar(0.9 / s.hw); s = this.onScreen(text); }
    const x = Math.max(-0.95 + s.hw, Math.min(0.95 - s.hw, s.x)), y = Math.min(0.92 - s.hh, s.y);
    const right = v(0, 0, 0).setFromMatrixColumn(this.camera.matrixWorld, 0), up = v(0, 0, 0).setFromMatrixColumn(this.camera.matrixWorld, 1);
    text.sprite.position.addScaledVector(right, (x - s.x) * s.w).addScaledVector(up, (y - s.y) * s.h);
    return Math.hypot(x - s.x, y - s.y);
  }

  /** Numbers in the crowd fade before the edge of the picture cuts them, and when a nearer one covers them. */
  private tidyCrowdLabels(world: World, taken: TextSprite[]) {
    if (!this.counted) return;
    const boxes = taken.map((x) => this.onScreen(x));
    const crowd = [...world.people.filter((x) => x.root.visible).map((x) => x.label), ...this.squad.filter((x) => x.root.visible).map((x) => x.label)];
    for (const { label, s } of crowd.map((label) => ({ label, s: this.onScreen(label) })).sort((a, b) => a.s.depth - b.s.depth)) {
      if (s.depth < 0 || Math.abs(s.x) - s.hw > 1.1 || Math.abs(s.y) - s.hh > 1.1) { label.sprite.material.opacity = 0; continue; }
      const edge = Math.min(0.99 - Math.abs(s.x) - s.hw, 0.99 - Math.abs(s.y) - s.hh);
      let clear = clamp01(edge / 0.05);
      for (const b of boxes) {
        const ox = s.hw + b.hw - Math.abs(s.x - b.x), oy = s.hh + b.hh - Math.abs(s.y - b.y);
        if (ox > 0 && oy > 0) clear = Math.min(clear, 1 - clamp01((Math.min(ox / s.hw, oy / s.hh) - 0.1) / 0.3));
      }
      label.sprite.material.opacity = clear;
      if (clear > 0.3) boxes.push(s);
    }
  }

  private placeLabels(spots: Map<string, Spot>, cut: Cut, t: number, world: World) {
    const shown: TextSprite[] = [];
    for (const [id, body] of this.bodies) {
      const stat = body.spec.stat;
      const spot = spots.get(id);
      body.label.sprite.visible = !!stat && !!spot && body.root.visible;
      if (!stat || !spot || !body.root.visible) continue;
      // Its owner has left the picture.
      const edge = v(spot.x, body.height + 0.65, spot.z).project(this.camera);
      if (cut.type !== 'statInsert' && (Math.abs(edge.x) > 1 || edge.z > 1)) { body.label.sprite.visible = false; continue; }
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
      body.label.sprite.position.x = body.label.sprite.position.z = 0;
      body.label.sprite.position.y = (body instanceof Rig ? body.label.sprite.position.y : body.height + 0.6) + lift;
      body.label.resize(insert ? (0.55 + (bounce - 1) * 0.25) * Math.max(1, Math.min(2.1, 9 / text.length)) : bounce * this.labelScale(v(spot.x, body.height, spot.z)));
      this.keepInside(body.label);
      shown.push(body.label);
    }
    for (const x of this.pops) if (x.sprite.visible && this.keepInside(x) > 0.08) x.sprite.visible = false;
    this.tidyCrowdLabels(world, shown);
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

  private compose(t: number, captions: boolean) {
    const g = this.out;
    const src = this.gl.domElement;
    const s = this.target.width / FRAME.width;
    g.setTransform(s, 0, 0, s, 0, 0);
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
    if (captions) drawCaption(g, this.story!.words, t, this.captionStyle, this.captionY);
  }

  /** A telling moment for the episode's picture: somebody's face, not the empty street. */
  bestMoment(): number {
    const rank = (c: Cut) => (this.plans[c.scene].beast && c.type === 'overShoulder' ? 6 : 0) + (c.type === 'closeup' ? 4 : c.type === 'pushIn' ? 4 : c.type === 'lowAngle' ? 3 : c.type === 'twoShot' ? 3 : 0) + (['shocked', 'angry', 'cool'].includes(this.plans[c.scene].hero.emotion) ? 2 : 0);
    const best = [...this.cuts].sort((a, b) => rank(b) - rank(a))[0];
    return best ? mix(best.start, best.end, 0.6) : 0;
  }

  dispose() {
    this.story = null;
    this.scene.traverse((o) => {
      const { geometry, material } = o as THREE.Mesh;
      geometry?.dispose?.();
      for (const m of [material].flat()) { (m as THREE.MeshStandardMaterial | undefined)?.map?.dispose(); m?.dispose?.(); }
    });
    this.scene.clear();
    this.worlds.clear();
    this.gl.dispose();
    this.gl.forceContextLoss();
  }
}
