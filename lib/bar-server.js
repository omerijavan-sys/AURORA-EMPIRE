// Aurora Bar server logic. Storage, the Primegram check and the AI are passed in, so the rules below can be tested without any of them.
import { createHash } from 'node:crypto';
import { AURA_CODE_BRAIN, IMG_URL, checkReport, cleanHtml, codeCsp, codePrompt, fallbackCode, fillImages, htmlMeta, imageIds, parseCodeReply, MAX_HTML } from './code.js';
import { AURORA_BRAIN, IMAGE_ID, bindImages, brainMessages, fallbackSpec, understand, normalizeSpec, parseReply, pickTemplate, renderSite, slugProblem, cleanSlug, RESERVED, templateKey } from './bar.js';
import { readUsage, blocked, charge, view, estTokens, adminReport } from './usage.js';

export const MAX_SITES = 3;
export const MAX_DRAFTS = 12;
export const MAX_MEDIA = 24;
export const MAX_IMAGE = 1_500_000; // bytes, after the browser has shrunk it
const MAX_BODY = 48 * 1024;
const MAX_UPLOAD_BODY = 2_300_000;
const MAX_CODE_BODY = 400_000;
const ORIGINS = new Set(['https://auroraprime.co.ke', 'https://www.auroraprime.co.ke', 'https://aurora-empire.vercel.app']);
const USER = /^[a-z0-9_.-]{1,40}$/;
const DRAFT_ID = /^[a-f0-9]{12}$/;
const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const reply = (body, status = 200) => Response.json(body, { status, headers });
const fail = (status, error) => reply({ error }, status);
const hex = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('').slice(0, n * 2);

/** What a picture really is, from its first bytes (never from what the browser claims). */
export function imageType(bytes) {
  const b = bytes;
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 12 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b.length > 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return '';
}
const b64decode = text => { try { return Uint8Array.from(atob(String(text).replace(/^data:[^,]*,/, '')), c => c.charCodeAt(0)); } catch { return null; } };
const b64encode = bytes => { let out = ''; for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(out); };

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
 * store: { get, put, del, list(prefix) -> paths, getBinary(path) -> { bytes, type } | null, putBinary(path, bytes, type) }
 * whoami(token) -> { username } | null     generate({ system, prompt, images }) -> text
 */
