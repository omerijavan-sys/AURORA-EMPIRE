import { ACCESSORIES, ACTIONS, CAMERA_MOVES, CREATURES, EMOTIONS, HAIR_STYLES, LOCATIONS, PROPS, SHOT_TYPES, TRANSITIONS, type ShotList } from '../shared/types';
import { character, normalizeShotList, repairJson } from '../shared/shotlist';
import { DISTRICTS, checkDraft, mendDraft, scriptOf, tidyDraft, type Brief, type Draft, type Setting } from '../shared/series';
import { directOffline } from '../shared/director';
import { splitBeats, splitWords } from '../shared/text';

const URL = 'https://api.groq.com/openai/v1/chat/completions';
/**
 * Tried in order. Groq retires models, so the two Llama models are followed by
 * models that are served today. GROQ_MODEL in .env is tried before all of them.
 */
export const MODELS = ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'];
/** Writes the funniest and clearest stories of the models served today. */
const WRITER = 'qwen/qwen3.8-27b';
const retired = new Set<string>();
export const resetModels = () => retired.clear();

/** gpt-oss models think before answering, and the thinking counts against the token limit. */
const limits = (model: string, maxTokens: number) =>
  model.includes('gpt-oss') ? { max_completion_tokens: maxTokens + 1200, reasoning_effort: 'low' } : model.startsWith('qwen/') ? { max_completion_tokens: maxTokens, reasoning_effort: 'none' } : { max_tokens: maxTokens };

export class GroqError extends Error {
  constructor(message: string, readonly status = 502) { super(message); }
}

type Message = { role: 'system' | 'user' | 'assistant'; content: string };

/** Calls Groq, moving to the fallback model if the first one fails. */
export async function chat(messages: Message[], options: { json?: boolean; temperature?: number; maxTokens?: number; patient?: boolean; /** The model to ask first. */ first?: string } = {}): Promise<{ text: string; model: string }> {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new GroqError('GROQ_API_KEY is not set on the server. Add it to .env and restart.', 503);
  let failure = new GroqError('Groq did not answer.');
  const preferred = process.env.GROQ_MODEL?.trim();
  const models = [...new Set([...(preferred ? [preferred] : []), ...(options.first ? [options.first] : []), ...MODELS])].filter((m) => !retired.has(m));
  // Seconds until the first busy model is free again.
  let free = Infinity;
  for (const model of models) {
    try {
      const res = await fetch(URL, {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          model, messages,
          temperature: options.temperature ?? 0.8,
          ...limits(model, options.maxTokens ?? 1024),
          ...(options.json ? { response_format: { type: 'json_object' } } : {}),
        }),
        signal: AbortSignal.timeout(45_000),
      });
      const data = (await res.json().catch(() => null)) as any;
      if (!res.ok) {
        // In JSON mode Groq rejects broken output but returns it, so we can repair it.
        const broken = data?.error?.failed_generation;
        if (broken) return { text: String(broken), model };
        // Remember models that no longer exist, so we stop asking for them.
        if (res.status === 404) retired.add(model);
        const wait = res.status === 429 ? Number(res.headers.get('retry-after')) || Infinity : Infinity;
        // The best writer is worth a short wait: a weaker model breaks the thread of a series.
        if (model === options.first && options.patient !== false && wait <= 30) {
          await new Promise((r) => setTimeout(r, (wait + 0.5) * 1000));
          return chat(messages, { ...options, patient: false });
        }
        free = Math.min(free, wait);
        const hint = res.status === 401 ? 'Groq rejected the API key.' : res.status === 429 ? 'Groq rate limit reached. Wait a minute and try again.' : `Groq error ${res.status}.`;
        if (res.status !== 429 && res.status !== 404) console.error(`Groq ${model} ${res.status}: ${String(data?.error?.message ?? '').slice(0, 300)}`);
        // "Wait a minute" is the useful answer whenever that is all it takes.
        if (failure.status !== 429) failure = new GroqError(hint, res.status === 429 ? 429 : 502);
        if (res.status === 401) break;
        continue;
      }
      const text = data?.choices?.[0]?.message?.content?.trim();
      if (text) return { text, model };
      failure = new GroqError('Groq returned an empty reply.');
    } catch (e) {
      failure = new GroqError(`Could not reach Groq (${(e as Error).name}). Check your internet connection.`, failure.status);
    }
  }
  // Every model is busy, but one is free in a moment: wait for it once.
  if (failure.status === 429 && free <= 15 && options.patient !== false) {
    await new Promise((r) => setTimeout(r, (free + 0.5) * 1000));
    return chat(messages, { ...options, patient: false });
  }
  throw failure;
}

