import test from 'node:test';
import assert from 'node:assert/strict';
import { DRAMA_CATEGORIES } from '../apps/aurora-cinema/supabase/functions/_shared/dramaCategories.ts';
import { episodeIn, episodesOf, isSpam, sameSeries, seconds, toShort } from '../apps/aurora-cinema/supabase/functions/_shared/shorts.ts';

const CH = 'UC' + 'a'.repeat(22);
const item = (id, title, more = {}) => ({
  id, snippet: { title, description: '', channelTitle: 'Chan', channelId: more.ch ?? CH, liveBroadcastContent: more.live ?? 'none', thumbnails: { medium: { url: `https://i.ytimg.com/vi/${id}/m.jpg` } } },
  contentDetails: { duration: more.d ?? 'PT1M30S', ...(more.age ? { contentRating: { ytRating: 'ytAgeRestricted' } } : {}) }, status: { embeddable: more.embed ?? true, privacyStatus: 'public' },
  statistics: { viewCount: '1200' }, player: more.wide ? { embedWidth: '1280', embedHeight: '720' } : { embedWidth: '405', embedHeight: '720' },
});
const vid = (n) => `v${String(n).padStart(10, '0')}`;

test('categories: unique ids, at least five searches each, the fifteen asked for', () => {
  assert.equal(DRAMA_CATEGORIES.length, 15);
  assert.equal(new Set(DRAMA_CATEGORIES.map((c) => c.id)).size, 15);
  for (const c of DRAMA_CATEGORIES) { assert.match(c.id, /^[a-z-]+$/); assert.ok(new Set(c.queries).size >= 5, c.id); }
});
test('episode numbers from titles', () => {
  const n = (t) => { const e = episodeIn(t); return [e.episode, e.part]; };
  assert.deepEqual(n('Mafia Wife Ep 3'), [3, null]);
  assert.deepEqual(n('Mafia Wife EP.03 #shorts'), [3, null]);
  assert.deepEqual(n('Mafia Wife Part 2'), [2, null]);
  assert.deepEqual(n('Mafia Wife Episode 4 Part 2'), [4, 2]);
  assert.deepEqual(n('重生 第12集'), [12, null]);
  assert.deepEqual(n('[3/4] The Mafia Don’s Wife❤️ #riu29'), [3, null]);
  assert.deepEqual(n('The Chair | Epi 10 #microdrama'), [10, null]);
  assert.deepEqual(n('04 The Mafia Don’s Wife🔥 #riu28'), [4, null]);
  assert.deepEqual(n('The Mafia Don\'s Big Wife 9 #shorts #drama'), [9, null]);
  assert.deepEqual(n('【EP01】Her Ex Betrayed Her'), [1, null]);
  for (const t of ['The Top 10 #shorts', 'Married at 18', 'CEO love #3m21y3', 'Love story 2025', 'Our season 2']) assert.deepEqual(n(t), [null, null], t);
  assert.deepEqual(n('Best 10 kisses of 2025'), [null, null]);
  assert.deepEqual(n('My apartment 5 party'), [null, null]);
});
test('series: same story matches, other stories on the channel do not', () => {
  assert.ok(sameSeries('The Mafia Boss Wife Ep 1 #shorts', 'the mafia boss’s wife | EP 2 eng sub') || sameSeries('The Mafia Boss Wife Ep 1', 'The Mafia Boss Wife EP 2 eng sub'));
  assert.ok(!sameSeries('The Mafia Boss Wife Ep 1', 'Reborn Heiress Returns Ep 2'));
  assert.ok(sameSeries('Billionaire CEO Romance Micro Drama: She Trapped Her Ex! | Part 11', 'Billionaire CEO Romance Micro Drama: Resign or He Falls! | Part 9'));
  assert.ok(!sameSeries('Hidden Love Part 1 | Episode 1 | Sanju Sehrawat | Micro drama', 'Husband For Sale | Episode 1 | Sanju Sehrawat | Micro Drama'));
  assert.ok(!sameSeries('Hidden Love Part 1 | Episode 1 | Sanju Sehrawat | Micro drama', 'Unconditional Love | Sanju Sehrawat | Episode 1 | Micro Drama'));
  assert.ok(sameSeries('MORE THAN FRIENDS | EP. 12 – The Photograph', 'MORE THAN FRIENDS | EP. 01 – Just Friends'));
  assert.ok(!sameSeries('Part 1', 'Part 2'));
});
test('episode list: ordered, one per number, same channel only', () => {
  const s = (n, t, ch) => toShort(item(vid(n), t, { ch }), 'x');
  const one = s(1, 'Mafia Wife Ep 1');
  const all = [s(3, 'Mafia Wife Ep 10'), one, s(4, 'Mafia Wife Ep 2'), s(5, 'Mafia Wife Ep 2 again'), s(6, 'Mafia Wife Ep 3', 'UC' + 'b'.repeat(22)), s(7, 'Cooking rice Ep 3')];
  assert.deepEqual(episodesOf(one, all).map((v) => v.episode), [1, 2, 10]);
});
test('only upright, short, embeddable, public, not live, not spam', () => {
  const keep = (more, t = 'CEO love') => !!toShort(item(vid(1), t, more), 'x');
  assert.ok(keep({}));
  assert.ok(keep({ d: 'PT3M' }));
  assert.ok(!keep({ d: 'PT3M1S' }));
  assert.ok(!keep({ d: 'PT2S' }));
  assert.ok(!keep({ d: 'P0D' }));
  assert.ok(!keep({ wide: true }));
  assert.ok(!keep({ embed: false }));
  assert.ok(!keep({ live: 'live' }));
  assert.ok(!keep({ age: true }));
  assert.ok(!keep({}, 'Full movie on Telegram'));
  assert.ok(!isSpam('Between us: whatsoever happens', 'Follow us on Facebook'));
  assert.equal(seconds('PT2M59S'), 179);
});

