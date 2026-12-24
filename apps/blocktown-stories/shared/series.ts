import { spokenDelta } from './director';
import { STAT_COLOR } from './stat';
import { splitBeats, splitWords } from './text';
import { HERO, LOCATIONS, type Character, type Location, type ShotList, type Stat } from './types';

/**
 * The memory of a series. It is kept in the browser and sent with every new
 * episode, so the writer always knows who is who and what just happened.
 */
export type Look = Pick<Character, 'creatureType' | 'shirtColor' | 'pantsColor' | 'hairColor' | 'hairStyle' | 'skin' | 'accessory' | 'decal'>;
export interface CastMember { id: string; name: string; role: string; personality: string; relationship: string; look: Look; /** The part they first appeared in; 0 = there from the start. */ since: number }
export interface Counter { label: string; icon: string; value: number }
export interface Episode {
  part: number; title: string; script: string; summary: string; changes: string; cliffhanger: string; question: string; hook: string;
  /** The running joke or moment this part leaves for later ones. */
  joke: string; callback: string;
  district: Location; newcomer: string; returning: string;
  /** Ids of everybody named in the script. */
  featured: string[];
  start: Counter | null; end: Counter | null;
  thumb?: string; made: number;
}
export interface Series {
  id: string; title: string; rule: string; format: string; counts: boolean;
  hero: { name: string; look: Look };
  cast: CastMember[]; episodes: Episode[];
}

export const DISTRICTS: Record<Location, string> = {
  town: 'the shopping street', market: 'the food market', richArea: 'the mansions of the rich district', park: 'the park with the pond', suburb: 'the family houses in the suburb', schoolyard: 'the schoolyard', classroom: 'the classroom',
};

const lookOf = ({ creatureType, shirtColor, pantsColor, hairColor, hairStyle, skin, accessory, decal }: Look): Look => ({ creatureType, shirtColor, pantsColor, hairColor, hairStyle, skin, accessory, decal });
export const HERO_LOOK = lookOf(HERO);
const HERO_NAMES = ['Leo', 'Zuri', 'Max', 'Tumi', 'Robin', 'Kai', 'Nia', 'Sam'];

/** The five who live in every BlockTown series. */
export const REGULARS: CastMember[] = [
  { id: 'pearl', name: 'Grandma Pearl', role: 'my grandma', personality: 'sweet voice, savage comments, always one step ahead', relationship: 'loves me, but never lets me win', since: 0,
    look: { creatureType: 'human', shirtColor: '#8e4ec6', pantsColor: '#5b3a86', hairColor: '#f2f2f2', hairStyle: 'bun', skin: '#f6c39a', accessory: 'pearls', decal: 'dress' } },
  { id: 'jax', name: 'Jax', role: 'the mewing guy', personality: 'never speaks, only mews and points at his jaw, somehow wins every argument', relationship: 'my rival, who may secretly like me', since: 0,
    look: { creatureType: 'human', shirtColor: '#1c1d26', pantsColor: '#2f3140', hairColor: '#15120f', hairStyle: 'flat', skin: '#e8ae7c', accessory: 'sunglasses', decal: 'hoodie' } },
  { id: 'shine', name: 'Mr. Shine', role: 'the bald teacher', personality: 'strict, dramatic, has no hair at all, very proud of his shiny head', relationship: 'thinks everything is my fault', since: 0,
    look: { creatureType: 'human', shirtColor: '#f4f6fb', pantsColor: '#3a4a6b', hairColor: '#2b1b12', hairStyle: 'bald', skin: '#c98b5e', accessory: 'glasses', decal: 'plain' } },
  { id: 'mia', name: 'Mia', role: 'the girl next door', personality: 'clever, sarcastic, notices what everyone else misses', relationship: 'my best friend, and the only one who believes me', since: 0,
    look: { creatureType: 'human', shirtColor: '#ff7ab8', pantsColor: '#5a3fa0', hairColor: '#5a2e17', hairStyle: 'long', skin: '#a9714b', accessory: 'bow', decal: 'heart' } },
  { id: 'grumble', name: 'Grumble', role: 'the monster', personality: 'huge, loud, easily offended, loves snacks', relationship: 'everyone fears Grumble; I am not sure anymore', since: 0,
    look: { creatureType: 'monster', shirtColor: '#7a3ff0', pantsColor: '#5a2fb8', hairColor: '#ffb020', hairStyle: 'spiky', skin: '#b58cff', accessory: 'none', decal: 'plain' } },
];

