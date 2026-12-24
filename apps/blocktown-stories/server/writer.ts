import { wantsMore, isNarrator, lineProblems, moodOf, names, readLine, textOf, tuneLine, wordsIn } from '../shared/play';
import { checkDraft, mendDraft, playOf, recast, strays, singleBrief, type Brief, type Draft, type Newcomer } from '../shared/series';
import { character, repairJson } from '../shared/shotlist';
import { EFFECT_NOTES, THINGS, type RealProp } from '../shared/things';
import { ACTIONS, CREATURES, EFFECTS, EMOTIONS, LINE_SHOTS, LOCATIONS, PARTS, REACTIONS, freePlace, type Effect, type Line, type Location, type Part } from '../shared/types';
import { isCastVoice, voiceFor } from '../shared/voices';
import { GroqError, chat } from './groq';

/** Writes the funniest and clearest stories of the models served today. */
const WRITER = 'qwen/qwen3.8-27b';
/** Decides what we see and repairs lines. Another model has its own limit per minute, so nobody waits. */
const FIXER = 'openai/gpt-oss-120b';
/** Titles and notes. */
const HELPER = 'openai/gpt-oss-20b';

const props = (test: (p: RealProp) => boolean) => (Object.keys(THINGS) as RealProp[]).filter(test).join(', ');
const PROPS_NOTE = `PROPS, the only things that exist: ${props(() => true)}.
- eat only: ${props((p) => !!THINGS[p].food)}. open only: ${props((p) => !!THINGS[p].opens)}. wear only: ${props((p) => !!THINGS[p].worn)}. ride only: bike, car. ${props((p) => THINGS[p].kind === 'stand')} stand on the ground; people point at them.
- hold, throw, catch, drop, give, take: all other props.`;

const NAMES = (Object.keys(THINGS) as RealProp[]).join(', ').replace('trashcan', 'trash can').replace('icecream', 'ice cream');

/** The writer only writes. How it looks is the director's job. */
const story = (places: readonly Location[]) => `You write viral TikTok comedy skits for a blocky cartoon town. Only talking: people want something, argue, make excuses and get caught. A ten year old laughs and can retell it.

First think in PLAN, then write the skit. Use exactly this format, plain text:
PLAN: 5 short sentences. What does the hero want? Who stops them? What stupid thing does the hero do again and again, bigger each time? Which secret of somebody we know turns everything around? What new shock ends it?
HERO: name
NEW: name | who they are | how they are | human or a creature
#hook location
Name: words *
#problem location
...
#escalation location
...
#twist location
...
#cliffhanger location
...the very last line is a question?

ONE STORY: the PLAN is the whole story, and every line serves it. One single thing from the list is what everybody wants or fights about, and it is in most scenes. Three or four people, no more. If somebody says something strange, the next line shows why.

A star * at the end of a line means: the rule strikes the speaker right there and we see it.

LENGTH: 18 to 20 lines in all, about 110 words. hook 2, problem 4 or 5, escalation 5, twist 4, cliffhanger 2 or 3.
- hook: the hero says the rule, "In this town, ...!", 8 words at most, and it strikes them at once *. Somebody screams about what they see.
- problem: the hero wants one simple thing. Somebody asks a question. The hero breaks the rule to get out of it *.
- escalation: the hero does the same stupid thing again, bigger, in front of somebody worse *. What we see now causes real trouble: it knocks something over, it gets stuck, somebody grabs it.
- twist: somebody we trust did it too, or planned it, and gets caught *.
- cliffhanger: a new shock. Nothing is solved. The last line is a short question that ends with "?".

JOKES THAT WORK: a stupid excuse said with full confidence. A very calm answer to something crazy. A grandma who is meaner than you think. Somebody who gets caught in the middle of the sentence. Taking words too literally. The same joke coming back worse.

EVERY LINE:
- 3 to 8 words, never more. Real talk, simple words. It answers the line before it.
- One person says it to another. A Narrator is allowed for 2 lines at most.
- No poetry, no sums, no big words, no explaining the joke. Nobody says what they feel; they show it.
- The only things that exist are: ${NAMES}. Never name any other thing, not even in a joke or a lie: no moon, no train, no window. Use 2 or 3 of them, and do something with them: eat it, throw it, hide it, steal it, open it, ride it.
- No swearing, brands, famous people or emojis.

LOCATIONS: ${places.join(', ')}. Use 2 or 3 different ones. Somebody says where they go before we go there.

EXAMPLE of the tone, from another series. Never reuse it. Rule: bragging makes your head bigger. The one thing: a trophy.
#hook schoolyard
Tim: In this town, bragging grows your head! *
Ruth: Tim! Your head! Stop talking!
#problem classroom
Mr. Bell: Who won this trophy?
Tim: Me. Nobody runs faster than me! *
Ruth: You fell. You were last.
Tim: I was the fastest to fall. *
Mr. Bell: Then take the trophy and go.
#escalation town
Zola: Stop! Your head is in my door.
Tim: Your door is too small for a star. *
Ruth: Pull his legs! Pull!
Zola: Now my door is on his head.
Tim: Thank you. It looks good on me.
#twist town
Mr. Bell: I know how to make it small.
Ruth: How? Your head is normal.
Mr. Bell: It was as big as a house.
Tim: What did you do?
Mr. Bell: I am the best at hiding it. *
#cliffhanger town
Ruth: Mr. Bell, your hat is moving.
Zola: Something is looking at me.
Tim: Who lives under that hat?`;

