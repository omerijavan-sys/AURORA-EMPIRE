// Aurora AI Create image, Create video, Create music, end to end: the real aurora-ai-create function against the real
// migrations on a local Postgres 16. Supabase's client (database and storage), OpenRouter, Gemini and Ideogram are stood
// in for; nothing real is called and nothing is paid for.
//
// Run: ESBUILD=/path/to/esbuild/lib/main.js PG_MODULE=/path/to/node_modules/pg PGHOST=/tmp PGPORT=5544 node backend/test/media_acceptance.test.mjs
import path from 'node:path'; import fs from 'node:fs'; import { createRequire } from 'node:module';
const HERE = path.dirname(new URL(import.meta.url).pathname);
const MIG = path.join(HERE, '..', 'migrations');
const require = createRequire(import.meta.url);
const pg = require(process.env.PG_MODULE || '/tmp/esb/node_modules/pg');
const { build } = await import(process.env.ESBUILD || '/tmp/esb/node_modules/esbuild/lib/main.js');
const PG = { host: process.env.PGHOST || '127.0.0.1', port: Number(process.env.PGPORT || 5432), user: 'postgres', password: process.env.PGPASSWORD || 'local-preview-only' };
const DB = 'ai_media_acceptance';
let passed = 0, failed = 0;
const check = (label, ok, extra = '') => { if (ok) { passed++; console.log('ok  ', label); } else { failed++; console.log('FAIL', label, typeof extra === 'string' ? extra : JSON.stringify(extra)); } };

{
  const c = new pg.Client({ ...PG, database: 'postgres' }); await c.connect();
  for (const r of ['anon', 'authenticated', 'service_role']) if (!(await c.query('select 1 from pg_roles where rolname = $1', [r])).rowCount) await c.query(`create role ${r} nologin`);
  await c.query('alter role service_role bypassrls');
  await c.query(`drop database if exists ${DB} with (force)`);
  await c.query(`create database ${DB} encoding 'UTF8' template template0`);
  await c.end();
}
const pool = new pg.Pool({ ...PG, database: DB, max: 6 });
const sql = async (q, a = []) => (await pool.query(q, a)).rows;
const one = async (q, a = []) => (await sql(q, a))[0];
for (const f of [path.join(HERE, 'base.sql'), path.join(HERE, 'live_stub.sql')]) await pool.query(fs.readFileSync(f, 'utf8'));
await pool.query('grant usage on schema public, auth, extensions to service_role');
await pool.query('create schema if not exists storage; create table if not exists storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[])');
for (const f of ['20261222090000_aurora_ai_credits.sql', '20261222100000_aurora_ai_credits_app.sql', '20261222110000_aurora_ai_credits_admin.sql', '20261222120000_aurora_ai_models_sync.sql', '20261223130000_aurora_ai_media.sql']) await pool.query(fs.readFileSync(path.join(MIG, f), 'utf8'));
await pool.query('grant all on all tables in schema public to service_role; grant all on all sequences in schema public to service_role');

async function person(name, plan = 'free', balance = 0, admin = false) {
  const id = crypto.randomUUID();
  await sql('insert into auth.users (id, is_anonymous, email) values ($1, false, $2)', [id, `${name}@example.com`]);
  await sql('insert into profiles (user_id, display_name, username) values ($1, $2, $3)', [id, name, name]);
  if (plan !== 'free') await sql("insert into ai_accounts (user_id, plan, subscription_status, subscription_end_date, next_credit_reset, credits_balance) values ($1, $2, 'active', now() + interval '20 days', now() + interval '20 days', $3)", [id, plan, balance]);
  if (admin) await sql("insert into user_roles values ($1, 'admin')", [id]);
  return { id, token: `test.${id}.sig` };
}
const available = async (u) => (await one('select public._ai_account_json(public._ai_account($1)) as j', [u.id])).j.available;

