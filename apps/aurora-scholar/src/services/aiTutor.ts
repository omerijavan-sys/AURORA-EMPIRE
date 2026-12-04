/**
 * Optional AI tutor hook. Off by default: Aurora Scholar works fully offline.
 * The student can plug in ANY chat-completions compatible endpoint (or an Anthropic-style
 * messages endpoint) with their own key. Nothing is sent unless they tap "Ask AI tutor",
 * and only the problem text (plus their optional question) leaves the device.
 */
import type { Question } from '../types';

export type AiStyle = 'openai' | 'anthropic';
export interface AiConfig {
  enabled: boolean;
  style: AiStyle;
  endpoint: string;
  model: string;
  apiKey: string;
}
export type AiMode = 'breakdown' | 'similar' | 'explain';

const KEY = 'aurora-scholar:ai:v1';
export const DEFAULT_AI: AiConfig = { enabled: false, style: 'openai', endpoint: '', model: '', apiKey: '' };

export function loadAiConfig(): AiConfig {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULT_AI, ...(JSON.parse(raw) as Partial<AiConfig>) } : DEFAULT_AI;
  } catch {
    return DEFAULT_AI;
  }
}
export function saveAiConfig(c: AiConfig): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    /* ignore */
  }
}
export const aiReady = (c: AiConfig): boolean => c.enabled && /^https:\/\//i.test(c.endpoint.trim()) && c.model.trim().length > 0 && c.apiKey.trim().length > 0;

export const SYSTEM_PROMPT =
  'You are a patient KCSE tutor (Kenyan secondary school, KNEC marking style). Explain step by step: given values with SI units, the core formula, substitution and algebra, final answer with units. ' +
  'Show method marks clearly, keep it concise, use $...$ for maths, and never just state the answer without reasoning. If the student asks something off-topic, steer back to the problem.';

export function buildUserPrompt(q: Question, mode: AiMode, studentQuestion?: string): string {
  const base = `Subject: ${q.subject}\nTopic: ${q.topic} / ${q.subtopic}\nProblem (${q.marks} marks): ${q.prompt}`;
  const ask =
    mode === 'breakdown'
      ? 'Break this problem down step by step in KNEC marking-scheme style and point out the common mistakes students make.'
      : mode === 'similar'
        ? 'Write ONE new practice problem of the same type with different numbers, then give its full marking-scheme solution.'
        : (studentQuestion ?? '').trim() || 'Explain the key idea behind this problem in simple words.';
  return `${base}\n\n${ask}`;
}

export class AiError extends Error {}

export interface AskOptions {
  mode: AiMode;
  studentQuestion?: string;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

export async function askTutor(config: AiConfig, q: Question, opts: AskOptions): Promise<string> {
  if (!aiReady(config)) throw new AiError('AI tutor is not set up. Add an https endpoint, model and key in Settings.');
  const f = opts.fetchImpl ?? fetch;
  const user = buildUserPrompt(q, opts.mode, opts.studentQuestion);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 45_000);
  opts.signal?.addEventListener('abort', () => ctl.abort());
  try {
    const anthropic = config.style === 'anthropic';
    const res = await f(config.endpoint.trim(), {
      method: 'POST',
      signal: ctl.signal,
      headers: anthropic
        ? { 'content-type': 'application/json', 'x-api-key': config.apiKey.trim(), 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }
        : { 'content-type': 'application/json', authorization: `Bearer ${config.apiKey.trim()}` },
      body: JSON.stringify(
        anthropic
          ? { model: config.model.trim(), max_tokens: 900, system: SYSTEM_PROMPT, messages: [{ role: 'user', content: user }] }
          : { model: config.model.trim(), max_tokens: 900, messages: [{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: user }] },
      ),
    });
    if (!res.ok) throw new AiError(res.status === 401 || res.status === 403 ? 'The AI service rejected the key.' : `The AI service returned an error (${res.status}).`);
    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
      content?: { type?: string; text?: string }[];
    };
    const text = anthropic ? data.content?.filter((c) => c.type === 'text').map((c) => c.text ?? '').join('\n') : data.choices?.[0]?.message?.content;
    if (!text?.trim()) throw new AiError('The AI service sent an empty answer.');
    return text.trim();
  } catch (e) {
    if (e instanceof AiError) throw e;
    if ((e as Error).name === 'AbortError') throw new AiError('The AI request timed out or was cancelled.');
    throw new AiError('Could not reach the AI service. Check your internet connection and endpoint.');
  } finally {
    clearTimeout(timer);
  }
}
