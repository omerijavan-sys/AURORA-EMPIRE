import type { ShotList, Word } from '../shared/types';

async function request<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  } catch {
    throw new Error('Cannot reach the BlockTown server. Is "npm run dev" still running?');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error ?? `The server answered ${res.status}. Is it running?`);
  return data as T;
}

export const health = () => request<{ groq: boolean; voice: string }>('/api/health');
export const writeScript = (idea: string) => request<{ script: string; words: number; model: string }>('/api/script', { idea });
export const directScript = (script: string) => request<{ shots: ShotList; model: string; warning?: string }>('/api/direct', { script });
export const speak = (script: string, speed: number) => request<{ audio: string; words: Word[]; duration: number; estimated: boolean }>('/api/tts', { script, speed });