export function createBarHandler({ store, whoami, generate, admins = [], limiter = createLimiter(), uploadLimiter = createLimiter({ perMinute: 12, perDay: 80 }), now = () => new Date().toISOString() }) {
  const ownedImages = async (name, list) => {
    const out = [];
    for (const i of (Array.isArray(list) ? list : []).slice(0, 6)) {
      const id = String(i?.id ?? '');
      if (!IMAGE_ID.test(id)) continue;
      const meta = await store.get(`media/${id}.json`);
      if (meta && meta.owner === name) out.push({ id, alt: String(i?.alt ?? '').slice(0, 140), ...(i?.pos && typeof i.pos === 'object' ? { pos: i.pos } : {}) });
    }
    return out;
  };
  const entry = (slug, spec, t) => ({ slug, title: spec.title, tagline: spec.tagline || spec.hero.sub, template: spec.template, accent: spec.accent, thumb: spec.hero.image || spec.images[0]?.id || '', updated: t });

  const codeEntry = (slug, html, t) => { const m = htmlMeta(html); return { slug, title: m.title, tagline: m.tagline, template: 'code', accent: '', thumb: imageIds(html)[0] || '', updated: t }; };
  // Only the person's own photos may appear in their site; anything else is swapped for a blank pixel.
  const ownOnly = async (name, html) => {
    const keep = new Map();
    for (const id of imageIds(html)) keep.set(id, (await store.get(`media/${id}.json`))?.owner === name);
    return html.replace(IMG_URL, (m, id) => (keep.get(id) ? m : 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='));
  };
  const cleanContact = c => Object.fromEntries(['whatsapp', 'phone', 'email', 'place'].map(k => [k, String(c?.[k] ?? '').replace(/[\u0000-\u001f<>"']/g, '').trim().slice(0, 80)]).filter(([, v]) => v));
  const whyOf = e => (e?.status === 429 || /used today|going a bit fast|busy/i.test(String(e?.say ?? '')) ? 'quota' : e?.status === 401 ? 'signin' : /auth|oidc|api key|credit|unauthor|forbidden|40[123]|payment|billing|customer/i.test(String(e?.message ?? e)) ? 'access' : /not found|404|model/i.test(String(e?.message ?? e)) ? 'model' : 'down');

  return async function handle(request) {
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST' } });
    const origin = request.headers.get('origin');
    if (origin && !ORIGINS.has(origin)) return fail(403, 'This address is not allowed to use Aurora Bar.');
    let body, size = 0;
    try {
      const text = await request.text();
      size = text.length;
      if (size > MAX_UPLOAD_BODY) return fail(413, 'That is too much to send at once.');
      body = JSON.parse(text);
    } catch { return fail(400, 'That request was not understood.'); }
    if (!body || typeof body !== 'object') return fail(400, 'That request was not understood.');
    if (body.action !== 'upload' && size > (typeof body.html === 'string' || body.mode === 'code' ? MAX_CODE_BODY : MAX_BODY)) return fail(413, 'That is too much to send at once.');

    // ---- open to everyone ----
    if (body.action === 'check') {
      const slug = cleanSlug(body.slug);
      const problem = slugProblem(slug);
      if (problem) return reply({ ok: false, slug, reason: problem });
      const found = await store.get(`sites/${slug}.json`);
      return reply({ ok: !found, slug, reason: found ? 'That name is taken.' : '' });
    }
    if (body.action === 'directory') {
      const q = String(body.q ?? '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 60);
      const paths = (await store.list('directory/')).slice(0, 300);
      const rows = (await Promise.all(paths.map(p => store.get(p).catch(() => null)))).filter(Boolean);
      const hit = rows.filter(r => !q || [r.slug, r.title, r.tagline].some(v => String(v ?? '').toLowerCase().includes(q)));
      hit.sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
      return reply({ sites: hit.slice(0, 36), total: hit.length });
    }

    // ---- needs a Primegram sign-in ----
    let user = null;
    try { user = typeof body.token === 'string' && body.token.length <= 100 ? await whoami(body.token) : null; } catch { return fail(503, 'Primegram did not answer. Try again in a moment.'); }
    const name = String(user?.username ?? '').toLowerCase();
    if (!user || !USER.test(name)) return fail(401, user ? 'Choose a username in Primegram first, then sign in again.' : 'Sign in with Primegram first.');

    if (body.action === 'upload') {
      const slow = uploadLimiter(name);
      if (slow) return fail(429, 'Slow down a little, then upload again.');
      const bytes = b64decode(body.data);
      if (!bytes || !bytes.length) return fail(400, 'That picture could not be read.');
      if (bytes.length > MAX_IMAGE) return fail(413, 'That picture is too big. Try a smaller one.');
      const type = imageType(bytes);
      if (!type) return fail(415, 'Use a JPG, PNG or WebP picture.');
      if ((await store.list(`media-by/${name}/`)).length >= MAX_MEDIA) return fail(403, `You can keep ${MAX_MEDIA} pictures. Remove some to add more.`);
      const id = hex(10);
      await store.putBinary(`media/${id}`, bytes, type);
      await store.put(`media/${id}.json`, { id, owner: name, type, size: bytes.length, created: now() });
      await store.put(`media-by/${name}/${id}.json`, { id });
      return reply({ id, url: `/api/media?id=${id}` });
    }

    if (body.action === 'media-delete') {
      const id = String(body.id ?? '');
      const meta = IMAGE_ID.test(id) ? await store.get(`media/${id}.json`) : null;
      if (!meta || meta.owner !== name) return fail(404, 'That picture is not yours.');
      await store.del(`media/${id}`); await store.del(`media/${id}.json`); await store.del(`media-by/${name}/${id}.json`);
      return reply({ ok: true });
    }

    if (body.action === 'usage') return reply({ usage: view(await readUsage(store, name)) });
    if (body.action === 'admin-usage') {
      const allowed = new Set(admins.map(a => String(a).trim().toLowerCase()).filter(Boolean));
      if (!allowed.has(name)) return reply({ error: 'This page is for Aura Code admins only.', username: name }, 403);
      return reply(await adminReport(store, typeof body.day === 'string' ? body.day : ''));
    }

    if (body.action === 'generate') {
      const slow = limiter(name);
      if (slow) return fail(429, slow);
      const prompt = String(body.prompt ?? '').slice(0, 2000);
      const used = await readUsage(store, name);
      const newSite = body.mode === 'template' ? !(body.previous && typeof body.previous === 'object' && String(body.instruction ?? '').trim()) : !(typeof body.html === 'string' && body.html && String(body.instruction ?? '').trim());
      const stop = blocked(used, { newSite });
      if (stop) return reply({ error: stop, limit: true, usage: view(used) }, 429);
      let spent = { in: 0, out: 0 };
      const instruction = String(body.instruction ?? '').slice(0, 400);
      if (body.mode !== 'template') {
        // ---- Aura Code: real HTML, CSS and JavaScript ----
        const contact = cleanContact(body.contact);
        const previousHtml = typeof body.html === 'string' ? body.html.slice(0, 100_000) : '';
        const changing = !!(previousHtml && instruction);
        const images = await ownedImages(name, body.images);
        let html = '', note = '', source = 'template', why = '';
        try {
          const pics = [];
          for (const i of images.slice(0, 1)) { const m = await store.getBinary(`media/${i.id}`); if (m && m.bytes.length < 900_000) pics.push({ type: m.type, base64: b64encode(m.bytes) }); }
          const brief = codePrompt({ prompt, images, contact, previous: changing ? previousHtml : '', instruction });
          const rawText = await generate({ kind: 'code', token: body.token, system: AURA_CODE_BRAIN, prompt: brief, images: pics });
          spent = { in: estTokens(AURA_CODE_BRAIN) + estTokens(brief), out: estTokens(rawText) };
          const parsed = parseCodeReply(rawText);
          if (parsed) { html = cleanHtml(parsed.html); note = parsed.note; source = 'aurora'; if (!/<\/html\s*>/i.test(parsed.html) || !/<\/body\s*>/i.test(parsed.html)) { html = ''; why = 'cut'; source = 'template'; } } else why = 'parse';
        } catch (error) { why = whyOf(error); }
        if (html) html = fillImages(html, images, { addMissing: !changing });
        else if (changing) {
          html = previousHtml;
          note = why === 'quota' ? 'Aurora AI has no questions left for you right now, so I could not make that change. Nothing was lost.' : 'Aurora AI did not answer, so I could not make that change. Nothing was lost; try again in a moment, or tap the text on the page to edit it yourself.';
        } else {
          html = fillImages(cleanHtml(fallbackCode(prompt, images, contact)), images);
          const u = understand(prompt);
          note = why === 'quota' ? 'Aurora AI has no questions left for you right now, so I built this site with my built-in designer from what I understood. Ask Aura Code for changes tomorrow for the full AI version.'
            : `Aurora AI did not answer, so I built this from what I understood: a ${u.kind === 'general' ? '' : u.kind + ' '}site about ${u.subject}. Tap any text to rewrite it, or build again in a moment for the full AI version.`;
        }
        const report = checkReport(await ownOnly(name, html));
        // A prompt only counts when the AI really answered; the built-in designer is free.
        const after = source === 'aurora' ? await charge(store, name, { newSite, tokensIn: spent.in, tokensOut: spent.out, kind: 'code' }) : used;
        return reply({ mode: 'code', usage: view(after), html: report.html, note, source, why, check: { links: report.links, buttons: report.buttons, fixed: report.fixed, left: report.left, ok: report.ok } });
      }
      const previous = body.previous && typeof body.previous === 'object' ? normalizeSpec(body.previous, body.previous.template) : null;
      // A change request keeps the template it is changing; a new build with "auto" gets one it did not just use.
      const template = body.template === 'auto' || !templateKey(body.template)
        ? (previous && instruction ? previous.template : pickTemplate(body.avoid))
        : templateKey(body.template);
      const keep = new Map((previous?.images ?? []).filter(i => i.pos).map(i => [i.id, i.pos]));
      const images = (await ownedImages(name, body.images ?? previous?.images)).map(i => (i.pos || !keep.has(i.id) ? i : { ...i, pos: keep.get(i.id) }));
      let spec = null, note = '', source = 'template', why = '';
      try {
        const pics = [];
        for (const i of images.slice(0, 3)) { const m = await store.getBinary(`media/${i.id}`); if (m && m.bytes.length < 1_000_000) pics.push({ type: m.type, base64: b64encode(m.bytes) }); }
        const brief = brainMessages({ prompt, template, previous, instruction, images });
        const rawText = await generate({ system: AURORA_BRAIN, prompt: brief, images: pics });
        spent = { in: estTokens(AURORA_BRAIN) + estTokens(brief), out: estTokens(rawText) };
        const raw = parseReply(rawText);
        if (raw) { spec = normalizeSpec(bindImages({ ...raw, template }, images), template); note = String(raw.note ?? '').replace(/\s+/g, ' ').slice(0, 240); source = 'aurora'; } else why = 'parse';
      } catch (error) { why = /auth|oidc|api key|credit|unauthor|forbidden|40[123]|payment|billing|customer/i.test(String(error?.message ?? error)) ? 'access' : /not found|404|model/i.test(String(error?.message ?? error)) ? 'model' : 'down'; }
      if (!spec) {
        spec = previous ? normalizeSpec(bindImages({ ...previous, template }, images), template) : fallbackSpec(prompt, template, images);
        const u = understand(prompt);
        note = previous && instruction
          ? 'Aurora\'s AI engine did not answer, so I could not make that change. Nothing was lost. Try again in a moment, or tap the text on the page to edit it yourself.'
          : `Aurora\'s AI engine did not answer, so I drafted this from what I understood: a ${u.kind === 'general' ? '' : u.kind + ' '}site about ${u.subject}. Tap any text to rewrite it, or build again in a moment for the full AI version.`;
      }
      const after = source === 'aurora' ? await charge(store, name, { newSite, tokensIn: spent.in, tokensOut: spent.out, kind: 'template' }) : used;
      return reply({ spec, note, source, why, template: spec.template, usage: view(after) });
    }

    if (body.action === 'mine') {
      const paths = await store.list(`owners/${name}/`);
      const sites = (await Promise.all(paths.slice(0, 20).map(p => store.get(p)))).filter(Boolean);
      return reply({ sites });
    }

    if (body.action === 'drafts') {
      const paths = await store.list(`drafts/${name}/`);
      const rows = (await Promise.all(paths.slice(0, MAX_DRAFTS).map(p => store.get(p)))).filter(Boolean)
        .map(d => ({ id: d.id, name: d.name, template: d.kind === 'code' ? 'code' : d.spec?.template, thumb: d.kind === 'code' ? imageIds(d.html || '')[0] || '' : d.spec?.hero?.image || '', updated: d.updated }));
      rows.sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
      return reply({ drafts: rows });
    }
    if (body.action === 'draft-save' && body.mode === 'code') {
      if (typeof body.html !== 'string' || !body.html.trim()) return fail(400, 'There is nothing to save.');
      const html = await ownOnly(name, cleanHtml(body.html));
      const wantId = String(body.id ?? '');
      const id = DRAFT_ID.test(wantId) ? wantId : hex(6);
      const existing = DRAFT_ID.test(wantId) ? await store.get(`drafts/${name}/${id}.json`) : null;
      if (!existing && (await store.list(`drafts/${name}/`)).length >= MAX_DRAFTS) return fail(403, `You can keep ${MAX_DRAFTS} drafts. Delete one to save another.`);
      const t = now();
      await store.put(`drafts/${name}/${id}.json`, { id, owner: name, kind: 'code', name: htmlMeta(html).title, html, contact: cleanContact(body.contact), prompt: String(body.prompt ?? '').slice(0, 600), slug: cleanSlug(body.slug), created: existing?.created ?? t, updated: t });
      return reply({ ok: true, id, updated: t });
    }
    if (body.action === 'draft-save') {
      if (!body.spec || typeof body.spec !== 'object') return fail(400, 'There is nothing to save.');
      const images = await ownedImages(name, body.spec.images);
      const spec = normalizeSpec({ ...body.spec, images }, body.spec.template);
      const wantId = String(body.id ?? '');
      const id = DRAFT_ID.test(wantId) ? wantId : hex(6);
      const existing = DRAFT_ID.test(wantId) ? await store.get(`drafts/${name}/${id}.json`) : null;
      if (!existing && (await store.list(`drafts/${name}/`)).length >= MAX_DRAFTS) return fail(403, `You can keep ${MAX_DRAFTS} drafts. Delete one to save another.`);
      const t = now();
      await store.put(`drafts/${name}/${id}.json`, { id, owner: name, name: spec.title, spec, prompt: String(body.prompt ?? '').slice(0, 600), slug: cleanSlug(body.slug), created: existing?.created ?? t, updated: t });
      return reply({ ok: true, id, updated: t });
    }
    if (body.action === 'draft-load' || body.action === 'draft-delete') {
      const id = String(body.id ?? '');
      const d = DRAFT_ID.test(id) ? await store.get(`drafts/${name}/${id}.json`) : null;
      if (!d) return fail(404, 'That draft was not found.');
      if (body.action === 'draft-delete') { await store.del(`drafts/${name}/${id}.json`); return reply({ ok: true }); }
      return reply({ id, mode: d.kind === 'code' ? 'code' : 'template', spec: d.spec, html: d.html, contact: d.contact, prompt: d.prompt, slug: d.slug });
    }

    const slug = cleanSlug(body.slug);
    if (body.action === 'publish') {
      const problem = slugProblem(slug);
      if (problem) return fail(400, problem);
      if (body.mode === 'code') {
        if (typeof body.html !== 'string' || body.html.length < 200) return fail(400, 'There is no site to publish.');
        const report = checkReport(await ownOnly(name, cleanHtml(body.html)));
        if (report.html.length > MAX_HTML) return fail(413, 'That site is too big.');
        const existing = await store.get(`sites/${slug}.json`);
        if (existing && existing.owner !== name) return fail(409, 'That name is taken. Pick another.');
        if (!existing && (await store.list(`owners/${name}/`)).length >= MAX_SITES) return fail(403, `You can host ${MAX_SITES} sites. Remove one to make room.`);
        const t = now(), listed = body.listed !== false, meta = htmlMeta(report.html);
        await store.put(`sites/${slug}.json`, { slug, owner: name, kind: 'code', html: report.html, listed, created: existing?.created ?? t, updated: t });
        await store.put(`owners/${name}/${slug}.json`, { slug, title: meta.title, listed, kind: 'code', updated: t });
        if (listed) await store.put(`directory/${slug}.json`, codeEntry(slug, report.html, t)); else await store.del(`directory/${slug}.json`);
        return reply({ ok: true, slug, url: `https://auroraprime.co.ke/${slug}`, updated: t, listed, check: { links: report.links, buttons: report.buttons, fixed: report.fixed, left: report.left, ok: report.ok } });
      }
      if (!body.spec || typeof body.spec !== 'object') return fail(400, 'There is no site to publish.');
      const images = await ownedImages(name, body.spec.images);
      const spec = normalizeSpec({ ...body.spec, images }, body.spec.template);
      if (JSON.stringify(spec).length > 24 * 1024) return fail(413, 'That site is too big.');
      const existing = await store.get(`sites/${slug}.json`);
      if (existing && existing.owner !== name) return fail(409, 'That name is taken. Pick another.');
      if (!existing && (await store.list(`owners/${name}/`)).length >= MAX_SITES) return fail(403, `You can host ${MAX_SITES} sites. Remove one to make room.`);
      const t = now(), listed = body.listed !== false;
      await store.put(`sites/${slug}.json`, { slug, owner: name, spec, listed, created: existing?.created ?? t, updated: t });
      await store.put(`owners/${name}/${slug}.json`, { slug, title: spec.title, listed, updated: t });
      if (listed) await store.put(`directory/${slug}.json`, entry(slug, spec, t)); else await store.del(`directory/${slug}.json`);
      return reply({ ok: true, slug, url: `https://auroraprime.co.ke/${slug}`, updated: t, listed });
    }

    if (body.action === 'load') {
      const existing = await store.get(`sites/${slug}.json`);
      if (!existing || existing.owner !== name) return fail(404, 'That site is not yours.');
      return reply({ slug, mode: existing.kind === 'code' ? 'code' : 'template', spec: existing.spec, html: existing.html, listed: existing.listed !== false });
    }

    if (body.action === 'remove') {
      const existing = await store.get(`sites/${slug}.json`);
      if (!existing || existing.owner !== name) return fail(404, 'That site is not yours.');
      await store.del(`sites/${slug}.json`);
      await store.del(`owners/${name}/${slug}.json`);
      await store.del(`directory/${slug}.json`);
      return reply({ ok: true });
    }

    return fail(400, 'That request was not understood.');
  };
}

/** Serves an uploaded picture. The id is unguessable; the type comes from what the file really is. */
export function createMediaHandler({ store }) {
  return async function handle(request) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    const id = new URL(request.url, 'https://auroraprime.co.ke').searchParams.get('id') ?? '';
    if (!IMAGE_ID.test(id)) return new Response('Not found', { status: 404 });
    let media = null;
    try { media = await store.getBinary(`media/${id}`); } catch { return new Response('Try again', { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
    if (!media || !imageType(media.bytes)) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'public, max-age=0, s-maxage=30' } });
    return new Response(request.method === 'HEAD' ? null : media.bytes, { status: 200, headers: { 'Content-Type': imageType(media.bytes), 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cross-Origin-Resource-Policy': 'cross-origin' } });
  };
}

const PAGE_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";
// The one inline stylesheet a site may carry (Aurora's design code, already cleaned) is allowed by its hash, nothing else inline is.
const csp = html => {
  const m = /<style data-aurora-code>([\s\S]*?)<\/style>/.exec(html);
  return m ? PAGE_CSP.replace("style-src 'self'", `style-src 'self' 'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`) : PAGE_CSP;
};
const page = (status, html, extra = {}) => new Response(html, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': csp(html), 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', ...extra } });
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
    if (site.kind === 'code') {
      const guide = '<link rel="stylesheet" href="https://auroraprime.co.ke/bar/guide.css"><script src="https://auroraprime.co.ke/bar/guide.js" defer></script>';
      const html = /<\/body\s*>/i.test(site.html) ? site.html.replace(/<\/body\s*>/i, `${guide}</body>`) : site.html + guide;
      return new Response(request.method === 'HEAD' ? null : html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': codeCsp(), 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=600' } });
    }
    return page(200, renderSite(site.spec, slug), { 'Cache-Control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=600' });
  };
}
