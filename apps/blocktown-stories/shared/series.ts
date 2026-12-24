import { spokenDelta } from './director';
import { NARRATOR, checkPlay, isNarrator, mendPlay, names, personFrom, personIn, problemsOf, textOf, tuneLine, wordsIn, type Look, type Person, type Play } from './play';
import { STAT_COLOR } from './stat';
import { splitBeats } from './text';
import { effectFor } from './things';
import { EFFECTS, HERO, LOCATIONS, type Character, type Effect, type Line, type Location, type ShotList, type Stat } from './types';
import { voiceFor, type CastVoice } from './voices';

/**
 * The memory of a series. It is kept in the browser and sent with every new
 * episode, so the writer always knows who is who and what just happened.
 */
export { names, type Look } from './play';
export interface CastMember { id: string; name: string; role: string; personality: string; relationship: string; look: Look; /** The part they first appeared in; 0 = there from the start. */ since: number; voice?: CastVoice }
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
  /** The lines with everything the stage needs. Parts made by an older version only have a script. */
  play?: Play;
}
export interface Series {
  id: string; title: string; rule: string; format: string; counts: boolean;
  hero: { name: string; look: Look };
  cast: CastMember[]; episodes: Episode[];
  /** What we see when the rule strikes. The same in every part. */
  effect?: Effect;
}

/** Where a part plays, in words. */
export const DISTRICTS: Record<Location, string> = {
  town: 'the shopping street', market: 'the food market', richArea: 'the mansions of the rich district', park: 'the park with the pond', suburb: 'the family houses in the suburb', schoolyard: 'the schoolyard', classroom: 'the classroom', bakery: 'the bakery', townHall: 'the town hall', home: 'the living room at home',
};

const lookOf = ({ creatureType, shirtColor, pantsColor, hairColor, hairStyle, skin, accessory, decal }: Look): Look => ({ creatureType, shirtColor, pantsColor, hairColor, hairStyle, skin, accessory, decal });
export const HERO_LOOK = lookOf(HERO);
const HERO_NAMES = ['Leo', 'Zuri', 'Max', 'Tumi', 'Robin', 'Kai', 'Nia', 'Sam'];

/** The five who live in every BlockTown series. */
export const REGULARS: CastMember[] = [
  { id: 'pearl', name: 'Grandma Pearl', role: 'my grandma', personality: 'sweet voice, savage comments, always one step ahead', relationship: 'loves me, but never lets me win', since: 0,
    look: { creatureType: 'human', shirtColor: '#8e4ec6', pantsColor: '#5b3a86', hairColor: '#f2f2f2', hairStyle: 'bun', skin: '#f6c39a', accessory: 'pearls', decal: 'dress' } },
  { id: 'jax', name: 'Jax', role: 'the mewing guy', personality: 'never speaks, only touches his jaw, somehow wins every argument', relationship: 'my rival, who may secretly like me', since: 0,
    look: { creatureType: 'human', shirtColor: '#1c1d26', pantsColor: '#2f3140', hairColor: '#15120f', hairStyle: 'flat', skin: '#e8ae7c', accessory: 'sunglasses', decal: 'hoodie' } },
  { id: 'shine', name: 'Mr. Shine', role: 'the bald teacher', personality: 'strict, dramatic, has no hair at all, very proud of his shiny head', relationship: 'thinks everything is my fault', since: 0,
    look: { creatureType: 'human', shirtColor: '#f4f6fb', pantsColor: '#3a4a6b', hairColor: '#2b1b12', hairStyle: 'bald', skin: '#c98b5e', accessory: 'glasses', decal: 'plain' } },
  { id: 'mia', name: 'Mia', role: 'the girl next door', personality: 'clever, sarcastic, notices what everyone else misses', relationship: 'my best friend, and the only one who believes me', since: 0,
    look: { creatureType: 'human', shirtColor: '#ff7ab8', pantsColor: '#5a3fa0', hairColor: '#5a2e17', hairStyle: 'long', skin: '#a9714b', accessory: 'bow', decal: 'heart' } },
  { id: 'grumble', name: 'Grumble', role: 'the monster', personality: 'huge, loud, easily offended, loves snacks', relationship: 'everyone fears Grumble; I am not sure anymore', since: 0,
    look: { creatureType: 'monster', shirtColor: '#7a3ff0', pantsColor: '#5a2fb8', hairColor: '#ffb020', hairStyle: 'spiky', skin: '#b58cff', accessory: 'none', decal: 'plain' } },
];