const SCRIPT_PROMPT = `You write short voiceover stories for a blocky cartoon video.
The user's idea is the whole story: its topic, its rules, its setting and its people. Follow that idea and nothing else.
Do not add a points system, a score, money or numbers floating over heads unless the idea has one.

Rules:
- 130 to 165 words (45-70 seconds read aloud).
- First person: "I" am the main character. Use names from the idea, or invent fresh ones.
- Hook the listener in the first sentence with the idea itself. If the idea begins with "In this town", keep that opening; otherwise do not force it.
- Funny, specific examples of the idea in daily life, getting bigger each time.
- End on a cliffhanger.
- Simple English, short sentences.
- If the idea says something floats or shows above people's heads, it is a NUMBER that everyone can read. Say my starting number in the first three sentences, then at least four changes, each said with "plus" or "minus".
- Use the words "plus" and "minus" only for a change, never to state a total.
- If the idea counts something else (money, height, a level), name that thing and say the unit with every change, like "plus five dollars" or "minus two centimeters". It is only above heads if the idea says so.
- If the idea has nothing to count, do not mention any numbers over heads.

Opening lines that stay on their idea. Never use one of these topics unless it is the user's idea:
- Idea "you are paid for lying": "I said I loved my soup, and a dollar landed in it."
- Idea "the taller you are, the richer you are": "I am the shortest kid here, so I am also the poorest."
- Idea "everyone can hear your thoughts": "I thought the bus driver looked like a potato, and he stopped the bus."

Return ONLY the story text. No title, no quotes, no headings, no stage directions, no emojis.`;

