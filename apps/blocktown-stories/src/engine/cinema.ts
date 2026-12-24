import { creatureSize } from '../../shared/creatures';
import type { TimedScene } from '../../shared/timeline';
import { INDOORS, type CameraMove, type Location, type ShotList, type ShotType, type Transition, type Word } from '../../shared/types';
import type { ScenePlan } from './blocking';

/**
 * The editor. Cuts every scene into short shots and decides what each one looks
 * at. The director's wishes come first, but the rules always win: nothing holds
 * longer than MAX_SHOT, no shot type twice running, and the city, the crowd and
 * other people get their share of the film.
 */
export const MAX_SHOT = 2.85;
const MIN_SHOT = 0.8;
const PACE = 2.3;
/** Shots about the place and its people rather than the hero. */
export const CITY_SHOTS: ReadonlySet<ShotType> = new Set(['aerial', 'cityWide', 'crowdPan', 'reaction', 'pov']);
/** Two of these in a row look like the same shot. */
const FACES: ReadonlySet<ShotType> = new Set(['closeup', 'pushIn', 'whipPan']);
const CITY_SHARE = 0.27;
const SIDE_SHARE = 0.27;

export type Mood = 'laugh' | 'gasp' | 'cheer' | 'mixed';
export interface Cut {
  start: number;
  end: number;
  scene: number;
  type: ShotType;
  move: CameraMove;
  /** A character id, or 'crowd' or 'city'. */
  focus: string;
  second: string | null;
  transition: Transition;
  /** Counts up per shot type, so a repeated type is framed differently. */
  variant: number;
  /** What is on screen. A classroom is introduced by its school from outside. */
  place: Location;
  mood: Mood;
  /** Story time at which the action slows down for half a second. */
  slow: number | null;
  /** Dialogue: head to toe, because something happens to the whole body. */
  full?: boolean;
  /** Something is done to somebody: both are in the picture, however close it is. */
  both?: boolean;
}
export interface StatChange { id: string; at: number; delta: number; scene: number }

