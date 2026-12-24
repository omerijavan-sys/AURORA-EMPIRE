/**
 * The website version of the server: one function at /api/blocktown?do=script|episode|direct|tts|health.
 * build-web.sh bundles this into ../../lib/blocktown.js.
 */
import { route, type RouteName } from './routes';

const WINDOW = 10 * 60_000;
/** Per visitor in ten minutes, and for everyone together on one server instance. */
const LIMITS: Record<Exclude<RouteName, 'health'>, [number, number]> = { script: [8, 60], episode: [10, 60], direct: [12, 90], tts: [15, 120] };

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
      const res = await route('health', null);
      return reply(res.status, res.body);
    }
    if (!Object.hasOwn(LIMITS, name)) return reply(404, { error: 'Not found' });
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

    const limit = LIMITS[name as keyof typeof LIMITS];
    const who = request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown';
    if (!allow(`${name}:${who}`, limit[0]) || !allow(`${name}:*`, limit[1])) {
      return reply(429, { error: 'Too many videos just now. Wait a few minutes and try again.' });
    }
    const res = await route(name, body);
    return reply(res.status, res.body);
  };
}

export const handler = createHandler();