export interface Newcomer { name: string; role: string; personality: string; relationship: string; voice: CastVoice; look: Look }
/** What the writer (server) must return for one part. */
export interface Draft {
  seriesTitle: string; heroName: string; title: string; emoji: string; effect: Effect; /** What the hero wants. */ goal: string;
  lines: Line[];
  summary: string; changes: string; cliffhanger: string; callback: string; joke: string;
  /** People nobody has met before. In a series the first one is the new character of this part. */
  fresh: Newcomer[];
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
  /** What we see when the rule strikes, or null if the writer may choose. */
  effect: Effect | null;
  /** A story somebody typed, to be told in dialogue. */
  source?: string;
  /** Places the story may use. Set by the server only; without it, all of them. */
  places?: readonly Location[];
}

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
const COMMON = new Set('that this with from they them their then than have what when where will would could should your yours about into just only even still were been being because after before again everyone everybody someone something nothing said says like know there here does each every town who whom whose which while much more most very really next last part comments comment tell think'.split(' '));
/** The words that carry the meaning, without endings, so "thoughts" meets "thought". */
export const keywords = (s: string) => new Set(plain(s).split(' ').filter((w) => w.length > 3 && !COMMON.has(w)).map((w) => w.replace(/(ing|ed|es|s)$/, '')));
const shared = (a: string, b: string) => { const k = keywords(b); return [...keywords(a)].filter((w) => k.has(w)).length; };
const TOWN_OPENING = /^\W*(here,? )?in (this|our|my|a|blocky?) ?town\b/i;
const opening = (s: string) => plain(s).split(' ').slice(0, 3).join(' ');


const silent = (personality: string) => /never (speaks|talks)/.test(personality);
type Known = Pick<CastMember, 'name' | 'role' | 'personality'> & Partial<Pick<CastMember, 'id' | 'look' | 'voice'>>;
const personOf = (c: Known, n: number): Person => {
  const p = personFrom(c.name, silent(c.personality) ? `${c.role} who never speaks` : c.role, '', c.voice, c.look, n);
  return c.look ? { ...p, id: c.id ?? p.id, look: lookOf(c.look), voice: c.voice ?? voiceFor({ ...c.look, name: c.name }, c.role, n) } : p;
};
const heroOf = (name: string, look: Look, want: string): Person => ({ id: 'hero', name, role: 'the hero', want, look, voice: 'hero' });

/** Whether a line speaks to somebody by name: "Stop, Leo!" */
function calls(line: string, name: string): boolean {
  const short = name.split(' ').filter((w) => w.length > 2 && !/^(the|big|old|little|mayor|chef|captain)$/i.test(w)), any = [name, ...short].map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  return new RegExp(`(^|[.!?] )(\\w+[,!]? )?(${any})([,!]|\\? \\w)|, (${any})[.!?]`, 'i').test(line);
}

/** Puts the people to the lines: the hero first, then everybody who speaks, is spoken to or is named. */
export function castPlay(d: Pick<Draft, 'lines' | 'effect' | 'goal'>, hero: { name: string; look: Look }, known: Known[], part: number): Play {
  const me = heroOf(hero.name, hero.look, d.goal);
  const all = known.filter((c) => c.name !== hero.name).map(personOf);
  const everyone = [me, ...all];
  const called = (name: string) => (!name || /^narrator$/i.test(name) ? null : /^(i|me|hero|the hero)$/i.test(name) ? me : personIn({ people: everyone }, name) ?? null);
  const lines = d.lines.map((l) => ({ ...l, speaker: isNarrator(l) ? NARRATOR : called(l.speaker)?.name ?? l.speaker, to: called(l.to)?.name ?? '', rule: l.rule ? called(l.rule)?.name ?? called(l.speaker)?.name ?? me.name : '' }));
  // Somebody speaks who was never introduced: give them a body too.
  for (const l of lines) if (!isNarrator(l) && !personIn({ people: everyone }, l.speaker)) everyone.push(personFrom(l.speaker, '', '', undefined, undefined, everyone.length));
  // "Grumble, take my cookie": said to Grumble, whatever the notes say.
  for (const l of lines) {
    const called = everyone.find((p) => p.name !== l.speaker && calls(l.line, p.name));
    if (called) l.to = called.name;
    if (l.to === l.speaker) l.to = everyone.find((p) => p.name !== l.speaker && lines.some((x) => x.speaker === p.name))?.name ?? '';
  }
  const used = everyone.filter((p) => p === me || lines.some((l) => l.speaker === p.name || l.to === p.name || l.rule === p.name || names(l.line, p.name)));
  if (d.effect === 'monster' && !used.some((p) => p.look.creatureType !== 'human')) used.push(everyone.find((p) => p.look.creatureType !== 'human') ?? personOf(REGULARS[4], 4));
  return { lines, effect: d.effect, people: used, ending: `Part ${part + 1}?` };
}
/** The people a brief talks about, before anybody has a body. */
const castOf = (d: Draft, b: Brief): Known[] => [...b.cast, ...d.fresh];
export const playOf = (d: Draft, b: Brief): Play => castPlay(d, { name: b.mode === 'next' ? b.heroName : d.heroName || b.heroName, look: HERO_LOOK }, castOf(d, b), b.part);
const appears = (play: Play, name: string) => play.people.some((p) => p.name === name) && play.lines.some((l) => l.speaker === name || l.to === name || names(l.line, name));

