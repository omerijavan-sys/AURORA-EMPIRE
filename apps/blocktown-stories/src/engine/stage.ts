import * as THREE from 'three';
import { HERO, type Actor, type Character, type Location, type Scene as Shot, type ShotList, type Word } from '../../shared/types';
import type { TimedScene } from '../../shared/timeline';
import { pose, WALK_SPEED, RUN_SPEED, type Pose } from './actions';
import { HEAD_TOP, LABEL_Y, Rig, TextSprite, formatScore, sunglasses } from './characters';
import { canvasTexture, clamp01, ease, easeOutBack, rand } from './kit';
import { drawCaption, type CaptionStyle } from './overlay';
import { glowTexture, makeProp, sparkleTexture, sweatDrop, wasteBin, type SceneProp } from './props';
import { buildWorld, type World } from './worlds';

export interface Story { shots: ShotList; times: TimedScene[]; words: Word[]; duration: number }

interface Change { at: number; delta: number; scene: number }

const NPC_LOOKS: Array<Partial<Character>> = [
  { shirtColor: '#ff7a2f', hairColor: '#2b1b12', hairStyle: 'short', decal: 'plain', skin: '#c98a5e' },
  { shirtColor: '#ff5fa2', hairColor: '#f0b23e', hairStyle: 'long', decal: 'heart' },
  { shirtColor: '#2fbf71', hairColor: '#8b3a2a', hairStyle: 'curly', decal: 'lightning', skin: '#a9714b' },
  { shirtColor: '#9b5de5', hairColor: '#141414', hairStyle: 'flat', decal: 'hoodie' },
];

