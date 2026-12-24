import { ACCESSORIES, ACTIONS, CAMERA_MOVES, CREATURES, EMOTIONS, HAIR_STYLES, LOCATIONS, PROPS, SHOT_TYPES, TRANSITIONS, type ShotList } from '../shared/types';
import { normalizeShotList, repairJson } from '../shared/shotlist';
import { directOffline } from '../shared/director';
import { splitBeats, splitWords } from '../shared/text';

const URL = 'https://api.groq.com/openai/v1/chat/completions';
/**
 * Tried in order. Groq retires models, so the two Llama models are followed by
 * models that are served today. GROQ_MODEL in .env is tried before all of them.
 */
export const MODELS = ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'openai/gpt-oss-120b', 'openai/gpt-oss-20b'];
const retired = new Set<string>();
export const resetModels = () => retired.clear();

/** gpt-oss models think before answering, and the thinking counts against the token limit. */
const limits = (model: string, maxTokens: number) =>
  model.includes('gpt-oss') ? { max_completion_tokens: maxTokens + 1200, reasoning_effort: 'low' } : { max_tokens: maxTokens };

export class GroqError extends Error {
  constructor(message: string, readonly status = 502) { super(message); }
}

type Message = { role: 'system' | 'user' | 'assistant'; content: string };

/** Calls Groq, moving to the fallback model if the first one fails. */
export async function chat(messages: Message[], options: { json?: boolean; temperature?: number; maxTokens?: number } = {}): Promise<{ text: string; model: string }> {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new GroqError('GROQ_API_KEY is not set on the server. Add it to .env and restart.', 503);
  let failure = new GroqError('Groq did not answer.');
  const preferred = process.env.GROQ_MODEL?.trim();
  const models = [...new Set([...(preferred ? [preferred] : []), ...MODELS])].filter((m) => !retired.has(m));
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
        const hint = res.status === 401 ? 'Groq rejected the API key.' : res.status === 429 ? 'Groq rate limit reached. Wait a minute and try again.' : `Groq error ${res.status}.`;
        failure = new GroqError(hint, res.status === 429 ? 429 : 502);
        if (res.status === 401) break;
        continue;
      }
      const text = data?.choices?.[0]?.message?.content?.trim();
      if (text) return { text, model };
      failure = new GroqError('Groq returned an empty reply.');
    } catch (e) {
      failure = new GroqError(`Could not reach Groq (${(e as Error).name}). Check your internet connection.`);
    }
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

export async function direct(script: string): Promise<{ shots: ShotList; model: string; warning?: string }> {
  const beats = splitBeats(script);
  const messages: Message[] = [
    { role: 'system', content: DIRECTOR_PROMPT },
    { role: 'user', content: `${beats.length} beats:\n${beats.map((b, i) => `${i + 1}. ${b}`).join('\n')}` },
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
