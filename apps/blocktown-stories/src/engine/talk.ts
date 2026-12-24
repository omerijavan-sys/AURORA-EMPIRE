import { creatureSize } from '../../shared/creatures';
import { TRAVELS } from '../../shared/play';
import { THINGS, thingsIn, type RealProp } from '../../shared/things';
import type { TimedScene } from '../../shared/timeline';
import { INDOORS, type Character, type ShotList, type ShotType, type Word } from '../../shared/types';
import { SPEEDS, covered, gapFor, isBig, type Gait, type Mark, type ScenePlan } from './blocking';
import { MOVES, statChanges, type Cut } from './cinema';

/**
 * Dialogue scenes. People have a place of their own for as long as we are in a
 * location, so nobody walks through anybody. They stand still and face each
 * other to talk; only riding, running and walking lines move.
 */
const BODY = 1.15;
/** Nobody grows more than this, see the rigs. */
export const GROWTH = { giant: 0.8, tiny: 0.6, monster: 0.7 };
/** Width and height of the things that stand on the ground, as modelled. */
const SIZES: Partial<Record<RealProp, [number, number]>> = { mailbox: [1.25, 2.75], bike: [3, 2.1], door: [2.4, 4.5], trashcan: [1.4, 1.8], sign: [2.4, 3.3], bench: [2.9, 2.1], tree: [3.2, 5.3] };

const gaitOf = (action: string): Gait => (action === 'ride' ? 'ride' : action === 'run' || action === 'chase' ? 'run' : action === 'walk' || action === 'walkAway' ? 'walk' : 'stand');