/** What gives away that a story is about the rule of some other town. */
const SIGNS: Partial<Record<Effect, RegExp>> = { nose: /\bnoses?\b/i, bighead: /\b(big|huge|giant|bigger) heads?\b|\bheads? (is|are|grew|grows?|got|gets)\b/i, hair: /\bhair\b/i, float: /\bfloat\w*/i, green: /\bgreen\b/i, freeze: /\b(frozen|fr[eo]ez\w*|froze|ice)\b/i, shadow: /\bshadows?\b/i, bubble: /\bbubbles?\b/i, tiny: /\bshr[iu]nk\w*/i };
export function strays(d: Pick<Draft, 'lines' | 'effect'>, brief: Pick<Brief, 'rule' | 'effect'>): boolean {
  return (Object.entries(SIGNS) as Array<[Effect, RegExp]>).some(([e, sign]) => e !== (brief.effect ?? d.effect) && !sign.test(brief.rule) && d.lines.filter((l) => sign.test(l.line)).length >= 3);
}

/** What is wrong with a part, in words the writer can act on. Empty = good. */
export function checkDraft(d: Draft, brief: Brief): string[] {
  if (d.lines.length < 6) return [`Only ${d.lines.length} lines. Write the whole story, 16 to 20 lines.`];
  const play = playOf(d, brief), wrong = problemsOf(checkPlay(play)), { lines } = play;
  const hook = lines[0].line;
  if (brief.past.some((e) => opening(e.hook) === opening(hook))) wrong.push('Line 1: this hook starts like an earlier one. Start differently.');
  if (TOWN_OPENING.test(hook) && brief.past.length) wrong.push('Line 1: do not open with "In this town" again. Start in the middle of the action.');
  if (new Set(lines.filter((l) => !isNarrator(l)).map((l) => l.speaker)).size < 3) wrong.push('Only two people talk. Give two or three lines to a third one.');
  if (brief.mode !== 'next' && !brief.source && !shared(hook, brief.rule)) wrong.push(`Line 1 must say the rule in at most 8 words while it strikes the hero: "In this town, ...!" The rule here: ${brief.rule}.`);
  if (!brief.source && strays(d, brief)) wrong.push(`This story is about another rule. The rule is only: ${brief.rule}.`);
  if (brief.mode !== 'single') {
    const fresh = d.fresh[0];
    if (!fresh) wrong.push('Somebody new must come in and say two lines: a short new name that is not in PEOPLE.');
    else if (brief.cast.some((c) => plain(c.name) === plain(fresh.name)) || plain(fresh.name) === plain(brief.heroName)) wrong.push('The new character must be somebody we have never met.');
    else if (!lines.some((l) => l.speaker === fresh.name)) wrong.push(`The new character ${fresh.name} must say at least one line.`);
    if (brief.returning && !appears(play, brief.returning)) wrong.push(`${brief.returning} must be in this part: speaking, spoken to or named.`);
  }
  if (brief.counter && lines.filter((l) => l.delta).length < 2) wrong.push('The number above my head must change at least twice: set "delta" on those lines.');
  const last = brief.past.at(-1);
  if (brief.mode === 'next' && last) {
    if (!shared(lines.slice(0, 5).map((l) => l.line).join(' '), `${last.cliffhanger} ${last.question}`)) wrong.push(`The first lines must go on right after the last part: "${last.cliffhanger} ${last.question}" Say what happened with it.`);
    if (brief.past.some((e) => plain(e.question) === plain(lines.at(-1)!.line))) wrong.push('End on a new question, not an earlier one.');
  }
  return wrong;
}

