import { ACCESSORIES, ACTIONS, CAMERA_MOVES, CREATURES, DIRECTOR_SHOTS, EMOTIONS, HAIR_STYLES, LOCATIONS, PROPS, TRANSITIONS, type ShotList } from '../shared/types';
import { normalizeShotList, repairJson } from '../shared/shotlist';
import type { Setting } from '../shared/series';
import { directOffline } from '../shared/director';
import { splitBeats } from '../shared/text';

const URL = 'https://api.groq.com/openai/v1/chat/completions';
/**
 * Tried in order. Groq retires models, so the two Llama models are followed by
 * models that are served today. GROQ_MODEL in .env is tried before all of them.
 */
export const MODELS = ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'];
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
export async function chat(messages: Message[], options: { json?: boolean; temperature?: number; maxTokens?: number; patient?: boolean; /** The model to ask first. */ first?: string; /** Seconds the first model is worth waiting for. */ worth?: number } = {}): Promise<{ text: string; model: string }> {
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
        if (model === options.first && options.patient !== false && wait <= (options.worth ?? 10)) {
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
      // Set GROQ_LOG=1 to read what the models really sent.
      if (text && process.env.GROQ_LOG) console.error(`--- ${model}\n${text}`);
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

const DIRECTOR_PROMPT = `You are the director of a blocky 3D cartoon short. You get a story already cut into numbered beats. Reply with ONE JSON object only:
{"title": string,
 "characters": [{"id","name","creatureType","shirtColor","pantsColor","hairColor","hairStyle","skin","accessory","stat"}],
 "scenes": [{"text","location","actors":[{"id","action","emotion","statDelta"}],"prop","shotType","cameraMove","focusCharacter","secondaryCharacter","duration","transition"}]}

Allowed values (use nothing else):
location: ${LOCATIONS.join('|')}
creatureType: ${CREATURES.join('|')}
action: ${ACTIONS.join('|')}
emotion: ${EMOTIONS.join('|')}
shotType: ${DIRECTOR_SHOTS.join('|')}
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
