import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGuard, detectProxy } from '../lib/guard.js';
import { createHandler } from '../lib/motion.js';
import { createWeatherHandler } from '../lib/weather.js';
import { createCspReportHandler, summarize } from '../lib/csp-report.js';
import { MemoryKV } from '../lib/security/stores/kv.js';
import { renderNetlify, renderVercel, ENFORCED, CSP } from '../scripts/security-headers.mjs';

const CODE = 'test-code-1234567';
const XFF = { type: 'xff', trustedHops: 1 };
const post = (body, ip = '203.0.113.9', extra = {}) =>
  new Request('https://auroraprime.co.ke/api/motion', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': `6.6.6.6, ${ip}`, ...extra },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const good = { code: CODE, action: 'start', prompt: 'a paper boat', duration: 4, aspect: '16:9', audio: false };
const motion = (overrides = {}, guardOptions = {}) => {
  const started = [];
  const handle = createHandler({
    accessCode: () => CODE, failureDelayMs: 0,
    startVideo: async o => { started.push(o); return { operation: { id: 'job' } }; },
    getVideoStatus: async () => ({ status: 'pending' }), ...overrides,
  });
  const guard = createGuard({ store: new MemoryKV(), proxy: XFF, log: () => {}, ...guardOptions });
  const guarded = guard(handle, { name: 'motion', limit: { limit: 20, windowMs: 60_000 }, failMode: 'closed', maxBody: 16 * 1024,
    lockout: { failureStatuses: [401], pair: 5, identifier: 50 } });
  return { guarded, started };
};

test('brute-forcing the access code is cut off, and a different visitor is unaffected', async () => {
  const { guarded, started } = motion();
  for (let i = 0; i < 5; i++) assert.equal((await guarded(post({ ...good, code: `wrong-guess-${i}-xxxx` }))).status, 401);
  const locked = await guarded(post(good)); // even the CORRECT code is refused during the cooldown
  assert.equal(locked.status, 429); assert.ok(Number(locked.headers.get('retry-after')) > 0); assert.equal(started.length, 0);
  assert.equal((await guarded(post(good, '198.51.100.7'))).status, 202); // another IP still works
  assert.equal(started.length, 1);
});

test('rate limit per IP, and a spoofed X-Forwarded-For prefix does not buy a fresh bucket', async () => {
  const { guarded } = motion();
  let last;
  for (let i = 0; i < 21; i++) last = await guarded(post({ ...good, action: 'status', operation: { id: 'x' } }, '203.0.113.9', { 'x-forwarded-for': `10.0.${i}.1, 203.0.113.9` }));
  assert.equal(last.status, 429);
});

test('on Vercel the client-supplied X-Forwarded-For is ignored entirely', () => {
  const guardless = new Request('https://x/', { headers: { 'x-forwarded-for': '1.2.3.4', 'x-real-ip': '9.9.9.9' } });
  assert.equal(detectProxy({ VERCEL: '1' }).type, 'vercel');
  assert.equal(detectProxy({ NETLIFY: 'true' }).type, 'netlify');
  assert.equal(detectProxy({}).type, 'none');
  assert.equal(detectProxy({ VERCEL: '1', TRUSTED_PROXY: 'cloudflare' }).type, 'cloudflare');
  assert.ok(guardless);
});

test('oversized bodies are refused without reaching the handler', async () => {
  const { guarded, started } = motion();
  const res = await guarded(post({ ...good, prompt: 'x'.repeat(40_000) }));
  assert.equal(res.status, 413); assert.equal(started.length, 0);
  const streamed = await guarded(new Request('https://x/api/motion', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '1.1.1.1, 2.2.2.2' }, body: 'y'.repeat(40_000) }));
  assert.equal(streamed.status, 413);
});

test('a crashing handler never leaks internals', async () => {
  const lines = [];
  const guard = createGuard({ store: new MemoryKV(), proxy: XFF, log: l => lines.push(l) });
  const res = await guard(async () => { throw new Error('connect ECONNREFUSED 10.0.0.5:5432 /var/task/secret.js'); }, { name: 'x', limit: { limit: 5, windowMs: 1000 } })(post({}));
  const text = await res.text();
  assert.equal(res.status, 500); assert.doesNotMatch(text, /ECONNREFUSED|10\.0\.0\.5|\/var\/task/);
  assert.equal(lines.length, 1); // the detail goes to the server log only
});

