import * as THREE from 'three';
import { HERO, type Character, type Location, type Scene as Shot, type ShotList, type Word } from '../../shared/types';
import { wordAt, type TimedScene } from '../../shared/timeline';
import { formatDelta, formatStat } from '../../shared/stat';
import { STRIDE } from './actions';
import { covered, heroX, markX, planStory, type Mark, type ScenePlan } from './blocking';
import { Rig, TextSprite, sunglasses, type Body, type BodyState } from './characters';
import { Creature } from './creatures';
import { canvasTexture, clamp01, ease, easeOutBack, plane, rand } from './kit';
import { drawCaption, type CaptionStyle } from './overlay';
import { glowTexture, makeProp, sparkleTexture, wasteBin, type SceneProp } from './props';
import { BACK, FRONT, MAIN, buildWorld, follow, type World } from './worlds';

export interface Story { shots: ShotList; times: TimedScene[]; words: Word[]; duration: number }

interface Change { at: number; delta: number }
interface View { pos: THREE.Vector3; look: THREE.Vector3 }
/** Where someone is this frame. */
interface Spot { x: number; y: number; z: number; mark: Mark }

const PASSERS: Array<Partial<Character>> = [
  { shirtColor: '#ff7a2f', hairColor: '#2b1b12', hairStyle: 'short', decal: 'plain', skin: '#c98a5e' },
  { shirtColor: '#ff5fa2', hairColor: '#f0b23e', hairStyle: 'long', decal: 'heart' },
  { shirtColor: '#2fbf71', hairColor: '#8b3a2a', hairStyle: 'curly', decal: 'lightning', skin: '#a9714b' },
];