export function planTalk(shots: ShotList, times: TimedScene[]): ScenePlan[] {
  const cast = new Map(shots.characters.map((c) => [c.id, c]));
  const heroId = shots.characters[0].id;
  const plans: ScenePlan[] = [];
  const met = new Set<string>();
  const level = new Map<string, number>();
  shots.scenes.forEach((s) => { if (s.strike) level.set(s.strike.who, Math.max(level.get(s.strike.who) ?? 0, s.strike.to)); });
  /** Half the room somebody needs. */
  const half = (c: Character) => {
    const l = level.get(c.id) ?? 0, kind = shots.scenes.find((s) => s.strike)?.strike!?.kind;
    const grown = kind === 'giant' || kind === 'monster' ? 1 + GROWTH.giant * l : 1;
    if (c.creatureType !== 'human') return (gapFor(c) - BODY + (isBig(c) ? 1.3 : 0.3)) * (kind === 'monster' ? 1 + GROWTH.monster * l * 0.8 : grown);
    return BODY * grown + (kind === 'nose' ? 0.7 * l : kind === 'bighead' ? 0.42 * l : kind === 'freeze' ? 0.15 : 0);
  };

  let visit = -1;
  for (let from = 0; from < shots.scenes.length; ) {
    let to = from;
    while (to + 1 < shots.scenes.length && shots.scenes[to + 1].location === shots.scenes[from].location) to++;
    const base = ++visit * 70;
    // Everybody who comes by here gets a place, in the order they turn up.
    const slot = new Map<string, number>([[heroId, 0]]);
    const edge = { 1: half(cast.get(heroId)!), [-1]: half(cast.get(heroId)!) } as Record<1 | -1, number>;
    const load = { 1: 0, [-1]: 0 } as Record<1 | -1, number>;
    const spots = new Map<string, { x: number; z: number }>();
    /** A nose is stuck in a door: the door stands right in front of that nose, with nobody in between. */
    const stick = (id: string, side: 1 | -1, x: number) => {
      const t = shots.scenes.slice(from, to + 1).flatMap((s, k) => (s.things ?? []).filter((q) => q.poked && q.by === id).map((q) => ({ q, k: from + k })))[0];
      if (!t) return false;
      const strikes = shots.scenes.slice(0, t.k + 1).flatMap((s) => (s.strike?.who === id ? [s.strike] : [])), l = strikes.at(-1)?.to ?? 0;
      const tip = strikes[0]?.kind === 'nose' ? 1.25 + 1.55 * l : strikes[0]?.kind === 'bighead' ? 0.9 + 0.7 * l : 1.2, [w] = SIZES[t.q.kind as RealProp] ?? [1.4, 1.5];
      const at = x + tip + w / 2 - Math.min(0.75, w * 0.35);
      spots.set(t.q.id, { x: base + side * at, z: t.q.kind === 'tree' ? -1.2 : -0.45 });
      edge[side] = at + w / 2 + 0.2;
      load[side] += 1;
      return true;
    };
    stick(heroId, -1, 0);
    // The last picture is the hero and the rival side by side: nobody stands between them.
    const last = shots.scenes.at(-1)!, foe = to === shots.scenes.length - 1 ? rivalOf(last, heroId, cast) : heroId;
    for (const a of [...(foe !== heroId ? [{ id: foe }] : []), ...shots.scenes.slice(from, to + 1).flatMap((s) => s.actors)]) {
      const c = cast.get(a.id);
      if (!c || slot.has(a.id)) continue;
      const side: 1 | -1 = load[-1] < load[1] ? -1 : 1, h = half(c);
      const x = edge[side] + h;
      slot.set(a.id, side * x);
      edge[side] += h * 2;
      stick(a.id, side, x);
      load[side] += isBig(c) ? 3 : 1;
    }
    const at = (id: string) => base + (slot.get(id) ?? 0);

    for (let i = from; i <= to; i++) {
      const scene = shots.scenes[i], { start, end } = times[i];
      const doer = scene.focusCharacter, listener = scene.listener ?? null;
      const act = scene.actors.find((a) => a.id === doer)!;
      const beast = scene.actors.find((a) => isBig(cast.get(a.id)!))?.id ?? null;
      const gait = TRAVELS.has(act.action) ? gaitOf(act.action) : 'stand';
      const others = scene.actors.filter((a) => a.id !== heroId);
      const mean = scene.actors.filter((a) => a.id !== doer).reduce((n, a) => n + at(a.id) - at(doer), 0);
      // Off they go, away from the others, along the near side of the pavement.
      let dir: 1 | -1 = gait === 'stand' ? 1 : mean > 0 ? -1 : 1;
      const speed = SPEEDS[gait] * (INDOORS.has(scene.location) ? 0.55 : 1);
      const lane = gait === 'stand' ? 0 : 1.5;
      // Run from a monster and it comes after you.
      const hunter = gait === 'run' ? (act.action === 'chase' ? doer : scene.actors.find((a) => cast.get(a.id)!.creatureType !== 'human')?.id ?? null) : null;
      const prey = act.action === 'chase' ? (listener ?? heroId) : doer;
      if (hunter && hunter !== prey) dir = at(hunter) > at(prey) ? -1 : 1;
      const heroMoves = gait !== 'stand' && (doer === heroId || (!!hunter && prey === heroId));
      const heroTo = base + (heroMoves ? dir * covered(speed, end - start) : 0);
      /** Who somebody looks at: the one they talk to, or whoever is talking. */
      const facing = (id: string): 1 | -1 => {
        const stuck = (scene.things ?? []).find((t) => t.poked && t.by === id && spots.has(t.id));
        if (stuck) return spots.get(stuck.id)!.x < at(id) ? -1 : 1;
        const aim = id === doer ? listener ?? others.find((a) => a.id !== id)?.id ?? null : doer;
        const d = aim && aim !== id ? at(aim) - at(id) : 0;
        return d ? (Math.sign(d) as 1 | -1) : 1;
      };
      const marks = new Map<string, Mark>();
      for (const a of scene.actors) {
        const c = cast.get(a.id)!, moves = gait !== 'stand' && (a.id === doer || (!!hunter && (a.id === hunter || a.id === prey)));
        const z = moves ? lane : a.id === heroId ? 0 : isBig(c) ? -0.5 : -0.12;
        const answers = a.id !== doer;
        marks.set(a.id, {
          id: a.id, action: moves ? (a.id === hunter ? 'chase' : a.action) : a.action, emotion: a.emotion, gait: moves ? gait : 'stand', facing: moves ? dir : facing(a.id), z, answers: answers && !moves,
          place: a.id === heroId ? { rel: 0 } : !moves ? { x: at(a.id) } : heroMoves ? { rel: -dir * gapFor(cast.get(a.id)!) * 1.15 } : { x: at(a.id), v: dir * speed },
        });
      }
      // While something big gives chase, the rest have made way.
      const gone = hunter && hunter !== prey ? new Set(scene.actors.map((a) => a.id).filter((id) => id !== hunter && id !== prey && id !== heroId)) : new Set<string>();

      for (const t of scene.things ?? []) {
        const about = THINGS[t.kind as RealProp];
        if (t.use === 'drop') spots.set(t.id, { x: at(t.by) + facing(t.by) * 0.95, z: 1.15 });
        // A thrown thing lands in the open, at the feet of whoever it was thrown at.
        if (t.use === 'throw') spots.set(t.id, { x: t.to && slot.has(t.to) ? at(t.to) - Math.sign(at(t.to) - at(t.by)) * 0.9 : at(t.by) + facing(t.by) * 2.6, z: 1.35 });
        if ((t.use !== 'stand' && t.use !== 'open') || about.kind === 'hand') continue;
        if (spots.has(t.id)) { const again = marks.get(t.by); if (t.use === 'open' && again) again.facing = spots.get(t.id)!.x < at(t.by) ? -1 : 1; continue; }
        const [w] = SIZES[t.kind as RealProp] ?? [1.4, 1.5];
        const taken = [...slot].map(([id, x]) => ({ x: base + x, r: half(cast.get(id)!) - 0.15 })).concat([...spots.values()].map((q) => ({ x: q.x, r: 1.2 })));
        // On the free side of whoever deals with it, as close as there is room.
        const out = -facing(t.by);
        const near = Array.from({ length: 24 }, (_, k) => 0.9 + w / 2 + k * 0.35).flatMap((d) => [at(t.by) + out * d, at(t.by) - out * d]);
        spots.set(t.id, { x: near.find((x) => taken.every((q) => Math.abs(q.x - x) > q.r + w / 2)) ?? near[0], z: t.kind === 'tree' ? -1.2 : -0.25 });
        // Whoever opens it turns to it.
        const opener = marks.get(t.by);
        if (t.use === 'open' && opener) opener.facing = spots.get(t.id)!.x < at(t.by) ? -1 : 1;
      }
      const newcomer = scene.actors.find((a) => cast.get(a.id)!.creatureType !== 'human' && !met.has(a.id));
      scene.actors.forEach((a) => met.add(a.id));
      const length = end - start;
      const strikeAt = !scene.strike ? null : i === 0 ? start + 0.3 : start + Math.max(0.35, Math.min(length - 0.75, length * 0.5));
      const hero = marks.get(heroId)!;
      plans.push({
        start, end, newPlace: i === from, dir, gait: heroMoves ? gait : 'stand', speed: heroMoves ? speed : 0, heroFrom: base, heroTo, hero,
        others: others.filter((a) => !gone.has(a.id)).map((a) => marks.get(a.id)!), focus: doer, speaker: scene.speaker ?? '', reveal: !!newcomer, beast,
        talk: { doer, listener, strikeAt, reactAt: Math.min(strikeAt ? strikeAt + 0.15 : start + length * 0.6, end - 0.5), spots: new Map(spots) },
      });
    }
    from = to + 1;
  }
  return plans;
}

