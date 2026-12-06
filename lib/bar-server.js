// Aurora Bar server logic. Storage, the Primegram check and the AI are passed in, so the rules below can be tested without any of them.
import { AURORA_BRAIN, TEMPLATES, brainMessages, fallbackSpec, normalizeSpec, parseReply, renderSite, slugProblem, cleanSlug, RESERVED } from './bar.js';

export const MAX_SITES = 3;
const MAX_BODY = 48 * 1024;
const ORIGINS = new Set(['https://auroraprime.co.ke', 'https://www.auroraprime.co.ke', 'https://aurora-empire.vercel.app']);
const USER = /^[a-z0-9_.-]{1,40}$/;
const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const reply = (body, status = 200) => Response.json(body, { status, headers });
const fail = (status, error) => reply({ error }, status);

export function createLimiter({ perMinute = 6, perDay = 40, now = Date.now } = {}) {
  const hits = new Map();
  return user => {
    const t = now(), list = (hits.get(user) ?? []).filter(x => t - x < 86400000);
    if (list.filter(x => t - x < 60000).length >= perMinute) return 'Aurora is thinking too fast. Wait a few seconds.';
    if (list.length >= perDay) return 'That is a lot of sites for one day. Try again tomorrow.';
    list.push(t); hits.set(user, list);
    if (hits.size > 5000) hits.clear();
    return '';
  };
}

/**
 * store: { get(path), put(path, obj), del(path), list(prefix) -> paths }
 * whoami(token) -> { username } | null     generate(system, prompt) -> text
 */
export function createBarHandler({ store, whoami, generate, limiter = createLimiter(), now = () => new Date().toISOString() }) {
  return async function handle(request) {
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST' } });
    const origin = request.headers.get('origin');
    if (origin && !ORIGINS.has(origin)) return fail(403, 'This address is not allowed to use Aurora Bar.');
    let body;
    try {
      const text = await request.text();
      if (text.length > MAX_BODY) return fail(413, 'That is too much to send at once.');
      body = JSON.parse(text);
    } catch { return fail(400, 'That request was not understood.'); }
    if (!body || typeof body !== 'object') return fail(400, 'That request was not understood.');

    if (body.action === 'check') {
      const slug = cleanSlug(body.slug);
      const problem = slugProblem(slug);
      if (problem) return reply({ ok: false, slug, reason: problem });
      const found = await store.get(`sites/${slug}.json`);
      return reply({ ok: !found, slug, reason: found ? 'That name is taken.' : '' });
    }

    let user = null;
    try { user = typeof body.token === 'string' && body.token.length <= 100 ? await whoami(body.token) : null; } catch { return fail(503, 'Primegram did not answer. Try again in a moment.'); }
    const name = String(user?.username ?? '').toLowerCase();
    if (!user || !USER.test(name)) return fail(401, user ? 'Choose a username in Primegram first, then sign in again.' : 'Sign in with Primegram first.');

    if (body.action === 'generate') {
      const template = Object.hasOwn(TEMPLATES, body.template) ? body.template : 'launch';
      const slow = limiter(name);
      if (slow) return fail(429, slow);
      const prompt = String(body.prompt ?? '').slice(0, 600);
      const previous = body.previous && typeof body.previous === 'object' ? normalizeSpec(body.previous, template) : null;
      const instruction = String(body.instruction ?? '').slice(0, 400);
      let spec = null, note = '', source = 'template';
      try {
        const raw = parseReply(await generate(AURORA_BRAIN, brainMessages({ prompt, template, previous, instruction })));
        if (raw) { spec = normalizeSpec(raw, template); note = String(raw.note ?? '').replace(/\s+/g, ' ').slice(0, 240); source = 'aurora'; }
      } catch { /* fall back below */ }
      if (!spec) {
        spec = previous ?? fallbackSpec(prompt, template);
        note = 'Aurora is resting, so I built this from a template and your own words. Edit it, or try again in a minute.';
      }
      return reply({ spec, note, source });
    }

    if (body.action === 'mine') {
      const paths = await store.list(`owners/${name}/`);
      const sites = (await Promise.all(paths.slice(0, 20).map(p => store.get(p)))).filter(Boolean);
      return reply({ sites });
    }

    const slug = cleanSlug(body.slug);
    if (body.action === 'publish') {
      const problem = slugProblem(slug);
      if (problem) return fail(400, problem);
      if (!body.spec || typeof body.spec !== 'object') return fail(400, 'There is no site to publish.');
      const spec = normalizeSpec(body.spec, body.spec.template);
      if (JSON.stringify(spec).length > 24 * 1024) return fail(413, 'That site is too big.');
      const existing = await store.get(`sites/${slug}.json`);
      if (existing && existing.owner !== name) return fail(409, 'That name is taken. Pick another.');
      if (!existing && (await store.list(`owners/${name}/`)).length >= MAX_SITES) return fail(403, `You can host ${MAX_SITES} sites. Remove one to make room.`);
      const t = now();
      await store.put(`sites/${slug}.json`, { slug, owner: name, spec, created: existing?.created ?? t, updated: t });
      await store.put(`owners/${name}/${slug}.json`, { slug, title: spec.title, updated: t });
      return reply({ ok: true, slug, url: `https://auroraprime.co.ke/${slug}`, updated: t });
    }

    if (body.action === 'load') {
      const existing = await store.get(`sites/${slug}.json`);
      if (!existing || existing.owner !== name) return fail(404, 'That site is not yours.');
      return reply({ slug, spec: existing.spec });
    }

    if (body.action === 'remove') {
      const existing = await store.get(`sites/${slug}.json`);
      if (!existing || existing.owner !== name) return fail(404, 'That site is not yours.');
      await store.del(`sites/${slug}.json`);
      await store.del(`owners/${name}/${slug}.json`);
      return reply({ ok: true });
    }

    return fail(400, 'That request was not understood.');
  };
}

const PAGE_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";
const page = (status, html, extra = {}) => new Response(html, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': PAGE_CSP, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', ...extra } });
const missing = () => page(404, '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Not found</title><link rel="stylesheet" href="/bar/site.css"><main style="min-height:100svh;display:grid;place-content:center;text-align:center;gap:14px"><h1>No site here yet</h1><p>This address is free. <a href="/bar/">Build it with Aurora Bar</a>.</p></main>', { 'Cache-Control': 'public, max-age=0, s-maxage=30' });

/** Serves auroraprime.co.ke/<name>. Real folders of the main site never reach this (files win), except when asked without the slash. */
export function createSiteHandler({ store }) {
  return async function handle(request) {
    const url = new URL(request.url, 'https://auroraprime.co.ke');
    const slug = cleanSlug(url.searchParams.get('slug'));
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    if (slugProblem(slug) && !RESERVED.has(slug)) return missing();
    if (RESERVED.has(slug)) return url.searchParams.get('s') ? missing() : new Response(null, { status: 308, headers: { Location: `/${slug}/` } });
    let site = null;
    try { site = await store.get(`sites/${slug}.json`); } catch { return page(503, '<!doctype html><meta charset="utf-8"><title>Try again</title><p>This site is not available right now. Try again in a moment.</p>', { 'Cache-Control': 'no-store' }); }
    if (!site) return missing();
    return page(200, renderSite(site.spec, slug), { 'Cache-Control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=600' });
  };
}