export class Stage {
  readonly gl: THREE.WebGLRenderer;
  private out: CanvasRenderingContext2D;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 9 / 16, 0.1, 200);
  private sun = new THREE.DirectionalLight('#fff1d6', 2.1);
  private worlds = new Map<Location, World>();
  private npcs: Array<{ rig: Rig; spot: number; score: number }> = [];
  private rigs = new Map<string, Rig>();
  private changes = new Map<string, Change[]>();
  private story: Story | null = null;
  private sky: THREE.Texture;
  private indoor = new THREE.Color('#ffe9b8');
  private props: Array<SceneProp | null> = [];
  private pops: TextSprite[] = [];
  private sparkles: THREE.Sprite[] = [];
  private glow: THREE.Sprite;
  private sweat = sweatDrop();
  private bin = wasteBin();
  private shades = sunglasses();
  private heart: THREE.Sprite[] = [];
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
    this.gl.setSize(Math.round(1080 * renderScale), Math.round(1920 * renderScale), false);
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;

    this.scene.add(new THREE.HemisphereLight('#dff1ff', '#d9a87a', 1.75));
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.radius = 5;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    Object.assign(this.sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 50 });
    this.scene.add(this.sun, this.sun.target);

    this.sky = canvasTexture(16, 256, (g) => {
      const grad = g.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0, '#1565e8');
      grad.addColorStop(0.45, '#2f9bff');
      grad.addColorStop(1, '#bfeaff');
      g.fillStyle = grad;
      g.fillRect(0, 0, 16, 256);
    });

    const spark = sparkleTexture('#ffe23b');
    for (let i = 0; i < 16; i++) this.sparkles.push(new THREE.Sprite(new THREE.SpriteMaterial({ map: spark, depthWrite: false, toneMapped: false })));
    const love = canvasTexture(96, 96, (g) => {
      g.font = '80px sans-serif';
      g.textAlign = 'center';
      g.fillStyle = '#ff2d6b';
      g.fillText('♥', 48, 76);
    });
    for (let i = 0; i < 6; i++) this.heart.push(new THREE.Sprite(new THREE.SpriteMaterial({ map: love, depthWrite: false, toneMapped: false })));
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    for (let i = 0; i < 4; i++) this.pops.push(new TextSprite(2.5));
    this.pops.forEach((p) => (p.sprite.renderOrder = 11));
    this.scene.add(...this.sparkles, ...this.heart, this.glow, this.sweat, this.bin, ...this.pops.map((p) => p.sprite));

    NPC_LOOKS.forEach((look, i) => {
      const rig = new Rig({ ...HERO, ...look, id: `bg${i}`, name: '', accessory: i === 3 ? 'headphones' : 'none' });
      rig.root.scale.setScalar(0.9);
      rig.label.resize(0.85);
      // Background scores sit behind the actors instead of drawing over them.
      rig.label.sprite.material.depthTest = true;
      rig.label.sprite.renderOrder = 1;
      this.npcs.push({ rig, spot: i, score: Math.round(rand(i + 21) * 80) * 500 });
      this.scene.add(rig.root);
    });

    this.vignette = this.out.createRadialGradient(540, 920, 520, 540, 960, 1220);
    this.vignette.addColorStop(0, 'rgba(10,10,40,0)');
    this.vignette.addColorStop(1, 'rgba(10,10,40,0.38)');
    this.bloom.width = 135;
    this.bloom.height = 240;
  }

  load(story: Story) {
    for (const rig of this.rigs.values()) { this.scene.remove(rig.root); rig.dispose(); }
    this.rigs.clear();
    this.changes.clear();
    for (const p of this.props) p?.object.removeFromParent();
    this.shades.removeFromParent();
    this.story = story;
    for (const spec of story.shots.characters) {
      const rig = new Rig(spec);
      rig.root.visible = false;
      this.rigs.set(spec.id, rig);
      this.changes.set(spec.id, []);
      this.scene.add(rig.root);
    }
    story.shots.scenes.forEach((shot, i) => {
      const { start, end } = story.times[i];
      for (const a of shot.actors) {
        if (a.scoreDelta) this.changes.get(a.id)?.push({ at: start + Math.min(0.55, (end - start) * 0.3), delta: a.scoreDelta, scene: i });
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

  /** Score of a character at time t, counting up or down after each change. */
  scoreAt(id: string, t: number): number {
    let value = this.story?.shots.characters.find((c) => c.id === id)?.score ?? 0;
    for (const c of this.changes.get(id) ?? []) value += c.delta * ease((t - c.at) / 0.9);
    return Math.round(value);
  }

  sceneIndex(t: number): number {
    const times = this.story?.times ?? [];
    let i = 0;
    while (i + 1 < times.length && t >= times[i + 1].start) i++;
    return i;
  }

  /** Draws the frame for time t. Depends only on the story and t, so it can seek. */
  render(t: number) {
    const story = this.story;
    if (!story) return;
    const i = this.sceneIndex(t);
    const shot = story.shots.scenes[i];
    const { start, end } = story.times[i];
    const local = Math.max(0, t - start);
    const length = end - start;

    const world = this.world(shot.location);
    for (const w of this.worlds.values()) w.group.visible = w === world;
    this.scene.background = world.outdoor ? this.sky : this.indoor;

    const placed = this.placeActors(shot, i, local, length, t);
    this.placeBackground(world, shot, t);
    const focus = this.focusActor(shot);
    const focusAt = placed.get(focus.id)!;
    this.placeEffects(shot, i, t, local, length, placed, focus);
    const whip = this.placeCamera(shot, i, local, length, t, placed, focusAt);

    this.sun.position.set(focusAt.x + 6, 14, 10);
    this.sun.target.position.set(focusAt.x, 0, -1);
    this.gl.render(this.scene, this.camera);
    this.compose(t, whip);
  }

  private focusActor(shot: Shot): Actor {
    return [...shot.actors].sort((a, b) => Math.abs(b.scoreDelta) - Math.abs(a.scoreDelta))[0];
  }

  private placeActors(shot: Shot, i: number, local: number, length: number, t: number) {
    for (const rig of this.rigs.values()) rig.root.visible = false;
    const actors = shot.actors;
    const hero = this.story!.shots.characters[0].id;
    const dir = i % 2 ? -1 : 1;
    const slots: Array<[number, number]> = actors.length === 1 ? [[0, 0]]
      : actors.length === 2 ? [[-0.95, 0], [0.95, -0.15]]
      : actors.length === 3 ? [[0, 0.3], [-1.75, -0.5], [1.75, -0.5]]
      : [[-0.9, 0.3], [0.9, 0.3], [-2.2, -0.9], [2.2, -0.9]];
    // The hero takes the first slot.
    const ordered = [...actors].sort((a, b) => Number(b.id === hero) - Number(a.id === hero));
    const shoulder = shot.camera === 'overShoulder' && ordered.length > 1 ? ordered[1].id : null;
    const out = new Map<string, THREE.Vector3>();

    ordered.forEach((actor, n) => {
      const rig = this.rigs.get(actor.id);
      if (!rig) return;
      rig.root.visible = true;
      const p: Pose = pose(actor.action, local, length, n * 1.7);
      let [x, z] = slots[n];
      const walking = actor.action === 'walk' || actor.action === 'run';
      if (walking) {
        const total = length * (actor.action === 'run' ? RUN_SPEED : WALK_SPEED);
        x += dir * (p.travel - total / 2);
        p.yaw *= dir;
      } else if (actor.action === 'walkAway') {
        const away = x < 0 ? -1 : 1;
        x += away * p.travel;
        p.yaw *= away;
      } else {
        // Turn a little toward the others, but stay facing the camera.
        if (actors.length > 1) p.yaw += -Math.sign(x) * 0.22;
      }
      const holding = actor.id === ordered[0].id && this.props[i]?.mode === 'hand';
      if (holding && ['idle', 'shrug', 'walk'].includes(actor.action)) p.armR = [-1.15, 0.12];
      if (actor.id === shoulder) {
        x = -1.05;
        z = 3.1;
        p.yaw = 2.55;
      } else if (shoulder) x = n === 0 ? 0.35 : x;
      // Squash on arrival at the start of a scene.
      if (local < 0.28) p.squash += Math.sin((local / 0.28) * Math.PI) * 0.07;

      rig.apply(p);
      rig.root.position.set(x, 0, z);
      const blink = (t + n * 1.3) % 3.3 < 0.11;
      rig.setFace(actor.emotion, p.mouthOpen, blink);
      this.updateLabel(rig, t);
      out.set(actor.id, new THREE.Vector3(x, 0, z + p.z));
      const worn = rig.root.getObjectByName('worn-shades');
      if (worn) worn.visible = actor.emotion !== 'love';
    });
    // In tight shots, hide the scores that would be cut off at the edges.
    const tight = shot.camera === 'closeup' || shot.camera === 'lowAngle';
    const star = out.get(this.focusActor(shot).id);
    for (const [id, position] of out) {
      const rig = this.rigs.get(id)!;
      rig.label.sprite.visible = !tight || !star || Math.abs(position.x - star.x) < 1.4;
      if (tight) rig.label.sprite.scale.multiplyScalar(0.82);
    }
    return out;
  }

  private updateLabel(rig: Rig, t: number) {
    const id = rig.spec.id;
    const value = this.scoreAt(id, t);
    let bounce = 1;
    let color = value < 0 ? '#ff4545' : '#36e54a';
    for (const c of this.changes.get(id) ?? []) {
      const age = t - c.at;
      if (age >= 0 && age < 0.9) {
        bounce = 1 + Math.abs(Math.sin(age * 11)) * 0.35 * (1 - age / 0.9);
        if (c.delta < 0) color = '#ff4545';
      }
    }
    rig.label.set(formatScore(value), color);
    rig.label.resize(bounce);
  }

  private placeBackground(world: World, shot: Shot, t: number) {
    this.npcs.forEach(({ rig, spot, score }) => {
      const [sx, sz] = world.npcSpots[spot];
      const seated = shot.location === 'classroom' && spot < 2;
      const walker = !seated && spot % 2 === 1;
      let x = sx * 0.72;
      let z = sz;
      let p: Pose;
      if (seated) {
        x = spot ? 3.4 : -3.4;
        z = -2.75;
        p = pose('sit', 5 + t, 100, spot);
        p.y += 0.2;
        p.armL = [-1 + Math.sin(t * 2 + spot) * 0.1, 0];
      } else if (walker) {
        const phase = t * 0.35 + spot * 2;
        x += Math.sin(phase) * 2;
        p = pose('walk', t, 100, spot);
        p.yaw = Math.cos(phase) >= 0 ? 1.1 : -1.1;
      } else {
        p = pose(spot === 2 && t % 6 > 4 ? 'laugh' : 'idle', t % 6, 6, spot * 4);
      }
      rig.apply(p);
      rig.root.position.set(x, 0, z);
      rig.setFace(spot % 2 ? 'happy' : 'cool', p.mouthOpen, (t + spot) % 2.9 < 0.11);
      rig.label.set(formatScore(score), '#36e54a');
      rig.label.sprite.visible = shot.camera === 'wide' || shot.camera === 'tracking' || shot.camera === 'topDown';
    });
  }

  private placeEffects(shot: Shot, i: number, t: number, local: number, length: number, placed: Map<string, THREE.Vector3>, focus: Actor) {
    const hero = this.story!.shots.characters[0].id;
    const holder = shot.actors.find((a) => a.id === hero) ?? shot.actors[0];
    const at = placed.get(holder.id)!;

    // Score pops, sparkles, glow and sweat drop.
    this.pops.forEach((p) => (p.sprite.visible = false));
    this.sparkles.forEach((s) => (s.visible = false));
    this.glow.visible = false;
    this.sweat.visible = false;
    let pop = 0;
    for (const [id, position] of placed) {
      for (const c of this.changes.get(id) ?? []) {
        const age = t - c.at;
        if (age < 0 || age > 1.7) continue;
        const sprite = this.pops[pop++ % this.pops.length];
        sprite.set(`${c.delta > 0 ? '+' : '-'}${formatScore(Math.abs(c.delta))}`, c.delta > 0 ? '#5dff4f' : '#ff3b3b');
        sprite.sprite.visible = age < 1.4;
        sprite.sprite.position.set(position.x + 0.1, LABEL_Y + 0.55 + age * 0.55, position.z + 0.3);
        sprite.resize(Math.max(0.01, easeOutBack(age / 0.3)));
        sprite.sprite.material.opacity = 1 - clamp01((age - 1) / 0.4);
        if (c.delta > 0) {
          this.glow.visible = true;
          this.glow.position.set(position.x, 2.4, position.z - 0.8);
          this.glow.scale.setScalar(4.5 + Math.sin(t * 12) * 0.25);
          this.glow.material.opacity = 1 - clamp01(age / 1.7);
          this.sparkles.forEach((s, k) => {
            const a = (k / this.sparkles.length) * Math.PI * 2 + age * 2;
            const r = 0.7 + age * 0.9 + rand(k) * 0.4;
            s.visible = age < 1.3;
            s.position.set(position.x + Math.cos(a) * r, 2.7 + Math.sin(a) * r, position.z + 0.6);
            s.scale.setScalar((0.2 + rand(k + 5) * 0.22) * (1 - age / 1.5) * (0.75 + 0.25 * Math.sin(t * 25 + k)));
          });
        } else {
          this.sweat.visible = true;
          this.sweat.position.set(position.x + 0.82, HEAD_TOP - 0.3 - age * 0.35, position.z + 0.5);
          this.sweat.scale.setScalar(Math.max(0.01, easeOutBack(age / 0.25)));
        }
      }
    }

    // Floating hearts for love.
    const lover = shot.actors.find((a) => a.emotion === 'love');
    this.heart.forEach((h, k) => {
      h.visible = !!lover;
      if (!lover) return;
      const p = placed.get(lover.id)!;
      const u = (local * 0.6 + k / 6) % 1;
      h.position.set(p.x + Math.sin(k * 9 + local * 2) * 0.9, 2 + u * 2.4, p.z + 0.7);
      h.scale.setScalar(0.45 * Math.sin(u * Math.PI));
    });

    // Sunglasses drop onto a face on a cool gain.
    this.shades.removeFromParent();
    const cool = shot.actors.find((a) => a.emotion === 'cool' && a.scoreDelta > 0);
    if (cool) {
      const rig = this.rigs.get(cool.id)!;
      if (rig.spec.accessory !== 'sunglasses' && rig.spec.accessory !== 'glasses') {
        const k = ease((local - 0.25) / 0.55);
        this.shades.position.set(0, 0.64 + (1 - k) * 2.2, 0.68);
        this.shades.rotation.z = (1 - k) * 0.5;
        this.shades.visible = local > 0.2;
        rig.head.add(this.shades);
      }
    }

    // Props.
    for (const p of this.props) p?.object.removeFromParent();
    this.bin.visible = false;
    const prop = this.props[i];
    const thrower = shot.actors.find((a) => a.action === 'throw');
    if (thrower) {
      const p = placed.get(thrower.id)!;
      this.bin.visible = true;
      this.bin.position.set(p.x + 1.5, 0, p.z + 0.6);
    }
    if (!prop) return;
    const rig = this.rigs.get(holder.id)!;
    if (prop.mode === 'hand') {
      rig.hands[1].add(prop.object);
      if (shot.prop === 'pen') {
        this.sparkles.slice(0, 5).forEach((s, k) => {
          if (s.visible) return;
          s.visible = true;
          rig.hands[1].getWorldPosition(s.position);
          s.position.x += Math.sin(t * 5 + k * 2) * 0.45;
          s.position.y += Math.cos(t * 6 + k) * 0.45 + 0.3;
          s.position.z += 0.4;
          s.scale.setScalar(0.18 * Math.abs(Math.sin(t * 7 + k)));
        });
      }
      return;
    }
    this.scene.add(prop.object);
    const appear = Math.max(0.01, easeOutBack(local / 0.3));
    const obj = prop.object;
    obj.scale.setScalar(appear);
    obj.rotation.set(0, 0, Math.sin(t * 2.2) * 0.05);
    const action = holder.action;
    if (thrower) {
      const from = placed.get(thrower.id)!;
      const k = clamp01((local / length - 0.36) / 0.3);
      obj.position.set(from.x + 0.5 + k * 1.0, 2.2 + Math.sin(k * Math.PI) * 2 - k * 1.3, from.z + 0.9 - k * 0.3);
      obj.rotation.z = -k * 9;
      obj.scale.setScalar(appear * (1 - clamp01((k - 0.85) / 0.15)) * (1 - k * 0.35) + 0.001);
    } else if (action === 'handPaper' || action === 'write') {
      obj.position.set(at.x + 0.12, 1.72, at.z + 1.2);
      obj.rotation.x = action === 'write' ? -0.55 : -0.1;
    } else if (shot.prop === 'calendar') {
      obj.position.set(at.x + (shot.camera === 'closeup' ? 0.45 : 1.15), 1.75 + Math.sin(t * 2) * 0.05, at.z + 1.2);
    } else {
      obj.position.set(at.x + 0.55, 1.6 + Math.sin(t * 2.5) * 0.06, at.z + 1.25);
    }
    if (shot.camera === 'closeup') obj.scale.multiplyScalar(0.85);
  }

  private placeCamera(shot: Shot, i: number, local: number, length: number, t: number, placed: Map<string, THREE.Vector3>, focus: THREE.Vector3): number {
    const u = clamp01(local / Math.max(length, 0.1));
    const points = [...placed.values()];
    const xs = points.map((p) => p.x);
    const centre = xs.reduce((a, b) => a + b, 0) / xs.length;
    const spread = Math.max(...xs) - Math.min(...xs);
    const wide = Math.max(14, (spread + 2.2) / 0.4);
    const pos = new THREE.Vector3();
    const look = new THREE.Vector3();
    let camera = shot.camera === 'overShoulder' && placed.size < 2 ? 'wide' : shot.camera;
    if (camera !== 'tracking' && shot.actors.some((a) => a.action === 'throw' || (a.action === 'fall' && camera === 'closeup'))) camera = 'wide';

    switch (camera) {
      case 'closeup': {
        const push = ease(u * 1.6);
        look.set(focus.x, 2.9, focus.z);
        pos.set(focus.x + (i % 2 ? 0.5 : -0.5) * (1 - push), 3.15, focus.z + 7.4 - push * 1.5);
        break;
      }
      case 'lowAngle':
        look.set(focus.x, 3, focus.z);
        pos.set(focus.x + (i % 2 ? 1.6 : -1.6) * (1 - u * 0.5), 0.7, focus.z + 9.6 - u * 1.4);
        break;
      case 'overShoulder':
        look.set(-0.05, 2.45, 0);
        pos.set(0.35 - u * 0.4, 3.9, 10.2 - u * 0.8);
        break;
      case 'topDown':
        look.set(centre, 1.8, 0);
        pos.set(centre + Math.sin(u * 1.4 - 0.7) * 2, 10.5 - u, wide * 0.72);
        break;
      case 'tracking':
        look.set(centre, 2.35, 0);
        pos.set(centre - (i % 2 ? -2.2 : 2.2) * (1 - u * 0.6), 3.3, wide - 1.2);
        break;
      default:
        look.set(centre * 0.8, 2.45, 0);
        pos.set(centre * 0.8 + (u - 0.5) * (i % 2 ? -1.4 : 1.4), 3.8 - u * 0.3, wide + 1 - u * 1.8);
    }

    // Handheld shake.
    pos.x += Math.sin(t * 2.3) * 0.035 + Math.sin(t * 5.7) * 0.012;
    pos.y += Math.sin(t * 3.1 + 1) * 0.028 + Math.sin(t * 7.3) * 0.008;

    // Quick whip or zoom into each new shot.
    let whip = 0;
    let fov = 40;
    const k = 1 - ease(local / 0.26);
    if (i > 0 && k > 0) {
      if (i % 2) {
        whip = k;
        pos.x += k * k * 3.5;
        look.x += k * k * 3.5;
      } else fov = 40 * (1 - 0.22 * k);
    }
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(pos);
    this.camera.lookAt(look);
    return whip;
  }

  private compose(t: number, whip: number) {
    const g = this.out;
    const src = this.gl.domElement;
    g.globalAlpha = 1;
    g.drawImage(src, 0, 0, 1080, 1920);
    if (whip > 0.05) {
      // Cheap motion blur for whip pans.
      g.globalAlpha = 0.25;
      for (let k = 1; k <= 3; k++) g.drawImage(src, k * whip * 45, 0, 1080, 1920);
    }
    // Soft bloom from a tiny copy of the frame.
    const b = this.bloom.getContext('2d')!;
    b.drawImage(src, 0, 0, 135, 240);
    g.globalCompositeOperation = 'soft-light';
    g.globalAlpha = 0.28;
    g.drawImage(this.bloom, 0, 0, 1080, 1920);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.fillStyle = this.vignette;
    g.fillRect(0, 0, 1080, 1920);
    // Flash on aura gain.
    let flash = 0;
    for (const changes of this.changes.values()) {
      for (const c of changes) {
        const age = t - c.at;
        if (c.delta > 0 && age >= 0 && age < 0.28) flash = Math.max(flash, (1 - age / 0.28) * 0.55);
      }
    }
    if (flash > 0) {
      g.fillStyle = `rgba(255,255,235,${flash})`;
      g.fillRect(0, 0, 1080, 1920);
    }
    drawCaption(g, this.story!.words, t, this.captionStyle);
  }

  dispose() {
    this.gl.dispose();
    this.gl.forceContextLoss();
  }
}
