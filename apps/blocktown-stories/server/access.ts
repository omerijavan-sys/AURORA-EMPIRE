/**
 * Who may do what. Every request that costs something is checked here, on the server, against the accounts kept with
 * Primegram X (backend/functions/video-app). The app only shows what this decides.
 */
import { createHash } from 'node:crypto';
import { readBrief } from '../shared/series';
import { badScript, linesFrom, route, type Reply, type RouteName } from './routes';

const accounts = () => process.env.VIDEO_ACCOUNTS_URL || 'https://nrtvvddlnreqskzqksss.supabase.co/functions/v1/video-app';
const sha = (text: string) => createHash('sha256').update(text).digest('hex');

/** What we know about whoever is asking. */
export interface Visitor { token: string | null; /** What the browser says about the phone: only good for a soft limit. */ device: string | null; ip: string | null }
export const visitorFrom = (header: (name: string) => string | null | undefined, ip: string | null): Visitor => ({
  token: header('authorization')?.match(/^Bearer ([\w-]{20,100})$/)?.[1] ?? null, device: header('x-device')?.slice(0, 300) || null, ip,
});

const STATUS: Record<string, number> = { signin: 401, forbidden: 403, banned: 403, plan: 402, limit: 402, stories: 402, busy: 402, queue: 429, slow: 429, bad: 400 };
interface Answer { code?: string; error?: string; [k: string]: unknown }

async function ask(action: string, body: object): Promise<Answer> {
  const res = await fetch(accounts(), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, ...body }), signal: AbortSignal.timeout(15_000) });
  const data = (await res.json().catch(() => null)) as Answer | null;
  if (!data || (!res.ok && !data.code)) throw new Error(`accounts answered ${res.status}`);
  return data;
}
const refusal = (a: Answer): Reply => ({ status: STATUS[a.code!] ?? 500, body: a });
// If nobody can say who is asking, nothing is made: closed, not open.
const DOWN: Reply = { status: 503, body: { code: 'server', error: 'We cannot check your account right now. Please try again in a minute.' } };
const SIGN_IN: Reply = { status: 401, body: { code: 'signin', error: 'Sign in to go on.' } };

/** One home network has many IPv6 addresses. */
const network = (ip: string) => (ip.includes(':') && !ip.includes('.') ? ip.split(':').slice(0, 4).join(':') : ip.replace(/^::ffff:/, ''));

/** A script is one video however often it is made: only the words count, not the voice, the speed or the music. */
export function scriptHash(body: unknown): string | null {
  const lines = linesFrom(body), script = (body as { script?: unknown } | null)?.script;
  const said = lines ? lines.map((l) => l.text).join('\n') : typeof script === 'string' ? script : '';
  const words = said.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return words ? sha(`script:${words}`) : null;
}

/** Does what was asked if this person may, and only counts a video that could be made. */
export async function guarded(name: RouteName, body: unknown, who: Visitor): Promise<Reply> {
  if (name === 'health') return route(name, body);
  if (!who.token) return SIGN_IN;
  try {
    if (name !== 'tts') {
      const brief = name === 'episode' ? readBrief((body as { brief?: unknown } | null)?.brief) : null;
      if (name === 'episode' && !brief) return { status: 400, body: { error: 'Missing "brief".' } };
      const may = await ask('story', { token: who.token, later: !!brief && (brief.mode === 'next' || brief.part > 1 || brief.past.length > 0) });
      return may.code ? refusal(may) : await route(name, body, { allPlaces: may.all_places === true });
    }
    const wrong = badScript(body);
    if (wrong) return { status: 400, body: { error: wrong } };
    const hash = scriptHash(body);
    if (!hash) return { status: 400, body: { error: 'The script is too short.' } };
    const about = (body as { about?: { title?: unknown; series?: unknown; part?: unknown } }).about ?? {}, net = who.ip && network(who.ip);
    const started = await ask('start', { token: who.token, hash, title: about.title, series: about.series, part: about.part, device: who.device && net ? sha(`device:${who.device}|${net}`) : null, net: net ? sha(`net:${net}`) : null });
    if (started.code) return refusal(started);
    const { receipt, again: _again, admin: _admin, ...ticket } = started;
    // A video without a voice counts too, but there is nothing to make here.
    if ((body as { silent?: unknown }).silent === true) return { status: 200, body: { ticket } };
    const reply = await route(name, body);
    if (reply.status < 400) return { status: 200, body: { ...(reply.body as object), ticket } };
    if (receipt) await ask('refund', { receipt, error: `Voice: ${(reply.body as Answer).error ?? reply.status}` }).catch((e) => console.error('refund', (e as Error).message));
    return reply;
  } catch (e) {
    console.error('accounts:', (e as Error).message);
    return DOWN;
  }
}
