import {
  ACCESSORIES, ACTIONS, CAMERAS, DECALS, EMOTIONS, HAIR_STYLES, HERO, LOCATIONS, PROPS,
  type Actor, type Character, type ShotList, type Scene,
} from './types';
import { directOffline, spokenDelta } from './director';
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
const color = (v: unknown, fallback: string) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim() : fallback);
const num = (v: unknown, fallback: number) => {
  const n = typeof v === 'string' ? Number(v.replace(/[,+\s]/g, '')) : v;
  return typeof n === 'number' && Number.isFinite(n) ? Math.round(Math.max(-1e7, Math.min(1e7, n))) : fallback;
};
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

function character(raw: unknown, i: number): Character {
  const c = obj(raw);
  const id = String(c.id || c.name || `npc${i}`).slice(0, 40);
  const name = String(c.name || id).slice(0, 40);
  const isGrandma = /grand(ma|mother)|granny|nana/i.test(`${id} ${name}`);
  const base: Character = isGrandma
    ? { ...HERO, id, name, shirtColor: '#8e4ec6', pantsColor: '#6b3a9c', hairColor: '#f2f2f2', hairStyle: 'bun', accessory: 'pearls', decal: 'dress', score: 99000 }
    : { ...HERO, id, name, shirtColor: ['#ff5a4d', '#34c759', '#ffb020', '#8e4ec6'][i % 4], pantsColor: '#3a4a6b', hairColor: ['#2b1b12', '#e8b04a', '#8b3a2a'][i % 3], hairStyle: HAIR_STYLES[(i + 1) % 6], decal: 'plain', score: 5000 + i * 3700 };
  const shirt = color(c.shirtColor, base.shirtColor);
  const dark = /^#([0-3][0-9a-f]){3}$/i.test(shirt);
  return {
    id, name,
    shirtColor: shirt,
    pantsColor: color(c.pantsColor, base.pantsColor),
    hairColor: color(c.hairColor, base.hairColor),
    hairStyle: pick(c.hairStyle, HAIR_STYLES, base.hairStyle),
    skin: color(c.skin, base.skin),
    accessory: pick(c.accessory, ACCESSORIES, base.accessory),
    score: num(c.score, base.score),
    decal: pick(c.decal, DECALS, dark ? 'hoodie' : base.decal === 'plain' ? (['hoodie', 'lightning', 'heart', 'plain'] as const)[i % 4] : base.decal),
  };
}

/**
 * The number on screen must match the voice: when a beat says "plus five thousand",
 * that change happens on that beat, even if the director put it a shot early or late.
 */
function matchSpokenNumbers(scenes: Scene[], heroId: string) {
  const said = scenes.map((s) => spokenDelta(s.text));
  said.forEach((value, i) => {
    if (!value) return;
    let owner: string | undefined;
    for (const j of [i, i + 1, i - 1]) {
      // Do not take a change away from a neighbour that says its own number.
      if (j !== i && said[j]) continue;
      for (const actor of scenes[j]?.actors ?? []) {
        if (!actor.scoreDelta || (j !== i && Math.abs(actor.scoreDelta) !== Math.abs(value))) continue;
        owner ??= actor.id;
        actor.scoreDelta = 0;
      }
    }
    const id = owner ?? heroId;
    let actor = scenes[i].actors.find((a) => a.id === id);
    if (!actor) scenes[i].actors.unshift((actor = { id, action: 'idle', emotion: value > 0 ? 'cool' : 'sad', scoreDelta: 0 }));
    actor.scoreDelta = value;
  });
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
  let heroIndex = chars.findIndex((c) => /hero|^eli$/i.test(c.id) || /^eli$|hero/i.test(c.name));
  if (heroIndex < 0) heroIndex = 0;
  const old = chars.splice(heroIndex, 1)[0];
  const hero: Character = { ...HERO, id: old.id, name: /hero/i.test(old.name) ? HERO.name : old.name, score: old.score };
  chars.unshift(hero);
  // Everyone but the hero shows some aura, otherwise the town reads as empty.
  chars.forEach((c, i) => { if (i && !c.score) c.score = 5000 + i * 7300; });
  const seen = new Set<string>();
  const characters = chars.filter((c) => !seen.has(c.id) && seen.add(c.id));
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
      actors.push({ id, action: pick(a.action, ACTIONS, 'idle'), emotion: pick(a.emotion, EMOTIONS, 'happy'), scoreDelta: num(a.scoreDelta, 0) });
    }
    if (!actors.length) actors.push({ ...fb.actors[0], id: characters[0].id });
    return {
      text,
      location: pick(s.location, LOCATIONS, fb.location),
      actors: actors.slice(0, 4),
      camera: pick(s.camera, CAMERAS, fb.camera),
      prop: pick(s.prop, PROPS, fb.prop),
    };
  });
  matchSpokenNumbers(scenes, characters[0].id);
  return { title: String(r.title || fallback.title).slice(0, 100), characters, scenes };
}
