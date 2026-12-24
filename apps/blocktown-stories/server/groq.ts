import type { ShotList } from '../shared/types';
import type { Setting } from '../shared/series';
import { directPlay } from '../shared/play';
import { TELL_PROMPT, moments, readNotes, tell } from '../shared/tell';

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

/** Tells the director who and where, so that the same people come back each part. */
const settingNote = (s: Setting) => `\n\nThe main character is called ${s.heroName}. Known characters, use exactly these names when they are in a moment: ${s.cast.map((c) => `${c.name} (${c.role})`).join(', ') || 'none'}. The story plays in "${s.district}".`;

/** Notes for every moment of a told story: who does what, with what, where. Whatever is missing or wrong is worked out from the words. */
export async function direct(script: string, setting?: Setting): Promise<{ shots: ShotList; model: string; warning?: string }> {
  const beats = moments(script), title = beats[0].split(' ').slice(0, 7).join(' ');
  const messages: Message[] = [
    { role: 'system', content: TELL_PROMPT },
    { role: 'user', content: `${beats.length} moments:\n${beats.map((b, i) => `${i + 1}. ${b}`).join('\n')}${setting ? settingNote(setting) : ''}` },
  ];
  // Sized to stay inside the free tier's tokens-per-minute limit.
  const maxTokens = Math.min(5500, 300 + beats.length * 40);
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await chat(messages, { temperature: attempt ? 0.2 : 0.4, maxTokens });
    const notes = readNotes(res.text, beats.length);
    if (notes) return { shots: directPlay(tell(script, notes), title), model: res.model };
    messages.push({ role: 'assistant', content: res.text.slice(0, 1500) }, { role: 'user', content: `That was not usable. Send the CAST rows and then one row for each of the ${beats.length} moments, with "|" between the fields, and nothing else.` });
  }
  return { shots: directPlay(tell(script), title), model: 'offline', warning: 'The AI director sent unusable notes twice, so the built-in director read the story.' };
}
