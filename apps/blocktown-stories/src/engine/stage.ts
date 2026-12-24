import * as THREE from 'three';
import { INDOORS, type Action, type Emotion, type Location, type Scene as Shot, type ShotList, type Sky, type Stat, type Word } from '../../shared/types';
import { captionGroups, wordAt, type TimedScene } from '../../shared/timeline';
import { formatDelta, formatStat } from '../../shared/stat';
import { STRIDE } from './actions';
import { covered, heroX, markX, planStory, type Mark, type ScenePlan } from './blocking';
import { Rig, TextSprite, sunglasses, type Body, type BodyState } from './characters';
import { CITY_SHOTS, actionTime, checkCuts, describeCut, editStory, statChanges, type Cut, type CutReport, type Mood } from './cinema';
import { Creature } from './creatures';
import { lookOf } from './crowd';
import { THINGS, thingsIn } from '../../shared/things';
import { Handling, type Holder } from './handling';
import { FOV, frame, mix, type Box, type Subject, type View } from './lens';
import { Traffic, type Blocked } from './traffic';
import { canvasTexture, clamp01, ease, easeOutBack, glowTexture, makeCanvas, mat, mesh, plane, rand, rbox, wind } from './kit';
import { FRAME, drawCaption, drawEnding, drawPicture, drawWatermark, drawWeather, type CaptionStyle } from './overlay';
import { picturesOf } from '../../shared/pictures';
import { sparkleTexture } from './props';
import { placeBanner } from './sets';
import { editTalk, planTalk } from './talk';
import type { Moment } from '../sound';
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
/** Dialogue: these are framed around what has to be seen. */
const FITTED = new Set(['medium', 'twoShot', 'finale', 'closeup', 'reaction']);
/** With something in their hands people do these with their arms full. */
const ARMS_FREE: ReadonlySet<Action> = new Set<Action>(['talk', 'idle', 'nod', 'think', 'armsCrossed', 'shrug', 'handPaper', 'wave', 'mew', 'write', 'facepalm', 'scared', 'laugh', 'cry', 'celebrate']);
const FROM_ABOVE = new Set(['aerial', 'craneReveal', 'highAngle', 'cityWide']);
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** One person's way through the start of a scene: to their mark from x = from (null: already there), or off to one side. */
type Route = { mark: Mark; before?: Mark; depth: number } & ({ from: number | null; leaving: 0 } | { from: number; leaving: 1 | -1; pace: number });
/** gap: how far there was to walk, with sign; settle: the share done. */
type Place = { mark: Mark; x: number; z: number; leaving: 1 | -1 | 0; gap: number; settle: number; before?: Mark; pace?: number; /** Ground covered so far, while on the way. */ walked?: number; /** Seconds since they got there. */ since?: number };

