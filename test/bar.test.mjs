import test from 'node:test';
import assert from 'node:assert/strict';
import { createBarHandler, createSiteHandler, createLimiter, MAX_SITES } from '../lib/bar-server.js';
import { renderSite, normalizeSpec, cleanSlug, slugProblem, parseReply } from '../lib/bar.js';

const memory = () => {
  const m = new Map();
  return { m, get: async p => (m.has(p) ? structuredClone(m.get(p)) : null), put: async (p, v) => { m.set(p, structuredClone(v)); }, del: async p => { m.delete(p); }, list: async pre => [...m.keys()].filter(k => k.startsWith(pre)) };
};
const tokens = { tokA: 'alice', tokB: 'bob', tokNone: '' };
const whoami = async t => (t in tokens ? { username: tokens[t] } : null);
const call = (h, body, origin) => h(new Request('https://auroraprime.co.ke/api/bar', { method: 'POST', headers: origin ? { origin } : {}, body: JSON.stringify(body) })).then(async r => ({ status: r.status, ...(await r.json()) }));
const good = JSON.stringify({ note: 'Built.', template: 'business', accent: 'emerald', title: 'Mandazi Hut', hero: { headline: 'Fresh daily', cta: { label: 'Order', href: 'tel:+254700000000' } }, sections: [{ kind: 'cards', title: 'Menu', items: [{ title: 'Mandazi', text: 'Hot' }] }], contact: { email: 'hi@example.com' } });
const make = (extra = {}) => { const store = memory(); return { store, h: createBarHandler({ store, whoami, generate: async () => good, limiter: createLimiter(), ...extra }) }; };

test('slug rules', () => {
  assert.equal(cleanSlug('  My Cool Site! '), 'my-cool-site');
  assert.ok(slugProblem('journey')); assert.ok(slugProblem('ab')); assert.ok(slugProblem('a--b')); assert.ok(slugProblem('-abc'));
  assert.equal(slugProblem('mandazi-hut'), '');
});

test('spec is sanitised: no HTML, no script links', () => {
  const html = renderSite(normalizeSpec({ title: '<img src=x onerror=alert(1)>', hero: { headline: '"><script>x</script>', cta: { label: 'go', href: 'javascript:alert(1)' } }, sections: [{ kind: 'cards', title: 'S', items: [{ title: '<b>', text: 'a&b' }] }], contact: { email: 'a@b.co' } }), 'demo');
  assert.ok(!/<img|<script>x|javascript:/i.test(html));
  assert.ok(html.includes('&lt;img') && html.includes('a&amp;b'));
  const bare = html.replace(/"[^"]*"/g, '""');
  assert.ok(!/<[a-z][^>]*\s(on[a-z]+|style)=/i.test(bare), 'no inline handlers or styles on any tag');
  assert.equal((html.match(/<script/g) || []).length, 1, 'only the shared site.js');
});

test('parseReply copes with fences and chatter', () => {
  assert.deepEqual(parseReply('Sure!\n```json\n{"a":1}\n```'), { a: 1 });
  assert.equal(parseReply('no json'), null);
});

test('generate needs sign-in, returns a spec from the brain, and falls back when the AI fails', async () => {
  const { h } = make();
  assert.equal((await call(h, { action: 'generate', token: 'nope', prompt: 'x' })).status, 401);
  const ok = await call(h, { action: 'generate', token: 'tokA', prompt: 'bakery', template: 'business' });
  assert.equal(ok.status, 200); assert.equal(ok.source, 'aurora'); assert.equal(ok.spec.title, 'Mandazi Hut'); assert.equal(ok.spec.accent, 'emerald');
  const down = createBarHandler({ store: memory(), whoami, generate: async () => { throw new Error('down'); } });
  const fb = await call(down, { action: 'generate', token: 'tokA', prompt: 'A bakery in Kisii. Fresh mandazi.', template: 'business' });
  assert.equal(fb.source, 'template'); assert.ok(fb.spec.sections.length);
  const junk = createBarHandler({ store: memory(), whoami, generate: async () => 'I cannot do that' });
  assert.equal((await call(junk, { action: 'generate', token: 'tokA', prompt: 'x' })).source, 'template');
});

