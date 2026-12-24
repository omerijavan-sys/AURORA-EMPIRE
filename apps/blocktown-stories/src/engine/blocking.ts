import type { TimedScene } from '../../shared/timeline';
import { creatureSize } from '../../shared/creatures';
import { INDOORS, type Action, type Actor, type Character, type Emotion, type ShotList } from '../../shared/types';

/**
 * Blocking: who stands where, which way they face and how they move. Worked out once per story, so any frame can be drawn on its own.
 * The street runs along x. The camera is on the +z side.
 */
export type Gait = 'stand' | 'walk' | 'run' | 'ride';

export interface Mark {
  id: string;
  action: Action;
  emotion: Emotion;
  gait: Gait;
  /** 1 = looks right, -1 = looks left. */
  facing: 1 | -1;
  /** Standing people keep a street position; companions keep a distance to the hero. */
  place: { x: number; /** On the move: units per second along the street. */ v?: number } | { rel: number };
  z: number;
  /** Dialogue: this action is an answer. Until the plan's reactAt they just listen. */
  answers?: boolean;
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
  /** A creature is seen for the first time. */
  reveal: boolean;
  /** A big creature on screen, if any. */
  beast: string | null;
  /** Dialogue only. */
  talk?: {
    /** Who does the talking or the doing, and who it is aimed at. */
    doer: string; listener: string | null;
    strikeAt: number | null; reactAt: number;
    /** Where standing and lying things are. */
    spots: Map<string, { x: number; z: number }>;
  };
}

export const SPEEDS: Record<Gait, number> = { stand: 0, walk: 2.25, run: 5.4, ride: 4.4 };
const RAMP = 0.3;
const MOVES: Action[] = ['walk', 'run', 'walkAway', 'chase'];

/** Distance covered after `local` seconds, starting from a standstill. */
export const covered = (speed: number, local: number) =>
  local < RAMP ? (speed * local * local) / (2 * RAMP) : speed * (local - RAMP / 2);

export function heroX(p: ScenePlan, t: number): number {
  return p.heroFrom + p.dir * covered(p.speed, Math.max(0, Math.min(t, p.end) - p.start));
}

export function markX(p: ScenePlan, m: Mark, t: number): number {
  if ('rel' in m.place) return heroX(p, t) + m.place.rel;
  return m.place.x + (m.place.v ? Math.sign(m.place.v) * covered(Math.abs(m.place.v), Math.max(0, Math.min(t, p.end) - p.start)) : 0);
}

export const isBig = (c: Character) => creatureSize(c.creatureType, `${c.id} ${c.name}`) > 1.4;

/** How far from the hero someone stands: small things close, big things further. */
export function gapFor(c: Character): number {
  if (isBig(c)) return 4;
  return { human: 2, robot: 2.1, ghost: 2, slime: 2, spider: 2.3, dog: 1.9, cat: 1.8, monster: 4, dragon: 4 }[c.creatureType];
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
    const newPlace = place !== scene.location;
    if (newPlace) {
      place = scene.location;
      x += i ? 40 : 0;
      dir = 1;
      sides.clear();
    }
    const outdoor = !INDOORS.has(scene.location);
    const listed = scene.actors.find((a) => a.id === heroId);
    const heroActor: Actor = listed ?? { id: heroId, action: 'idle', emotion: lastEmotion, statDelta: null };
    lastEmotion = heroActor.emotion;
    const others = scene.actors.filter((a) => a.id !== heroId && cast.has(a.id)).slice(0, 3);
    const chaser = [...sides.keys()].find((id) => cast.get(id)!.creatureType !== 'human');
    // Run from a creature and it comes after you, listed or not.
    if (chaser && heroActor.action === 'run' && !others.some((a) => a.id === chaser)) others.push({ id: chaser, action: 'chase', emotion: 'angry', statDelta: null });
    // A big creature does not vanish because one line leaves it out.
    const lurker = [...sides.keys()].find((id) => isBig(cast.get(id)!) && !others.some((a) => a.id === id));
    if (lurker) others.push({ id: lurker, action: 'idle', emotion: 'angry', statDelta: null });
    const big = others.find((a) => isBig(cast.get(a.id)!));
    const beast = big?.id ?? null;
    // The big one always gets the spot facing the hero.
    if (big) others.sort((a, b) => Number(b === big) - Number(a === big));

    // The two behind the hero keep their places, so nobody changes places for no reason.
    const row = plans.at(-1)?.others.map((m) => m.id) ?? [];
    if (others.length === 3 && (row[1] === others[2].id || row[2] === others[1].id)) others.push(others.splice(1, 1)[0]);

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
      && (!others.length || strangers.length > 0 || ['sideTracking', 'frontTracking', 'cityWide'].includes(scene.shotType));
    let gait: Gait = runs ? 'run' : heroActor.action === 'walk' || heroActor.action === 'walkAway' || strolls ? 'walk' : 'stand';
    if (beast && !runs && heroActor.action !== 'walk') gait = 'stand';
    // People stop to talk.
    if (!runs && /["“”]/.test(scene.text)) gait = 'stand';
    const speed = SPEEDS[gait] * (outdoor ? 1 : 0.6);
    const heroTo = x + dir * covered(speed, length);

    const marks: Mark[] = others.map((a, n) => {
      const c = cast.get(a.id)!;
      const known = sides.has(a.id);
      const side = sides.get(a.id) ?? dir;
      sides.set(a.id, side);
      const spread = [gapFor(c), 0.2, -1.9][n] ?? 0;
      const z = [isBig(c) ? -0.5 : -0.12, -2, isBig(cast.get(others[0].id)!) ? -2.5 : -2.05][n];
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
    const focus = changed?.statDelta ? changed.id
      : reveal ? beast ?? partner.id
      : !listed && partner ? partner.id
      : speaker;
    plans.push({ start, end, newPlace, dir, gait, speed, heroFrom: x, heroTo, hero, others: marks, focus, speaker, reveal, beast });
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
