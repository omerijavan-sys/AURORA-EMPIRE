// Request guard for the serverless endpoints (Vercel api/*.js and the Netlify wrappers that reuse them).
// Per request: per-IP rate limit -> optional failed-attempt lockout -> body size cap -> handler -> safe errors -> security headers.
// Built from the vendored kit in lib/security/. See SECURITY.md.
import { AppError, Errors, toSafeResponse } from './security/errors.js';
import { RateLimiter } from './security/ratelimit.js';
import { LoginGuard } from './security/lockout.js';
import { MemoryKV, UpstashKV } from './security/stores/kv.js';
import { getClientIp } from './security/http/ip.js';
import { securityHeaders } from './security/http/headers.js';
import { redact } from './security/redact.js';

/** Which edge sits in front decides which header carries the real client IP. Never trust a header the platform doesn't set. */
export function detectProxy(env = process.env) {
  if (['vercel', 'netlify', 'cloudflare', 'fly'].includes(env.TRUSTED_PROXY ?? '')) return { type: env.TRUSTED_PROXY };
  if (env.VERCEL) return { type: 'vercel' };
  if (env.NETLIFY) return { type: 'netlify' };
  return { type: 'none' };
}

let sharedKv;
/** Upstash Redis when configured (shared across instances); otherwise per-instance memory (still stops floods hitting one instance). */
export function defaultStore(env = process.env) {
  sharedKv ??= env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN
    ? new UpstashKV({ url: env.UPSTASH_REDIS_REST_URL, token: env.UPSTASH_REDIS_REST_TOKEN, prefix: 'aurora' })
    : new MemoryKV();
  return sharedKv;
}

async function readLimited(request, max) {
  if (Number(request.headers.get('content-length') ?? 0) > max) throw Errors.payloadTooLarge();
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { await reader.cancel(); throw Errors.payloadTooLarge(); }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

const API_HEADERS = (() => {
  const h = securityHeaders({ kind: 'api', hsts: false }); // HSTS is left to the platform edge
  delete h['Cross-Origin-Opener-Policy']; delete h['Cross-Origin-Resource-Policy']; // not needed for JSON/video and could affect cross-origin readers
  return h;
})();

function finalize(response) {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(API_HEADERS)) {
    if (k === 'Cache-Control' && headers.has('cache-control')) continue; // e.g. weather is deliberately cacheable
    headers.set(k, v);
  }
  headers.delete('x-powered-by');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

/**
 * guard(handle, options) -> async (request) => Response
 *  name        rate-limit / lockout namespace
 *  limit       { limit, windowMs } per client IP
 *  failMode    'open' (default) | 'closed': what to do if the shared store is unreachable
 *  maxBody     bytes; larger bodies get 413 without being read in full
 *  lockout     { failureStatuses: [401], pair: 5, identifier: 50 } -> repeated failures from one IP trigger a growing cooldown
 */
export function createGuard({ store = defaultStore(), proxy = detectProxy(), now = Date.now, log = line => console.error(JSON.stringify(line)) } = {}) {
  const limiter = new RateLimiter(store, { now, onStoreError: () => log({ event: 'guard_store_unavailable' }) });
  const lockoutsFor = new Map();
  const guardFor = ({ pair = 5, identifier = 50 } = {}) => {
    const key = `${pair}:${identifier}`;
    if (!lockoutsFor.has(key)) lockoutsFor.set(key, new LoginGuard(store, { perPairThreshold: pair, perIdentifierThreshold: identifier }));
    return lockoutsFor.get(key);
  };
  function build(handle, { name, limit, failMode = 'open', maxBody = 4096, lockout = null }) {
    const lockouts = lockout ? guardFor(lockout) : null;
    return async function guarded(request) {
      const ip = getClientIp(request, proxy);
      const requestId = crypto.randomUUID();
      try {
        const rate = await limiter.check(name, ip, limit, failMode);
        if (!rate.allowed) throw Errors.tooMany(rate.retryAfterSec);
        if (lockout) await lockouts.assertNotLocked(name, ip);

        let forwarded = request;
        if (request.method === 'POST' || request.method === 'PUT' || request.method === 'PATCH') {
          const text = await readLimited(request, maxBody);
          const headers = new Headers(request.headers);
          headers.delete('content-length');
          forwarded = new Request(request.url, { method: request.method, headers, body: text });
        }
        const response = await handle(forwarded);

        if (lockout && lockout.failureStatuses.includes(response.status)) {
          const locked = await lockouts.recordFailure(name, ip);
          if (locked) log({ event: 'auth.lockout', name, ip, requestId });
        } else if (lockout && response.ok) {
          await lockouts.recordSuccess(name, ip);
        }
        return finalize(response);
      } catch (error) {
        if (!(error instanceof AppError)) log({ event: 'unhandled_error', name, requestId, error: redact({ message: String(error?.message ?? error) }) });
        return finalize(toSafeResponse(error, requestId));
      }
    };
  }
  return build;
}