/** Written by a second model next to the corrections: everything around the story. */
const NOTES = `You get the script of one part of a funny cartoon series. Only tell what is in the script; never invent anything. Reply with ONE JSON object only:
{"seriesTitle","title","emoji","cliffhanger","summary","changes","joke","callback","relationships":[{"name","now"}]}
- title: 3 to 6 plain words that people must click, about the funniest moment, like "Grandma Stole My Bike". No part number. emoji: one. seriesTitle: 2 to 4 words about the rule of the town.
- cliffhanger: one sentence, what we see in the very last picture. summary: 2 sentences, who wanted what and what happened. changes: what is different in town now.
- joke: the funniest thing, in a few words, to bring back later. callback: an earlier joke that came back, or "".
- relationships: only people whose relationship with the hero changed, and how it is now.`;

/** What a strike means, where it is not simply something on the speaker. */
const STRIKE_NOTE: Partial<Record<Effect, string>> = {
  bubble: 'The speaker says something polite, but the bubble shows ONE thing from the list: what they really want. The next speaker sees the bubble and says what is in it. Write the thing after the star, like "Leo: I only came to help you! * cake".',
  prop: 'It is always the SAME one thing from the list that gets bigger, in the hands of the speaker. Every line with a star names it.',
  monster: 'A star means the monster grows. The monster is in the skit from the start and it talks.',
  shadow: 'People see the shadow behind the speaker.',
};

