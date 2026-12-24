// A page for tests/frames.mjs: draws any moment of a story without recording it.
import { normalizeShotList } from '../../shared/shotlist';
import { checkPlay, directPlay, personFrom, readLine, type Play } from '../../shared/play';
import { tell } from '../../shared/tell';
import type { Line } from '../../shared/types';
import { estimateDuration, estimateWords } from '../../shared/text';
import { buildStory } from '../../src/player';
import * as THREE from 'three';
import { follow } from '../../src/engine/worlds';
import { Stage } from '../../src/engine/stage';

const stage = new Stage(document.querySelector("canvas")!, 720);
/** A dialogue: { effect, people: [{ name, role, look }], lines: [...] }. */
function loadPlay(raw: any) {
  const lines: Line[] = [];
  for (const l of raw.lines) { const x = readLine(l, lines.at(-1)); if (x) lines.push(x); }
  const play: Play = { lines, effect: raw.effect, ending: 'Part 2?', people: raw.people.map((p: any, i: number) => (p.id ? p : personFrom(p.name, p.role, p.want ?? '', p.voice, p.look, i))) };
  const script = lines.map((l) => l.line).join(' '), seconds = estimateDuration(script);
  stage.load(buildStory(directPlay(play, raw.title ?? 'Test', raw.counter ?? null), estimateWords(script, seconds), seconds));
  return { cuts: stage.edit.map((c) => ({ start: c.start, end: c.end, type: c.type })), report: stage.report(), log: checkPlay(play), lines: play.lines };
}
Object.assign(window, {
  /** Loads a shot list and returns the plan of every scene. */
  loadStory(raw: any) {
    if (raw.lines) return loadPlay(raw);
    // A told story, or anything that is already a shot list for people who talk.
    if (raw.tell || raw.talk) {
      told = true;
      const shots = raw.talk ? raw : directPlay(tell(raw.tell), 'Test'), script = shots.scenes.map((s: { text: string }) => s.text).join(' '), seconds = estimateDuration(script);
      stage.load(buildStory(shots, estimateWords(script, seconds), seconds));
      return { cuts: stage.edit.map((c) => ({ start: c.start, end: c.end, type: c.type })), report: stage.report() };
    }
    const beats = raw.scenes.map((s: { text: string }) => s.text);
    const script = beats.join(' ');
    const seconds = estimateDuration(script);
    const story = buildStory(normalizeShotList(raw, beats), estimateWords(script, seconds), seconds);
    stage.load(story);
    return { cuts: stage.edit.map((c) => ({ start: c.start, end: c.end, type: c.type })), report: stage.report() };
  },
  draw(t: number) {
    stage.render(t);
    return (stage.target as HTMLCanvasElement).toDataURL('image/jpeg', 0.92);
  },
});
/** Biggest camera move between two frames inside any shot, in units. */
Object.assign(window, {
  roughest(plan: Array<{ start: number; end: number; type: string }>) {
    return plan.map(({ start, end, type }) => {
      let worst = 0;
      let last: number[] | null = null;
      for (let t = start + 0.001; t < end; t += 1 / 30) {
        const at = stage.lens(t);
        if (last) worst = Math.max(worst, Math.hypot(...at.map((x, k) => x - last![k])));
        last = at;
      }
      return { type, worst: Number(worst.toFixed(2)) };
    });
  },
});
Object.assign(window, { lensAt: (t: number) => stage.lens(t) });
/** Hands and things that jump: one frame with a big move, and hardly any in the frames next to it. */
Object.assign(window, {
  jerks(plan: Array<{ start: number; end: number; type: string }>) {
    const out: string[] = [];
    for (const { start, end, type } of plan) {
      const seen: Record<string, number[]>[] = [];
      for (let t = start + 0.001; t < end - 0.002; t += 1 / 30) seen.push(stage.limbs(t));
      const moved = (who: string, n: number) => { const a = seen[n - 1]?.[who], b = seen[n]?.[who]; return a && b ? Math.hypot(...a.map((x, k) => x - b[k])) : 0; };
      seen.forEach((at, n) => { for (const who of Object.keys(at)) { const d = moved(who, n); if (d > 0.2 && Math.max(moved(who, n - 1), moved(who, n + 1)) < d * 0.35) out.push(`${(start + n / 30).toFixed(2)}s ${type}: ${who} ${d.toFixed(2)}`); } });
    }
    return out;
  },
});
/** Free ground in a place: for every z, the share of spots with something solid on them. For choosing walking lanes. */
Object.assign(window, {
  groundPlan(place: string) {
    const s = stage as any;
    const world = s.world(place);
    follow(world, 0);
    world.group.visible = true;
    world.group.updateMatrixWorld(true);
    const solids: THREE.Object3D[] = [];
    const people = new Set(world.people.map((x: any) => x.root));
    const collect = (o: THREE.Object3D) => { if (people.has(o)) return; if (o instanceof THREE.Mesh) solids.push(o); o.children.forEach(collect); };
    world.strips.forEach((x: any) => x.pieces.forEach(collect));
    const ray = new THREE.Raycaster();
    const rows: Array<[number, number]> = [];
    for (let z = -6; z <= 19; z += 0.5) {
      let hit = 0, n = 0;
      for (let x = -14; x <= 14; x += 0.7) {
        ray.set(new THREE.Vector3(x, 2.6, z), new THREE.Vector3(0, -1, 0));
        const first = ray.intersectObjects(solids, false)[0];
        n++;
        if (first && first.point.y > 0.45) hit++;
      }
      rows.push([z, Math.round((hit / n) * 100)]);
    }
    const standing = world.people.map((x: any) => { const p = x.root.getWorldPosition(new THREE.Vector3()); return [Number(p.x.toFixed(1)), Number(p.z.toFixed(1))]; }).filter(([x]: number[]) => Math.abs(x) < 20);
    return { rows, standing: [...new Set(standing.map((p: number[]) => p[1]))].sort((a: any, b: any) => a - b) };
  },
});
/** Nobody has to look at anybody while a narrator tells what somebody does. */
let told = false;
/** Looks for scene mistakes ten times a second: bodies inside each other, sliding feet, blinking people, cut-off numbers, covered faces. */
Object.assign(window, {
  auditStory(end: number) {
    const found = new Map<string, { n: number; first: string }>();
    const note = (kind: string, where: string) => { const x = found.get(kind) ?? { n: 0, first: where }; x.n++; found.set(kind, x); };
    let last: any = null;
    let checked = 0;
    for (let t = 0.02; t < end - 0.02; t += 0.1) {
      const a = stage.audit(t);
      const at = `${t.toFixed(1)}s ${a.type} in ${a.place}`;
      checked++;
      for (const x of stage.complaints(t)) note(x.replace(/".*" is said/, 'a thing is said'), `${at}: ${x}`);
      const seen = a.people.filter((p) => p.seen);
      for (let i = 0; i < seen.length; i++) for (let j = i + 1; j < seen.length; j++) {
        const [p, q] = [seen[i], seen[j]];
        const reach = (p.small + q.small) / 2;
        // Shoulders are wider than bodies are deep. Two turned boxes are apart if there is a gap along the side of either.
        const dx = p.x - q.x, dz = p.z - q.z, ax = Math.abs(dx), az = Math.abs(dz);
        const room = (yaw: number, u: number[]) => Math.abs(Math.cos(yaw) * u[0] - Math.sin(yaw) * u[1]) * 0.8 + Math.abs(Math.sin(yaw) * u[0] + Math.cos(yaw) * u[1]) * 0.4;
        const sides = [p.yaw, q.yaw].flatMap((y) => [[Math.cos(y), -Math.sin(y)], [Math.sin(y), Math.cos(y)]]);
        if (sides.every((u) => Math.abs(dx * u[0] + dz * u[1]) < (room(p.yaw, u) + room(q.yaw, u)) * reach - 0.2)) note(`overlap ${p.who.split(' ')[0]}/${q.who.split(' ')[0]}`, `${at}: ${p.who} & ${q.who} dx ${ax.toFixed(1)} dz ${az.toFixed(1)}`);
      }
      const looks = seen.filter((p) => p.look).map((p) => p.look);
      if (new Set(looks).size < looks.length) note('identical walkers', at);
      for (const l of a.labels) if (Math.abs(l.x) + l.hw > 1 || Math.abs(l.y) + l.hh > 1) note('number cut off', `${at}: ${l.id} x ${l.x.toFixed(2)} hw ${l.hw.toFixed(2)} y ${l.y.toFixed(2)}`);
      if (a.word >= 0) for (const f of a.faces) if (Math.abs(f.y - a.captionY) < f.h * 0.75 + 0.02 && Math.abs(f.x) < 0.5) note('caption over a face', `${at}: ${f.id} face ${f.y.toFixed(2)}±${f.h.toFixed(2)} caption ${a.captionY}`);
      if (/["“”]/.test(a.talk) && a.gait !== 'stand' && a.gait !== 'run') note('walking while talking', at);
      // Whoever has the nose in a door looks at the door.
      if (a.pair?.[1] && a.gait === 'stand' && !a.pair.some((id) => id && a.stuck.includes(id)) && ![a.hero, ...a.others].some((m) => m.id === a.pair![0] && m.action === 'open')) {
        // The one who talks and the one who listens look at each other.
        const [p, q] = a.pair.map((id) => ({ x: a.people.find((x) => x.who === `cast ${id}`)?.x ?? NaN, facing: [a.hero, ...a.others].find((m) => m.id === id)?.facing }));
        if (Number.isFinite(p.x) && Number.isFinite(q.x) && (Math.sign(q.x - p.x) !== p.facing || Math.sign(p.x - q.x) !== q.facing)) note('facing the wrong way', at);
      } else if (!a.stuck.length && (a.type === 'overShoulder' || a.type === 'twoShot') && !told && a.others[0] && a.gait === 'stand') {
        const o = a.others[0];
        const ox = a.people.find((p) => p.who === `cast ${o.id}`)?.x ?? NaN;
        if (Math.sign(ox - a.heroX) !== a.hero.facing || Math.sign(a.heroX - ox) !== o.facing) note('facing the wrong way', at);
      }
      // Somebody to look at: a person, creature or face in the middle of the picture.
      if (a.type !== 'statInsert' && !a.crowded && last?.cut === a.cut && !last.crowded) note('nobody in the picture', at);
      if (last && last.cut === a.cut) {
        const before = new Map(last.people.map((p: any) => [p.who, p]));
        for (const p of a.people) {
          const b = before.get(p.who) as any;
          if (p.who.startsWith('walker') || p.who.startsWith('standing') || p.who.startsWith('squad')) {
            if (!b && p.seen && !p.who.startsWith('walker')) note('blinks in', `${at}: ${p.who}`);
            if (b && p.seen && b.seen && Math.hypot(p.x - b.x, p.z - b.z) > 1.2) note('jumps', `${at}: ${p.who}`);
          } else if (b && p.seen && b.seen && Math.hypot(p.x - b.x, p.z - b.z) > 0.9) note('jumps', `${at}: ${p.who} ${Math.hypot(p.x - b.x, p.z - b.z).toFixed(1)}`);
        }
        for (const p of last.people) if (p.seen && !p.who.startsWith('walker') && !a.people.some((q) => q.who === p.who)) note('blinks out', `${at}: ${p.who}`);
      }
      last = a;
    }
    // Seen once it is an arm on its way up.
    for (const [k, x] of found) if (k.startsWith('T-pose') && x.n < 2) found.delete(k);
    return { checked, found: [...found].map(([kind, x]) => ({ kind, ...x })) };
  },
});
Object.assign(window, { stage });
document.title = "ready";