const NEWBIES: Array<[string, string, Newcomer['voice']]> = [['Ziggy', 'the new kid', 'boy'], ['Nelly', 'the new neighbor', 'woman'], ['Otto', 'a loud tourist', 'man'], ['Dot', 'the new girl in class', 'girl'], ['Bloop', 'a curious robot', 'robot'], ['Pip', 'the little cousin', 'kid'], ['Gus', 'the delivery guy', 'man'], ['Tilly', 'the class reporter', 'girl']];
/**
 * A part without a new face: somebody new plays one of the side roles. The jokes
 * stay as they are, which no line written in afterwards can do.
 */
export function recast(d: Draft, brief: Brief): Draft {
  if (brief.mode === 'single' || (d.fresh[0] && d.lines.some((l) => names(l.speaker, d.fresh[0].name)))) return d;
  const lead = brief.mode === 'next' ? brief.heroName : d.heroName || brief.heroName, count = (n: string) => d.lines.filter((l) => names(l.speaker, n)).length;
  const free = brief.cast.filter((c) => c.name !== brief.returning && !names(lead, c.name) && count(c.name) >= 2 && !(d.effect === 'monster' && /monster/i.test(c.role)) && !d.lines.some((l) => l.rule && names(l.rule, c.name)));
  const talkers = new Set(d.lines.map((l) => l.speaker).filter((n) => n !== NARRATOR && !names(n, lead)));
  const old = free.sort((a, b) => count(a.name) - count(b.name))[0];
  if (!old || talkers.size < 2) return d;
  const taken = [...brief.cast.map((c) => c.name), lead];
  const [name, role, voice] = NEWBIES.map((_, i) => NEWBIES[(i + brief.part + brief.rule.length) % NEWBIES.length]).find(([n]) => !taken.some((t) => names(t, n))) ?? [`Zed${brief.part}`, 'the new kid', 'boy'];
  const known = d.fresh[0], who = known?.name ?? name, words = old.name.split(' ').filter((w) => w.length > 2 && !/^mr|mrs$/i.test(w)).map((w) => w.replace(/[^\p{L}\p{N}-]/gu, ''));
  const swap = (t: string) => t.replace(new RegExp(`\\b(?:${[old.name.replace(/[^\p{L}\p{N} -]/gu, '.'), ...words].join('|')})\\b`, 'giu'), who);
  return {
    ...d, lines: d.lines.map((l) => ({ ...l, line: swap(l.line), speaker: names(l.speaker, old.name) ? who : l.speaker, to: l.to && names(l.to, old.name) ? who : l.to })),
    fresh: [known ?? { name, role, personality: 'says exactly what everybody thinks', relationship: 'just met', voice, look: personFrom(name, role, '', voice, undefined, brief.part).look }, ...d.fresh.slice(1)],
  };
}

