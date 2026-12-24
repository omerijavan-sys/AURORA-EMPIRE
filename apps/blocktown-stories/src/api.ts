import type { ShotList, Word } from '../shared/types';
import type { VoiceId } from '../shared/voices';

// The website has one function for everything; the local server has a route each.
const address = (name: string) => (import.meta.env.VITE_WEB ? `/api/blocktown?do=${name}` : `/api/${name}`);

async function request<T>(name: string, body?: unknown): Promise<T> {
  const path = address(name);
  let res: Response;
  try {
    res = await fetch(path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  } catch {
    throw new Error(import.meta.env.VITE_WEB ? 'No connection. Check your internet and try again.' : 'Cannot reach the BlockTown server. Is "npm run dev" still running?');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error ?? `The server answered ${res.status}. Is it running?`);
  return data as T;
}

export const health = () => request<{ groq: boolean; voice: string }>('health');
export const writeScript = (idea: string) => request<{ script: string; words: number; model: string }>('script', { idea });
export const directScript = (script: string) => request<{ shots: ShotList; model: string; warning?: string }>('direct', { script });
export const speak = (script: string, speed: number, voice: VoiceId) => request<{ audio: string; words: Word[]; duration: number; estimated: boolean }>('tts', { script, speed, voice });
