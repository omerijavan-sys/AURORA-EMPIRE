import { ACCESSORIES, ACTIONS, CAMERAS, EMOTIONS, HAIR_STYLES, LOCATIONS, PROPS, type ShotList } from '../shared/types';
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

const SCRIPT_PROMPT = `You write viral short-video voiceover stories set in a blocky cartoon town.
Rules:
- 130 to 170 words (45-70 seconds read aloud).
- The first three words are exactly "In this town".
- First person: "I" am the hero. Use the hero's name and starting aura from the idea, and say both early.
- Move between at least three of these places: the town shops, my home street, the classroom, the schoolyard.
- Funny, specific examples with named people and objects.
- Aura points are gained and lost, escalating. Say the numbers out loud, like "plus five thousand" or "minus ten thousand".
- End on a cliffhanger.
- Simple English, short sentences.
Return ONLY the story text. No title, no quotes, no headings, no stage directions, no emojis.`;

export function cleanScript(text: string): string {
  return text
    .replace(/^\s*(here('s| is)[^\n:]*:|title:[^\n]*)\s*/i, '')
    .replace(/\*\*|__|^#+.*$|^\s*\[[^\]]*\]\s*$/gm, '')
    .replace(/^["“]|["”]\s*$/g, '')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

export async function writeScript(idea: string): Promise<{ script: string; model: string; words: number }> {
  const messages: Message[] = [
    { role: 'system', content: SCRIPT_PROMPT },
    { role: 'user', content: `Story idea: ${idea}` },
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
 "characters": [{"id","name","shirtColor","pantsColor","hairColor","hairStyle","skin","accessory","score"}],
 "scenes": [{"text","location","actors":[{"id","action","emotion","scoreDelta"}],"camera","prop"}]}

Allowed values (use nothing else):
location: ${LOCATIONS.join('|')}
action: ${ACTIONS.join('|')}
emotion: ${EMOTIONS.join('|')}
camera: ${CAMERAS.join('|')}
prop: ${PROPS.join('|')}
hairStyle: ${HAIR_STYLES.join('|')}
accessory: ${ACCESSORIES.join('|')}
Colors are "#rrggbb".

Rules:
- Write compact JSON with no line breaks or indentation.
- Exactly one scene per beat, in order, with "text" copied from the beat.
- The first character is the hero: id "hero". Every story character gets one entry, 2 to 6 in total.
- A grandma wears a purple dress, white bun and pearls. A cool guy wears a black hoodie, black hair and sunglasses.
- "score" is the aura each character starts with. The hero starts with what the story says, often 0. Give everyone else their own score from 1000 to 99000.
- Put a scoreDelta on exactly the beat whose text says the number.
- 1 to 3 actors per scene. The hero is in almost every scene.
- scoreDelta is a number, non-zero only on the beat where aura is gained or lost.
- Change camera between neighbouring scenes. Use "lowAngle" for cool or aura moments, "closeup" for punchlines, "tracking" when people walk or run.
- Keep the same location for several beats unless the story moves.
- Match action and emotion to what the beat says.`;

export async function direct(script: string): Promise<{ shots: ShotList; model: string; warning?: string }> {
  const beats = splitBeats(script);
  const messages: Message[] = [
    { role: 'system', content: DIRECTOR_PROMPT },
    { role: 'user', content: `${beats.length} beats:\n${beats.map((b, i) => `${i + 1}. ${b}`).join('\n')}` },
  ];
  // Sized to stay inside the free tier's tokens-per-minute limit.
  const maxTokens = Math.min(6000, 500 + beats.length * 150);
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