// ---------- a stand-in for supabase-js: the calls aurora-ai-create makes, run as the service role ----------
const files = new Map();
async function asRole(role, q, a) { const c = await pool.connect(); try { await c.query(`set role ${role}`); return await c.query(q, a); } finally { await c.query('reset role'); c.release(); } }
function client() {
  const from = (table) => {
    let op = 'select', cols = '*', values = null, single = null; const where = [], args = [], order = []; let limit = null, ret = false;
    const p = (v) => { args.push(v); return `$${args.length}`; };
    const run = async () => {
      let q;
      if (op === 'select') q = `select ${cols} from public.${table}`;
      else if (op === 'insert') { const ks = Object.keys(values); q = `insert into public.${table} (${ks.join(',')}) values (${ks.map((k) => p(values[k])).join(',')})`; }
      else { const ks = Object.keys(values); q = `update public.${table} set ${ks.map((k) => `${k} = ${p(values[k])}`).join(', ')}`; }
      if (op !== 'insert' && where.length) q += ' where ' + where.join(' and ');
      if (op === 'select' && order.length) q += ' order by ' + order.join(', ');
      if (op === 'select' && limit) q += ` limit ${limit}`;
      if (op !== 'select') q += ` returning ${ret ? cols : 'id'}`;
      try { const r = await asRole('service_role', q, args); return { data: single ? (r.rows[0] ?? null) : r.rows, error: null }; }
      catch (e) { return { data: null, error: { message: e.message } }; }
    };
    const b = {
      select: (c = '*') => { cols = c; if (op !== 'select') ret = true; return b; },
      insert: (v) => { op = 'insert'; values = v; return b; },
      update: (v) => { op = 'update'; values = v; return b; },
      eq: (k, v) => { where.push(`${k} = ${p(v)}`); return b; },
      in: (k, vs) => { where.push(`${k} in (${vs.map(p).join(',')})`); return b; },
      or: (s) => { // the one pattern used: status.eq.running,and(status.eq.saving,updated_at.lt.<time>)
        const m = /^status\.eq\.(\w+),and\(status\.eq\.(\w+),updated_at\.lt\.(.+)\)$/.exec(s);
        where.push(`(status = ${p(m[1])} or (status = ${p(m[2])} and updated_at < ${p(m[3])}))`); return b; },
      order: (k, o = {}) => { order.push(`${k} ${o.ascending === false ? 'desc' : 'asc'}`); return b; },
      limit: (n) => { limit = n; return b; },
      single: () => { single = true; return run(); },
      maybeSingle: () => { single = true; return run(); },
      then: (ok, bad) => run().then(ok, bad),
    };
    return b;
  };
  return {
    auth: { getUser: async (t) => { const id = String(t).split('.')[1]; const u = /^[0-9a-f-]{36}$/.test(id ?? '') ? await one('select id, email, is_anonymous from auth.users where id = $1', [id]) : null; return u ? { data: { user: u }, error: null } : { data: { user: null }, error: { message: 'invalid token' } }; } },
    rpc: async (name, a = {}) => { const keys = Object.keys(a); try { const r = await asRole('service_role', `select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, keys.map((k) => a[k])); return { data: r.rows[0]?.r ?? null, error: null }; } catch (e) { return { data: null, error: { message: e.message } }; } },
    from,
    storage: { from: (bucket) => ({
      upload: async (p, bytes, o) => { files.set(`${bucket}/${p}`, { bytes, type: o.contentType }); return { data: { path: p }, error: null }; },
      createSignedUrl: async (p, s) => ({ data: files.has(`${bucket}/${p}`) ? { signedUrl: `https://local.supabase.co/storage/v1/object/sign/${bucket}/${p}?token=t&s=${s}` } : null, error: null }),
    }) },
  };
}
globalThis.__mockClient = client;
fs.writeFileSync(`${HERE}/stub-supabase-media.mjs`, 'export const createClient = (...a) => globalThis.__mockClient(...a);\n');