function request(b: Brief): string {
  const last = b.past.at(-1), quiet = b.cast.find((c) => /never speaks/.test(c.personality));
  const out = [
    `THE RULE OF THIS TOWN: ${b.rule}.${b.effect === 'none' && b.counter ? ' When it strikes, the number above the head jumps and everybody sees it.' : b.effect && b.effect !== 'none' ? ` When it strikes, we see this: ${EFFECT_NOTES[b.effect as Exclude<Effect, 'none'>]}.` : ` Add a line "EFFECT: ..." after HERO with the one word that shows this rule best: ${Object.entries(EFFECT_NOTES).map(([k, v]) => `${k} (${v})`).join(', ')}. Say the rule so that it fits what we see.`} ${(b.effect && STRIKE_NOTE[b.effect]) ?? ''}`,
    b.source ? `TELL THIS STORY as a skit. Keep its people, its events and its order. Change every thing that is not in the list into one that is:\n"""${b.source}"""`
      : b.mode === 'single' ? 'This is ONE video with no earlier part. A new person is optional.'
        : b.mode === 'new' ? 'This is part 1 of a series.'
          : `This is part ${b.part} of the series "${b.seriesTitle}". It goes straight on. Do not open with "In this town" again.`,
    `Hero: ${b.heroName}${b.mode === 'new' ? ', or another short name' : ''}. Most of it plays in: ${b.district}.`,
    `PEOPLE YOU CAN USE, two or three of them:\n${b.cast.map((c) => `- ${c.name}, ${c.role}: ${c.personality}. With the hero: ${c.relationship}.`).join('\n')}${quiet ? `\n${quiet.name} has no lines. Others only talk about ${quiet.name}.` : ''}`,
  ];
  if (b.mode !== 'single') out.push(`One NEW person, somebody not in the list, comes in during problem or escalation and says two lines or more.${b.returning ? ` ${b.returning} must be in this part and matter.` : ''}`);
  if (b.past.length) out.push(`SO FAR:\n${b.past.map((e) => `- ${e.title}: ${e.summary} Changed: ${e.changes || 'nothing'}. Joke: ${e.joke || '-'}.`).join('\n')}`);
  if (last && b.mode === 'next') out.push(
    `THE LAST PART STOPPED HERE: ${last.cliffhanger} "${last.question}"`,
    'The hook shows what happens right after that exact moment, with the same people and things. Then the rule goes further than ever before. One old joke comes back in a new way.',
    `Hooks already used, start differently: ${b.past.map((e) => `"${e.hook}"`).join(' ')}`,
  );
  if (b.counter) out.push(`A NUMBER FLOATS ABOVE THE HERO'S HEAD (${b.counter.icon === '$' ? 'dollars' : b.counter.label}), now ${b.counter.value}. On 3 to 5 lines of the hero it changes: write the change after the star, like "* -20" or "* +15". People can talk about it in plain words.`);
  out.push('Write TWO skits about this, with a different goal and different jokes. Each one is complete, from PLAN to the last question, with 18 to 20 lines. Put a line with === between them.');
  return out.join('\n\n');
}

const field = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\*\*|__/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const list = (v: unknown) => (Array.isArray(v) ? v : []);