const TINT = new THREE.Color();
/** Light from above, from the sun, their colour, the colour over the painted sky, and the haze. */
const LIGHT: Record<Sky, { sky: number; sun: number; tint: string; dome: string; cover: number; fog: string; near: number }> = {
  day: { sky: 2.25, sun: 2.75, tint: '#eef5ff', dome: '#ffffff', cover: 0, fog: '#c4e0ff', near: 40 }, sunset: { sky: 1.6, sun: 2.4, tint: '#ffb98a', dome: '#ff9557', cover: 0.55, fog: '#f7b48c', near: 34 },
  night: { sky: 1.55, sun: 0.85, tint: '#94abff', dome: '#0f1740', cover: 0.85, fog: '#1d2757', near: 28 }, rain: { sky: 1.9, sun: 0.9, tint: '#cbd6e6', dome: '#8794a8', cover: 0.86, fog: '#98a6ba', near: 26 },
  storm: { sky: 1.45, sun: 0.6, tint: '#aebcd8', dome: '#3d4659', cover: 0.88, fog: '#535e74', near: 22 }, snow: { sky: 2.2, sun: 1.3, tint: '#e6f0ff', dome: '#dbe4f0', cover: 0.8, fog: '#e3ecf7', near: 20 },
};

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
  /** The time of the action being drawn: slower than the clock in slow motion. */
  private now = 0;
  private bodies = new Map<string, Body>();
  private changes = new Map<string, Change[]>();
  private plans: ScenePlan[] = [];
  private story: Story | null = null;
  private sky = skyDome();
  private dome = new THREE.HemisphereLight('#eef5ff', '#d9cfc4', 2.25);
  /** Hangs in front of the painted sky when it is not a sunny day. */
  private cover = new THREE.Mesh(new THREE.SphereGeometry(138, 24, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, transparent: true, fog: false, depthWrite: false, toneMapped: false }));
  /** The letters of somebody asleep. */
  private snores: THREE.Sprite[] = [];
  /** Pictures of what is named and has no model here. */
  private pictures: Array<{ at: number; until: number; emoji: string }> = [];
  private pictureX = 0.76;
  private fog = new THREE.Fog('#c4e0ff', 40, 130);
  /** Where the current visit to each scene's place begins and ends along x. */
  private rooms: Array<[number, number]> = [];
  /** Example number for the crowd, if the story counts something. */
  private counted: Stat | null = null;
  private things = new Handling();
  /** What the rule has done to everybody, strike by strike. */
  private strikes = new Map<string, Array<{ at: number; from: number; to: number }>>();
  private groups: Array<[number, number]> = [];
  private banners = new Map<Location, THREE.Group>();
  private pops: TextSprite[] = [];
  private sparkles: THREE.Sprite[] = [];
  private glow: THREE.Sprite;
  private shades = sunglasses();
  private hearts: THREE.Sprite[] = [];
  private blobs: THREE.Mesh[] = [];
  private vignette: CanvasGradient;
  private bloom = makeCanvas(135, 240);
  /** Where captions sit in this shot, as a share of the height: clear of faces. */
  private captionY = 0.78;
  /** Where the characters are during this shot, so passers-by keep clear of them. */
  private avoid: Array<{ x: number; z: number; r: number }> = [];
  captionStyle: CaptionStyle = 'yellow';
  /** Small text in the bottom corner; empty for none. */
  watermark = '';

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

    const sky = this.dome;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.radius = 2;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    Object.assign(this.sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -13, near: 1, far: 60 });
    this.scene.add(sky, this.sun, this.sun.target, this.sky);
    this.cover.renderOrder = -0.9;
    this.sky.add(this.cover);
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
    const zed = canvasTexture(96, 96, (g) => { g.font = '900 88px Nunito, Arial, sans-serif'; g.textAlign = 'center'; g.lineJoin = 'round'; g.lineWidth = 12; g.strokeStyle = '#27407f'; g.strokeText('Z', 48, 80); g.fillStyle = '#ffffff'; g.fillText('Z', 48, 80); });
    for (let i = 0; i < 3; i++) this.snores.push(new THREE.Sprite(new THREE.SpriteMaterial({ map: zed, depthWrite: false, toneMapped: false, fog: false })));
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
    this.scene.add(...this.sparkles, ...this.hearts, ...this.snores, this.glow, this.things.group, ...this.blobs, ...this.pops.map((p) => p.sprite));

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
  /** What happens in the picture and when, for the sound. */
  moments(): Moment[] {
    const { shots, duration } = this.story!, out: Moment[] = [];
    if (!shots.talk) return out;
    shots.scenes.forEach((s, i) => {
      const p = this.plans[i], start = p.start;
      if (s.strike && p.talk?.strikeAt) out.push({ at: p.talk.strikeAt, kind: s.strike.kind === 'monster' || s.strike.kind === 'shadow' ? 'rumble' : s.strike.kind === 'freeze' ? 'ice' : s.strike.kind === 'bubble' ? 'pop' : 'strike', force: s.strike.to });
      const t = s.things?.[0];
      if (!t) return;
      const kind = ({ eat: 'crunch', throw: 'throw', open: 'open', drop: 'pop', ride: 'ding', wear: 'pop' } as const)[t.use as string];
      if (kind) out.push({ at: start + (kind === 'throw' ? 0.35 : 0.3), kind, force: 0.5 });
      else if (t.fresh && !s.strike) out.push({ at: start + 0.05, kind: 'pop', force: 0.3 });
    });
    out.push({ at: duration - 1.95, kind: 'sting', force: 1 });
    return out;
  }

  get lost(): boolean { return this.gl.getContext().isContextLost(); }

  load(story: Story) {
    for (const body of this.bodies.values()) { this.scene.remove(body.root); body.dispose(); }
    this.bodies.clear();
    this.changes.clear();
    this.shades.removeFromParent();
    this.story = story;
    const { shots, times, words } = story;
    this.plans = shots.talk ? planTalk(shots, times) : planStory(shots, times);
    this.cuts = shots.talk ? editTalk(shots, times, this.plans, words) : editStory(shots, times, this.plans, words);
    this.groups = captionGroups(words);
    this.pictures = picturesOf(shots, times, words);
    this.things.setStrikes(shots);
    this.things.load(shots);
    this.strikes.clear();
    shots.scenes.forEach((s, i) => {
      if (!s.strike || s.strike.who === 'thing' || s.strike.kind === 'bubble') return;
      const list = this.strikes.get(s.strike.who) ?? [];
      list.push({ at: this.plans[i].talk?.strikeAt ?? this.plans[i].start, from: s.strike.from, to: s.strike.to });
      this.strikes.set(s.strike.who, list);
    });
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

  /** How far the rule has got with everybody at time t. Everything that asks for somebody's height needs this first. */
  private strike(t: number, place: Location) {
    const kind = this.story!.shots.scenes.find((s) => s.strike)?.strike?.kind;
    for (const [id, b] of this.bodies) {
      b.indoors = INDOORS.has(place);
      const hit = this.strikes.get(id)?.findLast((x) => t >= x.at);
      b.fx = hit && kind ? { kind, k: Math.max(0, mix(hit.from, hit.to, easeOutBack((t - hit.at) / 0.45))) } : null;
    }
  }

  /** Light, sky and haze for the time of day and the weather. */
  private weather(kind: Sky, outdoor: boolean) {
    const w = LIGHT[kind], k = outdoor ? 1 : 0.35;
    this.dome.intensity = mix(2.25, w.sky, k);
    this.dome.color.set('#eef5ff').lerp(TINT.set(w.tint), k);
    this.sun.intensity = mix(2.75, w.sun, k);
    this.sun.color.set('#fff4de').lerp(TINT.set(w.tint), kind === 'day' ? 0 : k);
    this.cover.material.color.set(w.dome);
    this.cover.material.opacity = w.cover;
    this.cover.visible = w.cover > 0;
    this.fog.color.set(w.fog);
    this.fog.near = w.near;
  }

  /** The sign over the place we are in. */
  private banner(place: Location, x: number): THREE.Group {
    let b = this.banners.get(place);
    if (!b) { this.banners.set(place, (b = placeBanner(place))); this.scene.add(b); }
    b.position.set(x, INDOORS.has(place) ? 5.35 : 5.9, -2.9);
    return b;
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
    return { ...checkCuts(this.cuts, away, !!this.story?.shots.talk), lines: this.cuts.map((c, i) => `${describeCut(c)}${away[i] && CITY_SHOTS.has(c.type) ? '  [city or others]' : ''}`), crowds };
  }

  /** Everyone and everything that can go wrong at time t, for tests. */
  /** Where every hand and every thing is, for the test that nothing jerks. */
  limbs(t: number): Record<string, number[]> {
    this.arrange(this.story!, t);
    const out: Record<string, number[]> = {}, at = (o: THREE.Object3D) => { o.updateWorldMatrix(true, false); return o.getWorldPosition(v(0, 0, 0)).toArray(); };
    for (const [id, b] of this.bodies) if (b.root.visible && b instanceof Rig) b.hands.forEach((h, k) => { out[`${id}'s ${k ? 'right' : 'left'} hand`] = at(h); });
    for (const t of this.things.of(this.cuts[this.cutIndex(this.now)].scene)) { const g = this.things.group.children.find((c) => c.userData.id === t.id); if (g?.visible) out[t.id] = at(g); }
    return out;
  }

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
    return { crowded, scene: cut.scene, cut: this.cutIndex(t), type: cut.type, place: cut.place, focus: cut.focus, people, labels, faces, captionY: this.captionY, word: wordAt(this.story!.words, t), hero: p.hero, others: p.others, heroX: heroX(p, t), gait: p.gait, pair: p.talk ? [p.talk.doer, p.talk.listener] : null, stuck: this.things.of(cut.scene).filter((x) => x.poked).map((x) => x.by), talk: this.story!.shots.scenes[cut.scene].text };
  }

  /** Dialogue: what a person watching would complain about at time t, for tests. */
  complaints(t: number): string[] {
    this.arrange(this.story!, t);
    this.camera.updateMatrixWorld();
    const out: string[] = [];
    const cut = this.cuts[this.cutIndex(t)], p = this.plans[cut.scene], scene = this.story!.shots.scenes[cut.scene];
    const lens = this.camera.position;
    // Inside or right up against a body.
    for (const [id, b] of this.bodies) {
      if (!b.root.visible) continue;
      const { x, z } = b.root.position;
      if (lens.y < b.height + 0.2 && Math.hypot(lens.x - x, lens.z - z) < b.radius + 0.25) out.push(`lens inside ${id}`);
    }
    // Inside a building, a stall or a tree, or right behind one: rays from the scene back to the lens hit it.
    const world = this.world(cut.place), ray = new THREE.Raycaster(), look = this.camera.getWorldDirection(v(0, 0, 0));
    const solids = world.strips.flatMap((s) => s.pieces);
    solids.forEach((o) => o.updateMatrixWorld(true));
    ray.camera = this.camera;
    let hits = 0;
    const [sx, sy] = [0, 1].map((k) => v(0, 0, 0).setFromMatrixColumn(this.camera.matrixWorld, k));
    for (const [dx, dy] of [[0, 0], [0.25, 0.1], [-0.25, 0.1], [0.15, 0.4], [-0.15, 0.4]]) {
      const dir = look.clone().addScaledVector(sx, dx).addScaledVector(sy, dy).normalize();
      // Up to the people, not what is behind them.
      ray.far = Math.min(3, Math.max(0.4, (lens.z - 1.2) / Math.max(0.2, -dir.z)));
      ray.set(lens.clone().addScaledVector(dir, ray.far), dir.clone().negate());
      if (ray.intersectObjects(solids, true).some((h) => { for (let o: THREE.Object3D | null = h.object; o; o = o.parent) if (!o.visible) return false; return true; })) hits++;
    }
    if (hits >= 2) out.push('scenery right in front of the lens');
    // Arms straight out to both sides.
    for (const [id, b] of this.bodies) {
      if (!(b instanceof Rig) || !b.root.visible) continue;
      const [l, r] = b.arms.map((a) => { const d = v(0, -1, 0).applyEuler(a.rotation); return d; });
      if (l.x < -0.8 && r.x > 0.8 && Math.abs(l.y) < 0.45 && Math.abs(r.y) < 0.45) out.push(`T-pose ${id}`);
      if (b.root.visible && p.talk && p.speaker === id && [p.hero, ...p.others].find((m) => m.id === id)!.gait === 'walk') out.push(`${id} walks while talking`);
    }
    // Nobody passes in front of whoever this shot is about.
    if (p.talk && cut.focus !== 'crowd' && cut.type !== 'cityWide') for (const q of this.audit(t).people) {
      const about = this.bodies.get(cut.focus);
      if (!about || !q.seen || q.who.startsWith('cast')) continue;
      const dx = about.root.position.x - lens.x, dz = about.root.position.z - lens.z, d = Math.hypot(dx, dz);
      const along = ((q.x - lens.x) * dx + (q.z - lens.z) * dz) / d, off = Math.abs((q.x - lens.x) * dz - (q.z - lens.z) * dx) / d;
      if (along > 0.2 && along < d - 0.8 && off < 0.7) out.push(`${q.who.split(' ')[0]} in front of ${cut.focus}`);
    }
    // Whatever is being named is in the picture.
    const w = wordAt(this.story!.words, t);
    if (w >= 0 && p.talk && t < this.story!.words[w].end) {
      const word = this.story!.words[w];
      for (const kind of thingsIn(scene.text)) {
        if (!new RegExp(`\\b(?:${THINGS[kind].words})\\b`, 'i').test(word.text)) continue;
        const shown = this.things.shown(cut.scene, kind, this.camera, [...this.bodies.values()].filter((b) => b.root.visible).map((b) => b.root));
        if (!shown) out.push(`"${word.text}" is said but not in the picture`);
      }
    }
    if (p.talk && !this.story!.shots.talk?.told && t > this.story!.duration - 1.5) {
      if (cut.type !== 'finale') out.push('the end is not the wide shot');
      for (const id of [cut.focus, p.hero.id]) {
        const b = this.bodies.get(id)!;
        for (const y of [0.1, b.height]) { const c = v(b.root.position.x, y, b.root.position.z).project(this.camera); if (Math.abs(c.x) > 0.98 || Math.abs(c.y) > 0.98) out.push(`${id} is cut off at the end`); }
      }
    }
    return out;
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
    wind.value = this.now = m;

    const world = this.world(cut.place);
    for (const w of this.worlds.values()) w.group.visible = w === world;
    this.sky.visible = world.outdoor;
    this.weather(shot.sky ?? 'day', world.outdoor);
    if (world.roofs) for (const piece of world.roofs.pieces) piece.visible = FROM_ABOVE.has(cut.type);

    for (const b of this.banners.values()) b.visible = false;
    if (story.shots.talk && cut.place === shot.location && cut.type !== 'finale') this.banner(cut.place, this.homeX(i)).visible = true;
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

  /** Where the hero stands in the place of scene i: the middle of the set. */
  private homeX(i: number) { while (i > 0 && !this.plans[i].newPlace) i--; return this.plans[i].heroFrom; }

  /** Everybody's place and direction, for whoever hands them something. */
  private holders(i: number, cut: Cut, t: number): Map<string, Holder> {
    return new Map(this.positions(i, cut, t).filter((o) => !o.leaving).map((o) => [o.mark.id, { x: o.x, z: o.z, facing: o.mark.facing }]));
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
    const talk = p.talk;
    const open = cut.type === 'medium' ? 0.78 : cut.type === 'closeup' ? 0.62 : cut.type === 'reaction' ? 0.7 : cut.type === 'finale' ? 0.95 : angle;
    const yaw = mark.facing * (talk && (mark.action === 'sleep' || mark.action === 'sit') && mark.gait === 'stand' ? 0.5 : mark.gait === 'ride' ? 1.25 : talk && mark.gait === 'stand' ? open : angle);

    // The head comes round to the lens for a reaction, then goes back.
    const reacts = (FACE.has(cut.type) || cut.type === 'reaction') && mark.id === cut.focus;
    // In a dialogue people look at each other; only a hint of a turn, so the face reads.
    const turn = !reacts ? 0 : talk ? 0.35 : ease((t - cut.start + 0.05) / 0.25);
    const face = this.bodies.get(mark.id)!;
    const other = this.bodies.get(hero ? p.others[0]?.id : p.hero.id);
    const up = other && mark.gait === 'stand' ? Math.max(-0.42, Math.min(0.4, (face.height - other.height) * 0.12)) : 0;
    const speaking = p.speaker === mark.id;
    const acts = talk ? this.acting(i, mark, t) : { action: mark.action, emotion: mark.emotion, local };
    return {
      ...acts, gait: mark.gait, length, t, seed, yaw,
      phase: mark.gait === 'stand' ? 0 : (p.dir * markX(p, mark, t) * Math.PI * 2) / STRIDE[mark.gait],
      lookY: -yaw * 0.8 * turn, lookX: up * (1 - turn) + (cut.type === 'lowAngle' && reacts ? 0.22 : 0),
      // The narration is a voice-over while they walk; mouths move when people stand and talk.
      talk: speaking && mark.gait === 'stand' ? this.voice(voice) : 0, speaking: speaking && mark.gait === 'stand',
      // Whoever the shot cuts to for a reaction gives one, line or no line.
      // A pointing arm would cover the face.
      ...(!talk && ['closeup', 'pushIn', 'lowAngle', 'orbit', 'statInsert'].includes(cut.type) && mark.id === cut.focus && (mark.action === 'point' || mark.action === 'handPaper') ? { action: 'idle' as const } : {}),
      ...(!talk && reacts && cut.type === 'reaction' && !hero && face instanceof Rig ? { action: MOODS[cut.mood][0][0], emotion: MOODS[cut.mood][0][1], gait: 'stand' as const } : {}),
    };
  }

  /** Dialogue: what somebody does at time t. They listen first, then react, and whoever the rule hits is startled. */
  private acting(i: number, mark: Mark, t: number): Pick<BodyState, 'action' | 'emotion' | 'local'> {
    const p = this.plans[i], talk = p.talk!, scene = this.story!.shots.scenes[i];
    let { action, emotion } = mark, local = Math.max(0, t - p.start);
    const thing = this.things.carried(i, mark.id);
    const hands = !!thing && (thing.use === 'give' || thing.use === 'take');
    if (mark.answers && !(hands && thing.by !== mark.id)) {
      if (t < talk.reactAt) { action = 'idle'; emotion = emotion === 'scared' || emotion === 'shocked' || emotion === 'embarrassed' ? 'happy' : emotion; }
      else local = t - talk.reactAt;
    }
    if (hands && thing.by !== mark.id) action = thing.use === 'give' ? 'take' : 'give';
    else if (thing && ARMS_FREE.has(action)) { action = 'hold'; }
    // Shocked by what just happened to them, but only then.
    if (scene.strike?.who === mark.id && talk.strikeAt !== null && t > talk.strikeAt + 0.1 && emotion !== 'scared' && emotion !== 'angry' && scene.strike.kind !== 'monster') emotion = 'shocked';
    return { action, emotion, local };
  }

  /**
   * Where everybody in a scene is at time t: on their mark, on the way to it, or
   * walking off. Nobody blinks in or out while they can be seen.
   */
  private positions(i: number, cut: Cut, t: number): Place[] {
    const local = t - this.plans[i].start;
    // In a dialogue everybody has a place and keeps it; people come and go with the cuts.
    if (this.plans[i].talk) return [this.plans[i].hero, ...this.plans[i].others].map((mark) => ({ mark, x: markX(this.plans[i], mark, t), z: mark.z, leaving: 0, gap: 0, settle: 1 }));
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
    return { mark, x: x + gap * (1 - settle), z, leaving: 0, gap, settle, before, walked: local < time + 0.3 ? Math.abs(gap) * settle + Math.abs(steps) : undefined, since: Math.max(0, local - time) };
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
    this.strike(t, shot.location);
    for (const body of this.bodies.values()) body.root.visible = false;
    const p = this.plans[i];
    const prev = p.newPlace ? undefined : this.plans[i - 1];
    const spots = new Map<string, Spot>();
    const everyone = this.positions(i, cut, t);

    everyone.filter((o) => !o.leaving).forEach(({ mark, x, z, gap, walked, before, since = 0 }) => {
      const body = this.bodies.get(mark.id)!;
      const seed = this.story!.shots.characters.findIndex((c) => c.id === mark.id) * 1.7;
      const state = this.stateOf(i, mark, t, seed, cut, voice);
      let stops: { state: BodyState; k: number } | null = null;
      // They get there on their feet: the steps match the ground they cover.
      if (Math.abs(gap) > 0.3 && walked !== undefined && state.gait === 'stand') {
        const gait = Math.abs(gap) > 3.2 ? 'run' : 'walk';
        const on = { gait, phase: (walked * Math.PI * 2) / STRIDE[gait], yaw: -Math.sign(gap) * 1.2, talk: 0, speaking: false } as const;
        // Once there, they stop and turn round to the others.
        if (since > 0) stops = { state: { ...state, ...on }, k: ease(since / 0.3) }; else Object.assign(state, on);
      }
      if (stops && body instanceof Rig) { body.from = stops; body.grasp = 1; }
      else if (before && prev) {
        const old = this.stateOf(i - 1, before, prev.end, seed, cut);
        const k = ease(local / 0.3);
        if (body instanceof Rig) body.from = { state: { ...old, t, local: old.local + local, talk: 0, phase: old.phase + local * 7 }, k };
        else state.yaw = mix(old.yaw, state.yaw, k);
      } else if (body instanceof Rig) {
        body.from = null;
        // From listening to reacting without a jerk.
        const at = p.talk && mark.answers ? p.talk.reactAt : null, k = at === null ? 1 : ease((t - at) / 0.3);
        if (at !== null && t >= at && k < 1) {
          const old = { ...state, ...this.acting(i, mark, at - 0.001) };
          body.from = { state: { ...old, local: old.local + t - at }, k };
        }
        body.grasp = k;
      }

      if (body instanceof Rig) {
        const watching = Math.abs(state.lookY) < 0.4;
        body.gaze = watching ? mark.facing : 0;
        // Sweat is for fear, or for a number that just went down.
        body.nervous = state.emotion === 'scared' || !!this.recentLoss(mark.id, t);
        const thing = this.things.carried(i, mark.id);
        if (body instanceof Rig) body.perch = this.things.seat(i, mark.id, state.action);
        body.lifting = p.talk ? this.things.lift(i, mark.id, p, t) : 0;
        // Both hands if they are free, else the one nearer the lens.
        const free = !p.talk || !['hold', 'throw', 'eat', 'drop', 'give', 'take', 'open', 'wear', 'catch'].includes(state.action) || state.gait !== 'stand';
        const busy = !p.talk && ['throw', 'eat', 'drop', 'open', 'wear', 'cry', 'fall', 'celebrate', 'jump', 'dance'].includes(state.action);
        const was = body.from && p.talk ? ['hold', 'give', 'take'].includes(body.from.state.action) : false;
        if (!was) body.grasp = 1;
        body.holding = thing && free && !busy && state.gait !== 'ride' ? (mark.facing > 0 ? 0 : 1) : -1;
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
      // They turn round before they go.
      if (body instanceof Rig) body.from = { state: { ...old, t, local: old.local + local, talk: 0 }, k: ease(local / 0.3) };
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
    if (p.talk) {
      // Beyond the last of the people who are talking.
      const xs = [p.hero, ...p.others].map((m) => markX(p, m, cut.start)).concat([...p.talk.spots.values()].map((q) => q.x));
      const low = Math.min(...xs), high = Math.max(...xs), side = hx - low < high - hx ? -1 : 1;
      return { x: (side < 0 ? low : high) + side * (outdoor ? 6.5 : 4.4), z: outdoor ? -1.9 : -1.6 };
    }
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
      rig.nervous = false;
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
  private sight: Array<{ cx: number; cz: number; lx: number; lz: number; /** How fast the picture gets wider. */ spread: number }> = [];
  private clearView(n: number, world: World) {
    const cut = this.cuts[n];
    this.hiddenFor = n;
    this.sight = [0, 0.25, 0.5, 0.75, 1].map((k) => {
      const t = mix(cut.start, cut.end - 0.001, k);
      const { pos, look, fov } = this.view(cut, t, actionTime(cut, t));
      return { cx: pos.x, cz: pos.z, lx: look.x, lz: look.z, spread: Math.max(0.32, Math.tan((fov * Math.PI) / 360) * 0.5625) };
    });
    this.avoid = this.occupied(cut);
    // In a dialogue nobody walks between the lens and any of the people in it.
    const talk = this.plans[cut.scene].talk;
    if (talk && cut.place === this.story!.shots.scenes[cut.scene].location && cut.type !== 'cityWide' && cut.focus !== 'crowd') {
      const lens = [this.sight[0], this.sight[4]], pair = this.positions(cut.scene, cut, actionTime(cut, (cut.start + cut.end) / 2)).filter((o) => [cut.focus, cut.second, talk.doer].includes(o.mark.id));
      for (const l of lens) for (const o of pair) this.sight.push({ ...l, lx: o.x, lz: o.z, spread: 0.1 });
    }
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
    for (const q of p.talk?.spots.values() ?? []) out.push({ x: q.x, z: q.z, r: 1.9 });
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
    if (cut.place !== shot.location) return 0.78;
    const faces: Array<{ x: number; y: number; h: number }> = [], stars: number[] = [], sides = [0, 0];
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
        if (at.z < 1 && Math.abs(at.x) < 0.9 && at.y > 0.2) sides[at.x > 0 ? 1 : 0] += Math.abs(at.x) + at.y;
        if (at.z < 1 && Math.abs(at.x) < 0.9) faces.push({ x: Math.abs(at.x), y: (1 - at.y) / 2, h: Math.abs(top.y - at.y) / 2 });
      };
      for (const [id, body] of this.bodies) {
        if (!body.root.visible || (cut.type === 'pov' && id === p.hero.id)) continue;
        if (body instanceof Rig) { body.skull.updateWorldMatrix(true, false); const c = body.skull.getWorldPosition(v(0, 0, 0)), chest = c.clone().setY(c.y - 1.15 * body.size).project(eye); if (Math.abs(chest.x) < 0.7) stars.push((1 - chest.y) / 2); add(c, 0.62); }
        else add(v(body.root.position.x, body.height * 0.66, body.root.position.z + body.radius * 0.6), body.height * 0.2);
      }
      if (cut.type === 'reaction') for (const r of this.squad) if (r.root.visible) { r.skull.updateWorldMatrix(true, false); add(r.skull.getWorldPosition(v(0, 0, 0)), 0.62); }
    }
    // Pictures go to the side with fewer faces up there.
    this.pictureX = sides[1] > sides[0] ? 0.23 : 0.77;
    // In the bottom third, wherever it covers no face; higher only if there is no other way.
    const cost = (y: number) => faces.reduce((n, f) => { const over = f.h + 0.045 - Math.abs(f.y - y); return n + Math.max(0, over) + (f.x < 0.55 && over > f.h * 0.22 + 0.02 ? 1 : 0); }, 0);
    // Off the picture on the shirt too, if that is all it takes.
    const near = (y: number) => (p.talk ? stars.reduce((n, s) => n + Math.max(0, 0.075 - Math.abs(s - y)), 0) / Math.max(1, looks) * 4 : 0);
    const total = (y: number) => cost(y) + near(y) + (p.talk && y < 0.6 ? 0.4 : 0);
    let best = 0.78, least = total(0.78);
    for (const y of [0.8, 0.76, 0.82, 0.74, 0.72, 0.84, 0.7, 0.67, 0.61, 0.2, 0.14]) if (total(y) < least - 0.004) [best, least] = [y, total(y)];
    return best;
  }

  private inTheWay(x: number, z: number, wide: boolean): boolean {
    return this.sight.some(({ cx, cz, lx, lz, spread }) => {
      const dx = lx - cx, dz = lz - cz, d = Math.hypot(dx, dz);
      const along = ((x - cx) * dx + (z - cz) * dz) / d;
      const off = Math.abs((x - cx) * dz - (z - cz) * dx) / d;
      if (wide) return Math.hypot(x - cx, z - cz) < 2.6;
      if (Math.hypot(x - cx, z - cz) < 1.9) return true;
      return along > -1 && along < d - 0.3 && off < (this.plans[this.cuts[this.hiddenFor].scene].talk ? 1.5 : 1) + along * spread;
    });
  }

  /* ---------- camera ---------- */

  /** The camera for one shot at time t, with the action at time m. */
  private view(cut: Cut, t: number, m: number): View {
    const p = this.plans[cut.scene];
    this.strike(m, this.story!.shots.scenes[cut.scene].location);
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
    const focus = seen === 0 ? partner! : seen > 0 ? subject(p.others[seen]) : hero;
    if (p.talk && cut.place === this.story!.shots.scenes[cut.scene].location && cut.type !== 'cityWide' && cut.focus !== 'crowd') {
      // The other one of the two is whoever they are talking to.
      const by = [p.hero, ...p.others].find((x) => x.id === cut.second && x.id !== cut.focus);
      const second = by ? subject(by) : null;
      const over = cut.type === 'overShoulder';
      const view = frame(cut, {
        hero: over && second ? second : focus, partner: over && second ? focus : second, focus, dir: p.dir, gait: focus === hero ? p.gait : p.others[seen]?.gait ?? 'stand', outdoor, crowd: this.crowdSpot(cut, p),
        box: FITTED.has(cut.type) || cut.type === 'sideTracking' ? this.fit(cut, m) : undefined,
        car: this.story!.shots.scenes[cut.scene].things?.some((t) => t.kind === 'car' && t.use === 'ride'),
      }, t - cut.start);
      if (!outdoor) this.indoors(view, cut);
      return this.keepOut(view, cut, m, now);
    }
    const view = frame(cut, {
      hero, partner, focus,
      dir: p.dir, gait: p.gait, outdoor, crowd: this.crowdSpot(cut, p),
    }, t - cut.start);
    // Close to a walking face the camera goes up and down with it, like a hand-held one would.
    const face = this.bodies.get(cut.focus);
    if (p.gait !== 'stand' && face instanceof Rig && ['closeup', 'pushIn', 'lowAngle', 'dutchTilt'].includes(cut.type)) {
      const dip = face.body.position.y * 0.8;
      view.pos.y += dip;
      view.look.y += dip;
    }
    if (!outdoor) this.indoors(view, cut);
    return cut.place === this.story!.shots.scenes[cut.scene].location && cut.type !== 'pov' ? this.keepOut(view, cut, m, now) : view;
  }

  private indoors(view: View, cut: Cut) {
    const [from, to] = this.rooms[cut.scene];
    view.pos.set(Math.max(from + 0.7, Math.min(to - 0.7, view.pos.x)), Math.min(6.7, view.pos.y), Math.min(6.9, view.pos.z));
  }

  /** Dialogue: the part of the stage this shot has to show, with everything people hold and whatever has grown. */
  private fit(cut: Cut, m: number): Box {
    const i = cut.scene, p = this.plans[i];
    const holders = this.holders(i, cut, m);
    const tight = cut.type === 'closeup' || cut.type === 'reaction';
    const last = cut.type === 'finale';
    const pair = cut.type === 'twoShot' || last || !!cut.both;
    const ids = [cut.focus];
    if (pair) { const other = cut.second && cut.second !== cut.focus ? cut.second : [p.hero, ...p.others].find((x) => x.id !== cut.focus)?.id; if (other) ids.push(other); }
    // A nose in a door belongs to somebody: show who.
    if (!tight && !last) for (const t of this.things.of(i)) if (t.poked && !ids.includes(t.by) && thingsIn(this.story!.shots.scenes[i].text).includes(t.kind as never)) ids.push(t.by);
    const boxes: Box[] = [];
    for (const id of ids) {
      const at = holders.get(id), b = this.bodies.get(id);
      if (!at || !b) continue;
      const rig = b instanceof Rig, s = rig ? b.size : 1, top = b.height;
      const feet = cut.full || last || pair && !rig;
      const low = feet ? 0 : rig ? b.lift + (tight ? 1.75 : pair ? 0.5 : 1.0) * s : tight ? top * 0.25 : 0;
      const wide = rig ? (tight ? 0.8 : 1.15) * s + (b.fx?.kind === 'bighead' ? b.fx.k * 0.35 : b.fx?.kind === 'shadow' ? b.fx.k * 1.4 : 0) : b.radius * (tight ? 0.85 : last ? 1.5 : 1.1);
      // A nose that grows during this shot has its room from the start, or the lens would jump back.
      const grows = rig && b.fx?.kind !== 'bighead' && this.story!.shots.scenes[i].strike?.kind === 'nose' ? this.strikes.get(id)?.find((x) => x.at >= cut.start && x.at < cut.end) : undefined;
      const nose = rig ? Math.max(b.snout, grows ? 0.65 + 1.55 * grows.to : 0) * 0.72 : 0;
      boxes.push({ x0: at.x - wide - (at.facing < 0 ? nose : 0), x1: at.x + wide + (at.facing > 0 ? nose : 0), y0: low, y1: top + (tight ? 0.2 : 0.35) + (b.fx?.kind === 'shadow' ? b.fx.k * 1.1 : 0) + (b.spec.stat ? 1.1 : 0), z: at.z + Math.min(1.6, b.radius * 0.6) });
    }
    if (!tight) boxes.push(...this.things.boxes(i, p, m, holders, this.bodies, new Set(ids), p.talk && !last ? thingsIn(this.story!.shots.scenes[i].text) : []));
    const box = boxes.reduce((a, b) => ({ x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), y0: Math.min(a.y0, b.y0), y1: Math.max(a.y1, b.y1), z: Math.max(a.z, b.z) }));
    // Never closer than a face needs, and room above the last picture for the big question.
    const least = tight ? 2.3 : 3.2;
    if (box.y1 - box.y0 < least) box.y0 = Math.max(0, box.y1 - least);
    if (last) box.y1 += (box.y1 - box.y0) * 0.34;
    return box;
  }

  /** The lens never gets inside anybody: it is pushed back, away from what it looks at, until there is room. */
  private keepOut(view: View, cut: Cut, m: number, now: Place[]): View {
    const { pos, look } = view;
    const back = pos.clone().sub(look).setY(0);
    if (back.lengthSq() < 0.01) back.set(0, 0, 1);
    back.normalize();
    const people = now.map((o) => ({ o, b: this.bodies.get(o.mark.id)! }));
    const standing = this.things.of(cut.scene).filter((t) => t.use === 'stand').flatMap((t) => this.plans[cut.scene].talk?.spots.get(t.id) ?? []);
    const inside = () => people.some(({ o, b }) => pos.y < b.height + 0.7 && Math.hypot(pos.x - o.x, pos.z - o.z) < b.radius + (o.mark.id === cut.focus ? 1.15 : 0.45)) || standing.some((q) => pos.y < 5 && Math.hypot(pos.x - q.x, pos.z - q.z) < 1.5);
    for (let n = 0; n < 60 && inside(); n++) pos.addScaledVector(back, 0.12);
    void m;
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
    const calm = cut.type === 'aerial' || cut.type === 'statInsert' || cut.type === 'finale' ? 0.2 : 1;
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

    this.pops.forEach((x) => (x.sprite.visible = false));
    this.sparkles.forEach((s) => (s.visible = false));
    this.glow.visible = false;
    this.things.hide();
    this.snores.forEach((z) => (z.visible = false));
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

    const sleeper = [p.hero, ...p.others].find((m) => m.action === 'sleep' && spots.has(m.id));
    if (sleeper) this.snores.forEach((z, k) => {
      const spot = spots.get(sleeper.id)!, u = (local * 0.45 + k / 3) % 1;
      z.visible = true;
      z.position.set(spot.x + 0.7 + u * 0.9 + Math.sin(u * 7) * 0.12, Math.min(this.bodies.get(sleeper.id)!.height, 5) * 0.8 + u * 1.5, spot.z + 0.9);
      z.scale.setScalar((0.3 + u * 0.4) * Math.min(1, u * 6, (1 - u) * 4));
    });

    // Sunglasses drop onto a face at a cool moment.
    this.shades.removeFromParent();
    const cool = !p.talk && this.coolCut() === cut ? [p.hero, ...p.others].find((m) => m.id === cut.focus && m.emotion === 'cool') : undefined;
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

    // Everything people hold, throw, ride or stand next to.
    if (cut.type === 'pov' || cut.type === 'statInsert') return;
    this.things.place(i, p, this.now, this.holders(i, cut, this.now), this.bodies);
    // Close to a face, nothing in front of it that this line is not about.
    const scene = this.story!.shots.scenes[i];
    if (p.talk && (cut.type === 'closeup' || cut.type === 'reaction')) this.things.putAway(i, cut.focus, [scene.prop, ...thingsIn(scene.text)]);
  }

  /** The one moment of a story when the sunglasses come down. */
  private coolCut(): Cut | undefined {
    return this.cuts.find((c) => (c.type === 'lowAngle' || c.type === 'orbit') && [this.plans[c.scene].hero, ...this.plans[c.scene].others].some((m) => m.id === c.focus && m.emotion === 'cool'));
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
    const wet = this.story!.shots.scenes[this.cuts[this.cutIndex(t)].scene];
    if (wet.sky && this.worlds.get(this.cuts[this.cutIndex(t)].place)?.outdoor) drawWeather(g, wet.sky, t);
    if (!captions) return;
    const picture = this.pictures.find((x) => t >= x.at && t < x.until);
    if (picture && this.cuts[this.cutIndex(t)].type !== 'finale') drawPicture(g, picture.emoji, t - picture.at, picture.until - t, this.pictureX, this.captionY < 0.3 ? 0.36 : 0.185);
    drawCaption(g, this.story!.words, this.groups, t, this.captionStyle, this.captionY);
    const last = this.cuts.at(-1);
    if (last?.type === 'finale') drawEnding(g, this.story!.shots.talk?.ending ?? '', t - last.start - 0.05);
    drawWatermark(g, this.watermark);
  }

  /** A telling moment for the episode's picture: somebody's face, not the empty street. */
  bestMoment(): number {
    const rank = (c: Cut) => (this.plans[c.scene].beast && c.type === 'overShoulder' ? 6 : 0) + (c.type === 'closeup' ? 4 : c.type === 'pushIn' ? 4 : c.type === 'lowAngle' ? 3 : c.type === 'twoShot' ? 3 : 0) + (['shocked', 'angry', 'cool'].includes(this.plans[c.scene].hero.emotion) ? 2 : 0);
    // The rule at its strongest, before the last picture.
    const struck = this.plans.findLast((x, i) => !!x.talk?.strikeAt && i < this.plans.length - 1);
    if (struck?.talk?.strikeAt) return Math.min(struck.talk.strikeAt + 0.5, struck.end - 0.05);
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
