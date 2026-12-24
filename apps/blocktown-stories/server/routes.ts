/** The API routes, shared by the local server and the website function. */
import { direct, GroqError } from './groq';
import { writeEpisode, writeScript } from './writer';
import { readBrief, type Setting } from '../shared/series';
import { FREE_LOCATIONS, LOCATIONS, freePlace } from '../shared/types';
import { speakLines, synthesize, type Spoken } from './tts';
import { VOICES } from '../shared/voices';
import { MAX_SCRIPT_WORDS, splitWords } from '../shared/text';

const MAX_LINES = 160, MAX_LINE = 400;
export type RouteName = 'health' | 'script' | 'episode' | 'direct' | 'tts';
/** What the plan of the person allows. */
export interface Allowed { allPlaces: boolean }
export interface Reply { status: number; body: unknown }

class BadRequest extends Error {}

function text(body: unknown, field: string, maxChars: number): string {
  const v = (body as Record<string, unknown> | null | undefined)?.[field];
  if (typeof v !== 'string' || !v.trim()) throw new BadRequest(`Missing "${field}".`);
  if (v.length > maxChars) throw new BadRequest(`"${field}" is too long (limit ${maxChars} characters).`);
  return v.trim();
}
function scriptFrom(body: unknown): string {
  const script = text(body, 'script', 8000);
  const n = splitWords(script).length;
  if (n < 3) throw new BadRequest('The script is too short.');
  if (n > MAX_SCRIPT_WORDS) throw new BadRequest(`The script is too long (${n} words, limit ${MAX_SCRIPT_WORDS}).`);
  return script;
}

/** A dialogue comes as lines, each with the voice of its speaker. */
export function linesFrom(body: unknown): Spoken[] | null {
  const raw = (body as { lines?: unknown } | null)?.lines;
  if (!Array.isArray(raw)) return null;
  // Nothing is left out quietly: a script that is too long is refused.
  if (raw.length > MAX_LINES) throw new BadRequest(`The script is too long (${raw.length} lines, limit ${MAX_LINES}).`);
  const lines = raw.map((l: any): Spoken => ({ text: typeof l?.text === 'string' ? l.text.replace(/\s+/g, ' ').trim() : '', voice: String(l?.voice ?? 'narrator').slice(0, 20) })).filter((l) => /[\p{L}\p{N}]/u.test(l.text));
  if (!lines.length) throw new BadRequest('The script is too short.');
  const long = lines.find((l) => l.text.length > MAX_LINE), n = lines.reduce((sum, l) => sum + splitWords(l.text).length, 0);
  if (long) throw new BadRequest(`One line is too long to say at once: "${long.text.slice(0, 40)}…". Split it.`);
  if (n > MAX_SCRIPT_WORDS) throw new BadRequest(`The script is too long (${n} words, limit ${MAX_SCRIPT_WORDS}).`);
  return lines;
}

/** What is wrong with the words somebody wants read, or null. Asked before the video is counted. */
export function badScript(body: unknown): string | null {
  try { if (!linesFrom(body)) scriptFrom(body); return null; } catch (e) { return (e as Error).message; }
}

/** The browser sends this along; take only the parts we know, and keep them short. */
function settingFrom(body: unknown): Setting | undefined {
  const raw = (body as { setting?: any } | null)?.setting;
  if (!raw || typeof raw !== 'object') return undefined;
  const short = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
  return {
    district: LOCATIONS.find((l) => l === raw.district) ?? 'town', heroName: short(raw.heroName, 24) || 'Me',
    cast: (Array.isArray(raw.cast) ? raw.cast : []).slice(0, 7).map((c: any) => ({ name: short(c?.name, 30), role: short(c?.role, 60) })).filter((c: { name: string }) => c.name),
  };
}

async function run(name: RouteName, body: unknown, { allPlaces }: Allowed): Promise<unknown> {
  if (name === 'health') return { groq: Boolean(process.env.GROQ_API_KEY), voice: VOICES[0].name };
  if (name === 'script') return writeScript(text(body, 'idea', 500), allPlaces ? undefined : FREE_LOCATIONS);
  if (name === 'episode') {
    const brief = readBrief((body as { brief?: unknown } | null)?.brief);
    if (!brief) throw new BadRequest('Missing "brief".');
    return writeEpisode(allPlaces ? brief : { ...brief, district: freePlace(brief.district), places: FREE_LOCATIONS });
  }
  if (name === 'direct') return direct(scriptFrom(body), settingFrom(body));
  const lines = linesFrom(body);
  const script = lines ? '' : scriptFrom(body);
  const speed = Math.min(1.4, Math.max(0.7, Number((body as { speed?: unknown }).speed) || 1));
  try {
    if (lines) {
      const speech = await speakLines(lines, speed, (body as { voice?: unknown }).voice);
      return { audio: speech.audio.toString('base64'), words: speech.words, duration: speech.duration, estimated: speech.estimated, voice: speech.voice, missed: speech.missed };
    }
    const speech = await synthesize(script, speed, (body as { voice?: unknown }).voice);
    return { audio: speech.audio.toString('base64'), words: speech.words, duration: speech.duration, estimated: speech.estimated, voice: speech.voice };
  } catch (e) {
    console.error('TTS failed:', (e as Error).message);
    throw new GroqError('The voice service did not answer, not even with another voice.', 502);
  }
}

export async function route(name: RouteName, body: unknown, allowed: Allowed = { allPlaces: true }): Promise<Reply> {
  try {
    return { status: 200, body: await run(name, body, allowed) };
  } catch (e) {
    const error = e as Error;
    const status = error instanceof BadRequest ? 400 : error instanceof GroqError ? error.status : 500;
    if (status >= 500) console.error(error.message);
    return { status, body: { error: status === 500 ? 'Server error.' : error.message } };
  }
}