/** Last resort after the writer missed a rule three times: fixes the part by hand, so a series never breaks. */
export function mendDraft(d: Draft, brief: Brief): Draft {
  const out: Draft = { ...d, lines: [...d.lines] };
  if (out.effect === 'none' && !brief.counter) out.effect = 'bighead';
  const hero = brief.mode === 'next' ? brief.heroName : d.heroName || brief.heroName;
  const say = (at: number, l: Partial<Line> & Pick<Line, 'speaker' | 'line'>) => {
    const near = out.lines[Math.min(at, out.lines.length - 1)];
    out.lines.splice(at, 0, tuneLine({ action: 'talk', emotion: 'happy', to: hero, react: 'gasp', prop: 'none', shot: 'medium', rule: '', delta: 0, location: near.location, part: near.part, ...l }));
  };
  const hook = out.lines[0];
  if ((TOWN_OPENING.test(hook.line) && brief.past.length) || brief.past.some((e) => opening(e.hook) === opening(hook.line)) || wordsIn(hook.line) > 9) say(0, { speaker: hero, line: brief.part > 1 ? `Help! It is part ${brief.part} and worse!` : 'Help! What is happening to me?', emotion: 'shocked', action: 'scared', to: out.lines.find((l) => l.speaker !== hero && !isNarrator(l))?.speaker ?? '', part: 'hook', rule: hero, shot: 'closeup' });
  else if (!hook.rule) out.lines[0] = { ...hook, rule: hero };
  const last = brief.past.at(-1);
  if (brief.mode === 'next' && last && !shared(out.lines.slice(0, 5).map((l) => l.line).join(' '), `${last.cliffhanger} ${last.question}`) && wordsIn(last.question) <= 8) say(1, { speaker: NARRATOR, line: `Last time: ${last.question}`, shot: 'twoShot' });
  if (brief.mode !== 'single') {
    if (!out.fresh.length) out.fresh = [{ name: ['Ziggy', 'Bloop', 'Nelly', 'Otto', 'Pip', 'Dot'][brief.part % 6], role: 'the new kid', personality: 'asks one question too many', relationship: 'just met', voice: 'kid', look: personFrom('Ziggy', 'the new kid', '', 'kid', undefined, brief.part).look }];
    const { name } = out.fresh[0];
    if (!out.lines.some((l) => names(l.speaker, name))) say(3, { speaker: name, line: `Hi! I am ${name}. What happened here?`, action: 'wave' });
    if (brief.returning && !appears(playOf(out, brief), brief.returning)) {
      if (silent(brief.cast.find((c) => c.name === brief.returning)?.personality ?? '')) say(5, { speaker: NARRATOR, line: `${brief.returning} says nothing and just looks.`, to: brief.returning, action: 'mew', emotion: 'cool' });
      else say(5, { speaker: brief.returning, line: `I saw everything, ${hero}!`, action: 'point', react: 'scared' });
    }
  }
  // The rule has to be seen three times.
  for (let i = 2; i < out.lines.length - 1 && out.lines.filter((l) => l.rule).length < 3; i += 4) if (!out.lines[i].rule) out.lines[i] = { ...out.lines[i], rule: hero };
  const play = mendPlay(playOf(out, brief));
  return { ...out, lines: play.lines };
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

export function newSeries(rule: string, format: string, counts: boolean, id: string, seed: number, effect: Effect = effectFor(rule)): Series {
  return { id, title: '', rule, format, counts, effect, hero: { name: HERO_NAMES[seed % HERO_NAMES.length], look: HERO_LOOK }, cast: structuredClone(REGULARS), episodes: [] };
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
    effect: seen(s.rule, !!last?.end || s.counts, s.effect),
  };
}

/** What we see of a rule: its own effect, else the number it counts, else the writer chooses (null). */
const seen = (rule: string, counts: boolean, chosen?: Effect | null): Effect | null => {
  const e = chosen && chosen !== 'none' ? chosen : effectFor(rule);
  return e === 'none' && !counts ? null : e;
};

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

/** The number after every change in the lines. */
export const sumOf = (lines: Line[], start: Counter): Counter => ({ ...start, value: lines.reduce((n, l) => n + l.delta, start.value) });
const featuredIn = (cast: CastMember[], play: Play) => cast.filter((c) => play.people.some((p) => p.id === c.id)).map((c) => c.id);

/** Writes a new part into the bible. Returns a new series; the old one is untouched. */
export function addEpisode(s: Series, d: Draft, brief: Brief, now: number): Series {
  const part = s.episodes.length + 1;
  const cast = s.cast.map((c) => {
    const change = d.relationships.find((r) => names(r.name, c.name) || names(c.name, r.name));
    return change?.now ? { ...c, relationship: change.now } : c;
  });
  for (const f of d.fresh) if (!cast.some((c) => plain(c.name) === plain(f.name))) cast.push({ id: `${plain(f.name).replace(/ /g, '-')}-${part}`, name: f.name, role: f.role, personality: f.personality, relationship: f.relationship, look: f.look, voice: f.voice, since: part });
  const hero = { ...s.hero, name: s.episodes.length ? s.hero.name : d.heroName || s.hero.name };
  const play = castPlay(d, hero, cast, part), start = brief.counter;
  const episode: Episode = {
    part, title: titleOf(d, part), script: textOf(play.lines), play, summary: d.summary, changes: d.changes, cliffhanger: d.cliffhanger, question: play.lines.at(-1)!.line, hook: play.lines[0].line, joke: d.joke, callback: d.callback,
    district: brief.district, newcomer: cast.find((c) => c.name === d.fresh[0]?.name)?.id ?? '', returning: cast.find((c) => c.name === brief.returning)?.id ?? '', featured: featuredIn(cast, play),
    start, end: start && sumOf(play.lines, start), made: now,
  };
  return { ...s, title: s.title || d.seriesTitle || 'BlockTown', effect: d.effect, hero, cast, episodes: [...s.episodes, episode] };
}