/** What the writer (server) must return for one part. */
export interface Draft {
  seriesTitle: string; heroName: string; title: string; emoji: string;
  hook: string; problem: string; escalation1: string; escalation2: string; twist: string; cliffhanger: string; question: string;
  summary: string; changes: string; callback: string; joke: string;
  newcomer: { name: string; role: string; personality: string; relationship: string; look: Look } | null;
  relationships: Array<{ name: string; now: string }>;
}
export type EpisodeMode = 'new' | 'next' | 'single';
/** Everything the server needs to write a part. */
export interface Brief {
  mode: EpisodeMode; part: number; rule: string; counts: boolean; district: Location; heroName: string;
  cast: Array<Pick<CastMember, 'name' | 'role' | 'personality' | 'relationship'>>;
  returning: string | null;
  /** The last parts, newest last. */
  past: Array<Pick<Episode, 'part' | 'title' | 'summary' | 'changes' | 'cliffhanger' | 'question' | 'hook' | 'joke'>>;
  seriesTitle: string; counter: Counter | null;
}

const SECTIONS = ['hook', 'problem', 'escalation1', 'escalation2', 'twist', 'cliffhanger', 'question'] as const;
const sentence = (s: string) => { const t = s.trim().replace(/[,;:\s]+$/, ''); return t && !/[.!?…]["'”’)]*$/.test(t) ? `${t}.` : t; };

/** Small slips every model makes: 'single' quotes for speech, "Mia: ..." inside a quote, a missing full stop. */
export function tidyDraft(d: Draft): Draft {
  const out = { ...d };
  for (const k of SECTIONS) {
    out[k] = sentence(out[k]
      .replace(/(^|[\s(])['‘](?=\p{L})([^"“”]{2,90}?[.!?,…]?)['’](?=[\s.,!?]|$)/gu, '$1"$2"')
      .replace(/(["“])[A-Z][\w. ]{1,18}: /g, '$1'));
  }
  return out;
}
export const scriptOf = (d: Draft) => SECTIONS.map((k) => d[k].trim()).filter(Boolean).join('\n');

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
const COMMON = new Set('that this with from they them their then than have what when where will would could should your yours about into just only even still were been being because after before again everyone everybody someone something nothing said says like know there here does each every town who whom whose which while much more most very really next last part comments comment tell think'.split(' '));
/** The words that carry the meaning, without endings, so "thoughts" meets "thought". */
export const keywords = (s: string) => new Set(plain(s).split(' ').filter((w) => w.length > 3 && !COMMON.has(w)).map((w) => w.replace(/(ing|ed|es|s)$/, '')));
const shared = (a: string, b: string) => { const k = keywords(b); return [...keywords(a)].filter((w) => k.has(w)).length; };
/** Whether a character is named: "Grandma Pearl" also answers to "Grandma" and "Pearl". */
export function names(text: string, name: string): boolean {
  const t = ` ${plain(text)} `;
  return [plain(name), ...plain(name).split(' ').filter((w) => w.length > 2 && !/^(mr|mrs|ms|miss|the|old|big|little|doctor|uncle|aunt|captain|officer|king|queen|mayor|chef|coach)$/.test(w))].some((n) => n && (t.includes(` ${n} `) || t.includes(` ${n} s `)));
}
const RESOLVED = /\b(the end|happily ever after|(everything|all|life) (was|went|is) back to normal|(problem|mystery|case) (was |is )?solved|lesson (was )?learned|and that('s| is| was) how (it|we|i)\b.*\bend|(curse|rule|loop) (was|is) (broken|gone) (for good|forever)|never (happened|came back) again|lived in peace)\b/i;
const TOWN_OPENING = /^\W*(here,? )?in (this|our|my|a|blocky?) ?town\b/i;
const opening = (s: string) => plain(s).split(' ').slice(0, 3).join(' ');

/** What is wrong with a part, in words the writer can act on. Empty = good. */
export function checkDraft(d: Draft, brief: Brief): string[] {
  const wrong: string[] = [];
  const script = scriptOf(d), n = splitWords(script).length;
  const series = brief.mode !== 'single';
  for (const k of SECTIONS) if (splitWords(d[k]).length < 2) wrong.push(`"${k}" is missing.`);
  if (n < 95) wrong.push(`The story is ${n} words. Write 115 to 150.`);
  if (n > 185) wrong.push(`The story is ${n} words. Keep it under 150.`);
  if (splitWords(d.hook).length > 13) wrong.push('The hook must take two seconds: at most 10 words.');
  if (TOWN_OPENING.test(d.hook) && (brief.part > 1 || brief.past.length)) wrong.push('Do not open with "In this town". Start in the middle of the action.');
  if (brief.past.some((e) => opening(e.hook) === opening(d.hook))) wrong.push('This hook starts like an earlier one. Start differently.');
  if (!/\?["'”’)]*$/.test(d.question.trim())) wrong.push('"question" must be a question to the viewer that ends with "?".');
  if (plain(d.escalation1) === plain(d.escalation2)) wrong.push('The second escalation must be bigger than the first.');
  if (series) {
    if (RESOLVED.test(`${d.twist} ${d.cliffhanger} ${d.question}`)) wrong.push('Do not resolve the story. Leave the biggest problem open.');
    if (!d.newcomer?.name) wrong.push('Add one new character in "newcomer".');
    else {
      if (!names(script, d.newcomer.name)) wrong.push(`The new character ${d.newcomer.name} must be named in the story.`);
      if (brief.cast.some((c) => plain(c.name) === plain(d.newcomer!.name)) || plain(d.newcomer.name) === plain(brief.heroName)) wrong.push('The new character must be somebody we have never met.');
    }
    if (brief.returning && !names(script, brief.returning)) wrong.push(`${brief.returning} must come back in this part, by name.`);
  }
  const silent = brief.cast.find((c) => /never (speaks|talks)/.test(c.personality))?.name;
  if (silent && new RegExp(`\\b${silent}\\b[^.!?"“]{0,40}\\b(said|says|whisper\\w*|shout\\w*|yell\\w*|asked|asks|mutter\\w*|repl\\w*)\\b|["”]\\s*(said|says|whisper\\w*|shout\\w*|yell\\w*|asked|mutter\\w*) ${silent}\\b`, 'i').test(script)) wrong.push(`${silent} never speaks. Give that line to somebody else; ${silent} only touches his jaw.`);
  if (brief.counter && !splitBeats(script).some(spokenDelta)) wrong.push('Say at least three changes of my number, each as "plus <number>" or "minus <number>".');
  const last = brief.past.at(-1);
  if (brief.mode === 'next' && last) {
    if (!shared(`${d.hook} ${d.problem}`, `${last.cliffhanger} ${last.question}`)) wrong.push(`Begin right after the last cliffhanger: "${last.cliffhanger}". Say in the hook or the problem what happened with it.`);
    if (!shared(script, brief.past.map((e) => `${e.joke} ${e.summary}`).join(' '))) wrong.push('Bring back an old joke from an earlier part.');
    if (brief.past.some((e) => plain(e.question) === plain(d.question) || plain(e.cliffhanger) === plain(d.cliffhanger))) wrong.push('End on a new cliffhanger and a new question, not an earlier one.');
  }
  return wrong;
}

/** Last resort after the writer missed a rule twice: fixes the part by hand, so a series never breaks. */
export function mendDraft(d: Draft, brief: Brief): Draft {
  const out = { ...d };
  if (TOWN_OPENING.test(out.hook) && brief.part > 1) {
    const rest = out.hook.replace(TOWN_OPENING, '').replace(/^[\s,]+/, '');
    out.hook = splitWords(rest).length > 2 ? `Wait, ${rest}` : 'Wait. It just got worse.';
  }
  if (brief.past.some((e) => opening(e.hook) === opening(out.hook))) out.hook = `Okay, part ${brief.part}. ${out.hook}`;
  if (brief.mode !== 'single') {
    for (const k of ['twist', 'cliffhanger'] as const) out[k] = (out[k].match(/[^.!?…]+[.!?…]+["'”’)]*/g) ?? [out[k]]).filter((s) => !RESOLVED.test(s)).join('').trim();
    if (!out.cliffhanger) out.cliffhanger = 'Then I heard my own voice behind me, and I had not said a word.';
    const last = brief.past.at(-1);
    if (brief.mode === 'next' && last && !shared(`${out.hook} ${out.problem}`, `${last.cliffhanger} ${last.question}`)) out.problem = `Last time: ${sentence(last.cliffhanger)} ${out.problem}`;
    const script = scriptOf(out);
    if (out.newcomer?.name && !names(script, out.newcomer.name)) out.escalation1 = `That is when I met ${out.newcomer.name}, ${out.newcomer.role || 'a stranger'}. ${out.escalation1}`;
    if (brief.returning && !names(script, brief.returning)) out.escalation2 = `Of course ${brief.returning} saw everything. ${out.escalation2}`;
  }
  if (!/\?["'”’)]*$/.test(out.question)) out.question = 'What would you do? Tell me in the comments, would you run or stay?';
  return out;
}

const word = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
/** An episode's name: never "Part 3" twice, and always one emoji. */
export function titleOf(d: Pick<Draft, 'title' | 'emoji'>, part: number | null): string {
  const emoji = d.emoji.match(/\p{Extended_Pictographic}(\uFE0F|\u200D\p{Extended_Pictographic})*/u)?.[0] ?? '😱';
  const text = word(d.title, 80).replace(/^\W*(part|episode|ep\.?)\s*\d+\s*[:.–-]*\s*/i, '').replace(/[\p{Extended_Pictographic}\uFE0F\u200D"“”]/gu, '').replace(/[.\s]+$/, '').trim() || 'It Got Worse';
  return `${part ? `Part ${part}: ` : ''}${text} ${emoji}`;
}

/** Whose turn it is to come back: somebody the viewers have met, not seen for longest. */
export function pickReturning(s: Series): CastMember {
  const seen = (c: CastMember) => s.episodes.findLast((e) => e.featured.includes(c.id))?.part ?? 0;
  if (!s.episodes.length) return s.cast[s.rule.length % s.cast.length];
  const met = s.cast.filter((c) => seen(c) > 0);
  const rested = met.filter((c) => seen(c) < s.episodes.length);
  const from = rested.length ? rested : met.length ? met : s.cast;
  return from.reduce((a, b) => (seen(b) < seen(a) ? b : a));
}

export function pickDistrict(used: readonly Location[]): Location {
  const last = (l: Location) => used.lastIndexOf(l);
  const oldest = Math.min(...LOCATIONS.map(last));
  return LOCATIONS.find((l) => last(l) === oldest)!;
}

export function newSeries(rule: string, format: string, counts: boolean, id: string, seed: number): Series {
  return { id, title: '', rule, format, counts, hero: { name: HERO_NAMES[seed % HERO_NAMES.length], look: HERO_LOOK }, cast: structuredClone(REGULARS), episodes: [] };
}

export function briefFor(s: Series, district: Location): Brief {
  const returning = pickReturning(s);
  const last = s.episodes.at(-1);
  // Regulars, whoever was in the last part, and the newest faces: enough to write with.
  const cast = s.cast.filter((c, i) => c.since === 0 || c.id === returning.id || last?.featured.includes(c.id) || i >= s.cast.length - 4);
  return {
    mode: last ? 'next' : 'new', part: s.episodes.length + 1, rule: s.rule, counts: s.counts, district, heroName: s.hero.name, seriesTitle: s.title,
    cast: cast.map(({ name, role, personality, relationship }) => ({ name, role, personality, relationship })),
    returning: returning.name,
    past: s.episodes.slice(-6).map(({ part, title, summary, changes, cliffhanger, question, hook, joke }) => ({ part, title, summary, changes, cliffhanger, question, hook, joke })),
    counter: last?.end ?? (s.counts ? { ...counterFor(s.rule) } : null),
  };
}

/** What a rule counts, and where it starts. */
export function counterFor(rule: string): Counter {
  const r = rule.toLowerCase();
  if (/money|dollar|earn|pay/.test(r)) return { label: '', icon: '$', value: 100 };
  if (/grow|shrink|tall/.test(r)) return { label: 'cm', icon: '', value: 140 };
  if (/kind/.test(r)) return { label: 'Kindness', icon: '', value: 50 };
  if (/luck/.test(r)) return { label: 'Luck', icon: '', value: 50 };
  if (/trust/.test(r)) return { label: 'Trust', icon: '', value: 50 };
  if (/embarrass/.test(r)) return { label: 'Cringe', icon: '', value: 10 };
  return { label: 'Points', icon: '', value: 50 };
}

/** The number after everything the script says out loud. */
export const countOut = (script: string, start: Counter): Counter => ({ ...start, value: splitBeats(script).reduce((n, b) => n + spokenDelta(b), start.value) });

/** Writes a new part into the bible. Returns a new series; the old one is untouched. */
export function addEpisode(s: Series, d: Draft, brief: Brief, now: number): Series {
  const script = scriptOf(d), part = s.episodes.length + 1;
  const cast = s.cast.map((c) => {
    const change = d.relationships.find((r) => names(r.name, c.name) || names(c.name, r.name));
    return change?.now ? { ...c, relationship: change.now } : c;
  });
  const fresh = d.newcomer;
  let newcomer = '';
  if (fresh?.name) {
    newcomer = `${plain(fresh.name).replace(/ /g, '-')}-${part}`;
    cast.push({ id: newcomer, name: fresh.name, role: fresh.role, personality: fresh.personality, relationship: fresh.relationship, look: fresh.look, since: part });
  }
  const start = brief.counter;
  const episode: Episode = {
    part, title: titleOf(d, part), script, summary: d.summary, changes: d.changes, cliffhanger: d.cliffhanger, question: d.question, hook: d.hook, joke: d.joke, callback: d.callback,
    district: brief.district, newcomer, returning: cast.find((c) => c.name === brief.returning)?.id ?? '', featured: cast.filter((c) => names(script, c.name)).map((c) => c.id),
    start, end: start && countOut(script, start), made: now,
  };
  return { ...s, title: s.title || d.seriesTitle || 'BlockTown', hero: { ...s.hero, name: s.episodes.length ? s.hero.name : d.heroName || s.hero.name }, cast, episodes: [...s.episodes, episode] };
}

/** The series as it was before its last part, to write that part again. */
export function withoutLast(s: Series): Series {
  const part = s.episodes.length;
  return { ...s, title: part <= 1 ? '' : s.title, cast: s.cast.filter((c) => c.since !== part), episodes: s.episodes.slice(0, -1) };
}

const PLACES: Array<[RegExp, Location]> = [
  [/classroom|homework|\bexam\b/i, 'classroom'], [/school\s?yard|playground|recess/i, 'schoolyard'], [/\bpark\b|pond|picnic/i, 'park'], [/market|food stall/i, 'market'],
  [/mansion|rich (district|side|street|area)|palace/i, 'richArea'], [/suburb|(my|our|his|her|their) (house|home|garden)|at home/i, 'suburb'], [/shopping street|main street|bakery|\bshops?\b/i, 'town'],
];

/** Who the director should know about for one part. */
export interface Setting { district: Location; heroName: string; cast: Array<{ name: string; role: string }> }
export const settingOf = (s: Series, e: Episode): Setting => ({ district: e.district, heroName: s.hero.name, cast: s.cast.filter((c) => e.featured.includes(c.id)).map(({ name, role }) => ({ name, role })) });

/**
 * Puts the bible on screen: people look the way they always did, the number
 * starts where it stopped, whoever is named is there, and the part plays in its district.
 */
export function applyBible(shots: ShotList, s: Series, e: Episode): ShotList {
  const used = s.cast.filter((c) => e.featured.includes(c.id));
  const rename = new Map<string, string>();
  const [first, ...others] = shots.characters;
  const heroStat: Stat | null = e.start ? { label: e.start.label, icon: e.start.icon, value: e.start.value, color: first.stat?.color ?? STAT_COLOR } : first.stat;
  const hero: Character = { ...first, ...s.hero.look, name: s.hero.name, stat: heroStat };
  rename.set(first.id, first.id);
  const known: Character[] = used.map((c) => ({ ...c.look, id: c.id, name: c.name, stat: null }));
  const strangers: Character[] = [];
  for (const c of others) {
    const role = (m: CastMember) => plain(m.role).split(' ').some((w) => w.length > 4 && plain(`${c.id} ${c.name}`).split(' ').includes(w));
    const match = used.find((m) => names(c.name, m.name) || names(m.name, c.name)) ?? used.find((m) => c.creatureType !== 'human' && m.look.creatureType === c.creatureType) ?? used.find(role);
    if (match) {
      rename.set(c.id, match.id);
      const same = known.find((k) => k.id === match.id)!;
      same.stat ??= c.stat;
    } else if (names(c.name, s.hero.name)) rename.set(c.id, first.id);
    else { rename.set(c.id, c.id); strangers.push(c); }
  }
  const characters = [hero, ...known, ...strangers].slice(0, 8);
  const here = new Set(characters.map((c) => c.id));
  const scenes = shots.scenes.map((scene) => {
    const actors: typeof scene.actors = [];
    for (const a of scene.actors) {
      const id = rename.get(a.id) ?? a.id;
      if (here.has(id) && !actors.some((x) => x.id === id)) actors.push({ ...a, id });
    }
    for (const c of used) {
      if (names(scene.text, c.name) && !actors.some((a) => a.id === c.id)) actors.push({ id: c.id, action: c.look.creatureType === 'human' ? 'idle' : 'stomp', emotion: 'cool', statDelta: null });
    }
    if (!actors.length) actors.push({ id: hero.id, action: 'idle', emotion: 'shocked', statDelta: null });
    const delta = e.start ? spokenDelta(scene.text) : 0;
    if (delta && !actors.some((a) => a.statDelta)) {
      const me = actors.find((a) => a.id === hero.id);
      if (me) me.statDelta = delta;
      else actors.unshift({ id: hero.id, action: 'idle', emotion: delta > 0 ? 'cool' : 'sad', statDelta: delta });
    }
    // Whoever is named matters more than whoever just stands there.
    const rank = (id: string) => (id === hero.id ? 0 : used.some((c) => c.id === id && names(scene.text, c.name)) ? 1 : 2);
    actors.sort((a, b) => rank(a.id) - rank(b.id));
    const to = (id: string | null) => (id === null || id === 'crowd' || id === 'city' ? id : rename.get(id) ?? id);
    const kept = actors.slice(0, 4), has = (id: string | null) => id === 'crowd' || id === 'city' || kept.some((a) => a.id === id);
    const focus = to(scene.focusCharacter), second = to(scene.secondaryCharacter);
    return {
      ...scene, actors: kept, location: PLACES.find(([re]) => re.test(scene.text))?.[1] ?? e.district,
      focusCharacter: has(focus) ? focus! : kept[0].id, secondaryCharacter: has(second) ? second : null,
    };
  });
  // The part opens where it plays.
  if (scenes[0]) scenes[0].location = e.district;
  return { title: e.title, characters, scenes };
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
/** Accepts only what looks like a brief; the server must not trust the browser. */
export function readBrief(raw: unknown): Brief | null {
  const r = obj(raw);
  if (!['new', 'next', 'single'].includes(r.mode as string) || !word(r.rule, 300)) return null;
  const list = (v: unknown) => (Array.isArray(v) ? v.map(obj) : []);
  const counter = r.counter ? obj(r.counter) : null;
  return {
    mode: r.mode as EpisodeMode, part: Math.max(1, Math.min(999, Math.floor(Number(r.part)) || 1)), rule: word(r.rule, 300), counts: r.counts === true,
    district: LOCATIONS.find((l) => l === r.district) ?? 'town', heroName: word(r.heroName, 24) || 'Leo', seriesTitle: word(r.seriesTitle, 60),
    cast: list(r.cast).slice(0, 14).map((c) => ({ name: word(c.name, 30), role: word(c.role, 60), personality: word(c.personality, 140), relationship: word(c.relationship, 140) })).filter((c) => c.name),
    returning: word(r.returning, 30) || null,
    past: list(r.past).slice(-6).map((e) => ({ part: Math.floor(Number(e.part)) || 1, title: word(e.title, 100), summary: word(e.summary, 500), changes: word(e.changes, 300), cliffhanger: word(e.cliffhanger, 400), question: word(e.question, 250), hook: word(e.hook, 200), joke: word(e.joke, 200) })),
    counter: counter && Number.isFinite(counter.value) ? { label: word(counter.label, 14), icon: word(counter.icon, 3), value: Math.round(Math.max(-1e7, Math.min(1e7, counter.value as number))) } : null,
  };
}

/** Keeps the memory right when somebody edits the script of a part by hand. */
export function editEpisode(s: Series, part: number, script: string): Series {
  return { ...s, episodes: s.episodes.map((e) => (e.part !== part ? e : { ...e, script, featured: s.cast.filter((c) => names(script, c.name)).map((c) => c.id), end: e.start && countOut(script, e.start) })) };
}

/** Whether an idea typed by hand has something to count above heads. */
export const ideaCounts = (idea: string) => /\b(above|over) (\w+ ){0,2}heads?\b|\b(money|dollars?|earns?|richer|taller|shrinks?)\b/i.test(idea);

/** A brief for a story that stands alone. */
export const singleBrief = (rule: string, counts: boolean, district: Location, heroName: string): Brief => ({
  mode: 'single', part: 1, rule, counts, district, heroName, seriesTitle: '', cast: [], returning: null, past: [], counter: counts ? counterFor(rule) : null,
});