/* The function itself, with YouTube and the database played by this file. */
let handler; let db; let calls; let ytDown;
const reply = (b, s = 200) => new Response(JSON.stringify(b), { status: s });
globalThis.Deno = { env: { get: (k) => ({ SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 's', YOUTUBE_API_KEY: 'yt-secret' })[k] }, serve: (h) => { handler = h; } };
globalThis.fetch = async (u, init = {}) => {
  const url = new URL(u); const p = url.searchParams; const at = url.pathname.split('/').pop();
  if (url.host === 'www.googleapis.com') {
    calls.push([at, Object.fromEntries(p)]);
    if (ytDown) return reply({ error: { errors: [{ reason: 'quotaExceeded' }] } }, 403);
    if (at === 'search') { const base = [...p.get('q') + p.get('order')].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9e6, 7) * 100; return reply({ items: Array.from({ length: 50 }, (_, i) => ({ id: { videoId: vid(base + i) } })) }); }
    if (at === 'videos') return reply({ items: p.get('id').split(',').map((id) => { const n = Number(id.slice(1)); return n < 100 ? item(id, `Mafia Wife Ep ${n}`) : item(id, `Mafia wife story ${n}`, { wide: n % 5 === 0 }); }) });
    if (at === 'playlistItems') return reply({ items: [3, 1, 2].map((n) => ({ contentDetails: { videoId: vid(n) } })) });
  }
  if (at === 'auri_shorts_claim') { const { cap } = JSON.parse(init.body); if (db.used >= cap) return reply('spent'); db.used++; return reply('yes'); }
  if (at === 'auri_shorts_blocklist') return reply(db.blocked.map((id) => ({ id })));
  if (at === 'auri_shorts_reports') { db.reports.push(JSON.parse(init.body)); return new Response('', { status: 201 }); }
  if (at === 'auri_shorts_cache') {
    if (init.method === 'POST') { const r = JSON.parse(init.body); db.cache.set(r.key, r); return new Response('', { status: 201 }); }
    const keys = /^in\.\((.*)\)$/.exec(p.get('key') ?? '')?.[1].split(',').map((k) => k.slice(1, -1));
    return reply([...db.cache.values()].filter((r) => !keys || keys.includes(r.key)));
  }
  throw new Error('unexpected ' + u);
};
const fresh = () => { db = { used: 0, blocked: [], reports: [], cache: new Map() }; calls = []; ytDown = false; };
fresh();
await import('../apps/aurora-cinema/supabase/functions/drama-shorts/index.ts');
const get = async (q) => { const r = await handler(new Request(`https://f.test/drama-shorts?${q}`)); return { status: r.status, body: await r.json() }; };

