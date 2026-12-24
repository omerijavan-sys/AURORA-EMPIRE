/** The three API routes, shared by the local server and the website function. */
import { direct, GroqError, writeScript } from './groq';
import { synthesize } from './tts';
import { VOICES } from '../shared/voices';
import { splitWords } from '../shared/text';

const MAX_SCRIPT_WORDS = 400;
export type RouteName = 'health' | 'script' | 'direct' | 'tts';
export interface Reply { status: number; body: unknown }

class BadRequest extends Error {}

function text(body: unknown, field: string, maxChars: number): string {
  const v = (body as Record<string, unknown> | null | undefined)?.[field];
  if (typeof v !== 'string' || !v.trim()) throw new BadRequest(`Missing "${field}".`);
  if (v.length > maxChars) throw new BadRequest(`"${field}" is too long (limit ${maxChars} characters).`);
  return v.trim();
}
function scriptFrom(body: unknown): string {
  const script = text(body, 'script', 4000);
  const n = splitWords(script).length;
  if (n < 3) throw new BadRequest('The script is too short.');
  if (n > MAX_SCRIPT_WORDS) throw new BadRequest(`The script is too long (${n} words, limit ${MAX_SCRIPT_WORDS}).`);
  return script;
}

async function run(name: RouteName, body: unknown): Promise<unknown> {
  if (name === 'health') return { groq: Boolean(process.env.GROQ_API_KEY), voice: VOICES[0].name };
  if (name === 'script') return writeScript(text(body, 'idea', 500));
  if (name === 'direct') return direct(scriptFrom(body));
  const script = scriptFrom(body);
  const speed = Math.min(1.4, Math.max(0.7, Number((body as { speed?: unknown }).speed) || 1));
  try {
    const speech = await synthesize(script, speed, (body as { voice?: unknown }).voice);
    return { audio: speech.audio.toString('base64'), words: speech.words, duration: speech.duration, estimated: speech.estimated };
  } catch (e) {
    console.error('TTS failed:', (e as Error).message);
    throw new GroqError('The Edge voice service could not be reached.', 502);
  }
}

export async function route(name: RouteName, body: unknown): Promise<Reply> {
  try {
    return { status: 200, body: await run(name, body) };
  } catch (e) {
    const error = e as Error;
    const status = error instanceof BadRequest ? 400 : error instanceof GroqError ? error.status : 500;
    if (status >= 500) console.error(error.message);
    return { status, body: { error: status === 500 ? 'Server error.' : error.message } };
  }
}