function newcomer(raw: unknown, n: number): Newcomer | null {
  const r = obj(raw), name = field(r.name, 24).replace(/[^\p{L}\p{N} .'-]/gu, '').trim();
  if (!name) return null;
  const role = field(r.role, 60);
  const c = character({ ...obj(r.look), name: `${name} ${role}` }, n);
  const { creatureType, shirtColor, pantsColor, hairColor, hairStyle, skin, accessory, decal } = c;
  return { name, role, personality: field(r.personality, 140), relationship: field(r.relationship, 140), voice: isCastVoice(r.voice) && creatureType === 'human' ? r.voice : voiceFor({ ...c, name }, role, n), look: { creatureType, shirtColor, pantsColor, hairColor, hairStyle, skin, accessory, decal } };
}

/** Reads the skit of the writer. How it looks is a first guess from the words. */
export function readStory(text: string, brief: Brief): Draft {
  const lines: Line[] = [], fresh: Newcomer[] = [], silent = brief.cast.filter((c) => /never speaks/.test(c.personality)).map((c) => c.name);
  let part: Part = 'hook', location: Location = brief.district, heroName = '', goal = '', effect: Effect = brief.effect ?? 'none';
  for (const raw of text.split('\n')) {
    const row = raw.replace(/\*\*|__/g, '').trim();
    const head = row.match(/^#+\s*([a-z]+)\W*([a-z ]*)/i) ?? row.match(/^(hook|problem|escalation|twist|cliffhanger)\b\W*([a-z ]*)$/i);
    if (head) {
      part = PARTS.find((p) => p === head[1].toLowerCase()) ?? part;
      const named = LOCATIONS.find((l) => l.toLowerCase() === head[2].toLowerCase().replace(/[^a-z]/g, ''));
      if (named) location = brief.places ? freePlace(named) : named;
      continue;
    }
    const m = row.match(/^(?:[-•\d.]+\s+)?([\p{L}][\p{L}\p{N} .'’-]{0,23}?)\s*(\*?)\s*:\s*(.+)$/u);
    if (!m) continue;
    const [, name, early, said] = m;
    if (/^plan$/i.test(name)) { goal = field(said.split(/[.>]/)[0], 80); continue; }
    if (/^hero$/i.test(name)) { heroName = said.split(/\W/)[0]; continue; }
    if (/^effect$/i.test(name)) { if (!brief.effect || (brief.effect === 'none' && !brief.counter)) effect = EFFECTS.find((e) => said.toLowerCase().includes(e) && e !== 'none') ?? effect; continue; }
    if (/^new$/i.test(name)) {
      const [who, role, personality, kind = ''] = said.split('|').map((x) => x.trim());
      const p = newcomer({ name: who, role, personality, relationship: 'just met', look: { creatureType: CREATURES.find((c) => kind.toLowerCase().includes(c)) } }, brief.part);
      if (p && !/^(none|nobody|no one|n\/?a|-)$/i.test(p.name) && !brief.cast.some((c) => names(p.name, c.name))) fresh.push(p);
      continue;
    }
    // "Words *", "Words * cake" or "Words * -20".
    const star = said.match(/^(.*?)\s*\*\s*([\p{L} ]*|[-+]?\s*\d+)\s*$/u), words = (star ? star[1] : said).replace(/\*[^*]*(\*|$)/g, '').trim();
    // Whoever never speaks has no lines, whatever the writer thinks.
    if (!/[\p{L}\p{N}]/u.test(words) || silent.some((n) => names(name, n))) continue;
    const extra = star?.[2].replace(/\s/g, '') ?? '', number = Number(extra) || 0;
    const l = readLine({ speaker: /^(everyone|everybody|all|crowd|people)$/i.test(name) ? 'Narrator' : name, line: words, part, location, rule: star || early ? name : '', delta: number, prop: number ? '' : star?.[2] ?? '', emotion: moodOf(words), react: /[!?]$/.test(words) ? 'gasp' : 'none' }, lines.at(-1));
    if (l) lines.push(l);
  }
  // Headings forgotten: the shape of the story is known.
  if (lines.every((l) => l.part === lines[0].part)) lines.forEach((l, i) => { const at = i / lines.length; l.part = i < 2 ? 'hook' : i >= lines.length - 2 ? 'cliffhanger' : at < 0.38 ? 'problem' : at < 0.68 ? 'escalation' : 'twist'; });
  // A star on every line means nothing: keep the first of each part and a few more.
  const strikes = lines.filter((l) => l.rule);
  if (strikes.length > 6) {
    const kept = new Set([...PARTS.map((p) => strikes.find((l) => l.part === p)), ...strikes].filter(Boolean).slice(0, 5));
    lines.forEach((l) => { if (!kept.has(l)) l.rule = ''; });
  }
  // In the picture the monster is the one who grows.
  if (effect === 'monster') {
    const beast = [...fresh.filter((f) => f.look.creatureType !== 'human').map((f) => f.name), ...brief.cast.filter((c) => /monster/i.test(c.role)).map((c) => c.name)];
    const who = beast.find((n) => lines.some((l) => names(l.speaker, n) || names(l.line, n))) ?? beast[0];
    if (who) lines.forEach((l) => { if (l.rule) l.rule = who; });
  }
  const draft: Draft = { seriesTitle: '', heroName: heroName.replace(/[^\p{L}-]/gu, '').slice(0, 16), title: '', emoji: '', effect, goal, lines, summary: '', changes: '', cliffhanger: '', callback: '', joke: '', fresh: fresh.slice(0, 2), relationships: [] };
  lines.forEach((l, i) => { l.to ||= lines[i + 1] && lines[i + 1].speaker !== l.speaker && !isNarrator(lines[i + 1]) ? lines[i + 1].speaker : lines.slice(0, i).findLast((x) => x.speaker !== l.speaker && !isNarrator(x))?.speaker ?? ''; });
  // Shots for a start: close for a shock, the hips up for a thing, both people for an argument.
  lines.forEach((l, i) => { const want = l.rule ? 'closeup' : l.prop !== 'none' ? 'medium' : i % 2 ? 'twoShot' : 'overShoulder'; l.shot = lines[i - 1]?.shot === want ? (want === 'twoShot' ? 'overShoulder' : 'twoShot') : want; });
  return addNotes(draft, {});
}

/** The notes around the story, with something sensible where they are missing. */
export function addNotes(d: Draft, raw: unknown): Draft {
  const r = obj(raw);
  return {
    ...d, seriesTitle: field(r.seriesTitle, 50), title: field(r.title, 80) || d.goal, emoji: field(r.emoji, 12), summary: field(r.summary, 400) || d.lines.slice(0, 8).map((l) => `${l.speaker}: ${l.line}`).join(' ').slice(0, 400), changes: field(r.changes, 250),
    cliffhanger: field(r.cliffhanger, 300) || d.lines.slice(-3, -1).map((l) => l.line).join(' '), callback: field(r.callback, 200), joke: field(r.joke, 160),
    relationships: list(r.relationships).slice(0, 8).map((x) => ({ name: field(obj(x).name, 30), now: field(obj(x).now, 140) })).filter((x) => x.name && x.now),
  };
}

/** Somebody speaks whom nobody introduced: then they are the new person. */
function adopt(d: Draft, brief: Brief): Draft {
  const known = [...brief.cast, ...d.fresh, { name: d.heroName }, { name: brief.heroName }];
  const strangers = [...new Set(d.lines.map((l) => l.speaker))].filter((n) => !/^(narrator|me|i|hero|the hero|everyone|crowd)$/i.test(n) && !known.some((c) => c.name && (names(n, c.name) || names(c.name, n))));
  return strangers.length ? { ...d, fresh: [...d.fresh, ...strangers.map((n, i) => newcomer({ name: n, role: 'somebody new in town', personality: 'curious', relationship: 'just met' }, brief.part + i)!)].slice(0, 3) } : d;
}

const DIRECTOR = `You direct a funny skit for a blocky cartoon. You get numbered lines. You decide what we see on each one, and you repair the lines that break a rule. Reply with ONE JSON object only, compact:
{"lines":[{"n","action","prop","emotion","to","react","shot"}],"insert":[{"after","speaker","line","action","prop","emotion","to","react","shot"}],"remove":[n]}

- "lines" has one entry for every numbered line you are asked about.
- "action": what the speaker does with body and hands while saying it, never "talk": ${ACTIONS.filter((a) => !['idle', 'mew', 'handPaper', 'sleep', 'hug', 'hit', 'write', 'stomp', 'fly', 'hop', 'standUp', 'walkAway', 'walk', 'sit', 'chase', 'talk', 'nod'].includes(a)).join(' ')}. It MUST match the words: "Catch this ball!" = throw ball. "I only borrowed the bike!" = ride bike. "This croissant is so good!" = eat croissant. For a Narrator line it is what the person in "to" does. Without a thing: point, shrug, armsCrossed, think, facepalm, laugh, wave, scared, jump. Vary them.
- "prop": the thing we see in this line, or "none". If the line names a thing, it is exactly that thing. ${props(() => true)}.
  Eat only: ${props((p) => !!THINGS[p].food)}. Open only: ${props((p) => !!THINGS[p].opens)}. Wear only: ${props((p) => !!THINGS[p].worn)}. Ride only: bike, car. These stand on the ground, people point at them: ${props((p) => THINGS[p].kind === 'stand')}.
- "emotion": ${EMOTIONS.join(' ')}. scared only when somebody is truly scared.
- "to": the person they talk to. "react": what that person does: ${REACTIONS.join(' ')}.
- "shot": ${LINE_SHOTS.join(' ')}. closeup for a shock, medium for a person with a prop, twoShot and overShoulder for an argument, lowAngle for power, tracking for ride and run. Never the same shot twice in a row.

Never change the words. "insert" and "remove" stay empty.`;

/** Small on purpose: several rounds have to fit into a minute of the free tier. */
const REPAIR = `You repair a funny skit for a cartoon. Only the lines under WHAT IS WRONG get new words. Reply with ONE JSON object only, compact:
{"lines":[{"n","line","prop"}],"insert":[{"after","speaker","line","to","prop"}],"remove":[n]}
- A new line keeps the joke and fits the lines before and after it: it answers the one before. 3 to 8 words, real talk, simple words. No poetry, no sums.
- The only things that exist: ${NAMES}. If a line names anything else, swap it for one of these and keep it funny, or say it without a thing.
- "prop" is the thing the line names, or "none".
- "insert" only if lines are missing: each one is a joke, an excuse or a question that belongs to this story, said by one of the PEOPLE. "after" is the number of the line before it.
- The last question is about the one thing or person this story ends on. Never "What will happen next?".`;

const show = (l: Line, i: number) => `${i + 1}. [${l.part}, ${l.location}] ${l.speaker}${l.to ? ` to ${l.to}` : ''} (${l.action}${l.prop === 'none' ? '' : ` ${l.prop}`}${l.rule ? `, rule strikes ${l.rule}` : ''}): ${l.line}`;

const unnamed = (line: string, lines: Line[]) => { const m = line.match(/^\s*([^:]{1,24}):\s*(.+)$/); return m && lines.some((l) => names(l.speaker, m[1]) || names(m[1], l.speaker)) ? m[2] : line; };

/** Puts the director's work on the lines. */
export function patch(lines: Line[], raw: unknown, may: { change: (n: number) => boolean; insert: boolean; remove?: (n: number) => boolean } = { change: () => true, insert: true }): Line[] {
  const r = obj(raw), out: Array<Line | null> = [...lines], extra = new Map<number, Line[]>();
  const at = (v: unknown) => { const n = Math.round(Number(v)); return n >= 0 && n <= lines.length ? n : -1; };
  for (const x of list(r.lines)) {
    const n = at(obj(x).n);
    if (n < 1) continue;
    // Only the lines that are wrong get new words; the jokes of the others are safe.
    if (!may.change(n)) { delete obj(x).line; delete obj(x).speaker; delete obj(x).rule; }
    // Some models put the name in front of the words again.
    if (typeof obj(x).line === 'string') obj(x).line = unnamed(obj(x).line as string, lines);
    const old = lines[n - 1], rule = typeof obj(x).rule === 'string' ? obj(x).rule : old.rule;
    // The thing in a thought bubble was the writer's joke; it stays.
    const prop = old.rule && old.prop !== 'none' ? old.prop : obj(x).prop ?? old.prop;
    const next = readLine({ ...old, ...obj(x), rule, prop, delta: old.delta, part: old.part, location: old.location }, old);
    if (next) out[n - 1] = next;
  }
  if (may.insert) for (const x of list(r.insert).slice(0, 6)) {
    const n = at(obj(x).after);
    if (n < 0) continue;
    const near = lines[Math.max(0, n - 1)], next = readLine({ ...obj(x), ...(typeof obj(x).line === 'string' ? { line: unnamed(obj(x).line as string, lines) } : {}), part: obj(x).part ?? near.part, location: obj(x).location ?? near.location }, near);
    if (next) extra.set(n, [...(extra.get(n) ?? []), next]);
  }
  for (const v of list(r.remove)) { const n = at(v); if (n >= 1 && (may.change(n) || may.remove?.(n))) out[n - 1] = null; }
  return [...(extra.get(0) ?? []), ...out.flatMap((l, i) => [...(l ? [l] : []), ...(extra.get(i + 1) ?? [])])];
}

/** A part that does not go on from the last one cannot be repaired line by line. */
const weigh = (wrong: string[]) => wrong.reduce((n, w) => n + (/^The first lines must|another rule/.test(w) ? 4 : 1), 0);

export interface Written { draft: Draft; model: string; words: number; /** What was still wrong and has been fixed by hand. */ mended: string[]; /** Rounds of corrections by the director. */ rounds: number }

/** One place for a whole video is dull: the middle moves outside, or to the street. */
function travel(d: Draft): Draft {
  if (new Set(d.lines.map((l) => l.location)).size > 1) return d;
  const here = d.lines[0].location, there: Location = here === 'town' || here === 'market' ? 'park' : 'town';
  return { ...d, lines: d.lines.map((l) => (l.part === 'escalation' ? tuneLine({ ...l, location: there }) : l)) };
}

/**
 * Writes one part: the writer tells the story, the director decides what we see
 * on every line and repairs the lines the checker rejects, and what is still
 * wrong after that is mended by hand.
 */
export async function writeEpisode(brief: Brief): Promise<Written> {
  type Try = { draft: Draft; model: string; wrong: string[] };
  const judge = (raw: Draft, model: string): Try => { const met = travel(recast(adopt(raw, brief), brief)), draft = { ...met, lines: playOf(met, brief).lines }; return { draft, model, wrong: [...checkDraft(draft, brief), ...wantsMore(draft.lines)] }; };
  // Of two that need the same repairs, the fuller one with a real twist: somebody else is caught too.
  const score = (t: Try) => weigh(t.wrong) + (t.draft.lines.length < 16 ? 0.5 : 0) + (t.draft.lines.some((l) => l.part === 'twist' && l.rule && l.rule !== t.draft.lines[0].speaker) ? 0 : 0.6);
  let best = null as Try | null, rounds = 0;
  // The story again from the start only if the first one cannot be used at all.
  for (let attempt = 0; attempt < 2 && !best; attempt++) {
    const res = await chat([{ role: 'system', content: story(brief.places ?? LOCATIONS) }, { role: 'user', content: request(brief) }], { temperature: 0.9, maxTokens: 1000, first: WRITER, worth: 50 });
    // Two skits for one request: the one with the least to repair is nearly always the funnier one too.
    for (const text of res.text.split(/^\W*={3,}.*$|(?=^\W*PLAN\W)/m)) {
      const draft = readStory(text, brief);
      // A skit about some other rule is no use, however funny it is.
      if (draft.lines.length < 10 || (!brief.source && !attempt && strays(draft, brief))) continue;
      const next = judge(draft, res.model);
      if (!best || score(next) < score(best)) best = next;
    }
  }
  if (!best) throw new GroqError('The writer sent an unusable story twice. Please try again.');
  // Meanwhile somebody else writes the title and the notes for the next part.
  const first = best.draft;
  const notes = chat([{ role: 'system', content: NOTES }, { role: 'user', content: `The rule of the town: ${brief.rule}. Hero: ${first.heroName || brief.heroName}.${brief.seriesTitle ? ` Series: ${brief.seriesTitle}, part ${brief.part}. Earlier jokes: ${brief.past.map((e) => e.joke).filter(Boolean).join('; ') || 'none'}.` : ''}\n\n${textOf(first.lines)}` }], { json: true, temperature: 0.4, maxTokens: 600, first: HELPER })
    .then((r) => repairJson(r.text)).catch(() => ({}));
  const people = (d: Draft) => playOf(d, brief).people.map((p) => `${p.name} (${p.role})`).join(', ');
  const rule = (d: Draft) => `The rule: ${brief.rule}. When it strikes: ${EFFECT_NOTES[d.effect as Exclude<Effect, 'none'>] ?? 'the number above the head jumps'}. PEOPLE: ${people(d)}.`;
  // First the words, a few lines at a time.
  for (; rounds < 3 && best.wrong.length; rounds++) {
    const { draft, model, wrong }: Try = best;
    try {
      const res = await chat([{ role: 'system', content: REPAIR }, { role: 'user', content: `${rule(draft)}\n\n${draft.lines.map((l, i) => `${i + 1}. ${l.speaker}: ${l.line}${l.rule ? ' *' : ''}`).join('\n')}\n\nWHAT IS WRONG:\n- ${wrong.join('\n- ')}` }], { json: true, temperature: 0.5 + rounds * 0.2, maxTokens: 500, first: FIXER, worth: 20 });
      const raw = repairJson(res.text);
      const change = (n: number) => wrong.some((w) => w.startsWith(`Line ${n}:`)), insert = wrong.some((w) => !w.startsWith('Line ') && !/too long/.test(w));
      const cut = wrong.some((w) => /too long/.test(w)), remove = (n: number) => cut && n > 2 && n <= draft.lines.length - 3 && !draft.lines[n - 1].rule;
      // Every new line has to be right itself, or the old one stays for the next round.
      const good = (x: unknown, at: number) => {
        const near = draft.lines[Math.max(0, Math.min(draft.lines.length - 1, at))], l = readLine({ ...near, rule: '', ...obj(x), part: near.part, location: near.location }, near);
        return !!l && !lineProblems({ ...playOf(draft, brief), lines: [l] }, 0).length;
      };
      const all = obj(raw), clean = { ...all, lines: list(all.lines).filter((x) => obj(x).line && good(x, Number(obj(x).n) - 1)), insert: list(all.insert).filter((x) => good(x, Number(obj(x).after) - 1)) };
      const next = judge({ ...draft, lines: patch(draft.lines, clean, { change, insert, remove }) }, model);
      if (next.draft.lines.length >= 8 && (next.wrong.length < wrong.length || next.wrong.length === wrong.length && wantsMore(draft.lines).length && next.draft.lines.length > draft.lines.length)) best = next;
    } catch { /* the best one so far stays */ }
  }
  // Then the pictures: who does what with which thing, and how we see it.
  try {
    const { draft, model, wrong }: Try = best;
    const res = await chat([{ role: 'system', content: DIRECTOR }, { role: 'user', content: `${rule(draft)}\n\n${draft.lines.map(show).join('\n')}\n\nSend "lines" for all of them.` }], { json: true, temperature: 0.4, maxTokens: 2200, first: FIXER, worth: 20 });
    const staged = patch(draft.lines, repairJson(res.text), { change: () => false, insert: false }), play = playOf(draft, brief);
    // A line whose picture does not work keeps the first guess.
    const lines = staged.length === draft.lines.length ? staged.map((l, i) => (lineProblems({ ...play, lines: [l] }, 0).length ? draft.lines[i] : l)) : draft.lines;
    const next = judge({ ...draft, lines }, model);
    if (next.wrong.length <= wrong.length) best = next;
  } catch (e) { console.error(`Director: ${(e as Error).message}`); }
  const { draft, model, wrong }: Try = best;
  const ended = addNotes(wrong.length ? mendDraft(draft, brief) : draft, await notes);
  const done = brief.places ? { ...ended, lines: ended.lines.map((l) => ({ ...l, location: freePlace(l.location) })) } : ended;
  return { draft: done, model, words: done.lines.reduce((n, l) => n + wordsIn(l.line), 0), mended: wrong, rounds };
}

/** An idea in, a script out: one line each, "Leo: That is my bike!" */
export async function writeScript(idea: string, places?: readonly Location[]): Promise<{ script: string; draft: Draft; model: string; words: number }> {
  const { draft, model, words } = await writeEpisode({ ...singleBrief(idea, false, 'town', 'Leo'), places });
  return { script: textOf(draft.lines), draft, model, words };
}
