import {
  ACCESSORIES, ACTIONS, CAMERA_MOVES, CREATURES, DECALS, EMOTIONS, HAIR_STYLES, HERO, LOCATIONS, PROPS, SHOT_TYPES, TRANSITIONS,
  type Actor, type Character, type ShotList, type ShotType, type Scene, type Stat,
} from './types';
import { digitsFromWords, directOffline, spokenDelta } from './director';
import { CREATURE_COLORS, creatureIn } from './creatures';
import { STAT_COLOR } from './stat';
import { splitWords } from './text';

/** Parses model output as JSON, fixing the usual mistakes first. Throws if it still fails. */
export function repairJson(raw: string): unknown {
  let s = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const start = s.indexOf('{');
  if (start < 0) throw new Error('No JSON object in reply');
  s = s.slice(start);
  try { return JSON.parse(s); } catch { /* repair below */ }

  let out = '';
  const stack: string[] = [];
  let inString = false;
  let escaped = false;
  for (const ch of s) {
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      out += ch === '\n' ? '\\n' : ch;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') stack.push('}');
    else if (ch === '[') stack.push(']');
    else if (ch === '}' || ch === ']') {
      out = out.replace(/,\s*$/, '');
      stack.pop();
      out += ch;
      if (!stack.length) break; // ignore anything after the object
      continue;
    }
    out += ch;
  }
  if (inString) out += '"';
  out = out.replace(/[,:]\s*$/, '');
  out += stack.reverse().join('');
  out = out
    .replace(/}\s*{/g, '},{')
    .replace(/,(\s*[}\]])/g, '$1')
    .replace(/:\s*\+(\d)/g, ': $1'); // "+500" is not valid JSON
  return JSON.parse(out);
}

const pick = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => {
  const s = String(v ?? '').toLowerCase().replace(/[^a-z]/g, '');
  return list.find((x) => x.toLowerCase() === s) ?? fallback;
};
/** Other names a director may use for a shot. */
const SHOT_NAMES: Record<string, ShotType> = {
  drone: 'aerial', establishing: 'aerial', wide: 'cityWide', tracking: 'sideTracking', topdown: 'highAngle', reveal: 'craneReveal', crane: 'craneReveal',
  overtheshoulder: 'overShoulder', closeupface: 'closeup', extremecloseup: 'closeup', dollyzoom: 'pushIn', reactioncutaway: 'reaction', dutch: 'dutchTilt',
};
const shotType = (v: unknown, fallback: ShotType) => pick(v, SHOT_TYPES, SHOT_NAMES[String(v ?? '').toLowerCase().replace(/[^a-z]/g, '')] ?? fallback);
const color = (v: unknown, fallback: string) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim() : fallback);
const num = (v: unknown, fallback: number) => {
  const n = typeof v === 'string' ? Number(v.replace(/[,+\s]/g, '')) : v;
  return typeof n === 'number' && Number.isFinite(n) ? Math.round(Math.max(-1e7, Math.min(1e7, n))) : fallback;
};
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

/** True when a story has something to count; otherwise nothing floats above heads. */
export function storyHasStat(script: string): boolean {
  return /\d{2,}|[$€£¥]|\b(above|over) (\w+ ){0,2}heads?\b|\b(level|score|counter|meter|points?|dollars?|coins?|money|cm|inch(es)?|feet|hearts?|followers?|years?)\b|\b(plus|minus) \d/i.test(digitsFromWords(script));
}

function statFrom(raw: unknown): Stat | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  const value = num(s.value, NaN);
  if (Number.isNaN(value)) return null;
  const clean = (v: unknown, max: number) => (typeof v === 'string' && !/^(null|none)$/i.test(v.trim()) ? [...v.trim()].slice(0, max).join('') : '');
  const picked = color(s.color, STAT_COLOR);
  // Red is what a loss looks like, so a total is never drawn in it.
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(picked.slice(i, i + 2), 16));
  return { label: clean(s.label, 14), value, color: (r > 180 && g < 100 && b < 100) || (g > 170 && r < 130 && b < 150) ? STAT_COLOR : picked, icon: clean(s.icon, 3) };
}

