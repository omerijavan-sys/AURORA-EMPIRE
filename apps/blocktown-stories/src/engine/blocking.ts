import type { TimedScene } from '../../shared/timeline';
import { creatureSize } from '../../shared/creatures';
import type { Action, Actor, Character, Emotion, ShotList } from '../../shared/types';

/**
 * Blocking: who stands where, which way they face, how they move and which shot
 * covers it. Worked out once per story, so any frame can be drawn on its own.
 * The street runs along x. The camera is on the +z side.
 */
export type Gait = 'stand' | 'walk' | 'run';
export type ShotKind = 'side' | 'closeup' | 'low' | 'ots' | 'reveal' | 'chase' | 'high';

export interface Mark {
  id: string;
  action: Action;
  emotion: Emotion;
  gait: Gait;
  /** 1 = looks right, -1 = looks left. */
  facing: 1 | -1;
  /** Standing people keep a street position; companions keep a distance to the hero. */
  place: { x: number } | { rel: number };
  z: number;
}

export interface ScenePlan {
  start: number;
  end: number;
  newPlace: boolean;
  dir: 1 | -1;
  gait: Gait;
  speed: number;
  heroFrom: number;
  heroTo: number;
  hero: Mark;
  others: Mark[];
  focus: string;
  speaker: string;
  shot: ShotKind;
  /** A big creature on screen, if any. */
  beast: string | null;
}

export const SPEEDS: Record<Gait, number> = { stand: 0, walk: 2.25, run: 5.4 };
const RAMP = 0.3;
const MOVES: Action[] = ['walk', 'run', 'walkAway', 'chase'];

/** Distance covered after `local` seconds, starting from a standstill. */
export const covered = (speed: number, local: number) =>
  local < RAMP ? (speed * local * local) / (2 * RAMP) : speed * (local - RAMP / 2);

export function heroX(p: ScenePlan, t: number): number {
  return p.heroFrom + p.dir * covered(p.speed, Math.max(0, Math.min(t, p.end) - p.start));
}

export function markX(p: ScenePlan, m: Mark, t: number): number {
  return 'x' in m.place ? m.place.x : heroX(p, t) + m.place.rel;
}

export const isBig = (c: Character) => creatureSize(c.creatureType, `${c.id} ${c.name}`) > 1.4;

/** How far from the hero someone stands: small things close, big things further. */
function gapFor(c: Character): number {
  if (isBig(c)) return 4;
  return { human: 1.6, robot: 1.85, ghost: 1.8, slime: 1.8, spider: 2.1, dog: 1.75, cat: 1.6, monster: 4, dragon: 4 }[c.creatureType];
}