const FOV = 40;
/** Camera distance that shows h units of height. */
const reach = (h: number) => h / (2 * Math.tan((FOV * Math.PI) / 360));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A full-screen picture of a render target, blurred. */
function screen(fragment: string, target: THREE.WebGLRenderTarget, blend: boolean) {
  const material = new THREE.ShaderMaterial({
    uniforms: { map: { value: target.texture }, px: { value: new THREE.Vector2(1 / target.width, 1 / target.height) } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D map; uniform vec2 px; varying vec2 vUv;
      vec4 soft(float r) {
        vec4 c = texture2D(map, vUv) * 0.2;
        for (int i = 0; i < 8; i++) {
          float a = float(i) * 0.7853982;
          vec2 d = vec2(cos(a), sin(a)) * px;
          c += texture2D(map, vUv + d * r) * 0.06 + texture2D(map, vUv + d * r * 0.5) * 0.04;
        }
        return c;
      }
      void main() { ${fragment} }`,
    depthTest: false, depthWrite: false, transparent: blend,
    ...(blend ? { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } : {}),
  });
  const scene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  scene.add(quad);
  return scene;
}

export class Stage {
  readonly gl: THREE.WebGLRenderer;
  private out: CanvasRenderingContext2D;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 9 / 16, 0.1, 160);
  private sun = new THREE.DirectionalLight('#fff1d6', 2.2);
  private worlds = new Map<Location, World>();
  private passers: Rig[] = [];
  private bodies = new Map<string, Body>();
  private changes = new Map<string, Change[]>();
  private plans: ScenePlan[] = [];
  private story: Story | null = null;
  private sky: THREE.Texture;
  private indoor = new THREE.Color('#ffe9b8');
  private fog = new THREE.Fog('#d3ecff', 18, 80);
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
  private back: THREE.WebGLRenderTarget;
  private front: THREE.WebGLRenderTarget;
  private backScreen: THREE.Scene;
  private frontScreen: THREE.Scene;
  private flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  /** Street positions where the hero stops or a new place opens; nothing may block the lens there. */
  private stops: number[] = [];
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

    // The street behind and the things passing the lens are drawn small and
    // blurred, so the people stay the sharpest thing on screen.
    const target2 = (scale: number) => {
      const t = new THREE.WebGLRenderTarget(Math.round(w * scale), Math.round(h * scale), { samples: 4 });
      t.texture.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    this.back = target2(0.6);
    this.front = target2(0.3);
    this.backScreen = screen(`
      vec3 c = soft(2.1).rgb;
      c = mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, 0.84);
      gl_FragColor = vec4(mix(c, vec3(0.75, 0.87, 1.0), 0.07), 1.0);
      #include <colorspace_fragment>`, this.back, false);
    this.frontScreen = screen(`
      vec4 c = soft(5.0);
      gl_FragColor = vec4(c.a > 0.001 ? c.rgb / c.a * 0.82 : vec3(0.0), 1.0);
      #include <colorspace_fragment>
      gl_FragColor = vec4(gl_FragColor.rgb * c.a, c.a);`, this.front, true);

    const sky = new THREE.HemisphereLight('#dff1ff', '#d9a87a', 1.75);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.radius = 4;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    Object.assign(this.sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 50 });
    sky.layers.enableAll();
    this.sun.layers.enableAll();
    this.scene.add(sky, this.sun, this.sun.target);
    this.scene.fog = this.fog;

    this.sky = canvasTexture(16, 256, (g) => {
      const grad = g.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0, '#1565e8');
      grad.addColorStop(0.45, '#2f9bff');
      grad.addColorStop(1, '#bfeaff');
      g.fillStyle = grad;
      g.fillRect(0, 0, 16, 256);
    });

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
      grad.addColorStop(0, 'rgba(40,20,40,0.75)');
      grad.addColorStop(0.55, 'rgba(40,20,40,0.35)');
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
      const rig = new Rig({ ...HERO, ...look, id: `bg${i}`, name: '', accessory: i === 2 ? 'headphones' : 'none' }, false);
      rig.root.scale.setScalar(0.94);
      this.passers.push(rig);
      this.scene.add(rig.root);
    });

    this.vignette = this.out.createRadialGradient(540, 920, 560, 540, 960, 1260);
    this.vignette.addColorStop(0, 'rgba(10,10,40,0)');
    this.vignette.addColorStop(1, 'rgba(10,10,40,0.34)');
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
    this.stops = this.plans.flatMap((p) => (p.gait === 'stand' ? [p.heroFrom, ...p.others.map((m) => markX(p, m, p.start))] : p.newPlace ? [p.heroFrom, p.heroFrom + p.dir * 2.5] : []));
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
    this.props = story.shots.scenes.map((s) => makeProp(s.prop, s.text, s.actors[0]?.emotion === 'sad'));
  }

  private world(location: Location): World {
    let w = this.worlds.get(location);
    if (!w) {
      w = buildWorld(location);
      this.worlds.set(location, w);
      this.scene.add(w.group);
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
    const { world, cut } = this.arrange(this.story, t);
    this.draw(world);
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
    this.fog.near = world.outdoor ? 18 : 900;
    this.fog.far = world.outdoor ? 80 : 1000;

    const spots = this.placeActors(shot, i, local, t);
    const roar = Math.max(0, ...p.others.map((m) => { const b = this.bodies.get(m.id); return b instanceof Creature ? b.roar : 0; }));
    const cut = this.placeCamera(i, t, roar);
    const hx = heroX(p, t);
    follow(world, mix(hx, this.camera.position.x, 0.5), t);
    this.placeFront(world, hx, p.shot === 'side' || p.shot === 'low' || p.shot === 'chase');
    this.placePassers(p, world, hx, t);
    this.placeEffects(shot, i, t, local, spots);
    this.placeLabels(spots, t);

    this.sun.position.set(hx + 5, 14, 9);
    this.sun.target.position.set(hx, 0, -1);
    return { world, cut };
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
      const span = 27;
      const x = ((((n * 9 + 5 + speed * t - hx) % span) + span) % span) - 7 + hx;
      rig.root.visible = !busy && world.outdoor;
      if (!rig.root.visible) return;
      rig.root.position.set(x, 0, -2.75);
      rig.gaze = Math.sign(speed);
      rig.update({
        action: 'walk', gait: 'walk', emotion: n === 1 ? 'happy' : 'cool', local: 0, length: 9, t, seed: n * 2,
        phase: (Math.abs(speed) * t * Math.PI * 2) / STRIDE.walk, yaw: Math.sign(speed) * 1.3, lookX: 0, lookY: 0, talk: 0, speaking: false,
      });
    });
  }

  /** Lamp posts, plants and fences that slide past close to the lens. */
  private placeFront(world: World, hx: number, open: boolean) {
    const gap = 5.2;
    const first = Math.round(hx / gap) - Math.floor(world.front.length / 2);
    const inFront = open && this.camera.position.z > 5.6;
    world.front.forEach((o) => (o.visible = false));
    world.front.forEach((_, k) => {
      const n = first + k;
      const o = world.front[((n % world.front.length) + world.front.length) % world.front.length];
      const x = n * gap + rand(n) * 2.4;
      // Never park a lamp post in front of a conversation.
      if (!inFront || this.stops.some((s) => Math.abs(s - x) < 2.6)) return;
      o.visible = true;
      o.position.set(x, -0.15, 3.75 + rand(n + 9) * 0.5);
    });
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
        const tight = body.height > 5 ? body.height * 0.72 : small ? 3 : counts ? 4.2 : 2.9;
        const h = mix(tight * 1.55, tight, push);
        const y = body.height > 5 ? body.height * 0.6 : small ? body.height * 0.7 : counts ? 2.9 : 2.62;
        look = v(fx + focusMark.facing * 0.2, y, focusMark.z);
        pos = v(fx + focusMark.facing * (1.1 - sway * 0.5), y - 0.25, focusMark.z + reach(h));
        break;
      }
      case 'low':
        look = v(fx + focusMark.facing * 0.3, 2.35, 0);
        pos = v(fx + focusMark.facing * (2.3 - u * 1.3), 0.4, reach(5.2 - 0.6 * ease(u * 1.4)));
        break;
      case 'ots': {
        const huge = mate!.height > 5;
        if (huge) {
          pos = v(hx - s * (6.7 - u * 0.8), 1.3, 5.5 - u * 0.3);
          look = v(mix(hx, px, 0.6), mate!.height * 0.5, -0.3);
        } else {
          // See whoever is talking, past the other one's shoulder.
          const onHero = p.speaker === p.hero.id && i % 2 === 0;
          const [ax, bx, side] = onHero ? [px, hx, -s] : [hx, px, s];
          const h = onHero ? 3.55 : mate!.height;
          pos = v(ax - side * (2.5 - u * 0.4), 3.0, 5.0 - u * 0.4);
          look = v(bx - side * 0.42, Math.min(2.4, h * 0.66), 0);
        }
        break;
      }
      case 'reveal': {
        // Start on the hero's shoulder, then fall back as the thing towers up.
        const k = ease((local - 0.1) / 0.9);
        const h = mate?.height ?? 4;
        if (h < 5) {
          pos = v(hx - s * mix(1.4, 2.6, k), mix(2.4, 1.7, k), mix(4.2, 5.6, k));
          look = v(mix(hx, px, mix(0.8, 0.62, k)), mix(h * 0.6, Math.max(1.75, h * 0.55), k), 0);
          break;
        }
        pos = v(hx - s * mix(2.6, 7.4, k), mix(2.3, 0.7, k), mix(4.2, 5.7, k));
        look = v(mix(hx, px, mix(0.3, 0.58, k)), mix(2.5, h * 0.53, k), -0.2);
        break;
      }
      case 'chase':
        look = v(hx + s * 0.55, 2.5, -0.3);
        pos = v(hx - s * (3.6 - u * 1.2), 0.9, 7.6);
        break;
      case 'high':
        look = v((hx + px) / 2, 1.75, 0);
        pos = v((hx + px) / 2 - f * 2.4 * sway, 6, reach(5.9));
        break;
      default: {
        // Beside the hero at chest height, a little ahead, space in front of them.
        const gap = Math.abs(px - hx);
        const both = partner ? ease((3.9 - gap) / 1.9) : 0;
        const falls = p.hero.action === 'fall';
        const reachOut = mate ? Math.max(0.85, mate.radius) : 0;
        const cx = falls ? hx - f * 1.35 * ease((local - 0.2) / 0.5) : mix(hx + f * 0.42, (hx + px + s * (reachOut - 0.85)) / 2, both);
        const h = mix(5.0, falls ? 5 : Math.max(5.7, Math.min(7.2, (Math.abs(px - hx) + 0.85 + reachOut + 0.15) / 0.5625)), both) - 0.3 * u + (p.gait === 'run' ? 0.5 : 0) + (falls ? 1.6 : 0);
        look = v(cx, 2.1, 0);
        pos = v(cx + (p.gait === 'stand' ? -f * 3.2 * sway : p.dir * (2.1 - u * 1.1)), 1.35, reach(h));
      }
    }

    // First look at a new place: wide for a moment, then push in.
    if (p.newPlace && p.shot !== 'reveal') {
      const w = 1 - ease((local - 0.45) / 0.95);
      pos.sub(look).multiplyScalar(1 + 0.8 * w).add(look);
      pos.y += 0.5 * w;
      look.y += 0.9 * w;
    }
    return { pos, look };
  }

  /** Points the camera. Returns how fresh a hard cut is (1 to 0). */
  private placeCamera(i: number, t: number, roar: number): number {
    const p = this.plans[i];
    const local = Math.max(0, t - p.start);
    const { pos, look } = this.view(i, t);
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
    this.camera.updateMatrixWorld();
    return cut;
  }

  /* ---------- numbers, props, sparkles ---------- */

  /** Numbers keep the same size on screen however close the camera is. */
  private labelScale(at: THREE.Vector3) {
    return Math.max(0.4, Math.min(1.7, this.camera.position.distanceTo(at) / 7.4));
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
      this.shades.position.set(0, 0.06 + (1 - k) * 2, 0.7);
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

  private draw(world: World) {
    const { gl, scene, camera } = this;
    const pass = (layer: number, target: THREE.WebGLRenderTarget | null) => {
      camera.layers.set(layer);
      gl.setRenderTarget(target);
      // A plain-colour background changes the clear colour, so set it every time.
      gl.setClearColor('#000000', 0);
      if (target) gl.clear();
      gl.render(scene, camera);
    };
    scene.background = world.outdoor ? this.sky : this.indoor;
    pass(BACK, this.back);
    scene.background = null;
    if (world.front.some((o) => o.visible)) pass(FRONT, this.front);
    gl.setRenderTarget(null);
    gl.setClearColor('#000000', 0);
    gl.clear();
    gl.render(this.backScreen, this.flat);
    gl.shadowMap.needsUpdate = true;
    pass(MAIN, null);
    if (world.front.some((o) => o.visible)) gl.render(this.frontScreen, this.flat);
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
        if (c.delta > 0 && age >= 0 && age < 0.28) flash = Math.max(flash, (1 - age / 0.28) * 0.5);
      }
    }
    if (flash > 0.01) {
      g.fillStyle = `rgba(255,255,240,${flash})`;
      g.fillRect(0, 0, 1080, 1920);
    }
    drawCaption(g, this.story!.words, t, this.captionStyle);
  }

  dispose() {
    this.back.dispose();
    this.front.dispose();
    this.gl.dispose();
    this.gl.forceContextLoss();
  }
}