/** Who faces the hero in the last picture: the monster, or the other one who talks. */
function rivalOf(s: ShotList['scenes'][number], heroId: string, cast: Map<string, Character>): string {
  const others = s.actors.filter((a) => a.id !== heroId).map((a) => a.id), kind = (id: string) => cast.get(id)!;
  return others.find((id) => isBig(kind(id))) ?? others.find((id) => id === s.listener) ?? others.find((id) => id === s.focusCharacter) ?? others[0] ?? heroId;
}

/** The whole body has to be in the picture for these. */
const WHOLE = new Set(['giant', 'tiny', 'float', 'freeze', 'shadow', 'monster']);

/** Cuts a dialogue: whoever talks is on camera, whatever is named is in the picture, then we see what the other one makes of it. */
export function editTalk(shots: ShotList, times: TimedScene[], plans: ScenePlan[], words: Word[]): Cut[] {
  const cuts: Cut[] = [];
  const uses = new Map<ShotType, number>();
  const changes = statChanges(shots, times, words);
  const cast = new Map(shots.characters.map((c) => [c.id, c]));
  const heroId = shots.characters[0].id;
  let crowds = 0;

  shots.scenes.forEach((scene, i) => {
    const p = plans[i], talk = p.talk!, { start, end } = p;
    const mine = words.filter((w) => w.start >= start - 0.12 && w.start < end - 0.02);
    const lastWord = Math.min(end - 0.1, mine.at(-1)?.end ?? end - 0.4);
    const final = i === shots.scenes.length - 1;
    const stop = final ? Math.max(start + 0.8, Math.min(lastWord + 0.06, end - 1.55)) : end;
    const whole = !!scene.strike && WHOLE.has(scene.strike.kind);
    const said = thingsIn(scene.text);
    // The picture shows a thing for as long as it is being named.
    const named = mine.filter((w) => thingsIn(w.text).length || (said.length && /^(cans?|box(es)?|creams?)\W*$/i.test(w.text))).at(-1)?.end ?? start;
    const change = changes.find((c) => c.scene === i);
    const shows = !!(scene.things ?? []).some((t) => t.use !== 'worn' && (t.kind === scene.prop || said.includes(t.kind as RealProp))) || !!scene.strike;
    const hold = Math.max(named + 0.1, talk.strikeAt ? talk.strikeAt + 0.65 : 0, change ? change.at + 0.8 : 0, start + 0.75);
    const listener = talk.listener && p.others.concat(p.hero).some((m) => m.id === talk.listener) ? talk.listener : null;
    const length = stop - start;

    const push = (from: number, to: number, wants: ShotType[], focus: string, extra: Partial<Cut> = {}) => {
      const last = cuts.at(-1)?.type;
      const type = wants.find((x) => x !== last) ?? (last === 'medium' ? 'twoShot' : 'medium');
      const variant = uses.get(type) ?? 0;
      uses.set(type, variant + 1);
      cuts.push({
        start: from, end: to, scene: i, type, move: MOVES[type], focus, second: listener, transition: 'cut', variant, place: scene.location, slow: null, full: whole,
        mood: scene.react === 'laugh' ? 'laugh' : scene.react === 'cheer' ? 'cheer' : 'gasp', ...extra,
      });
    };

    // The reaction at the end of the line.
    let turn = stop;
    const someone = listener ?? (scene.strike ? 'crowd' : null);
    if (someone && p.gait === 'stand' && !(p.others.some((m) => m.gait !== 'stand')) && length >= 1.75) {
      const r = Math.max(0.75, Math.min(1.25, length * 0.38));
      let at = stop - r;
      at = mine.map((w) => w.start - 0.05).filter((x) => Math.abs(x - at) < 0.3 && stop - x >= 0.7).sort((a, b) => Math.abs(a - at) - Math.abs(b - at))[0] ?? at;
      at = Math.max(at, hold);
      if (stop - at >= 0.65) turn = at;
    }

    // Who is talking, or doing.
    const moving = [p.hero, ...p.others].find((m) => m.id === talk.doer)!.gait !== 'stand';
    const near = !!listener && !isBig(cast.get(listener)!) && creatureSize(cast.get(listener)!.creatureType, cast.get(listener)!.name) > 0.8;
    const wish: ShotType = scene.wants === 'closeup' ? 'closeup' : scene.wants === 'overShoulder' && near ? 'overShoulder' : scene.wants === 'lowAngle' ? 'lowAngle' : scene.wants === 'twoShot' ? 'twoShot' : 'medium';
    const plain: ShotType[] = [wish, ...(['closeup', ...(near ? ['overShoulder'] : []), 'medium', 'twoShot', 'lowAngle'] as ShotType[]).filter((x) => x !== wish).sort((a, b) => (uses.get(a) ?? 0) - (uses.get(b) ?? 0))];
    // The other one has the thing we are talking about: both in the picture.
    const theirs = (scene.things ?? []).some((t) => t.by !== talk.doer && t.use !== 'worn' && said.includes(t.kind as RealProp));
    const wants: ShotType[] = moving ? (scene.prop === 'bike' ? ['sideTracking', 'frontTracking'] : ['frontTracking', 'sideTracking', 'twoShot']) : whole ? ['twoShot', 'lowAngle', 'medium'] : shows ? (theirs || wish === 'twoShot' || ['give', 'take', 'throw', 'catch'].includes(scene.actors.find((a) => a.id === talk.doer)!.action) ? ['twoShot', 'medium'] : ['medium', 'twoShot']) : scene.speaker === null ? ['twoShot', 'medium'] : plain;
    let from = start;
    // A new place is shown as a place first, unless there is something to see right away.
    const early = mine.find((w) => thingsIn(w.text).length);
    if (p.newPlace && i > 0 && turn - start >= 1.9 && !moving && (!early || early.start > start + 1) && (!talk.strikeAt || talk.strikeAt > start + 1)) {
      push(start, start + 0.95, ['cityWide'], 'city');
      from = start + 0.95;
    }
    const parts = Math.max(1, Math.ceil((turn - from) / 2.75));
    for (let k = 0; k < parts; k++) {
      const a = from + ((turn - from) * k) / parts, b = from + ((turn - from) * (k + 1)) / parts;
      push(a, b, k % 2 && !moving ? [shows ? 'twoShot' : 'closeup', 'medium', 'twoShot'] : wants, talk.doer);
    }
    if (turn < stop) {
      // Every so often the whole street reacts.
      const crowd = someone === 'crowd' || (!!scene.strike && ++crowds % 2 === 0 && !p.beast);
      push(turn, stop, ['reaction', 'closeup', 'medium'], crowd ? 'crowd' : listener!);
      talk.reactAt = Math.min(talk.reactAt, turn);
      if (!scene.strike) talk.reactAt = Math.max(start + 0.2, turn - 0.1);
    }
    if (final) {
      push(stop, end, ['finale'], rivalOf(scene, heroId, cast), { full: true, second: heroId });
    }
  });
  return cuts;
}