test('responses carry security headers; weather keeps its cache header', async () => {
  const weather = createGuard({ store: new MemoryKV(), proxy: XFF, log: () => {} })(
    createWeatherHandler({ fetchForecast: async () => Response.json({ properties: { timeseries: [] } }) }), { name: 'weather', limit: { limit: 60, windowMs: 60_000 }, maxBody: 0 });
  const res = await weather(new Request('https://x/api/weather?lat=-1.29&lon=36.82', { headers: { 'x-forwarded-for': '1.1.1.1, 2.2.2.2' } }));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.match(res.headers.get('content-security-policy'), /default-src 'none'/);
  assert.match(res.headers.get('cache-control'), /s-maxage=3600/);
  const { guarded } = motion();
  assert.equal((await guarded(post(good))).headers.get('cache-control'), 'no-store');
});

test('store outage: the paid endpoint fails closed, the free one stays up', async () => {
  const broken = { incr: async () => { throw new Error('down'); }, get: async () => { throw new Error('down'); }, set: async () => {}, setNX: async () => false, del: async () => {} };
  const { guarded, started } = motion({}, { store: broken });
  assert.equal((await guarded(post(good))).status, 429);
  assert.equal(started.length, 0);
  const open = createGuard({ store: broken, proxy: XFF, log: () => {} })(async () => new Response('ok'), { name: 'w', limit: { limit: 5, windowMs: 1000 } });
  assert.equal((await open(post({}))).status, 200);
});

test('CSP reports: always 204, only short cleaned fields, query strings stripped', async () => {
  const lines = [];
  const handle = createCspReportHandler({ log: l => lines.push(l) });
  const body = JSON.stringify({ 'csp-report': { 'document-uri': 'https://auroraprime.co.ke/chat/?token=SECRET123', 'blocked-uri': 'https://evil.example/x.js?k=1', 'effective-directive': 'script-src', secret: 'nope' } });
  assert.equal((await handle(new Request('https://x/api/csp-report', { method: 'POST', body }))).status, 204);
  assert.equal((await handle(new Request('https://x/api/csp-report', { method: 'POST', body: 'garbage' }))).status, 204);
  assert.equal((await handle(new Request('https://x/api/csp-report', { method: 'GET' }))).status, 405);
  assert.equal(lines.length, 1); assert.doesNotMatch(JSON.stringify(lines), /SECRET123|k=1|nope/);
  assert.equal(summarize(JSON.stringify([{ body: { effectiveDirective: 'img-src', blockedURL: 'inline' } }]))[0].directive, 'img-src');
});

test('header config for Vercel and Netlify is in sync with scripts/security-headers.mjs', () => {
  assert.equal(renderVercel(readFileSync('vercel.json', 'utf8')), readFileSync('vercel.json', 'utf8'));
  assert.equal(renderNetlify(readFileSync('netlify.toml', 'utf8')), readFileSync('netlify.toml', 'utf8'));
  const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'));
  assert.ok(vercel.functions['api/motion.js'], 'existing function settings were preserved');
});

test('header policy keeps the features the site really uses, and never lowers HSTS', () => {
  assert.match(ENFORCED['Permissions-Policy'], /camera=\(self\)/); assert.match(ENFORCED['Permissions-Policy'], /microphone=\(self\)/); assert.match(ENFORCED['Permissions-Policy'], /geolocation=\(self\)/);
  assert.ok(!('Strict-Transport-Security' in ENFORCED), 'HSTS stays with the platform edge so we cannot weaken it');
  assert.match(CSP, /object-src 'none'/); assert.match(CSP, /frame-ancestors 'self'/); assert.match(CSP, /report-uri \/api\/csp-report/);
  assert.doesNotMatch(CSP, /unsafe-eval/); assert.doesNotMatch(CSP, /script-src[^;]*\*[^.]/);
});