test('feed: pages through one search, then the next, never repeating', async () => {
  const seen = []; let token = '';
  for (let i = 0; i < 5; i++) { const { body } = await get(`category=mafia&pageToken=${token}`); assert.ok(body.videos.length >= 10 && body.videos.length <= 20); seen.push(...body.videos); token = body.nextPageToken; }
  assert.equal(new Set(seen.map((v) => v.videoId)).size, seen.length);
  const searches = calls.filter((c) => c[0] === 'search');
  assert.ok(searches.length <= 3, `${searches.length} searches for five pages`);
  assert.deepEqual([searches[0][1].type, searches[0][1].videoDuration, searches[0][1].videoEmbeddable, searches[0][1].safeSearch], ['video', 'short', 'true', 'moderate']);
  assert.deepEqual(Object.keys(seen[0]).sort(), ['category', 'channel', 'channelId', 'duration', 'episode', 'part', 'thumbnail', 'title', 'videoId', 'views'].sort());
  assert.ok(!JSON.stringify(seen).includes('yt-secret'));
});
test('a second visitor costs no search', async () => { const before = calls.length; await get('category=mafia'); assert.equal(calls.length, before); });
test('another category is another list', async () => {
  const [a, b] = [await get('category=mafia'), await get('category=ceo-romance')];
  assert.ok(!a.body.videos.some((v) => b.body.videos.some((w) => w.videoId === v.videoId)));
  assert.equal((await get('category=nope')).status, 404);
});
test('episodes come in order from the channel, without a search', async () => {
  const before = calls.filter((c) => c[0] === 'search').length;
  const { body } = await get(`episodes=${vid(1)}`);
  assert.deepEqual(body.episodes.map((v) => v.episode), [1, 2, 3]);
  assert.equal(calls.filter((c) => c[0] === 'search').length, before);
});
test('searches used up: kept lists still show, new ones say so', async () => {
  db.used = 999;
  const kept = await get('category=mafia');
  assert.ok(kept.body.videos.length);
  const none = await get('category=horror');
  assert.equal(none.status, 200); assert.match(none.body.notice, /used up/); assert.equal(none.body.nextPageToken, null);
  const some = [...db.cache.values()][0]; some.videos[0].title = 'Alpha king and his mate Ep 4';
  const wolf = await get('category=werewolf');
  assert.deepEqual(wolf.body.videos.map((v) => [v.category, v.episode]), [['werewolf', 4]]); assert.match(wolf.body.notice, /already has/);
  const typed = await get('q=mafia story');
  assert.ok(typed.body.videos.length && typed.body.notice);
  assert.ok(typed.body.videos.every((v) => v.category === 'search'));
});
test('reports are kept, and checked', async () => {
  const post = (b) => handler(new Request('https://f.test/', { method: 'POST', body: JSON.stringify(b) }));
  assert.equal((await post({ report: vid(1), reason: 'Spam' })).status, 200);
  assert.equal(db.reports[0].video_id, vid(1));
  assert.equal((await post({ report: 'x' })).status, 400);
});
test('YouTube saying "quota exceeded" is handled like used-up searches', async () => {
  db.used = 0; ytDown = true;
  const r = await get('category=korean');
  assert.equal(r.status, 200); assert.match(r.body.notice, /used up/);
  ytDown = false;
});
test('old lists show at once and refresh behind; blocked videos and channels disappear', async () => {
  const row = db.cache.get('cat:mafia:0'); const first = row.videos[0].videoId;
  assert.ok(first);
  const real = Date.now; Date.now = () => real() + 7 * 3600_000; // blocklist and memory are re-read
  try { db.blocked = [first]; const r = await get('category=mafia'); assert.ok(r.body.videos.length && !r.body.videos.some((v) => v.videoId === first));
    Date.now = () => real() + 7.1 * 3600_000; db.blocked = [CH]; assert.equal((await get('category=mafia')).body.videos.length, 0);
  } finally { Date.now = real; }
});
