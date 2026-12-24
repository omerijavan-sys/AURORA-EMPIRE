import type { ShotList, Word } from '../shared/types';
import { Refused, headers, settled, take, toast, type Ticket } from './account';
import type { Brief, Draft, Setting } from '../shared/series';
import type { VoiceId } from '../shared/voices';

// The website has one function for everything; the local server has a route each.
const address = (name: string) => (import.meta.env.VITE_WEB ? `/api/blocktown?do=${name}` : `/api/${name}`);

/** Waits in the queue when it is busy; how long is up to the server. */
async function request<T>(name: string, body?: unknown): Promise<T> {
  for (let turn = 0; ; turn++) {
    try { return await once<T>(name, body); } catch (e) {
      if (!(e instanceof Refused) || e.code !== 'queue' || turn >= 12) throw e;
      toast(`It is busy right now. You are in the queue: about ${Math.ceil(e.wait || 5)} seconds.`);
      await new Promise((r) => setTimeout(r, (e.wait || 5) * 1000));
    }
  }
}

async function once<T>(name: string, body?: unknown): Promise<T> {
  if (body) await settled();
  const path = address(name);
  let res: Response;
  // Slower than the slowest honest answer, so the page never waits for ever.
  const signal = AbortSignal.timeout(115_000);
  try {
    res = await fetch(path, body ? { method: 'POST', headers: { 'content-type': 'application/json', ...headers() }, body: JSON.stringify(body), signal } : { signal });
  } catch (e) {
    if ((e as Error).name === 'TimeoutError') throw new Error('The server took too long to answer. Please try again.');
    throw new Error(import.meta.env.VITE_WEB ? 'No connection. Check your internet and try again.' : 'Cannot reach the BlockTown server. Is "npm run dev" still running?');
  }
  const data = await res.json().catch(() => null);
  take(data);
  if (!res.ok || !data) throw new Error(data?.error ?? (res.ok ? 'The answer arrived damaged. Please try again.' : `The server answered ${res.status}. Is it running?`));
  return data as T;
}

export const health = () => request<{ groq: boolean; voice: string }>('health');
export const writeScript = (idea: string) => request<{ script: string; draft: Draft; words: number; model: string }>('script', { idea });
export const writeEpisode = (brief: Brief) => request<{ draft: Draft; words: number; model: string; mended: string[]; rounds: number }>('episode', { brief });
export const directScript = (script: string, setting?: Setting) => request<{ shots: ShotList; model: string; warning?: string }>('direct', { script, setting });
/** What the video is about, for the list on the account page. */
export interface About { title: string; series?: string; part?: number }
interface Voiced { audio: string; words: Word[]; duration: number; estimated: boolean; voice: VoiceId; ticket: Ticket }
// Making a voice starts a video: the server counts it and answers with a ticket.
export const speak = (script: string, speed: number, voice: VoiceId, about: About) => request<Voiced>('tts', { script, speed, voice, about });
export const speakLines = (lines: Array<{ text: string; voice: string }>, speed: number, voice: VoiceId, about: About) => request<Voiced & { missed: number }>('tts', { lines, speed, voice, about });
export const startSilent = (script: string, about: About) => request<{ ticket: Ticket }>('tts', { script, about, silent: true });