/** When each number changes: on the word that says so, if there is one. */
export function statChanges(shots: ShotList, times: TimedScene[], words: Word[]): StatChange[] {
  return shots.scenes.flatMap((scene, i) => {
    const { start, end } = times[i];
    const said = words.find((w) => w.start >= start - 0.15 && w.start < end && /^["'“(]*(plus|minus|[+-]\d)/i.test(w.text));
    const at = said ? Math.max(start, Math.min(said.start + 0.1, end - 0.5)) : start + Math.min(0.55, (end - start) * 0.3);
    return scene.actors.flatMap((a) => (a.statDelta ? [{ id: a.id, at, delta: a.statDelta, scene: i }] : []));
  });
}

/** Cuts a stretch of time into shots of a watchable length, on the start of a word where possible. */
export function split(from: number, to: number, words: Word[], first = PACE): number[] {
  const marks = [from];
  let left = Math.max(1, Math.ceil((to - from) / PACE - 0.1));
  while (left > 1) {
    const at = marks[marks.length - 1];
    const even = (to - at) / left;
    const ideal = at + (marks.length === 1 ? Math.max(even * 0.8, Math.min(even * 1.2, first)) : even);
    const fits = (x: number) => x - at >= 1.1 && x - at <= MAX_SHOT && to - x >= (left - 1) * 1.1 && to - x <= (left - 1) * MAX_SHOT;
    const word = words.map((w) => w.start - 0.06).filter((x) => fits(x) && Math.abs(x - ideal) < 0.45).sort((a, b) => Math.abs(a - ideal) - Math.abs(b - ideal))[0];
    marks.push(word ?? ideal);
    left--;
  }
  return [...marks, to];
}

/** A room is introduced by the street it is in. */
const OUTSIDE: Partial<Record<Location, Location>> = { classroom: 'schoolyard', home: 'suburb', bakery: 'town' };
export const MOVES: Record<ShotType, CameraMove> = {
  aerial: 'crane', cityWide: 'push', crowdPan: 'pan', sideTracking: 'track', frontTracking: 'track', overShoulder: 'push', twoShot: 'push', closeup: 'push', statInsert: 'push',
  lowAngle: 'push', highAngle: 'crane', reaction: 'static', pushIn: 'push', craneReveal: 'crane', whipPan: 'whip', pov: 'track', dutchTilt: 'push', orbit: 'orbit', medium: 'push', finale: 'static',
};
const ANY: ShotType[] = ['closeup', 'crowdPan', 'lowAngle', 'whipPan', 'pushIn', 'cityWide', 'highAngle', 'craneReveal', 'dutchTilt', 'reaction'];

interface Slot { start: number; end: number; wants: ShotType[]; fixed?: ShotType; focus?: string; slow?: number }

/** From down here a falling hero is only a pair of shoes. */
const LOW = new Set<ShotType>(['lowAngle', 'orbit', 'dutchTilt', 'frontTracking']);

export function editStory(shots: ShotList, times: TimedScene[], plans: ScenePlan[], words: Word[]): Cut[] {
  const cast = new Map(shots.characters.map((c) => [c.id, c]));
  const changes = statChanges(shots, times, words);
  const cuts: Cut[] = [];
  const uses = new Map<ShotType, number>();
  let sideTime = 0;
  let places = 0;

  shots.scenes.forEach((scene, i) => {
    const p = plans[i];
    const { start, end } = times[i];
    const hero = p.hero;
    const partner = p.others[0];
    const partnerSpec = partner && cast.get(partner.id)!;
    const tiny = !!partnerSpec && partnerSpec.creatureType !== 'human' && creatureSize(partnerSpec.creatureType, `${partnerSpec.id} ${partnerSpec.name}`) < 0.75;
    const change = changes.find((c) => c.scene === i);
    const outdoor = !INDOORS.has(scene.location);
    const talking = !!partner && !p.beast && /["“”]/.test(scene.text);
    const falls = hero.action === 'fall' || hero.action === 'facepalm';
    const weak = falls || hero.emotion === 'embarrassed' || hero.emotion === 'sad' || (change?.delta ?? 0) < 0;
    const strong = hero.emotion === 'cool' || hero.action === 'celebrate' || (change?.delta ?? 0) > 0;
    const mood: Mood = p.beast || hero.emotion === 'shocked' ? 'gasp' : weak ? 'laugh' : strong ? 'cheer' : i % 2 ? 'gasp' : 'mixed';

    /** What suits this moment, best first. */
    const suits = (): ShotType[] => {
      if (p.reveal && p.beast) return ['craneReveal', 'pov', 'reaction', 'lowAngle', 'dutchTilt', 'closeup'];
      if (p.gait === 'run') return ['frontTracking', 'sideTracking', 'dutchTilt', 'reaction', 'cityWide', 'closeup'];
      if (p.beast) return ['overShoulder', 'pov', 'lowAngle', 'dutchTilt', 'reaction', 'closeup', 'craneReveal'];
      if (talking) return ['overShoulder', 'twoShot', 'closeup', 'reaction', 'pov'];
      if (weak) return ['highAngle', 'reaction', 'closeup', 'pushIn', 'crowdPan'];
      if (hero.emotion === 'shocked') return ['pushIn', 'closeup', 'reaction', 'whipPan', 'dutchTilt', 'pov'];
      if (/\b(crowd|every(one|body)|people|town|city|streets?|neighbou?rs|class|whole|all of them)\b/i.test(scene.text)) return ['crowdPan', 'cityWide', 'reaction', 'whipPan', 'closeup'];
      if (strong) return ['lowAngle', 'orbit', 'reaction', 'closeup', 'crowdPan'];
      if (hero.emotion === 'angry') return ['dutchTilt', 'closeup', 'overShoulder', 'reaction'];
      if (hero.emotion === 'love') return ['closeup', 'twoShot', 'orbit', 'pov'];
      if (p.gait === 'walk') return ['sideTracking', 'frontTracking', 'crowdPan', 'closeup', 'cityWide', 'whipPan'];
      return partner ? ['twoShot', 'overShoulder', 'closeup', 'whipPan', 'reaction', 'pushIn', 'pov'] : ['closeup', 'crowdPan', 'pushIn', 'cityWide', 'orbit', 'craneReveal'];
    };
    const possible = (type: ShotType): boolean => {
      if (type === 'statInsert' || type === 'medium' || type === 'finale') return false;
      if (type === 'aerial') return p.newPlace && cuts.at(-1)?.scene !== i;
      if (type === 'overShoulder') return !!partner && p.gait === 'stand' && !tiny;
      if (type === 'twoShot') return !!partner && !p.beast && ('rel' in partner.place || p.gait === 'stand');
      if (type === 'pov') return !!partner && p.gait === 'stand';
      if (type === 'frontTracking' || type === 'sideTracking') return p.gait !== 'stand';
      if (type === 'highAngle') return !p.beast;
      return true;
    };

    // Lay out the slots: a changing number gets its own shot, followed by somebody's reaction.
    const slots: Slot[] = [];
    const fill = (from: number, to: number, wants: ShotType[], first?: number) => {
      if (to - from < 0.05) return;
      const marks = split(from, to, words, first);
      for (let k = 0; k + 1 < marks.length; k++) slots.push({ start: marks[k], end: marks[k + 1], wants });
    };
    if (change) {
      const from = change.at - 0.3 - start < MIN_SHOT ? start : change.at - 0.3;
      let to = Math.min(end, Math.max(change.at + 0.95, from + 1), from + MAX_SHOT);
      if (end - to < MIN_SHOT) to = end - from <= MAX_SHOT ? end : end - MIN_SHOT;
      if (from > start) fill(start, from, suits(), scene.duration);
      slots.push({ start: from, end: to, wants: [], fixed: 'statInsert', focus: change.id, slow: Math.abs(change.delta) > 0 ? change.at : undefined });
      if (to < end) {
        const react = end - to < MIN_SHOT + 1.25 ? Math.min(end, to + MAX_SHOT) : to + 1.2;
        slots.push({ start: to, end: react, wants: ['reaction'] });
        fill(react, end, change.delta > 0 ? ['orbit', 'lowAngle', 'closeup', 'cityWide'] : ['highAngle', 'closeup', 'crowdPan']);
      }
    } else fill(start, end, suits(), scene.duration);

    slots.forEach((slot, k) => {
      const n = cuts.length;
      const length = slot.end - slot.start;
      const last = cuts.at(-1);
      let wants = [...slot.wants];
      if (!slot.fixed && !(slot.wants.length === 1 && slot.wants[0] === 'reaction')) {
        const arrival = p.newPlace && k === 0;
        // The opening always sets out the town, its people, then the hero.
        const opening: ShotType[][] = [['aerial'], ['crowdPan', 'cityWide'], ['sideTracking', 'frontTracking', 'twoShot'], ['closeup']];
        if (n < 4 && !p.reveal) wants = [...opening[n], ...wants];
        else if (arrival) wants = [...(places % 2 && outdoor ? ['cityWide', 'aerial'] as const : ['aerial', 'cityWide'] as const), ...wants];
        // A conversation is always seen from both sides; otherwise the director's wish comes first.
        else if (k === (p.newPlace ? 1 : 0) && !p.reveal && !talking && !(hero.action === 'fall' && LOW.has(scene.shotType))) wants = [scene.shotType, ...wants];
        if (i === shots.scenes.length - 1 && k === slots.length - 1 && !p.beast) wants = ['closeup', 'pushIn', 'craneReveal'];
        if (arrival) places++;
        // The number changed on the last word of the line before: now see what people think of it.
        else if (last?.type === 'statInsert') wants = ['reaction'];
      }
      const recent = cuts.slice(-3).map((c) => c.type);
      const needCity = cuts.filter((c) => CITY_SHOTS.has(c.type)).length < CITY_SHARE * (n + 1);
      const score = (type: ShotType, rank: number) => rank
        + (type === last?.type ? 1000 : 0) + (recent.includes(type) ? 3 : 0) + (FACES.has(type) && FACES.has(last?.type as ShotType) ? 8 : 0) + (uses.get(type) ?? 0) * 0.4
        + (type === 'sideTracking' && n >= 4 && sideTime + length > SIDE_SHARE * slot.end ? 60 : 0)
        + (needCity && n >= 4 && CITY_SHOTS.has(type) ? -4 : 0);
      const list = [...new Set([...wants, ...ANY])].filter(possible);
      const type = slot.fixed ?? list.map((x, rank) => ({ x, s: score(x, rank) })).sort((a, b) => a.s - b.s)[0].x;
      const variant = uses.get(type) ?? 0;
      uses.set(type, variant + 1);
      if (type === 'sideTracking') sideTime += length;

      const human = partnerSpec?.creatureType === 'human';
      const wished = scene.focusCharacter !== hero.id && p.others.some((m) => m.id === scene.focusCharacter) ? scene.focusCharacter : null;
      const focus = slot.focus
        ?? (type === 'aerial' || type === 'cityWide' ? 'city'
          : type === 'crowdPan' ? 'crowd'
          : type === 'reaction' ? (human && variant % 2 === 0 ? partner.id : 'crowd')
          : type === 'pov' || type === 'whipPan' ? partner?.id ?? hero.id
          : type === 'overShoulder' ? (variant % 2 ? hero.id : partner.id)
          : type === 'lowAngle' && p.beast ? p.beast
          : type === 'frontTracking' || type === 'sideTracking' || type === 'orbit' || type === 'highAngle' ? hero.id
          : (type === 'closeup' || type === 'pushIn') && k === 0 && wished && !p.beast ? wished
          : type === 'craneReveal' && p.beast ? p.beast
          : p.focus === p.beast ? hero.id : p.focus);
      // Shots that frame people can move the way the director asks; the others have one natural move.
      const free = type === 'closeup' || type === 'twoShot' || type === 'overShoulder' || type === 'reaction';
      const move = free && k === 0 && ['static', 'push', 'pull'].includes(scene.cameraMove) ? scene.cameraMove : MOVES[type];
      const big = p.reveal && type === 'craneReveal';
      cuts.push({
        start: slot.start, end: slot.end, scene: i, type, move,
        focus, second: partner?.id ?? null, variant, mood: type === 'reaction' && last?.type === 'statInsert' ? last.mood : mood,
        transition: type === 'whipPan' || (k === 0 && n > 3 && scene.transition === 'whip' && last?.transition !== 'whip') ? 'whip' : 'cut',
        place: type === 'aerial' && !outdoor ? OUTSIDE[scene.location] ?? 'town' : scene.location,
        slow: slot.slow ?? (big ? slot.start + 0.5 : falls && k === 0 ? slot.start + 0.3 : null),
      });
    });
  });
  return cuts;
}

/** Slow motion: the action runs at 0.7 speed for half a second. The next cut hides the lost time. */
export function actionTime(cut: Cut, t: number): number {
  return cut.slow === null ? t : t - 0.3 * Math.max(0, Math.min(0.5, t - cut.slow));
}

export interface CutReport { rules: Array<{ text: string; ok: boolean }>; ok: boolean }

/** Checks the finished edit. `away` says for each shot whether the hero is small or out of the picture. */
export function checkCuts(cuts: Cut[], away: boolean[], talk = cuts.at(-1)?.type === 'finale'): CutReport {
  const total = cuts.at(-1)?.end ?? 0;
  const longest = Math.max(...cuts.map((c) => c.end - c.start));
  const types = new Set(cuts.map((c) => c.type)).size;
  const needed = Math.min(6, Math.max(2, Math.floor(total / 5)));
  const twice = cuts.filter((c, i) => i && c.type === cuts[i - 1].type).length;
  const side = cuts.filter((c) => c.type === 'sideTracking').reduce((n, c) => n + c.end - c.start, 0) / total;
  const city = cuts.filter((c, i) => away[i] && CITY_SHOTS.has(c.type)).length / cuts.length;
  const rules = [
    { text: `Longest shot ${longest.toFixed(1)}s (limit 3s)`, ok: longest <= 3 },
    { text: `${types} different shot types (need ${needed})`, ok: types >= needed },
    { text: twice ? `${twice} shot types repeated back to back` : 'No shot type twice in a row', ok: !twice },
    { text: `Side tracking ${Math.round(side * 100)}% of the time (limit 30%)`, ok: side <= 0.3 },
    // In a dialogue the camera stays with the people who talk.
    ...(talk ? [] : [{ text: `City, crowd or others instead of the hero in ${Math.round(city * 100)}% of shots (need 20%)`, ok: city >= 0.2 }]),
  ];
  if (cuts.at(-1)?.type === 'finale') rules.push({ text: `The end holds on both rivals for ${(cuts.at(-1)!.end - cuts.at(-1)!.start).toFixed(1)}s (need 1.5s)`, ok: cuts.at(-1)!.end - cuts.at(-1)!.start >= 1.5 });
  return { rules, ok: rules.every((r) => r.ok) };
}

export const describeCut = (c: Cut) => `${c.start.toFixed(1)}-${c.end.toFixed(1)}s  ${(c.end - c.start).toFixed(1)}s  ${c.type} (${c.move}) on ${c.focus}${c.transition === 'whip' ? ', whip' : ''}${c.slow !== null ? ', slow motion' : ''}`;