export function character(raw: unknown, i: number): Character {
  const c = obj(raw);
  const id = String(c.id || c.name || `npc${i}`).slice(0, 40);
  const name = String(c.name || id).slice(0, 40);
  // A character called "Monster" is a monster even if the director forgot to say so.
  const given = pick(c.creatureType, CREATURES, 'human');
  const creatureType = given !== 'human' ? given : creatureIn(name) ?? creatureIn(id) ?? 'human';
  const base: Character = { ...HERO, id, name, creatureType, shirtColor: creatureType !== 'human' ? CREATURE_COLORS[creatureType] : ['#ff5a4d', '#34c759', '#ffb020', '#8e4ec6'][i % 4], pantsColor: '#3a4a6b', hairColor: ['#2b1b12', '#e8b04a', '#8b3a2a'][i % 3], hairStyle: HAIR_STYLES[(i + 1) % 6], decal: (['hoodie', 'lightning', 'heart', 'plain'] as const)[i % 4] };
  const shirt = color(c.shirtColor, base.shirtColor);
  const dark = /^#([0-3][0-9a-f]){3}$/i.test(shirt);
  return {
    id, name, creatureType,
    shirtColor: shirt,
    pantsColor: color(c.pantsColor, base.pantsColor),
    hairColor: color(c.hairColor, base.hairColor),
    hairStyle: pick(c.hairStyle, HAIR_STYLES, base.hairStyle),
    skin: color(c.skin, base.skin),
    accessory: pick(c.accessory, ACCESSORIES, base.accessory),
    stat: statFrom(c.stat),
    decal: pick(c.decal, DECALS, dark ? 'hoodie' : base.decal),
  };
}

/**
 * The number on screen must match the voice: when a beat says "plus five thousand",
 * that change happens on that beat, even if the director put it a shot early or late.
 */
function matchSpokenNumbers(scenes: Scene[], characters: Character[]) {
  const counted = new Set(characters.filter((c) => c.stat).map((c) => c.id));
  if (!counted.size) return;
  const said = scenes.map((s) => spokenDelta(s.text));
  // Once the narration counts out loud, a change nobody says is made up.
  if (said.some(Boolean)) {
    scenes.forEach((scene, i) => {
      for (const actor of scene.actors) {
        const heard = [said[i], said[i - 1], said[i + 1]].some((v) => v && Math.abs(v) === Math.abs(actor.statDelta ?? 0));
        if (!said[i] && !heard) actor.statDelta = null;
      }
    });
  }
  said.forEach((value, i) => {
    if (!value) return;
    let owner: string | undefined;
    for (const j of [i, i + 1, i - 1]) {
      // Do not take a change away from a neighbour that says its own number.
      if (j !== i && said[j]) continue;
      for (const actor of scenes[j]?.actors ?? []) {
        if (!actor.statDelta || (j !== i && Math.abs(actor.statDelta) !== Math.abs(value))) continue;
        owner ??= actor.id;
        actor.statDelta = null;
      }
    }
    const id = owner ?? (counted.has(characters[0].id) ? characters[0].id : [...counted][0]);
    let actor = scenes[i].actors.find((a) => a.id === id);
    if (!actor) scenes[i].actors.unshift((actor = { id, action: 'idle', emotion: value > 0 ? 'cool' : 'sad', statDelta: null }));
    actor.statDelta = value;
  });
}

/** A creature the script keeps talking about must be on screen, as that creature. */
function addMissingCreatures(scenes: Scene[], characters: Character[]) {
  const spoken = scenes.map((s) => new Set(s.text.split(/[^A-Za-z-]+/).map((w) => creatureIn(w)).filter((k) => k !== null)));
  for (const type of new Set(spoken.flatMap((s) => [...s]))) {
    const beats = spoken.flatMap((s, i) => (s.has(type) ? [i] : []));
    let who = characters.find((c) => c.creatureType === type);
    // One passing mention ("my hat looks like a cat") is not a character.
    if (!who && beats.length < 2) continue;
    if (!who) {
      who = { ...HERO, id: type, name: type[0].toUpperCase() + type.slice(1), creatureType: type, shirtColor: CREATURE_COLORS[type], stat: null };
      characters.push(who);
    }
    if (scenes.some((s) => s.actors.some((a) => a.id === who.id))) continue;
    beats.forEach((i, n) => {
      scenes[i].actors = [...scenes[i].actors.slice(0, 3), { id: who.id, action: n ? 'chase' : 'roar', emotion: 'angry', statDelta: null }];
    });
  }
}