// ---------- the providers ----------
const calls = [];
let script = {};   // per test: how each provider answers
const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').toString('base64');
const mp3 = Buffer.from('ID3fakeaudio').toString('base64');
const res = (body, status = 200, type = 'application/json') => new Response(typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body), { status, headers: { 'content-type': type } });
globalThis.fetch = async (url, init = {}) => {
  const u = String(url); const h = Object.fromEntries(Object.entries(init.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
  let body = init.body; if (typeof body === 'string') { try { body = JSON.parse(body); } catch { /* keep */ } }
  calls.push({ url: u, method: init.method ?? 'GET', headers: h, body });
  const f = script[Object.keys(script).find((k) => u.includes(k))];
  if (!f) return res({ error: 'not scripted' }, 404);
  return f({ url: u, headers: h, body });
};

const ENV = { SUPABASE_URL: 'https://local.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'service', OPENROUTER_API_KEY: 'sk-or-v1-test', GEMINI_API_KEY: 'AIzaTESTKEYTESTKEYTESTKEY' };
let handler;
{
  const out = `${HERE}/create.media.bundle.mjs`;
  await build({ entryPoints: [`${HERE}/../functions/aurora-ai-create/index.ts`], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error',
    plugins: [{ name: 'stub', setup(b) { b.onResolve({ filter: /^https:\/\/esm\.sh\// }, () => ({ path: `${HERE}/stub-supabase-media.mjs` })); } }] });
  globalThis.Deno = { env: { get: (k) => ENV[k] }, serve: (h) => { handler = h; } };
  await import(out + '?' + Math.random()); fs.unlinkSync(out); fs.unlinkSync(`${HERE}/stub-supabase-media.mjs`);
}
const api = async (body, who) => {
  const r = await handler(new Request('https://local.supabase.co/functions/v1/aurora-ai-create', { method: 'POST', headers: { 'content-type': 'application/json', ...(who ? { authorization: `Bearer ${who.token}` } : {}) }, body: JSON.stringify(body) }));
  return { status: r.status, json: await r.json() };
};
const origError = console.error; console.error = () => {};   // the function logs provider failures on purpose

const free = await person('free'); const lite = await person('lite', 'lite', 3000); const pro = await person('pro', 'pro', 10000);
const other = await person('other', 'pro', 10000); const boss = await person('boss', 'free', 0, true);

// ---- models
let r = await api({ action: 'models' });
check('models without sign-in', r.status === 200 && r.json.models.length === 30, r);
const byId = Object.fromEntries(r.json.models.map((m) => [m.id, m]));
check('video in his order', r.json.models.filter((m) => m.kind === 'video').map((m) => m.name)[0] === 'Grok Imagine Lite' && r.json.models.filter((m) => m.kind === 'video').at(-1).name === 'Astria Video');
check('OpenRouter and Gemini models ready', byId['veo-3-1'].ready && byId['lyria-4'].ready && byId['muse-image-2'].ready);
check('Ideogram not ready without its key', byId.ideogram.ready === false);
check('video length shown', byId['veo-3-1'].seconds === 6 && byId['veo-3-1'].resolution === '720p' && byId['veo-3-1'].sound === true);
check('no provider names leak to the app', !JSON.stringify(r.json).includes('google/veo') && !JSON.stringify(r.json).includes('openrouter'));

// ---- sign-in and plans
r = await api({ action: 'create', model: 'muse-image-2', prompt: 'a cat' });
check('create needs sign-in', r.status === 401 && r.json.signin, r);
r = await api({ action: 'create', model: 'veo-lite', prompt: 'a cat' }, free);
check('free is refused a Lite video', r.status === 403 && r.json.upgrade && r.json.needs === 'lite', r);
r = await api({ action: 'create', model: 'ideogram', prompt: 'poster' }, pro);
check('Ideogram without key: not set up', r.status === 503 && r.json.not_ready, r);
r = await api({ action: 'create', model: 'muse-image-2', prompt: '   ' }, free);
check('empty prompt refused', r.status === 400, r);

// ---- a picture
script = { 'openrouter.ai/api/v1/chat/completions': ({ headers, body }) => res({ choices: [{ message: { role: 'assistant', content: '', images: [{ type: 'image_url', image_url: { url: `data:image/png;base64,${png}` } }] } }] }) };
calls.length = 0;
r = await api({ action: 'create', model: 'muse-image-2', prompt: 'a neon Nairobi skyline' }, free);
check('free makes a picture', r.status === 200 && r.json.job.status === 'done' && /aurora-ai-media/.test(r.json.job.url), r);
check('picture sent to OpenRouter with the server key', calls[0]?.headers.authorization === 'Bearer sk-or-v1-test' && calls[0]?.body.model === 'meta/muse-image-2' && JSON.stringify(calls[0]?.body.modalities) === '["image"]', calls[0]);
check('20 credits taken', (await available(free)) === 30, await available(free));
check('file saved as png', [...files.keys()].some((k) => k.endsWith('.png') && k.includes(free.id)));
const picJob = r.json.job.id;
check('owner sees it', (await api({ action: 'status', id: picJob }, free)).json.job.status === 'done');
check('someone else does not', (await api({ action: 'status', id: picJob }, other)).status === 404);

// ---- a picture model that wants other modalities on the first try
let n = 0;
script = { 'openrouter.ai/api/v1/chat/completions': ({ body }) => (++n === 1 ? res({ error: { message: 'bad modalities' } }, 400) : res({ choices: [{ message: { images: [{ image_url: { url: `data:image/jpeg;base64,${png}` } }] } }] })) };
calls.length = 0;
r = await api({ action: 'create', model: 'nano-banana', prompt: 'a lion' }, lite);
check('retries once with other modalities', r.json.job?.status === 'done' && calls.length === 2 && JSON.stringify(calls[1].body.modalities) === '["image"]', calls.map((c) => c.body?.modalities));

// ---- a picture that fails is given back
script = { 'openrouter.ai/api/v1/chat/completions': () => res({ error: { message: 'boom' } }, 500) };
const before = await available(pro);
r = await api({ action: 'create', model: 'nano-banana-pro', prompt: 'a lion' }, pro);
check('failed picture marked failed', r.json.job?.status === 'failed' && /given back/.test(r.json.job.error), r);
check('credits given back', (await available(pro)) === before, [before, await available(pro)]);

// ---- a video
script = {
  'openrouter.ai/api/v1/videos/vid_1/content': () => res(new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]), 200, 'video/mp4'),
  'evil.example': () => res('nope', 200),
  'openrouter.ai/api/v1/videos/vid_1': () => res({ id: 'vid_1', status: script.__state ?? 'in_progress', unsigned_urls: ['https://evil.example/steal.mp4', 'https://openrouter.ai/api/v1/videos/vid_1/content'] }),
  'openrouter.ai/api/v1/videos': () => res({ id: 'vid_1', polling_url: 'https://openrouter.ai/api/v1/videos/vid_1', status: 'pending' }, 202),
};
calls.length = 0;
r = await api({ action: 'create', model: 'grok-imagine-lite-video', prompt: 'a matatu racing at night' }, lite);
check('video started', r.status === 200 && r.json.job.status === 'running', r);
const sub = calls.find((c) => c.url.endsWith('/api/v1/videos'));
check('video asked with its fixed settings', sub?.body.model === 'x-ai/grok-imagine-video-1.5-lite' && sub.body.duration === 6 && sub.body.resolution === '720p' && sub.body.generate_audio === true && sub.body.aspect_ratio === '16:9', sub?.body);
check('video job keyed by our id', sub?.headers['idempotency-key'] === r.json.job.id);
check('270 credits taken', (await available(lite)) === 3000 - 110 - 270, await available(lite));
const vid = r.json.job.id;
r = await api({ action: 'status', id: vid }, lite);
check('still being made', r.json.job.status === 'running' && !r.json.job.url, r);
script.__state = 'completed'; calls.length = 0;
r = await api({ action: 'status', id: vid }, lite);
check('video ready and saved', r.json.job.status === 'done' && r.json.job.mime === 'video/mp4' && /\.mp4/.test(r.json.job.url), r);
check('key never sent to another host', !calls.some((c) => c.url.includes('evil.example')), calls.map((c) => c.url));
check('second status does not download again', (calls.length = 0, (await api({ action: 'status', id: vid }, lite)).json.job.status === 'done' && calls.length === 0));

// ---- a video that fails is given back
script = {
  'openrouter.ai/api/v1/videos/vid_2': () => res({ id: 'vid_2', status: 'failed', error: { message: 'content policy' } }),
  'openrouter.ai/api/v1/videos': () => res({ id: 'vid_2', status: 'pending' }, 202),
};
const b2 = await available(pro);
r = await api({ action: 'create', model: 'veo-3-1', prompt: 'a storm' }, pro);
check('Veo 3.1 costs 3600', (await available(pro)) === b2 - 3600);
r = await api({ action: 'status', id: r.json.job.id }, pro);
check('failed video marked failed', r.json.job.status === 'failed', r);
check('video credits given back', (await available(pro)) === b2);
r = await api({ action: 'status', id: r.json.job.id }, pro);
check('given back only once', (await available(pro)) === b2);

// ---- a video the provider refuses at the start
script = { 'openrouter.ai/api/v1/videos': () => res({ error: { message: 'insufficient credits' } }, 402) };
r = await api({ action: 'create', model: 'veo-fast', prompt: 'x' }, pro);
check('refused start answers with a reason', r.status === 502 && r.json.refunded && /balance/.test(r.json.error), r);
check('and gives credits back', (await available(pro)) === b2);

// ---- music
script = { 'generativelanguage.googleapis.com/v1beta/interactions': () => res({ id: 'int_1', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: '[Verse]\nNairobi lights' }, { type: 'audio', data: mp3, mime_type: 'audio/mpeg' }] }] }) };
calls.length = 0;
r = await api({ action: 'create', model: 'astria-music', prompt: 'an afrobeat song about Nairobi' }, pro);
check('music made', r.json.job?.status === 'done' && r.json.job.mime === 'audio/mpeg' && /Nairobi lights/.test(r.json.job.lyrics ?? ''), r);
check('Astria Music asks Lyria 4 with the Gemini key', calls[0]?.body.model === 'lyria-4' && calls[0]?.headers['x-goog-api-key'] === ENV.GEMINI_API_KEY && calls[0]?.body.input === 'an afrobeat song about Nairobi', calls[0]);
let polls = 0;
script = {
  'v1beta/interactions/int_2': () => res(++polls < 2 ? { id: 'int_2', status: 'in_progress' } : { id: 'int_2', status: 'completed', outputs: [{ type: 'audio', data: mp3 }] }),
  'v1beta/interactions': () => res({ id: 'int_2', status: 'in_progress' }),
};
const realTimeout = globalThis.setTimeout; globalThis.setTimeout = (f) => realTimeout(f, 1);
r = await api({ action: 'create', model: 'lyria-clip', prompt: 'a short jingle' }, lite);
globalThis.setTimeout = realTimeout;
check('music that takes a while is waited for', r.json.job?.status === 'done' && polls >= 2, r);
r = await api({ action: 'create', model: 'lyria-4', prompt: 'x' }, lite);
check('Lite is refused Lyria 4', r.status === 403 && r.json.needs === 'pro', r);

// ---- the list and the admin check
r = await api({ action: 'list' }, lite);
check('list shows own creations', r.json.jobs.length === 3 && r.json.jobs.every((j) => j.prompt), r.json.jobs?.length);
check('list never shows provider job ids', !JSON.stringify(r.json).includes('vid_1'));
r = await api({ action: 'check' }, lite);
check('check is admins only', r.status === 403);
script = {
  'openrouter.ai/api/v1/videos/models': () => res({ data: [{ id: 'google/veo-3.1' }, { id: 'x-ai/grok-imagine-video-1.5-lite' }] }),
  'openrouter.ai/api/v1/models': () => res({ data: [{ id: 'meta/muse-image-2' }] }),
  'v1beta/models': () => res({ models: [{ name: 'models/lyria-4' }] }),
};
r = await api({ action: 'check' }, boss);
const ck = Object.fromEntries((r.json.models ?? []).map((m) => [m.id, m]));
check('admin check reads the free lists', ck['veo-3-1']?.listed === true && ck['astria-music']?.listed === true && ck['muse-image-2']?.listed === true && ck['wan-3']?.listed === false && ck.ideogram?.listed === null, r.json);

// ---- three at a time
script = { 'openrouter.ai/api/v1/videos': () => res({ id: 'vid_x', status: 'pending' }, 202), 'openrouter.ai/api/v1/videos/vid_x': () => res({ status: 'in_progress' }) };
for (let i = 0; i < 3; i++) await api({ action: 'create', model: 'veo-fast', prompt: `clip ${i}` }, other);
r = await api({ action: 'create', model: 'veo-fast', prompt: 'clip 4' }, other);
check('a fourth waits', r.status === 429 && /3 creations/.test(r.json.error), r);

console.error = origError;
await pool.end();
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
