// Shared pieces for the PrimeGram Elite browser tests.
// Nothing here talks to the real PrimeGram X database: every request to Supabase is answered by a pretend one.
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
export const { chromium, devices } = require('playwright');

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const FIXTURES = path.join(ROOT, 'test/elite/fixtures');
export const SHOTS = process.env.ELITE_SHOTS || path.join(os.tmpdir(), 'elite-shots');
fs.mkdirSync(SHOTS, { recursive: true });

export const ME = '11111111-1111-1111-1111-111111111111';
export const U2 = '22222222-2222-2222-2222-222222222222';
export const SUPABASE = 'https://nrtvvddlnreqskzqksss.supabase.co';
export const PUBLIC = `${SUPABASE}/storage/v1/object/public/media/`;
// 1×1 PNG: stands in for every photo, so tests never download real pictures.
export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

/** PASS/FAIL lines; any FAIL makes the process exit with 1. */
let fails = 0, passes = 0;
export function ok(cond, msg) {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${msg}`);
  if (cond) passes++; else { fails++; process.exitCode = 1; }
}
export const summary = name => console.log(`${name}: ${passes} passed, ${fails} failed`);

/** Serves the repository like the real site. Returns { url, close }. */
export function serve() {
  const types = { '.webmanifest': 'application/manifest+json', '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' };
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() })));
}

/** A signed-in session for `id`, set before the page's own scripts run. */
export function login(page, id = ME) {
  // Only once per tab, so logging out (which reloads the page) really logs out.
  return page.addInitScript(u => {
    if (!location.protocol.startsWith('http') || sessionStorage.getItem('elite:test-login')) return;
    sessionStorage.setItem('elite:test-login', '1');
    localStorage.setItem('elite:session', JSON.stringify({
      access_token: 't', refresh_token: 'r', expires_at: Date.now() / 1000 + 3600, user: { id: u, email: 'me@example.com' },
    }));
  }, id);
}

/** Records page errors and console errors. */
export function watchErrors(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(`console: ${m.text()}`); });
  return errors;
}

/* ---------- A pretend PrimeGram X database ----------
   Understands the PostgREST filters Elite uses (eq, neq, in, is, not.is, lt, ilike, cs, or), ordering and limits,
   inserts, updates and deletes, row counts, the wallet balance function, storage and the Aurora AI stream. */
const iso = (msAgo = 0) => new Date(Date.now() - msAgo).toISOString();
export function sampleData() {
  const img = n => `${PUBLIC}${U2}/${n}.jpg`;
  return {
    profiles: [
      { user_id: ME, username: 'me', display_name: 'Me Myself', avatar_url: null, bio: 'Hello from Elite', is_verified: false },
      { user_id: U2, username: 'amina', display_name: 'Amina W.', avatar_url: null, bio: 'Photos from Nairobi', is_verified: true },
    ],
    posts: [
      { id: 'post-multi', user_id: U2, caption: 'Three photos @me', media_url: img(1), media_type: 'image', media_items: [1, 2, 3].map(n => ({ url: img(n), type: 'image', thumb: null })), thumbnail_url: null, likes_count: 12, hide_likes: false, allow_comments: true, visibility: 'public', location: 'Nairobi', is_adult: false, created_at: iso(60e3) },
      { id: 'post-video', user_id: U2, caption: 'A clip', media_url: `${PUBLIC}${U2}/v.mp4`, media_type: 'video', media_items: null, thumbnail_url: img(7), likes_count: 3, hide_likes: false, allow_comments: true, visibility: 'public', location: null, is_adult: false, created_at: iso(120e3) },
      { id: 'post-mine', user_id: ME, caption: 'My own words, a long line without spaces: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', media_url: null, media_type: 'text', media_items: null, thumbnail_url: null, likes_count: 1, hide_likes: true, allow_comments: true, visibility: 'followers', location: null, is_adult: false, created_at: iso(180e3) },
    ],
    post_likes: [{ post_id: 'post-multi', user_id: ME }],
    post_comments: [{ id: 'c1', post_id: 'post-multi', user_id: ME, content: 'Lovely @amina', parent_id: null, created_at: iso(30e3) }],
    post_saves: [],
    post_comment_likes: [],
    post_tags: [],
    follow_requests: [],
    close_friends: [],
    story_highlights: [],
    story_highlight_items: [],
    reels: [
      { id: 'reel-own', user_id: U2, video_url: `${PUBLIC}${U2}/r.mp4`, thumbnail_url: img(8), caption: 'A reel', likes_count: 4, hide_likes: false, source_post_id: null, created_at: iso(90e3) },
      { id: 'reel-post', user_id: U2, video_url: `${PUBLIC}${U2}/v.mp4`, thumbnail_url: img(7), caption: 'A clip', likes_count: 3, hide_likes: false, source_post_id: 'post-video', created_at: iso(120e3) },
    ],
    reel_likes: [],
    reel_comments: [{ id: 'rc1', reel_id: 'reel-own', user_id: U2, content: 'First! @me', created_at: iso(60e3) }],
    reel_saves: [],
    reel_reposts: [],
    follows: [{ id: 'f1', follower_id: ME, following_id: U2, created_at: iso(1e6) }, { id: 'f2', follower_id: U2, following_id: ME, created_at: iso(2e6) }],
    notifications: [
      { id: 'n1', user_id: ME, actor_id: U2, type: 'like', post_id: 'post-mine', body: null, read: false, created_at: iso(10e3) },
      { id: 'n2', user_id: ME, actor_id: U2, type: 'message', post_id: null, body: 'Hi!', read: true, created_at: iso(20e3) },
    ],
    messages: [
      { id: 'm1', sender_id: U2, receiver_id: ME, content: 'Hi! How are you?', media_url: null, read: false, created_at: iso(20e3), deleted_at: null, hidden_by: [] },
      { id: 'm2', sender_id: ME, receiver_id: U2, content: 'Great, thanks', media_url: null, read: true, created_at: iso(15e3), deleted_at: null, hidden_by: [] },
    ],
    wallet_transactions: [
      { id: 't1', type: 'receive', amount: 500, counterparty: 'amina', note: null, created_at: iso(5e6) },
      { id: 't2', type: 'send', amount: 200, counterparty: 'amina', note: 'lunch', created_at: iso(6e6) },
    ],
  };
}

function splitTop(s) { // splits "a,b,(c,d)" on top-level commas
  const out = []; let depth = 0, cur = '';
  for (const ch of s) {
    if (ch === '(') depth++; if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}
function test(row, col, expr) {
  const v = row[col];
  const [op, ...rest] = expr.split('.'); const arg = rest.join('.');
  switch (op) {
    case 'eq': return String(v) === arg;
    case 'neq': return String(v) !== arg;
    case 'lt': return String(v) < arg;
    case 'gt': return String(v) > arg;
    case 'gte': return String(v) >= arg;
    case 'lte': return String(v) <= arg;
    case 'is': return arg === 'null' ? v == null : String(v) === arg;
    case 'in': return arg.replace(/^\(|\)$/g, '').split(',').includes(String(v));
    case 'ilike': return new RegExp('^' + arg.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i').test(String(v ?? ''));
    case 'cs': return arg.replace(/^\{|\}$/g, '').split(',').every(x => (v || []).includes(x));
    case 'not': return !test(row, col, arg);
    default: throw new Error(`fake db: unknown filter ${op}`);
  }
}
// "(a.eq.1,and(b.eq.2,c.eq.3))": true when any part matches; and(...) needs all of its parts.
function anyOf(row, list) { return splitTop(list.replace(/^\(|\)$/g, '')).some(p => one(row, p)); }
function allOf(row, list) { return splitTop(list.replace(/^\(|\)$/g, '')).every(p => one(row, p)); }
function one(row, p) {
  if (p.startsWith('and(')) return allOf(row, p.slice(3));
  if (p.startsWith('or(')) return anyOf(row, p.slice(2));
  const [c, ...r] = p.split('.');
  return test(row, c, r.join('.'));
}
function matches(row, params) {
  for (const [k, val] of params) {
    if (['select', 'order', 'limit', 'offset'].includes(k)) continue;
    if (k === 'or') { if (!anyOf(row, val)) return false; }
    else if (!test(row, k, val)) return false;
  }
  return true;
}

// Tables with no "id" column in the real database: asking for one fails there, so it must fail here too.
const NO_ID = new Set(['close_friends', 'story_highlight_items', 'post_saves', 'post_comment_likes', 'reel_saves', 'reel_reposts']);

/** Installs the pretend database on a page. Returns { data, log, unknown } so tests can look at what happened. */
export async function fakeSupabase(page, data = sampleData(), { aiAnswer = 'Habari! I am **Aurora**.' } = {}) {
  const log = [], unknown = [];
  let n = 1000;
  await page.route(`${SUPABASE}/**`, async route => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    const params = [...u.searchParams.entries()];
    const body = req.postData();
    log.push({ m, path: u.pathname, q: decodeURIComponent(u.search), body });
    const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'Content-Range' }; // like the real Supabase
    const json = (b, status = 200, headers = {}) => route.fulfill({ status, contentType: 'application/json', headers: { ...cors, ...headers }, body: JSON.stringify(b) });
    if (u.pathname.startsWith('/storage/v1/object/public/')) {
      if (u.pathname.endsWith('.webm')) return route.fulfill({ status: 200, contentType: 'video/webm', body: fs.readFileSync(path.join(FIXTURES, 'clip.webm')) });
      if (u.pathname.endsWith('/hevc.mp4')) return route.fulfill({ status: 200, contentType: 'video/mp4', body: fs.readFileSync(path.join(FIXTURES, 'hevc.mp4')) }); // sound, but no picture here
      if (u.pathname.endsWith('/gone.mp4')) return route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
      if (u.pathname.endsWith('.mp4')) return route.fulfill({ status: 200, contentType: 'video/mp4', body: fs.readFileSync(path.join(FIXTURES, 'clip.mp4')) });
      return route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
    }
    if (u.pathname.startsWith('/storage/v1/object/')) return json({});
    if (u.pathname === '/functions/v1/prime-ai-chat') {
      const words = aiAnswer.split(/(?<= )/);
      return route.fulfill({ status: 200, contentType: 'text/event-stream', body: words.map(w => `data: ${JSON.stringify({ choices: [{ delta: { content: w } }] })}\n`).join('') + 'data: [DONE]\n' });
    }
    if (u.pathname === '/rest/v1/rpc/wallet_my_balance') return json(1250);
    if (u.pathname === '/rest/v1/rpc/register_reel_view') return json(1);
    if (u.pathname === '/rest/v1/rpc/suggested_people') return json([{ user_id: '33333333-3333-3333-3333-333333333333', username: 'baraka', display_name: 'Baraka', avatar_url: null, is_verified: false, is_official: false, followers: 12 }]);
    // Private accounts (only when the pretend database has follow_requests, as the real one does once migrated)
    if (u.pathname === '/rest/v1/rpc/follow_or_request' && data.follow_requests) {
      const { p_target } = JSON.parse(body);
      if (data.follows.some(f => f.follower_id === ME && f.following_id === p_target)) return json('following');
      if (data.profiles.find(p => p.user_id === p_target)?.is_private) {
        if (!data.follow_requests.some(r => r.requester_id === ME && r.target_id === p_target)) data.follow_requests.push({ id: `req-${n++}`, requester_id: ME, target_id: p_target, created_at: new Date().toISOString() });
        return json('requested');
      }
      data.follows.push({ id: `new-${n++}`, follower_id: ME, following_id: p_target, created_at: new Date().toISOString() });
      return json('following');
    }
    if (u.pathname === '/rest/v1/rpc/respond_follow_request' && data.follow_requests) {
      const { p_requester, p_accept } = JSON.parse(body);
      const req = data.follow_requests.find(r => r.requester_id === p_requester && r.target_id === ME);
      if (!req) return json({ code: 'P0002', message: 'This request is no longer there' }, 400);
      data.follow_requests = data.follow_requests.filter(r => r !== req);
      if (p_accept) data.follows.push({ id: `new-${n++}`, follower_id: p_requester, following_id: ME, created_at: new Date().toISOString() });
      return route.fulfill({ status: 204, headers: cors, body: '' });
    }
    if (u.pathname === '/auth/v1/logout') return route.fulfill({ status: 204, body: '' });
    if (u.pathname === '/auth/v1/recover') return json({});
    if (u.pathname === '/auth/v1/user' && m === 'PUT') return json({ id: ME, email: 'me@example.com' });
    const table = u.pathname.replace('/rest/v1/', '');
    if (!u.pathname.startsWith('/rest/v1/') || !(table in data)) { unknown.push(`${m} ${u.pathname}${u.search}`); return json({ message: 'not in the pretend database' }, 404); }
    if (NO_ID.has(table) && (u.searchParams.has('id') || (u.searchParams.get('select') || '').split(',').includes('id'))) return json({ code: '42703', message: `column ${table}.id does not exist` }, 400);
    let rows = data[table].filter(r => matches(r, params));
    if (m === 'HEAD') return route.fulfill({ status: 200, headers: { ...cors, 'content-range': `0-${Math.max(0, rows.length - 1)}/${rows.length}` } });
    if (m === 'POST') {
      const items = [].concat(JSON.parse(body)).map(x => ({ ...(NO_ID.has(table) ? {} : { id: `new-${n++}` }), created_at: new Date().toISOString(), ...x }));
      data[table].push(...items);
      return (req.headers().prefer || '').includes('representation') ? json(items, 201) : route.fulfill({ status: 201, body: '' });
    }
    if (m === 'PATCH') { const ch = JSON.parse(body); rows.forEach(r => Object.assign(r, ch)); return (req.headers().prefer || '').includes('representation') ? json(rows) : route.fulfill({ status: 204, body: '' }); }
    if (m === 'DELETE') { data[table] = data[table].filter(r => !rows.includes(r)); return (req.headers().prefer || '').includes('representation') ? json(rows) : route.fulfill({ status: 204, body: '' }); }
    const order = u.searchParams.get('order');
    if (order) { const [col, dir] = order.split('.'); rows = [...rows].sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : 1) * (dir === 'desc' ? -1 : 1)); }
    const limit = Number(u.searchParams.get('limit')) || rows.length;
    return json(rows.slice(0, limit));
  });
  return { data, log, unknown };
}