/** The amount the story says the hero starts with ("I am 120 centimeters tall"). */
function statedStart(beats: string[], stat: Stat): number {
  const unit = stat.icon === '$' || stat.label === '$' ? 'dollars?' : /^cm$|centimet/i.test(stat.label) ? '(?:cm\\b|centimet)' : stat.label.replace(/s$/i, '').replace(/[^a-z]/gi, '');
  if (!unit) return 0;
  for (const beat of beats) {
    if (spokenDelta(beat)) break;
    const m = digitsFromWords(beat.toLowerCase()).replace(/(\d),(?=\d{3})/g, '$1').match(new RegExp(`\\$(\\d+)|(\\d+)[\\s-]*${unit}`, 'i'));
    if (m) return Number(m[1] ?? m[2]);
  }
  return 0;
}

/**
 * Turns anything the director returns into a valid shot list whose scene texts
 * are exactly the given beats (so captions always match the script).
 */
export function normalizeShotList(raw: unknown, beats: string[]): ShotList {
  const r = obj(raw);
  const fallback = directOffline(beats);
  const rawChars = Array.isArray(r.characters) ? r.characters : [];
  const chars = rawChars.map(character).slice(0, 8);
  if (!chars.length) chars.push(...fallback.characters);

  // The first character (or one called "hero") is always the fixed hero design.
  let heroIndex = chars.findIndex((c) => /hero|^me$/i.test(c.id) || /^me$|hero/i.test(c.name));
  if (heroIndex < 0) heroIndex = 0;
  const old = chars.splice(heroIndex, 1)[0];
  const hero: Character = { ...HERO, id: old.id, name: /hero/i.test(old.name) ? HERO.name : old.name, stat: old.stat, creatureType: pick(obj(rawChars[heroIndex]).creatureType, CREATURES, 'human') };
  chars.unshift(hero);
  const seen = new Set<string>();
  const characters = chars.filter((c) => !seen.has(c.id) && seen.add(c.id));
  if (!storyHasStat(beats.join(' '))) characters.forEach((c) => (c.stat = null));
  const lead = characters[0];
  if (lead.stat && lead.stat.value === 0) lead.stat = { ...lead.stat, value: statedStart(beats, lead.stat) };
  const counted = new Set(characters.filter((c) => c.stat).map((c) => c.id));
  const findId = (v: unknown) => {
    const s = String(v ?? '').toLowerCase();
    return characters.find((c) => c.id.toLowerCase() === s || c.name.toLowerCase() === s)?.id;
  };

  const rawScenes = (Array.isArray(r.scenes) ? r.scenes : []).map(obj);
  const words = (t: unknown) => splitWords(String(t ?? '')).join(' ').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '');
  const scenes: Scene[] = beats.map((text, i) => {
    // Same count: match by order. Otherwise by text, then by relative position.
    const s = obj(
      rawScenes.length === beats.length
        ? rawScenes[i]
        : rawScenes.find((x) => words(x.text) === words(text)) ?? rawScenes[Math.floor((i * rawScenes.length) / beats.length)],
    );
    const fb = fallback.scenes[i];
    const actors: Actor[] = [];
    for (const a of (Array.isArray(s.actors) ? s.actors : []).map(obj)) {
      const id = findId(a.id);
      if (!id || actors.some((x) => x.id === id)) continue;
      actors.push({ id, action: pick(a.action, ACTIONS, 'idle'), emotion: pick(a.emotion, EMOTIONS, 'happy'), statDelta: counted.has(id) ? num(a.statDelta, 0) || null : null });
    }
    if (!actors.length) actors.push({ ...fb.actors[0], id: characters[0].id, statDelta: null });
    return {
      text,
      location: pick(s.location, LOCATIONS, fb.location),
      actors: actors.slice(0, 4),
      prop: pick(s.prop, PROPS, fb.prop),
      shotType: shotType(s.shotType ?? s.camera, fb.shotType),
      cameraMove: pick(s.cameraMove, CAMERA_MOVES, fb.cameraMove),
      focusCharacter: findId(s.focusCharacter) ?? pick(s.focusCharacter, ['crowd', 'city'], actors[0].id as 'crowd'),
      secondaryCharacter: findId(s.secondaryCharacter) ?? null,
      duration: Math.max(1.2, Math.min(2.8, Number(s.duration) || fb.duration)),
      transition: pick(s.transition, TRANSITIONS, 'cut'),
    };
  });
  addMissingCreatures(scenes, characters);
  matchSpokenNumbers(scenes, characters);
  return { title: String(r.title || fallback.title).slice(0, 100), characters, scenes };
}