export function planStory(shots: ShotList, times: TimedScene[]): ScenePlan[] {
  const cast = new Map(shots.characters.map((c) => [c.id, c]));
  const heroId = shots.characters[0].id;
  const plans: ScenePlan[] = [];
  /** Which side of the hero everyone on the street is on. */
  const sides = new Map<string, 1 | -1>();
  const met = new Set<string>();
  let place = '';
  let x = 0;
  let dir: 1 | -1 = 1;
  let lastEmotion: Emotion = 'happy';

  shots.scenes.forEach((scene, i) => {
    const { start, end } = times[i];
    const length = end - start;
    const prev = plans[i - 1];
    const newPlace = place !== scene.location;
    if (newPlace) {
      place = scene.location;
      x += i ? 37 : 0;
      dir = 1;
      sides.clear();
    }
    const outdoor = scene.location !== 'classroom';
    const listed = scene.actors.find((a) => a.id === heroId);
    const heroActor: Actor = listed ?? { id: heroId, action: 'idle', emotion: lastEmotion, statDelta: null };
    lastEmotion = heroActor.emotion;
    const others = scene.actors.filter((a) => a.id !== heroId && cast.has(a.id)).slice(0, 3);
    const chaser = [...sides.keys()].find((id) => cast.get(id)!.creatureType !== 'human');
    // Run from a creature and it comes after you, listed or not.
    if (chaser && heroActor.action === 'run' && !others.some((a) => a.id === chaser)) others.push({ id: chaser, action: 'chase', emotion: 'angry', statDelta: null });
    // A big creature does not vanish because one line leaves it out.
    const lurker = [...sides.keys()].find((id) => isBig(cast.get(id)!) && !others.some((a) => a.id === id));
    const listedBig = others.some((a) => isBig(cast.get(a.id)!));
    if (lurker) others.push({ id: lurker, action: 'idle', emotion: 'angry', statDelta: null });
    const big = others.find((a) => isBig(cast.get(a.id)!));
    const beast = big?.id ?? null;
    // The big one always gets the spot facing the hero.
    if (big) others.sort((a, b) => Number(b === big) - Number(a === big));

    // Running from a creature means running the other way.
    const runs = heroActor.action === 'run' || heroActor.action === 'chase' || (heroActor.action === 'walkAway' && !!chaser);
    const threat = others.find((a) => cast.get(a.id)!.creatureType !== 'human')?.id ?? chaser;
    // With a big friend, turn round too: then the camera sees both faces.
    const leads = heroActor.action === 'walk' && !!beast;
    if ((runs || leads) && threat && heroActor.action !== 'chase') {
      const side = sides.get(threat) ?? (-dir as 1 | -1);
      sides.set(threat, side);
      dir = -side as 1 | -1;
    } else if (!sides.size) dir = 1;

    const strangers = others.filter((a) => !sides.has(a.id));
    const strolls = outdoor && heroActor.action === 'idle' && ['happy', 'cool', 'love'].includes(heroActor.emotion) && !beast && ['none', 'phone', 'apple', 'pen'].includes(scene.prop)
      && (!others.length || strangers.length > 0 || scene.camera === 'tracking' || scene.camera === 'wide');
    let gait: Gait = runs ? 'run' : heroActor.action === 'walk' || heroActor.action === 'walkAway' || strolls ? 'walk' : 'stand';
    if (beast && !runs && heroActor.action !== 'walk') gait = 'stand';
    const speed = SPEEDS[gait] * (outdoor ? 1 : 0.6);
    const heroTo = x + dir * covered(speed, length);

    const marks: Mark[] = others.map((a, n) => {
      const c = cast.get(a.id)!;
      const known = sides.has(a.id);
      const side = sides.get(a.id) ?? dir;
      sides.set(a.id, side);
      const spread = [gapFor(c), 0.2, -1.5][n] ?? 0;
      const z = [isBig(c) ? -0.5 : -0.12, -2, -1.5][n];
      // Someone already walking with the hero keeps up; someone new waits ahead.
      const together = gait !== 'stand' && (known || MOVES.includes(a.action) || a.action === 'stomp' || a.action === 'fly' || a.action === 'hop' || side !== dir);
      return {
        id: a.id, action: a.action, emotion: a.emotion, z,
        gait: together ? gait : 'stand',
        facing: together ? dir : (-side as 1 | -1),
        place: together ? { rel: side * (side === dir ? spread : spread + 0.3) } : { x: heroTo + side * spread },
      };
    });
    // Whoever is no longer in the story here is out of the hero's way.
    for (const id of [...sides.keys()]) if (!others.some((a) => a.id === id) && !(id === chaser && gait === 'run')) sides.delete(id);

    const partner = marks[0];
    const facing: 1 | -1 = gait !== 'stand' ? dir : partner ? sides.get(partner.id)! : dir;
    const hero: Mark = {
      id: heroId, emotion: heroActor.emotion, gait, facing, z: 0, place: { rel: 0 },
      action: gait === 'stand' && MOVES.includes(heroActor.action) ? 'idle' : heroActor.action,
    };

    const speaker = whoSpeaks(scene.text, heroId, others, cast);
    const changed = [...scene.actors].sort((a, b) => Math.abs(b.statDelta ?? 0) - Math.abs(a.statDelta ?? 0))[0];
    const newcomer = others.find((a) => cast.get(a.id)!.creatureType !== 'human' && !met.has(a.id));
    const reveal = !!newcomer && partner.id === newcomer.id;
    others.forEach((a) => met.add(a.id));
    const roars = others.find((a) => a.action === 'roar');
    let shot = pickShot();
    // Never the same tight shot twice in a row.
    if (prev && !newPlace && shot === prev.shot && shot !== 'side' && shot !== 'chase') shot = beast ? (shot === 'ots' ? 'closeup' : 'ots') : shot === 'closeup' ? (partner && gait === 'stand' ? 'ots' : 'low') : 'side';
    if ((shot === 'ots' || shot === 'reveal') && (!partner || gait !== 'stand')) shot = 'side';

    function pickShot(): ShotKind {
      if (reveal) return 'reveal';
      if (gait === 'run') return threat && marks.some((m) => m.gait === 'run') ? 'chase' : 'side';
      if (beast && gait === 'walk') return 'chase';
      if (beast && listedBig) return roars ? 'reveal' : scene.camera === 'closeup' ? 'closeup' : 'ots';
      const delta = changed?.statDelta ?? 0;
      if (delta > 0) return i % 2 ? 'low' : 'closeup';
      if (delta < 0) return 'closeup';
      if (heroActor.action === 'fall' || scene.actors.some((a) => a.action === 'throw')) return 'side';
      if (i === shots.scenes.length - 1) return 'closeup';
      if (gait === 'walk') return scene.camera === 'lowAngle' ? 'low' : scene.camera === 'closeup' && !strangers.length ? 'closeup' : 'side';
      if (scene.camera === 'closeup' || heroActor.emotion === 'shocked') return 'closeup';
      if (scene.camera === 'lowAngle') return 'low';
      if (scene.camera === 'topDown') return 'high';
      if (scene.camera === 'overShoulder' || (partner && i % 3 === 1)) return 'ots';
      return 'side';
    }

    const focus = changed?.statDelta ? changed.id
      : shot === 'reveal' ? beast ?? partner.id
      : shot === 'closeup' && !listed && partner ? partner.id
      : shot === 'closeup' && speaker !== heroId ? speaker
      : heroId;
    plans.push({ start, end, newPlace, dir, gait, speed, heroFrom: x, heroTo, hero, others: marks, focus, speaker, shot, beast });
    x = heroTo;
  });
  return plans;
}

/** The narrator is the hero, except when a line quotes somebody else. */
function whoSpeaks(text: string, hero: string, others: Actor[], cast: Map<string, Character>): string {
  if (!others.length || !/["“”]/.test(text)) return hero;
  if (/\bI (say|said|ask|asked|tell|told|shout|shouted|yell|yelled|whisper|whispered|reply|replied|think|thought)\b/i.test(text)) return hero;
  const named = others.find((a) => text.toLowerCase().includes(cast.get(a.id)!.name.toLowerCase()));
  return (named ?? others[0]).id;
}
