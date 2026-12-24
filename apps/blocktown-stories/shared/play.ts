import { character } from './shotlist';
import { spokenDelta } from './director';
import { STAT_COLOR } from './stat';
import { inPieces, plainScript, splitWords } from './text';
import { THINGS, THING_ACTIONS, actionIn, canDo, effectFor, headed, placeIn, thingsIn, type RealProp } from './things';
import { MATHS, unseenIn } from './words';
import {
  ACTIONS, EFFECTS, EMOTIONS, HERO, LINE_SHOTS, LOCATIONS, PARTS, PROPS, REACTIONS,
  type Action, type Actor, type Character, type Effect, type Emotion, type Line, type Location, type Prop, type Reaction, type Scene, type ShotList, type ShotType, type Strike, type Thing,
} from './types';
import { voiceFor, isCastVoice, type CastVoice } from './voices';

/**
 * A dialogue script: every line has a speaker, words, an action, a prop, a place
 * and a shot. This file reads such scripts, checks them before anything is
 * drawn, and turns them into the shot list that the stage plays.
 */
export type Look = Pick<Character, 'creatureType' | 'shirtColor' | 'pantsColor' | 'hairColor' | 'hairStyle' | 'skin' | 'accessory' | 'decal'>;
export interface Person { id: string; name: string; role: string; voice: CastVoice; look: Look; /** What they are after in this part. */ want: string }
export interface Play {
  lines: Line[];
  /** What we see each time the rule strikes. */
  effect: Effect;
  /** The hero first. */
  people: Person[];
  /** A narrator tells it; nobody else has a voice. */
  told?: boolean;
  /** On screen while the last shot holds: "Part 2?" */
  ending: string;
  /** The number above the hero's head, for a video that is not part of a series. */
  counter?: { label: string; icon: string; value: number };
}

export const NARRATOR = 'Narrator';
export const MAX_WORDS = 10;
export const isNarrator = (l: Pick<Line, 'speaker'>) => /^narrator$/i.test(l.speaker);
export const wordsIn = (s: string) => splitWords(s).length;
/** About how long a line takes to say, with the breath before it. */
/** Measured on the voices of six stories. */
export const secondsFor = (line: string) => 0.85 + wordsIn(line) / 5;
export const playSeconds = (lines: Line[]) => lines.reduce((n, l) => n + secondsFor(l.line), 0) + 1.6;
/** The script as text: one line each, "Leo: That is my bike!" */
export const textOf = (lines: Line[]) => lines.map((l) => `${l.speaker}: ${l.line}`).join('\n');