export function cleanScript(text: string): string {
  return text
    .replace(/^\s*(here('s| is)[^\n:]*:|title:[^\n]*)\s*/i, '')
    .replace(/\*\*|__|^#+.*$|^\s*\[[^\]]*\]\s*$/gm, '')
    .replace(/^["“]|["”]\s*$/g, '')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

/** Ideas that put something over people's heads need numbers on screen, whatever the thing is. */
export const showsOverHeads = (idea: string) => /\b(above|over) (\w+ ){0,2}heads?\b/i.test(idea);

const OVER_HEADS = 'The thing over each head is a number that everyone can read. Start by saying how much I have, then make it go up and down at least four times, saying each change as "plus <number>" or "minus <number>". Do not begin with the words "In this story".';

export async function writeScript(idea: string): Promise<{ script: string; model: string; words: number }> {
  const messages: Message[] = [
    { role: 'system', content: SCRIPT_PROMPT },
    { role: 'user', content: `Story idea: ${idea}${showsOverHeads(idea) ? `\n\n${OVER_HEADS}` : ''}` },
  ];
  let { text, model } = await chat(messages, { temperature: 0.95 });
  let script = cleanScript(text);
  const count = () => splitWords(script).length;
  if (count() < 125 || count() > 180) {
    try {
      const second = await chat([...messages, { role: 'assistant', content: script }, { role: 'user', content: `That was ${count()} words. Rewrite it to about 150 words, same rules. Story text only.` }]);
      const rewritten = cleanScript(second.text);
      if (Math.abs(splitWords(rewritten).length - 150) < Math.abs(count() - 150)) [script, model] = [rewritten, second.model];
    } catch { /* keep the first draft */ }
  }
  return { script, model, words: count() };
}

const EPISODE_PROMPT = `You write a viral comedy SERIES for short vertical videos in a blocky cartoon town. Kids and teens watch it and must want the next part.
Reply with ONE JSON object only:
{"seriesTitle","heroName","title","emoji","hook","problem","escalation1","escalation2","twist","cliffhanger","question","summary","changes","callback","joke","newcomer":{"name","role","personality","relationship","look":{"creatureType","shirtColor","pantsColor","hairColor","hairStyle","skin","accessory"}},"relationships":[{"name","now"}]}

The seven story fields are read aloud in this order, as ONE clear story told by the hero ("I"). Together 120 to 150 words:
- hook: ONE shocking sentence, 5 to 10 words, in the middle of the action.
- problem: what I wanted, and how the rule ruined it. 2 sentences.
- escalation1: what I did to fix it, and why that made it worse. The newcomer walks in here, by name, and we hear in a few words who they are. 2 or 3 sentences.
- escalation2: so now far more people are in trouble. The rule does something it never did before; say exactly what. 2 or 3 sentences.
- twist: a secret about a person we know that explains or flips what we just saw. 1 or 2 sentences.
- cliffhanger: because of that, one new event starts and we stop at the worst moment. Nothing is solved. 1 or 2 sentences.
- question: one short question to the viewer about a hard choice in this story, that people cannot resist answering in the comments. Ends with "?".

A good story:
- One goal, one place, one chain of cause and effect. Each part happens BECAUSE of the one before. Never a list of random events. A ten year old must be able to retell it.
- Every time the rule strikes we see exactly how, on one concrete embarrassing example.
- Very short sentences. Simple words. Things a camera can film. No poetry, no "chaos", no "mayhem", no explosions of glitter, no explaining.
- Two or three people speak, in quotes, 2 to 6 words, dry and funny like a comment under a video. Say who speaks. Invent the lines for this story.
- People act the way their personality says. Jax the mewing guy NEVER talks, not one word, not even "mew": he touches his jaw in silence, and that is the joke.
- Never use the word "rule" in the story fields. Say what happens instead.
- No swearing, no real brands, no real famous people, nothing cruel or dangerous to copy. No emojis or stage directions in the story fields.

An example of the tone and logic, from another series. Do not reuse anything in it:
{"hook":"My shadow just waved at my mom.","problem":"In our street your shadow does what you really want. I wanted to stay home from school, so I told Mom I was sick, but my shadow was already dancing.","escalation1":"I stood in the dark to hide it. That is where I met Otis, the night guard who has not seen his own shadow in nine years. \\"Yours looks hungry,\\" said Otis.","escalation2":"He was right. It ate his lamp, then every shadow on the street, and people without shadows forgot their own names. Mom looked at me and asked, \\"Who are you?\\"","twist":"Only my little sister still knew me. She has never had a shadow, and she told me she gave it away on purpose.","cliffhanger":"She pointed behind me. My shadow stood up, took my school bag, and Mom kissed it goodbye.","question":"Would you follow it to school, or stay home for ever?"}

The other fields are notes for the next writer:
- title: 3 to 6 words that make people click, first person if possible, like Grandma Saw My Thoughts. No part number.
- emoji: one emoji. seriesTitle: 2 to 4 words. heroName: a short first name.
- summary: 3 sentences: what I wanted, what happened, who did what. changes: what is different in town now. joke: the funniest thing of this part, in a few words, to bring back later.
- callback: which earlier joke or person you brought back, or "".
- newcomer: a brand new character with a short catchy name nobody has yet. creatureType: ${CREATURES.join('|')} ("human" for people). hairStyle: ${HAIR_STYLES.join('|')}. accessory: ${ACCESSORIES.join('|')}. Colors "#rrggbb".
- relationships: every person whose relationship with the hero changed in this part, and how it is now.`;

function episodeRequest(b: Brief): string {
  const last = b.past.at(-1);
  const lines = [
    `THE IDEA, AND THE RULE OF THIS TOWN: ${b.rule}. The whole story is about exactly this.`,
    b.mode === 'single' ? 'This is a ONE-OFF video with no earlier or later parts. It still ends on a cliffhanger. Characters are optional; newcomer may be null.'
      : b.mode === 'new' ? 'This is PART 1 of a new series. Show the rule through what happens; do not explain it like a teacher.'
      : `This is PART ${b.part} of the series "${b.seriesTitle}". It must CONTINUE the story. Assume the viewer saw the last part.`,
    `Hero (the "I"): ${b.heroName}.${b.mode === 'new' ? ' You may keep or change this name.' : ''}`,
    `It plays in ${DISTRICTS[b.district]}. Name this place once.`,
  ];
  if (b.cast.length) lines.push(`PEOPLE WE KNOW:\n${b.cast.map((c) => `- ${c.name}, ${c.role}: ${c.personality}. With the hero: ${c.relationship}.`).join('\n')}`);
  if (b.returning) lines.push(`${b.returning} MUST be in this part, by name, and matter. At most two others of these people. Plus the newcomer.`);
  if (b.past.length) lines.push(`SO FAR:\n${b.past.map((e) => `- ${e.title}: ${e.summary} Changed: ${e.changes || 'nothing'}. Joke: ${e.joke || '-'}.`).join('\n')}`);
  if (last && b.mode === 'next') lines.push(
    `THE LAST PART STOPPED HERE: "${last.cliffhanger}" ${last.question}`,
    'The hook or the problem says clearly what happened right after that exact moment, with the same people and things, so a viewer who waited gets the answer. That answer causes the new trouble. Then make the rule go further than ever before. Bring back one old joke in a new way.',
    `Hooks already used, start differently: ${b.past.map((e) => `"${e.hook}"`).join(' ')}`,
  );
  if (b.counter) {
    const unit = b.counter.icon === '$' ? 'dollars' : b.counter.label === 'cm' ? 'centimeters' : b.counter.label.toLowerCase();
    lines.push(`A NUMBER FLOATS ABOVE EVERY HEAD (${unit}). Mine is ${b.counter.value} at the start of this part: say it early. Then change it at least three times, each written exactly as "plus <number>" or "minus <number>", with ${unit}. Never use plus or minus for anything else.`);
  } else lines.push('Do not use scores, points or numbers above heads.');
  if (b.mode !== 'new' || b.past.length) lines.push('Do not open with "In this town".');
  return lines.join('\n\n');
}

/** Takes off quotes only when they wrap the whole text, not when somebody speaks last. */
const unwrap = (v: string) => { const t = v.replace(/\*\*|__/g, '').trim(); return /^["“][^"“”]*["”]$/.test(t) && t.split(' ').length > 8 ? t.slice(1, -1) : t; };

function readDraft(raw: unknown, brief: Brief): Draft {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  // Some models group the spoken fields.
  const inner = ['story', 'sections', 'episode', 'script'].map((k) => r[k]).find((x) => x && typeof x === 'object' && !Array.isArray(x)) as Record<string, unknown> | undefined;
  const text = (k: string, max = 700) => { const v = r[k] ?? inner?.[k]; return typeof v === 'string' ? unwrap(v).replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '').replace(/\s+/g, ' ').trim().slice(0, max) : ''; };
  const person = (r.newcomer && typeof r.newcomer === 'object' ? r.newcomer : null) as Record<string, unknown> | null;
  const field = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
  const name = field(person?.name, 24).replace(/[^\p{L}\p{N} .'-]/gu, '');
  const { creatureType, shirtColor, pantsColor, hairColor, hairStyle, skin, accessory, decal } = character({ ...(person?.look as object), name: `${name} ${field(person?.role, 40)}` }, brief.part);
  return {
    seriesTitle: field(r.seriesTitle, 50), heroName: field(r.heroName, 16).split(' ')[0].replace(/[^\p{L}-]/gu, ''), title: field(r.title, 80), emoji: field(r.emoji, 12),
    hook: text('hook', 200), problem: text('problem'), escalation1: text('escalation1'), escalation2: text('escalation2'), twist: text('twist'), cliffhanger: text('cliffhanger', 400), question: text('question', 200),
    summary: field(r.summary, 400) || text('problem', 400), changes: field(r.changes, 250), callback: field(r.callback, 200), joke: field(r.joke, 160),
    newcomer: name ? { name, role: field(person?.role, 60), personality: field(person?.personality, 140), relationship: field(person?.relationship, 140), look: { creatureType, shirtColor, pantsColor, hairColor, hairStyle, skin, accessory, decal } } : null,
    relationships: (Array.isArray(r.relationships) ? r.relationships : []).slice(0, 8).map((x) => ({ name: field((x as any)?.name, 30), now: field((x as any)?.now, 140) })).filter((x) => x.name && x.now),
  };
}

/** Writes one part. Checks it against the memory of the series, asks again once, and mends what is still wrong. */
export async function writeEpisode(brief: Brief): Promise<{ draft: Draft; model: string; words: number; mended: string[] }> {
  const messages: Message[] = [{ role: 'system', content: EPISODE_PROMPT }, { role: 'user', content: episodeRequest(brief) }];
  let best: { draft: Draft; model: string; wrong: string[] } | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    let res: { text: string; model: string };
    try {
      res = await chat(messages, { json: true, temperature: attempt ? 0.7 : 0.9, maxTokens: 1300, first: WRITER });
    } catch (e) {
      if (best) break; // a usable draft beats an error
      throw e;
    }
    let wrong: string[];
    try {
      const draft = tidyDraft(readDraft(repairJson(res.text), brief));
      wrong = checkDraft(draft, brief);
      if (!best || wrong.length < best.wrong.length) best = { draft, model: res.model, wrong };
      if (!wrong.length) break;
    } catch {
      wrong = ['That was not a complete JSON object.'];
    }
    messages.splice(2, messages.length, { role: 'assistant', content: res.text.slice(0, 5000) }, { role: 'user', content: `Fix this and send the complete JSON object again:\n- ${wrong.join('\n- ')}` });
  }
  if (!best || splitWords(scriptOf(best.draft)).length < 40) throw new GroqError('The writer sent an unusable story three times. Please try again.');
  const draft = best.wrong.length ? mendDraft(best.draft, brief) : best.draft;
  return { draft, model: best.model, words: splitWords(scriptOf(draft)).length, mended: best.wrong };
}

const DIRECTOR_PROMPT = `You are the director of a blocky 3D cartoon short. You get a story already cut into numbered beats. Reply with ONE JSON object only:
{"title": string,
 "characters": [{"id","name","creatureType","shirtColor","pantsColor","hairColor","hairStyle","skin","accessory","stat"}],
 "scenes": [{"text","location","actors":[{"id","action","emotion","statDelta"}],"prop","shotType","cameraMove","focusCharacter","secondaryCharacter","duration","transition"}]}

Allowed values (use nothing else):
location: ${LOCATIONS.join('|')}
creatureType: ${CREATURES.join('|')}
action: ${ACTIONS.join('|')}
emotion: ${EMOTIONS.join('|')}
shotType: ${SHOT_TYPES.join('|')}
cameraMove: ${CAMERA_MOVES.join('|')}
transition: ${TRANSITIONS.join('|')}
prop: ${PROPS.join('|')}
hairStyle: ${HAIR_STYLES.join('|')}
accessory: ${ACCESSORIES.join('|')}
Colors are "#rrggbb".

Rules:
- Write compact JSON with no line breaks or indentation.
- Exactly one scene per beat, in order, with "text" copied from the beat.
- The first character is the hero: id "hero". Every story character gets one entry, 2 to 6 in total.
- Dress each character to suit who they are in the story (older people have white or grey hair).
- "creatureType" is "human" for people. Anything that is not a person MUST get its own type: monster (also alien, beast, troll), dragon (also dinosaur), ghost, slime, spider, robot, dog (also wolf), cat (also lion). For a creature "shirtColor" is its body colour. A thing only mentioned as a comparison or a lie is not a character.
- Creatures use roar, chase, stomp, fly or hop. The first time a creature appears: action "roar", shotType "craneReveal", and the hero is "shocked".
- People who talk to each other are in the same scene. When someone walks, use action "walk".
- "stat" is a number floating above a head. It is null unless the story's premise is a quantity people can see or the narration counts, such as money, height, level, hearts, followers or years, or anything the story says floats or shows above heads. Most stories have none: then every "stat" and every "statDelta" is null.
- When the story does have one: "stat" is {"label": short unit such as "cm", "Level" or "followers", "value": the amount BEFORE the first change (0 if the story starts with none, never the final total), "color": "#rrggbb", "icon": one symbol such as "$" or "❤️", or ""}. Give it to each character whose number matters.
- "statDelta" is null except on the beat where that character's number changes; then it is the change, on exactly the beat that says it.
- 1 to 3 actors per scene. The hero is in almost every scene.
- Direct it like a film. "shotType" by feeling: a new place = aerial or cityWide; people talking = overShoulder and twoShot in turn; shock = closeup or pushIn; power = lowAngle or orbit; embarrassment = highAngle; a surprise = craneReveal or whipPan; a chase = frontTracking and sideTracking in turn; danger = dutchTilt or pov; the town or everybody = crowdPan or cityWide; what others think = reaction.
- Never give two neighbouring scenes the same shotType. Use at least 8 different ones. sideTracking at most twice.
- "focusCharacter" is the id the camera looks at, or "crowd" or "city": whoever the line is about, not always the hero. "secondaryCharacter" is an id or null.
- "duration" is seconds for the first shot, 1.2 to 2.8. "transition" is "whip" for sudden moves, otherwise "cut".
- town is the shopping street, market has food stalls, richArea has mansions, park has a pond and playground, suburb has family houses. Keep a location for several beats, then move when the story does.
- Match action and emotion to what the beat says.`;

/** Tells the director who and where, so that the same people come back each part. */
const settingNote = (s: Setting) => `\n\nThe hero is called ${s.heroName}. Known characters, use exactly these names when they are in a beat: ${s.cast.map((c) => `${c.name} (${c.role})`).join(', ') || 'none'}. The story plays in "${s.district}".`;

export async function direct(script: string, setting?: Setting): Promise<{ shots: ShotList; model: string; warning?: string }> {
  const beats = splitBeats(script);
  const messages: Message[] = [
    { role: 'system', content: DIRECTOR_PROMPT },
    { role: 'user', content: `${beats.length} beats:\n${beats.map((b, i) => `${i + 1}. ${b}`).join('\n')}${setting ? settingNote(setting) : ''}` },
  ];
  // Sized to stay inside the free tier's tokens-per-minute limit.
  const maxTokens = Math.min(6000, 500 + beats.length * 200);
  let reply = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await chat(messages, { json: true, temperature: attempt ? 0.2 : 0.6, maxTokens });
    reply = res.text;
    try {
      const raw = repairJson(reply) as { scenes?: unknown[] };
      if (!Array.isArray(raw.scenes) || raw.scenes.length < beats.length * 0.6) throw new Error(`Expected ${beats.length} scenes, got ${raw.scenes?.length ?? 0}`);
      return { shots: normalizeShotList(raw, beats), model: res.model };
    } catch (e) {
      messages.push(
        { role: 'assistant', content: reply.slice(0, 1500) },
        { role: 'user', content: `That reply was not usable (${(e as Error).message}). Send the complete JSON object again with all ${beats.length} scenes, and nothing else.` },
      );
    }
  }
  return { shots: directOffline(beats), model: 'offline', warning: 'Groq sent unusable JSON twice, so the built-in director made the shot list.' };
}
