/**
 * The website version of the server: one function at /api/blocktown?do=script|episode|direct|tts|health.
 * build-web.sh bundles this into ../../lib/blocktown.js.
 */
import { guarded, visitorFrom } from './access';
import type { RouteName } from './routes';

const WINDOW = 10 * 60_000;
const ROUTES = ['script', 'episode', 'direct', 'tts'];
/**
 * In ten minutes, on one server instance. What somebody may make in a day is decided by their account (access.ts); this only
 * stops floods. An address gets a lot, because phone companies put many people behind one.
 */
const PER_PERSON = 60, PER_ADDRESS = 400;

export function createHandler(now: () => number = Date.now) {
  const hits = new Map<string, number[]>();
  const allow = (key: string, limit: number) => {
    const recent = (hits.get(key) ?? []).filter((t) => now() - t < WINDOW);
    if (recent.length >= limit) return false;
    hits.set(key, [...recent, now()]);
    if (hits.size > 5000) hits.delete(hits.keys().next().value!);
    return true;
  };
  const reply = (status: number, body: unknown) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

  return async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const name = url.searchParams.get('do') as RouteName;
    if (name === 'health' && request.method === 'GET') {
      const res = await guarded('health', null, { token: null, device: null, ip: null });
      return reply(res.status, res.body);
    }
    if (!ROUTES.includes(name)) return reply(404, { error: 'Not found' });
    if (request.method !== 'POST') return reply(405, { error: 'Use POST.' });
    // Stops other websites from spending this site's quota through their visitors.
    const origin = request.headers.get('origin');
    const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? url.host;
    if (origin && URL.parse(origin)?.host !== host) return reply(403, { error: 'Open BlockTown Stories on its own site.' });
    if (!(request.headers.get('content-type') ?? '').includes('application/json')) return reply(415, { error: 'Send the request as JSON.' });
    const raw = await request.text();
    if (raw.length > 32_000) return reply(413, { error: 'That is too long.' });
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return reply(400, { error: 'The request could not be read.' }); }

    const ip = request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? null;
    const who = visitorFrom((h) => request.headers.get(h), ip);
    if (!allow(`ip:${ip}`, PER_ADDRESS) || (who.token && !allow(`${name}:${who.token}`, PER_PERSON))) {
      return reply(429, { code: 'slow', error: 'Too many videos just now. Wait a few minutes and try again.' });
    }
    const res = await guarded(name, body, who);
    return reply(res.status, res.body);
  };
}

export const handler = createHandler();