const SPOKEN = /^\s*(?:[-*•]\s*)?([\p{L}][\p{L}\p{N} .'’-]{0,23}?)\s*:\s*(\S.*)$/u;
/** Whether a pasted text is written as "Name: line". */
export function isDialogue(text: string): boolean {
  const rows = plainScript(text).split('\n').filter((r) => r.trim());
  return rows.length >= 2 && rows.filter((r) => SPOKEN.test(r)).length >= rows.length * 0.7;
}

/** Whether a character is named: "Grandma Pearl" also answers to "Grandma" and "Pearl". */
export function names(text: string, name: string): boolean {
  const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
  const t = ` ${plain(text)} `;
  return [plain(name), ...plain(name).split(' ').filter((w) => w.length > 2 && !/^(mr|mrs|ms|miss|the|old|big|little|doctor|uncle|aunt|captain|officer|king|queen|mayor|chef|coach)$/.test(w))].some((n) => n && (t.includes(` ${n} `) || t.includes(` ${n} s `)));
}

const pick = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => {
  const s = String(v ?? '').toLowerCase().replace(/[^a-z]/g, '');
  return list.find((x) => x.toLowerCase() === s) ?? fallback;
};
/** Other names a writer may use for a thing: "trash can", "gift box", "ice cream cone". */
const propFrom = (v: unknown): Prop => { const p = pick(v, PROPS, 'none'); return p !== 'none' ? p : thingsIn(String(v ?? '').replace(/_/g, ' '))[0] ?? 'none'; };
const SHOT_WORDS: Record<string, Line['shot']> = { wideshot: 'wide', aerial: 'wide', citywide: 'wide', cityWide: 'wide', mediumshot: 'medium', closeupface: 'closeup', pushin: 'closeup', sidetracking: 'tracking', fronttracking: 'tracking', two: 'twoShot', overtheshoulder: 'overShoulder', insert: 'medium' };

/** Moods writers use, and the face that comes closest. */
const MOODS: Record<string, Emotion> = {
  neutral: 'cool', calm: 'cool', proud: 'cool', confident: 'cool', mysterious: 'cool', smug: 'cool', serious: 'cool', sly: 'cool', surprised: 'shocked', confused: 'shocked', amazed: 'shocked', curious: 'happy', excited: 'happy', amused: 'happy', hopeful: 'happy',
  annoyed: 'angry', mad: 'angry', furious: 'angry', strict: 'angry', nervous: 'embarrassed', guilty: 'embarrassed', ashamed: 'embarrassed', shy: 'embarrassed', worried: 'sad', upset: 'sad', disappointed: 'sad', afraid: 'scared', terrified: 'scared', panicked: 'scared',
};

export function readLine(raw: unknown, before?: Line): Line | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\*\*|__|[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '').replace(/\s+/g, ' ').trim().slice(0, max) : '');
  let line = str(r.line ?? r.text, 300).replace(/^["“](.*)["”]$/, '$1').replace(/\([^)]*\)|\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
  if (!/[\p{L}\p{N}]/u.test(line)) return null;
  if (!/[.!?…]["”']?$/.test(line)) line = `${line.replace(/[,;:\s—-]+$/, '')}.`;
  const speaker = str(r.speaker, 24).replace(/[^\p{L}\p{N} .'’-]/gu, '').trim() || NARRATOR;
  const rule = typeof r.rule === 'string' && !/^(none|null|no|false|0)$/i.test(r.rule.trim()) ? str(r.rule, 24) : r.rule === true || (typeof r.rule === 'number' && r.rule > 0) ? speaker : '';
  return tuneLine({
    speaker: /^narrator$/i.test(speaker) ? NARRATOR : speaker, line,
    action: pick(r.action, ACTIONS, 'talk'), emotion: EMOTIONS.find((e) => e === r.emotion) ?? MOODS[String(r.emotion).toLowerCase()] ?? moodOf(line), to: str(r.to, 24), react: pick(r.react, REACTIONS, 'none'),
    prop: propFrom(r.prop), location: pick(r.location, LOCATIONS, before?.location ?? 'town'),
    shot: LINE_SHOTS.find((x) => x.toLowerCase() === String(r.shot ?? '').toLowerCase()) ?? SHOT_WORDS[String(r.shot ?? '').toLowerCase().replace(/[^a-z]/g, '')] ?? 'medium',
    part: pick(r.part, PARTS, before?.part ?? 'problem'), rule, delta: Math.round(Math.max(-1e6, Math.min(1e6, Number(r.delta) || 0))) || spokenDelta(line),
  });
}

/** "Did you take my cookie?": then the other one has it. */
export const BLAME = /\b(you|who)\b.*\b(take|took|taken|steal|stole|stolen|eat|ate|eaten|hide|hid|have|has|got|break|broke)\b/i;
/** What hands do while somebody says this. */
export function gesture(line: string): Action {
  if (/\b(ha ?ha|funny|joke)\b/i.test(line)) return 'laugh';
  if (/\b(help|run|watch out|look out|oh no|scream\w*)\b/i.test(line)) return 'scared';
  if (/^\W*(hi|hello|hey|bye|good morning)\b/i.test(line)) return 'wave';
  if (/\b(look|your|that is|there|behind|he|she|him|her|this|you)\b/i.test(line)) return 'point';
  if (/\b(why|what|how|maybe|think|wait|hmm+)\b/i.test(line)) return 'think';
  if (/\b(no|not|never|stop|nothing|don't)\b/i.test(line)) return 'armsCrossed';
  return /\b(just|only|very|fine|okay)\b/i.test(line) ? 'shrug' : 'talk';
}

/** Makes the picture fit the words: whatever is named is there, and what is said is done. */
export function tuneLine(l: Line): Line {
  const out = { ...l };
  const said = thingsIn(l.line);
  if (said.length && !said.includes(out.prop as RealProp)) out.prop = said[0];
  if (out.action === 'ride' && out.prop !== 'car') out.prop = 'bike';
  if (out.prop !== 'none') {
    const does = actionIn(l.line, out.prop, isNarrator(l));
    if (does && does !== out.action) out.action = does;
    if (!canDo(out.action, out.prop)) out.action = THINGS[out.prop].kind === 'hand' ? 'hold' : THINGS[out.prop].opens && out.action === 'open' ? 'open' : 'point';
    // Whoever talks about a thing shows it.
    if (out.action === 'talk') out.action = THINGS[out.prop].kind === 'hand' && !BLAME.test(l.line) ? 'hold' : 'point';
  } else if (THING_ACTIONS.has(out.action)) out.action = 'talk';
  if (out.action === 'talk' && out.prop === 'none') out.action = gesture(out.line);
  // People stand still to talk. Only the narrator can talk over somebody walking.
  if (!isNarrator(out) && ['walk', 'walkAway', 'idle'].includes(out.action)) out.action = 'talk';
  // The words say how somebody feels: nobody sweats with fear in a line that is not about fear.
  if (out.emotion === 'scared' && !/[!?…]|\b(help|no|run|scared|monster|please|afraid)\b/i.test(out.line)) out.emotion = 'shocked';
  out.location = placeIn(out.line, out.location) ?? out.location;
  return out;
}

const idOf = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'someone';
export function personFrom(name: string, role: string, want: string, voice: unknown, look: unknown, n: number): Person {
  const c = character({ ...(look && typeof look === 'object' ? look : {}), id: idOf(name), name: `${name} ${role}` }, n);
  const { creatureType, shirtColor, pantsColor, hairColor, hairStyle, skin, accessory, decal } = c;
  return { id: idOf(name), name, role, want, look: { creatureType, shirtColor, pantsColor, hairColor, hairStyle, skin, accessory, decal }, voice: isCastVoice(voice) ? voice : voiceFor({ ...c, name }, role, n) };
}

/** Reads a pasted "Name: line" script. Known people keep their looks. */
export function playFrom(text: string, known: Person[], effect?: Effect): Play {
  const lines: Line[] = [];
  let place: Location = 'town';
  // A long speech becomes several lines of the same person, so nothing of it is lost.
  const rows = plainScript(text).split('\n').filter((r) => r.trim()).flatMap((r) => { if (r.length <= 170) return [r]; const m = r.match(SPOKEN); return inPieces(m ? m[2] : r, 20).map((p) => (m ? `${m[1]}: ${p}` : p)); });
  for (const row of rows) {
    const m = row.match(SPOKEN);
    const speaker = m ? known.find((p) => names(m[1], p.name))?.name ?? m[1].trim() : NARRATOR;
    // A star at the end marks where the rule strikes.
    const said = (m ? m[2] : row).trim(), words = said.replace(/\s*\*$/, ''), star = said !== words;
    const l = readLine({ speaker, line: words, location: placeIn(words, place) ?? place, emotion: moodOf(words), react: /!|\?/.test(words) ? 'gasp' : 'none', rule: star ? speaker : '' });
    if (l) { place = headed(words) ?? l.location; lines.push(l); }
  }
  const people = [...new Set(lines.filter((l) => !isNarrator(l)).map((l) => l.speaker))].map((n, i) => known.find((p) => p.name === n) ?? personFrom(n, '', '', undefined, i ? undefined : heroLook(), i));
  if (!people.length) people.push(personFrom('Leo', '', '', 'hero', heroLook(), 0));
  lines.forEach((l, i) => { l.part = i === 0 ? 'hook' : i >= lines.length - 2 ? 'cliffhanger' : 'problem'; if (!l.to) l.to = lines.slice(0, i).findLast((x) => x.speaker !== l.speaker && !isNarrator(x))?.speaker ?? lines.find((x) => x.speaker !== l.speaker && !isNarrator(x))?.speaker ?? ''; });
  const what = effect ?? effectFor(lines.slice(0, 3).map((l) => l.line).join(' '));
  const beast = what === 'monster' && people.find((p) => p.look.creatureType !== 'human');
  if (what !== 'none' && !lines.some((l) => l.rule)) {
    // No stars: it struck whoever spoke just before somebody noticed.
    const seen = lines.filter((l, i) => !isNarrator(l) && lines[i + 1] && lines[i + 1].speaker !== l.speaker && NOTICED[what]?.test(lines[i + 1].line));
    const hero = lines.filter((l) => l.speaker === people[0].name), spread = [lines[0], hero[Math.floor(hero.length / 2)], hero.at(-2)];
    for (const l of [lines[0], ...seen, ...(seen.length < 2 ? spread : [])]) if (l) l.rule = isNarrator(l) ? people[0].name : l.speaker;
  }
  // "Leo, your nose!" is said by somebody else than the one it happens to.
  for (const l of lines) if (l.rule && l.rule === l.speaker && l !== lines[0] && !/\b(I|I'm|my|me|we|our)\b/i.test(l.line)) {
    const about = people.find((p) => p.name !== l.speaker && names(l.line, p.name)) ?? (/\byou(r|'re)?\b/i.test(l.line) ? people.find((p) => names(l.to, p.name)) : undefined);
    if (about) l.rule = about.name;
  }
  if (beast) lines.forEach((l) => { if (l.rule) l.rule = beast.name; });
  return { lines, people, effect: what, ending: 'Part 2?' };
}
/** How people talk about what they just saw. */
const NOTICED: Partial<Record<Effect, RegExp>> = {
  nose: /\bnose\b/i, bighead: /\bhead\b/i, giant: /\b(big|bigger|grow\w*|giant|tall\w*|huge)\b/i, tiny: /\b(small\w*|tiny|shr[iu]nk\w*)\b/i, hair: /\bhair\b/i, float: /\b(float\w*|air|fly\w*|ground|up there|feet)\b/i, green: /\bgreen\b/i, freeze: /\b(ice|frozen|fr[eo]ez\w*|froze)\b/i,
  glow: /\b(glow\w*|shin\w+|light)\b/i, shadow: /\bshadow\b/i, bubble: /\b(bubble|think\w*|want)\b/i, monster: /\b(big|bigger|grow\w*|huge)\b/i, prop: /\b(big|bigger|grow\w*|huge|giant)\b/i,
};
const heroLook = () => { const { creatureType, shirtColor, pantsColor, hairColor, hairStyle, skin, accessory, decal } = HERO; return { creatureType, shirtColor, pantsColor, hairColor, hairStyle, skin, accessory, decal }; };
export function moodOf(words: string): Emotion {
  if (/\b(help|run|scared|monster|afraid)\b/i.test(words)) return 'scared';
  if (/\b(hate|stop|thief|liar|mine|how dare)\b/i.test(words)) return 'angry';
  if (/\b(sorry|sad|lost|cry)\b/i.test(words)) return 'sad';
  if (/\b(you (stole|took|lied|ate|did)|get out|give (it|me)|enough|never)\b/i.test(words)) return 'angry';
  if (/\b(love|yummy|delicious|so good|my favou?rite|thank you)\b/i.test(words)) return 'love';
  if (/\b(I am (the|a) (best|king|queen|star|rich|genius|hero|boss)|I am (rich|perfect|famous)|easy|obviously|no problem)\b/i.test(words)) return 'cool';
  if (/\b(I (just|only|did not|didn't|never|forgot)|not me|it was|I swear|I am not|I'm not|nothing)\b/i.test(words)) return 'embarrassed';
  if (/!$/.test(words) || /^(what|why|who|where|how|wait)\b.*\?$/i.test(words)) return 'shocked';
  return /\?$/.test(words) ? 'cool' : 'happy';
}

/* ---------- the checker ---------- */

export interface Check { ok: boolean; text: string; /** Which line, counted from 0; none = the whole script. */ line?: number }

const RESOLVED = /\b(happens? next|the end|happily ever after|back to normal|lesson (was )?learned|problem solved)\b/i;
export const personIn = (play: Pick<Play, 'people'>, name: string): Person | undefined => (name ? play.people.find((p) => p.name === name) ?? play.people.find((p) => names(name, p.name) || names(p.name, name)) : undefined);

/** Everything that is wrong with one line, in words a writer can act on. */
export function lineProblems(play: Play, i: number): string[] {
  const l = play.lines[i], wrong: string[] = [];
  const n = wordsIn(l.line);
  if (n > MAX_WORDS) wrong.push(`${n} words, the limit is ${MAX_WORDS}. Say it in 8.`);
  if (MATHS.test(l.line) && !l.delta) wrong.push('sounds like a sum. Say it in plain words.');
  for (const { word, why } of unseenIn(l.line, play.people.flatMap((p) => [p.name, p.role]), play.effect)) {
    wrong.push(why === 'abstract' ? `"${word}" cannot be seen. Say what happens instead.` : why === 'poetry' ? `"${word}" is poetry, not something people say.` : `the picture cannot show "${word}". Use something from the list or leave it out.`);
  }
  const long = l.line.split(/[^\p{L}'-]+/u).find((w) => w.length > 12 && !play.people.some((p) => p.name.includes(w)));
  if (long) wrong.push(`"${long}" is a hard word. Use one a ten year old says.`);
  if (/[;—]|\.{3}.*\.{3}/.test(l.line)) wrong.push('too many pauses for one short line.');
  if (!isNarrator(l) && !personIn(play, l.speaker)) wrong.push(`${l.speaker} is not one of the people in this story.`);
  if (/never (speaks|talks)/.test(personIn(play, l.speaker)?.role ?? '')) wrong.push(`${l.speaker} never speaks. Give the line to somebody else.`);
  const said = thingsIn(l.line);
  if (said.length > 2) wrong.push('three things in one line are too many to show.');
  if (said.length && !said.includes(l.prop as RealProp)) wrong.push(`says "${said[0]}" but shows "${l.prop}".`);
  if (!canDo(l.action, l.prop)) wrong.push(`nobody can ${l.action} "${l.prop}".`);
  const place = placeIn(l.line, l.location);
  if (place && place !== l.location) wrong.push(`talks about another place than the one we see (${l.location}).`);
  return wrong;
}

const tooShort = (seconds: number) => `too short. Insert ${Math.ceil((37 - seconds) / 2)} lines: an excuse, an answer, somebody who notices something`;
/** Under 34 seconds a story passes, but the writer is asked for more. */
export const wantsMore = (lines: Line[]): string[] => { const s = playSeconds(lines); return s >= 28 && s < 34 ? [`About ${Math.round(s)} seconds long: ${tooShort(s)}.`] : []; };

/** Runs every rule over a script. The log is shown to the person as it is. */
export function checkPlay(play: Play): Check[] {
  const { lines } = play, log: Check[] = [];
  const rule = (ok: boolean, text: string, line?: number) => log.push({ ok, text, ...(line === undefined ? {} : { line }) });
  if (!lines.length) return [{ ok: false, text: 'There is no script yet.' }];
  const seconds = playSeconds(lines), total = lines.reduce((n, l) => n + wordsIn(l.line), 0);
  const spoken = lines.filter((l) => !isNarrator(l)).reduce((n, l) => n + wordsIn(l.line), 0) / total;
  const hook = lines[0], end = lines.at(-1)!;
  rule(wordsIn(hook.line) <= 9 && (!!hook.rule || /[!?]/.test(hook.line)), wordsIn(hook.line) > 9 ? 'The hook takes longer than 2 seconds: at most 9 words.' : hook.rule || /[!?]/.test(hook.line) ? `Hook in the first line: "${hook.line}"` : 'The first line is not a hook. Shock us, and show the rule at once.');
  rule(spoken >= 0.7, `${Math.round(spoken * 100)}% of the words are said by characters (need 70%).`);
  let quiet = 0, longest = 0;
  for (const l of lines) { quiet = isNarrator(l) ? quiet + secondsFor(l.line) : 0; longest = Math.max(longest, quiet); }
  rule(longest < 10, longest < 10 ? 'Somebody on screen talks at least every 10 seconds.' : `Nobody on screen talks for ${longest.toFixed(0)} seconds.`);
  rule(seconds >= 28 && seconds <= LONGEST, `About ${Math.round(seconds)} seconds long${seconds < 28 ? `: ${tooShort(seconds)}` : seconds > LONGEST ? `: too long. Remove ${Math.max(1, Math.ceil((seconds - LONGEST + 1) / 2))} lines the story can do without, never the first two, the last three or one where the rule strikes` : ' (aim 35 to 45)'}.`);
  const talkers = new Set(lines.filter((l) => !isNarrator(l)).map((l) => l.speaker));
  rule(talkers.size >= 2, talkers.size >= 2 ? `${[...talkers].join(', ')} talk to each other.` : 'Only one person talks. At least two must talk to each other.');
  const alone = lines.findIndex((l, i) => i > 2 && !isNarrator(l) && lines.slice(i - 3, i).every((x) => x.speaker === l.speaker));
  if (alone >= 0) rule(false, `${lines[alone].speaker} says four lines in a row. Let somebody else answer.`, alone);
  const strikes = lines.filter((l) => l.rule).length;
  if (play.effect !== 'none') rule(strikes >= 3, `The rule strikes ${strikes} times${strikes >= 3 ? ', bigger each time' : '. It must strike at least 3 times, bigger each time'}.`);
  else if (lines.filter((l) => l.delta).length >= 2) rule(true, `The number above the head changes ${lines.filter((l) => l.delta).length} times.`);
  else rule(false, 'The rule has nothing to see. Choose an effect for it.');
  const question = /\?["”']?$/.test(end.line);
  rule(question && !lines.slice(-3).some((l) => RESOLVED.test(l.line)), question ? `Ends on a cliffhanger question: "${end.line}"` : 'The last line must be a cliffhanger question that ends with "?". Insert one after the last line: a question about the last thing we saw, like "Who is going to catch her now?", never "What will happen next?"');
  const same = lines.findIndex((l, i) => lines.some((x, k) => k < i && x.line.toLowerCase() === l.line.toLowerCase()));
  if (same >= 0) rule(false, 'says the same as an earlier line.', same);
  const bad = lines.flatMap((_, i) => lineProblems(play, i).map((text) => ({ ok: false, text, line: i })));
  log.push(...bad);
  if (!bad.length) rule(true, `All ${lines.length} lines: at most ${MAX_WORDS} words, plain words, and everything named is in the picture.`);
  return log;
}
export const passes = (log: Check[]) => log.every((c) => c.ok);
export const problemsOf = (log: Check[]) => log.filter((c) => !c.ok).map((c) => (c.line === undefined ? c.text : `Line ${c.line + 1}: ${c.text}`));

/** Seconds a story may take when it is read. */
const LONGEST = 46;
/** "Your nose is huge!" is said to whoever has it. */
const YOURS: Partial<Record<Effect, RegExp>> = { nose: /\byour (\w+ )?nose\b/i, bighead: /\byour (\w+ )?head\b/i, hair: /\byour (\w+ )?hair\b/i, shadow: /\byour (\w+ )?shadow\b/i };
/** "It says...": somebody reads aloud. */
const READS = /\b(it|this|that|letter|paper|list|sign|book) says\b/i;
const READABLE: ReadonlySet<string> = new Set(['paper', 'letter', 'book', 'homework', 'phone', 'calendar']);

/** "Jax is bringing a balloon". */
const HAS = '(?:has|have|had|got|gets|holds?|holding|brings?|bringing|brought|carries|carrying|took|stole|found|bought|with)\\b';
const STUCK = /\b(my|your|his|her|the|\w+'s) (?:\w+ )?(?:nose|head|face)\b.*\b(?:in|into|on|hits?|hitting|stuck|through|touch\w*|inside|under|against)\b/i;

/** Last questions for a story that forgot its own. */
const LAST: Record<Effect, (who: string) => [string, Prop]> = {
  none: (w) => [`Who can help ${w} now?`, 'none'], nose: () => ['Whose nose is in that door?', 'door'], bighead: () => ['Will that head fit through the door?', 'door'], giant: (w) => [`Who can stop a giant ${w}?`, 'none'], tiny: (w) => [`Wait. Where did ${w} go?`, 'none'],
  hair: () => ['Did that hair just move?', 'none'], float: (w) => [`Who will get ${w} down?`, 'none'], green: (w) => [`Why is ${w} turning green too?`, 'none'], freeze: () => ['Who is going to freeze next?', 'none'], glow: (w) => [`Why is ${w} glowing too?`, 'none'],
  shadow: () => ['Why is that shadow still moving?', 'none'], bubble: () => ['Whose bubble is that?', 'none'], monster: () => ['Is the monster still hungry?', 'none'], prop: () => ['Did it just get bigger again?', 'none'],
};

/** Last resort: drops lines that still break a rule, if the story can do without them. */
export function mendPlay(play: Play): Play {
  let lines = play.lines.filter((l, i) => !play.lines.some((x, k) => k < i && x.line.toLowerCase() === l.line.toLowerCase()));
  for (let i = lines.length - 2; i > 0; i--) {
    if (lines.length <= 11) break;
    if (lineProblems({ ...play, lines }, i).length && !(lines[i].rule && lines.filter((l) => l.rule).length <= 3)) lines.splice(i, 1);
  }
  // Too much narration goes the same way.
  const share = () => lines.filter((l) => !isNarrator(l)).reduce((n, l) => n + wordsIn(l.line), 0) / lines.reduce((n, l) => n + wordsIn(l.line), 0);
  for (let i = lines.length - 2; i > 0 && share() < 0.7 && lines.length > 11; i--) if (isNarrator(lines[i]) && !lines[i].rule) lines.splice(i, 1);
  // Too long: a line in the middle that shows nothing goes first, and never the answer to a question.
  const long = () => playSeconds(lines) > LONGEST;
  while (long() && lines.length > 14) {
    const free = lines.map((l, i) => ({ i, cost: (l.prop === 'none' ? 0 : 2) + (/\?/.test(l.line) ? 2 : 0) + (/\?["”']?$/.test(lines[i - 1]?.line ?? '') ? 3 : 0) + (/["“”]/.test(l.line) ? 3 : 0) + (lines[i + 1]?.rule ? 2 : 0) + (STUCK.test(l.line) ? 4 : 0) - wordsIn(l.line) * 0.1 })).filter(({ i }) => i > 1 && i < lines.length - 3 && !lines[i].rule && !lines[i].delta);
    if (!free.length) break;
    lines = lines.filter((_, i) => i !== free.reduce((a, b) => (b.cost < a.cost ? b : a)).i);
  }
  // Nothing is solved at the end.
  lines = lines.filter((l, i) => i < lines.length - 4 || !RESOLVED.test(l.line));
  // A last line with something wrong in it is no loss.
  if (lines.length > 9 && lineProblems({ ...play, lines }, lines.length - 1).length) lines = lines.slice(0, -1);
  if (!/\?["”']?$/.test(lines.at(-1)!.line)) {
    const last = lines.at(-1)!, hero = play.people[0].name;
    const asks = isNarrator(last) || last.speaker === hero ? play.people.find((p) => p.name !== hero && lines.some((l) => l.speaker === p.name))?.name ?? hero : hero;
    const [line, prop] = LAST[play.effect](asks === hero ? play.people[1]?.name.split(' ')[0] ?? 'Mia' : hero);
    lines = [...lines, tuneLine({ ...last, speaker: asks, to: asks === hero ? play.people[1]?.name ?? '' : hero, line, action: 'point', emotion: 'shocked', prop, part: 'cliffhanger', rule: '', delta: 0, react: 'gasp', shot: 'closeup' })];
  }
  return { ...play, lines };
}

/* ---------- from lines to shots ---------- */

/** What a reaction looks like. */
const REACT: Record<Reaction, [Action, Emotion]> = {
  none: ['nod', 'happy'], gasp: ['scared', 'shocked'], laugh: ['laugh', 'happy'], scared: ['scared', 'scared'], angry: ['armsCrossed', 'angry'], cry: ['cry', 'sad'],
  shrug: ['shrug', 'happy'], facepalm: ['facepalm', 'embarrassed'], cheer: ['celebrate', 'happy'], think: ['think', 'cool'], cool: ['armsCrossed', 'cool'],
};
const SHOT: Record<Line['shot'], ShotType> = { closeup: 'closeup', medium: 'medium', twoShot: 'twoShot', overShoulder: 'overShoulder', lowAngle: 'lowAngle', reaction: 'reaction', wide: 'cityWide', tracking: 'frontTracking' };
export const TRAVELS: ReadonlySet<Action> = new Set<Action>(['ride', 'run', 'chase', 'walk', 'walkAway']);

/** Ways to have something that need the hands. */
const IN_HANDS: ReadonlySet<Thing['use']> = new Set<Thing['use']>(['hold', 'throw', 'catch', 'eat', 'drop', 'give', 'take', 'wear', 'open']);
const inHands = (t: Thing) => IN_HANDS.has(t.use) && THINGS[t.kind as RealProp].kind === 'hand';

/** How far the rule has got after its k-th strike of n, 0 to 1. The first one can already be seen. */
export const strikeLevel = (k: number, n: number) => (k <= 0 ? 0 : n <= 1 ? 0.6 : 0.3 + (0.7 * (k - 1)) / (n - 1));

export function directPlay(play: Play, title: string, counter: { label: string; icon: string; value: number } | null = null): ShotList {
  const { people, effect } = play;
  counter ??= play.counter ?? null;
  const hero = people[0];
  const characters: Character[] = people.map((p, i) => ({ ...p.look, id: p.id, name: p.name, voice: p.voice, stat: counter && !i ? { ...counter, color: STAT_COLOR } : null }));
  const find = (name: string) => personIn(play, name);
  const creature = people.find((p) => p.look.creatureType !== 'human');
  const strikes = play.lines.filter((l) => l.rule).length;
  const level = new Map<string, number>();
  let struck = 0, made = 0, shades = false;
  let before: string[] = [];
  /** In which line a thing was last about something. */
  const named = new Map<string, number>();
  let here: string[] = [], place: Location | null = null;
  /** Things in somebody's hands or on their head, and things standing about in this place. */
  let kept: Thing[] = [], about: Thing[] = [];
  const now = (n: number) => 1 + 1.5 * n;

  const scenes = play.lines.map((l, i): Scene => {
    const last = i === play.lines.length - 1;
    const speaker = isNarrator(l) ? null : find(l.speaker) ?? hero;
    const target = effect === 'monster' ? creature ?? hero : l.rule ? find(l.rule) ?? speaker ?? hero : null;
    // Whoever does what the narrator tells.
    const doer = speaker ?? find(l.to) ?? (l.rule ? target : null) ?? hero;
    let listener = speaker ? find(l.to) : play.told ? find(l.with ?? '') ?? null : null;
    if (listener === speaker) listener = null;
    const long = [...level.keys()].map((id) => people.find((p) => p.id === id)).find((p) => p && p !== speaker);
    if (speaker && long && YOURS[effect]?.test(l.line) && !(listener && level.has(listener.id))) listener = long;
    if (l.location !== place) { place = l.location; here = []; about = []; kept = kept.filter((t) => t.use === 'worn' || effect === 'prop'); }
    const wanted = [hero, doer, listener, l.rule ? target : null, ...people.filter((p) => names(l.line, p.name)), last ? creature : null].filter((p): p is Person => !!p);
    // The last picture needs somebody to face.
    if (last && new Set(wanted.map((p) => p.id)).size < 2 && here.length < 2 && people[1]) wanted.push(people[1]);
    for (const p of wanted) if (!here.includes(p.id)) here.push(p.id);
    // In a told story people come and go: who has not been mentioned for a while has left.
    if (play.told) { const mine = wanted.map((p) => p.id); here = here.filter((id) => mine.includes(id) || before.includes(id)); before = mine; }
    while (here.length > 4) {
      const out = here.find((id) => id !== hero.id && !wanted.some((p) => p.id === id));
      if (!out) break;
      here = here.filter((id) => id !== out);
    }
    here = here.slice(0, 4);
    if (speaker && !listener) listener = people.find((p) => p.id !== speaker.id && here.includes(p.id)) ?? null;

    let strike: Strike | null = null;
    if (l.rule && effect !== 'none' && target) {
      const to = strikeLevel(++struck, strikes);
      strike = { who: effect === 'prop' ? 'thing' : target.id, kind: effect, from: level.get(effect === 'prop' ? 'thing' : target.id) ?? 0, to };
      level.set(strike.who, to);
    }

    // The things of this line.
    const things: Thing[] = [];
    const add = (kind: Prop, use: Thing['use'], by: string, to: string | null, old?: Thing) => {
      const from = old?.size ?? (strike?.who === 'thing' ? now(strike.from) : 1);
      const grows = strike?.who === 'thing' && !things.length;
      const t: Thing = { id: old?.id ?? `${kind}${++made}`, kind, use, by, to, from, size: grows ? now(strike!.to) : from, fresh: !old };
      things.push(t);
      return t;
    };
    const kinds = [...new Set([l.prop, ...thingsIn(l.line)])].filter((k): k is RealProp => k !== 'none').slice(0, 2);
    // Whoever reads aloud has the letter in hand.
    let act0: Action = l.action, shot = l.shot;
    if (!kinds.length && speaker && READS.test(l.line)) {
      const read = [...kept].reverse().find((t) => READABLE.has(t.kind) && here.includes(t.by));
      if (read) { kinds.push(read.kind as RealProp); act0 = read.by === speaker.id ? 'hold' : 'take'; if (shot === 'closeup') shot = 'medium'; }
    }
    kinds.forEach((kind, n) => {
      const mine = kept.find((t) => t.kind === kind && t.by === doer.id) ?? kept.find((t) => t.kind === kind && here.includes(t.by));
      const lying = about.find((t) => t.kind === kind);
      const act = n ? null : act0;
      if (!n && effect === 'bubble' && strike) { add(kind, 'thought', strike.who, null); return; }
      const other = listener?.id ?? here.find((id) => id !== doer.id) ?? null;
      if (kind === 'sunglasses' && act === 'wear' && shades) { add(kind, 'hold', doer.id, null, mine); return; }
      if (THINGS[kind].kind === 'ride' && act === 'ride') { add(kind, 'ride', doer.id, null, lying); return; }
      if (THINGS[kind].kind !== 'hand') {
        // "Your nose is stuck in the door!"
        const whose = l.line.match(STUCK)?.[1].toLowerCase();
        // Said to whoever has that nose.
        const long = here.find((id) => id !== doer.id && level.has(id));
        if (whose === 'your' && speaker && long && !(listener && level.has(listener.id))) listener = people.find((p) => p.id === long)!;
        const victim = !whose ? null : whose === 'my' ? doer.id : whose === 'your' ? listener?.id ?? null : here.find((id) => level.has(id)) ?? null;
        const t = add(kind, act === 'open' ? 'open' : 'stand', victim ?? (lying?.poked ? lying.by : doer.id), null, lying);
        if (victim || lying?.poked) t.poked = true;
        return;
      }
      // "Jax is bringing a balloon": then Jax has it.
      const has = people.find((p) => p !== doer && here.includes(p.id) && p.name.split(' ').some((w) => w.length > 2 && new RegExp(`\\b${w.replace(/[^\p{L}\d]/gu, '')} (?:\\w+ ){0,2}?${HAS}`, 'iu').test(l.line)));
      if (has && !(act && ['throw', 'eat', 'drop', 'give', 'take', 'catch'].includes(act))) { add(kind, 'hold', has.id, null, mine); return; }
      if (act === 'take') { add(kind, 'take', doer.id, mine && mine.by !== doer.id ? mine.by : other, mine); return; }
      if (act === 'catch') { add(kind, 'catch', doer.id, other, mine); return; }
      if (act && ['throw', 'eat', 'drop', 'give', 'open', 'wear'].includes(act)) { if (act === 'wear' && kind === 'sunglasses') shades = true; add(kind, act as Thing['use'], doer.id, act === 'give' || act === 'throw' ? other : null, mine); return; }
      if (mine?.use === 'worn') { add(kind, 'worn', mine.by, null, mine); return; }
      if (!mine && lying) { add(kind, 'lie', doer.id, null, lying); return; }
      // "Who ate my cookie?" is said to whoever has it.
      if (!n && !mine && other && speaker && BLAME.test(l.line)) { add(kind, 'hold', other, null); return; }
      // Somebody else has it: then that is who they talk to about it, and both are in the picture.
      if (!n && mine && mine.by !== doer.id && mine.by !== listener?.id) { const has = people.find((p) => p.id === mine.by); if (has && speaker) listener = has; }
      // Two things named in one line: the other person has the second one.
      const full = n > 0 && things.some((t) => inHands(t) && t.by === doer.id);
      add(kind, 'hold', full && other ? other : mine?.by ?? doer.id, null, mine);
    });
    for (const t of things) named.set(t.id, i);
    // What stands around stays for a while, also when its owner has gone.
    if (play.told) about = about.filter((t) => i - (named.get(t.id) ?? i) <= 3 || things.some((x) => x.id === t.id)).map((t) => (here.includes(t.by) ? t : { ...t, by: hero.id }));
    // Whatever people still hold or wear, and what stands or lies here, stays.
    for (const t of [...kept, ...about]) if (!things.some((x) => x.id === t.id || (inHands(t) && inHands(x) && (x.by === t.by || x.to === t.by))) && here.includes(t.by) && things.length < 5) things.push({ ...t, from: t.size, fresh: false });
    kept = kept.filter((t) => !here.includes(t.by) || !things.some((x) => x.id === t.id));
    const rest = kept;
    kept = [...rest];
    for (const t of things) {
      const next = { ...t, from: t.size, fresh: false };
      if (t.use === 'hold' || t.use === 'open' && THINGS[t.kind as RealProp].kind === 'hand') kept.push({ ...next, use: 'hold' });
      else if (t.use === 'give' && t.to) kept.push({ ...next, use: 'hold', by: t.to, to: null });
      else if (t.use === 'take' || t.use === 'catch') kept.push({ ...next, use: 'hold', to: null });
      else if (t.use === 'wear' || t.use === 'worn') kept.push({ ...next, use: 'worn' });
      else if (t.use === 'drop' || t.use === 'throw') about.push({ ...next, use: 'lie' });
      else if (t.use === 'stand' || t.use === 'open') { if (!about.some((x) => x.id === t.id)) about.push({ ...next, use: 'stand' }); }
    }
    // One pair of hands: an old thing makes room for a new one.
    kept = kept.filter((t, k) => t.use === 'worn' || kept.filter((x, q) => q > k && x.by === t.by && x.use !== 'worn').length < 1);

    const mild: Emotion = strike ? 'shocked' : l.emotion === 'angry' || l.emotion === 'shocked' || l.emotion === 'scared' ? 'shocked' : 'happy';
    const actors: Actor[] = here.map((id): Actor => {
      const delta = l.delta && id === hero.id && counter ? l.delta : null;
      if (id === doer.id) return { id, action: act0, emotion: l.emotion, statDelta: delta };
      const [action, emotion] = id === listener?.id ? REACT[l.react === 'none' && strike ? 'gasp' : l.react] : [strike ? 'scared' : 'idle', mild] as [Action, Emotion];
      return { id, action, emotion, statDelta: delta };
    });
    actors.sort((a, b) => Number(b.id === hero.id) - Number(a.id === hero.id));
    return {
      text: l.line, location: l.location, actors, prop: l.prop, shotType: SHOT[shot], cameraMove: 'push', focusCharacter: doer.id, secondaryCharacter: listener?.id ?? null, duration: 2, transition: 'cut',
      speaker: speaker?.id ?? (l.says ? doer.id : null), ...(l.sky ? { sky: l.sky } : {}), ...(l.picture ? { picture: l.picture } : {}), things, strike, listener: listener?.id ?? null, react: l.react, wants: shot, part: l.part,
    };
  });
  return { title, characters, scenes, talk: { ending: play.ending, ...(play.told ? { told: true } : {}) } };
}