test('a person without a Primegram username is refused', async () => {
  const { h } = make();
  assert.equal((await call(h, { action: 'generate', token: 'tokNone', prompt: 'x' })).status, 401);
});

test('publish: ownership, limits, reserved names, overwrite by owner only', async () => {
  const { h, store } = make();
  const spec = (await call(h, { action: 'generate', token: 'tokA', prompt: 'bakery' })).spec;
  const pub = (token, slug) => call(h, { action: 'publish', token, slug, spec });
  assert.equal((await pub('nope', 'mandazi')).status, 401);
  assert.equal((await pub('tokA', 'journey')).status, 400);
  const first = await pub('tokA', 'mandazi-hut');
  assert.equal(first.status, 200); assert.equal(first.url, 'https://auroraprime.co.ke/mandazi-hut');
  assert.equal((await pub('tokB', 'mandazi-hut')).status, 409, 'someone else cannot take it');
  assert.equal((await pub('tokA', 'mandazi-hut')).status, 200, 'owner can update');
  for (let i = 2; i <= MAX_SITES; i++) assert.equal((await pub('tokA', `site-${i}`)).status, 200);
  assert.equal((await pub('tokA', 'one-too-many')).status, 403);
  assert.equal((await call(h, { action: 'mine', token: 'tokA' })).sites.length, MAX_SITES);
  assert.equal((await call(h, { action: 'mine', token: 'tokB' })).sites.length, 0);
  assert.equal((await call(h, { action: 'check', slug: 'mandazi-hut' })).ok, false);
  assert.equal((await call(h, { action: 'check', slug: 'free-name' })).ok, true);
  assert.equal((await call(h, { action: 'remove', token: 'tokB', slug: 'mandazi-hut' })).status, 404);
  assert.equal((await call(h, { action: 'remove', token: 'tokA', slug: 'mandazi-hut' })).status, 200);
  assert.equal(await store.get('sites/mandazi-hut.json'), null);
  assert.equal((await call(h, { action: 'check', slug: 'mandazi-hut' })).ok, true);
});

test('limits and origins', async () => {
  const { h } = make({ limiter: createLimiter({ perMinute: 2 }) });
  const g = () => call(h, { action: 'generate', token: 'tokA', prompt: 'x' });
  assert.equal((await g()).status, 200); assert.equal((await g()).status, 200); assert.equal((await g()).status, 429);
  assert.equal((await call(h, { action: 'check', slug: 'abc' }, 'https://evil.example')).status, 403);
  assert.equal((await call(h, { action: 'check', slug: 'abcd' }, 'https://auroraprime.co.ke')).status, 200);
  const big = await h(new Request('https://x/api/bar', { method: 'POST', body: 'x'.repeat(60000) }));
  assert.equal(big.status, 413);
  assert.equal((await h(new Request('https://x/api/bar'))).status, 405);
});

test('serving a hosted site', async () => {
  const { h, store } = make();
  const spec = (await call(h, { action: 'generate', token: 'tokA', prompt: 'bakery' })).spec;
  await call(h, { action: 'publish', token: 'tokA', slug: 'mandazi-hut', spec });
  const site = createSiteHandler({ store });
  const get = (q) => site(new Request(`https://auroraprime.co.ke/api/site?${q}`));
  const ok = await get('slug=mandazi-hut');
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get('content-security-policy'), /script-src 'self'/);
  assert.match(await ok.text(), /Mandazi Hut/);
  assert.equal((await get('slug=nobody-here')).status, 404);
  const folder = await get('slug=journey');
  assert.equal(folder.status, 308); assert.equal(folder.headers.get('location'), '/journey/');
  assert.equal((await get('slug=journey&s=1')).status, 404, 'no redirect loop');
  assert.equal((await get('slug=..%2Fsecret')).status, 404);
  assert.equal((await site(new Request('https://x/api/site?slug=abc', { method: 'POST' }))).status, 405);
});