/** The series as it was before its last part, to write that part again. */
export function withoutLast(s: Series): Series {
  const part = s.episodes.length;
  return { ...s, title: part <= 1 ? '' : s.title, cast: s.cast.filter((c) => c.since !== part), episodes: s.episodes.slice(0, -1) };
}

const PLACES: Array<[RegExp, Location]> = [
  [/bakery/i, 'bakery'], [/town hall/i, 'townHall'], [/living room|sofa/i, 'home'],
  [/classroom|homework|\bexam\b/i, 'classroom'], [/school\s?yard|playground|recess/i, 'schoolyard'], [/\bpark\b|pond|picnic/i, 'park'], [/market|food stall/i, 'market'],
  [/mansion|rich (district|side|street|area)|palace/i, 'richArea'], [/suburb|(my|our|his|her|their) (house|home|garden)|at home/i, 'suburb'], [/shopping street|main street|\bshops?\b/i, 'town'],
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
      ...(scene.things ? { things: scene.things.flatMap((t) => { const by = to(t.by), given = to(t.to); return has(by) ? [{ ...t, by: by!, to: has(given) ? given : null }] : []; }) } : {}),
      ...(shots.talk ? { speaker: has(to(scene.speaker ?? null)) ? to(scene.speaker ?? null) : null, listener: has(to(scene.listener ?? null)) ? to(scene.listener ?? null) : null, strike: scene.strike && { ...scene.strike, who: to(scene.strike.who) ?? scene.strike.who } } : {}),
    };
  });
  // The part opens where it plays.
  if (scenes[0]) scenes[0].location = e.district;
  return { title: e.title, characters, scenes, ...(shots.talk ? { talk: shots.talk } : {}) };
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
    effect: EFFECTS.find((e) => e === r.effect) ?? null, ...(typeof r.source === 'string' && r.source.trim() ? { source: r.source.trim().slice(0, 4000) } : {}),
  };
}

/** Keeps the memory right when somebody edits a part by hand. */
export function editEpisode(s: Series, part: number, script: string, play?: Play): Series {
  return {
    ...s, episodes: s.episodes.map((e) => (e.part !== part ? e
      : play?.lines.length ? { ...e, script, play, hook: play.lines[0].line, question: play.lines.at(-1)!.line, featured: featuredIn(s.cast, play), end: e.start && sumOf(play.lines, e.start) }
        : { ...e, script, play: undefined, featured: s.cast.filter((c) => names(script, c.name)).map((c) => c.id), end: e.start && countOut(script, e.start) })),
  };
}
/** Everybody a person can give a line to in this series. */
export const peopleOf = (s: Series): Person[] => [heroOf(s.hero.name, s.hero.look, ''), ...s.cast.map(personOf)];

/** Whether an idea typed by hand has something to count above heads. */
export const ideaCounts = (idea: string) => /\b(above|over) (\w+ ){0,2}heads?\b|\b(money|dollars?|earns?|richer|taller|shrinks?)\b/i.test(idea);

/** A brief for a story that stands alone, with the people of the town. */
export const singleBrief = (rule: string, counts: boolean, district: Location, heroName: string, effect: Effect | null = null, source?: string): Brief => ({
  mode: 'single', part: 1, rule, counts, district, heroName, seriesTitle: '', cast: REGULARS.map(({ name, role, personality, relationship }) => ({ name, role, personality, relationship })), returning: null, past: [], counter: counts ? counterFor(rule) : null,
  effect: seen(rule, counts, effect), ...(source ? { source } : {}),
});
/** The people of a story that stands alone, with their looks. */
export const singlePlay = (d: Draft, heroName: string, counter: Counter | null = null): Play => ({ ...castPlay(d, { name: d.heroName || heroName, look: HERO_LOOK }, [...REGULARS, ...d.fresh], 1), ...(counter ? { counter } : {}) });
