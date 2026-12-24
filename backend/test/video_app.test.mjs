// BlockTown Stories accounts, limits, payments and admin, end to end. The real video-app function runs against the real
// migration on a local Postgres. Only the outside world is stood in for: Supabase's client (each call goes to that Postgres
// with the role Supabase would use) and Paystack's API (answering as its test mode does).
//
// Run: PG_MODULE=/path/to/node_modules/pg PGPORT=5432 node backend/test/video_app.test.mjs
// Needs Postgres on 127.0.0.1 (user postgres) and esbuild from apps/blocktown-stories. With HOOK=/path/to/primegram's
// supabase/functions/paystack-webhook/index.ts (patched) every webhook goes through Primegram's own function first, as it does live.
// SERVE=8790 keeps it running for the browser test (apps/blocktown-stories/tests/account.mjs).
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import { createRequire } from 'node:module';
const HERE = path.dirname(new URL(import.meta.url).pathname), require = createRequire(import.meta.url);
const pg = require(process.env.PG_MODULE || 'pg');
const { build } = createRequire(`${HERE}/../../apps/blocktown-stories/package.json`)('esbuild');
const PG = { host: '127.0.0.1', port: Number(process.env.PGPORT || 5432), user: 'postgres', password: process.env.PGPASSWORD || 'local-preview-only' };
const DB = process.env.SERVE ? 'video_app_browser' : 'video_app_test';
let passed = 0, failed = 0;
const check = (label, ok, extra = '') => { if (ok) { passed++; console.log('ok  ', label); } else { failed++; console.log('FAIL', label, typeof extra === 'string' ? extra : JSON.stringify(extra)); } };

{
  const c = new pg.Client({ ...PG, database: 'postgres' }); await c.connect();
  for (const r of ['anon', 'authenticated', 'service_role']) if (!(await c.query('select 1 from pg_roles where rolname = $1', [r])).rowCount) await c.query(`create role ${r} nologin`);
  await c.query('alter role service_role bypassrls');
  await c.query(`drop database if exists ${DB} with (force)`); await c.query(`create database ${DB} encoding 'UTF8' template template0 locale 'C.UTF-8'`);
  await c.end();
}
const pool = new pg.Pool({ ...PG, database: DB, max: 12 });
const sql = async (q, a = []) => (await pool.query(q, a)).rows, one = async (q, a = []) => (await sql(q, a))[0];
for (const f of ['base.sql', 'live_stub.sql']) await pool.query(fs.readFileSync(path.join(HERE, f), 'utf8'));
// The parts of Primegram the app stands on, as they are live.
await pool.query(`
  alter table auth.users add column email_confirmed_at timestamptz default now();
  create table public.connect_sessions (token_hash bytea primary key, user_id uuid not null, app text not null, created_at timestamptz not null default now(), last_used_at timestamptz not null default now(), expires_at timestamptz not null);
  create or replace function public.ai_user(p_token text) returns uuid language plpgsql security definer set search_path = public as $$
  declare _uid uuid; begin
    if p_token is null or length(p_token) > 100 then return null; end if;
    update public.connect_sessions set last_used_at = now() where token_hash = sha256(convert_to(p_token, 'UTF8')) and app = 'aurora-ai' and expires_at > now() returning user_id into _uid;
    if _uid is null or public.connect_banned(_uid) then return null; end if;
    return _uid; end $$;
  create table public.premium_plans (tier text primary key, price_kes numeric, paystack_plan_code text);
  insert into public.premium_plans values ('pro', 500, 'PLN_primegram_pro');
  create table public.billing_customers (user_id uuid primary key, customer_code text, email text, updated_at timestamptz);
  create table public.wallet_transactions (id serial, user_id uuid, type text, amount numeric, counterparty text, note text unique);
  create table public.premium_grants (uid uuid, tier text, days int);
  create function public._grant_premium(_uid uuid, _tier text, _days int) returns void language sql as $$ insert into public.premium_grants values (_uid, _tier, _days) $$;
  grant usage on schema public, auth, extensions to service_role;`);
const shape = async () => JSON.stringify(await sql(`select c.relname, a.attname, a.atttypid::int from pg_class c join pg_namespace n on n.oid = c.relnamespace join pg_attribute a on a.attrelid = c.oid where n.nspname in ('public', 'auth') and c.relkind = 'r' and a.attnum > 0 and c.relname not like 'video\\_%' order by 1, 2`))
  + JSON.stringify(await sql(`select proname, md5(pg_get_functiondef(p.oid)) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'auth') and proname not like 'video\\_%' and proname not like '\\_video\\_%' order by 1, 2`))
  + JSON.stringify(await sql(`select tgname from pg_trigger where not tgisinternal order by 1`));
const before = await shape(), migration = fs.readFileSync(path.join(HERE, '../migrations/20261224180000_video_app.sql'), 'utf8');
await pool.query(migration); await pool.query(migration);
check('the migration runs, runs again, and leaves every Primegram table, function and trigger as it was', (await shape()) === before);
await pool.query('grant all on all tables in schema public to service_role; grant all on all sequences in schema public to service_role');

async function person(name, { admin = false, email = `${name}@example.com`, old = false } = {}) {
  const id = crypto.randomUUID(), token = `key-for-testing-${name}-${id.slice(0, 13)}`;
  await sql('insert into auth.users (id, email, created_at) values ($1, $2, $3)', [id, email, old ? '2026-01-01' : new Date()]);
  await sql('insert into profiles (user_id, display_name, username) values ($1, $2, $2)', [id, name]);
  await sql(`insert into connect_sessions (token_hash, user_id, app, expires_at) values (sha256(convert_to($1, 'UTF8')), $2, 'aurora-ai', now() + interval '30 days')`, [token, id]);
  if (admin) await sql(`insert into user_roles values ($1, 'admin')`, [id]);
  return { id, token, email };
}

// ---------------------------------------------------------------- Supabase's client
async function asRole(role, q, a = [], uid = null) {
  const c = await pool.connect();
  try { await c.query('begin'); if (uid) await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid })]); await c.query(`set local role ${role}`); const r = await c.query(q, a); await c.query('commit'); return r; }
  catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
}
globalThis.__mockClient = (_url, key) => {
  const role = key === 'service' ? 'service_role' : 'anon';
  const from = (table) => {
    const where = [], args = []; let verb = 'select', cols = '*', data = null, conflict = '', order = '', lim = '', head = false;
    const put = (v) => { args.push(v !== null && typeof v === 'object' ? JSON.stringify(v) : v); return `$${args.length}`; };
    const run = async (single) => {
      try {
        const w = where.length ? ` where ${where.map(([k, o, v]) => `${k} ${o} ${put(v)}`).join(' and ')}` : '';
        let q;
        if (verb === 'select') q = head ? `select count(*)::int as n from public.${table}${w}` : `select ${cols} from public.${table}${w}${order}${lim}`;
        else if (verb === 'update') { const set = Object.entries(data).map(([k, v]) => `${k} = ${put(v)}`); q = `update public.${table} set ${set.join(', ')}${w}`; }
        else { const k = Object.keys(data); q = `insert into public.${table} (${k.join(', ')}) values (${k.map((x) => put(data[x])).join(', ')})${conflict ? ` on conflict (${conflict}) do update set ${k.map((x) => `${x} = excluded.${x}`).join(', ')}` : ''}`; }
        const r = await asRole(role, q, args);
        return head ? { count: r.rows[0].n, data: null, error: null } : { data: single ? r.rows[0] ?? null : r.rows, error: null };
      } catch (e) { return { data: null, error: { message: e.message, code: e.code } }; }
    };
    const q = {
      select: (c, o) => { cols = c; head = !!o?.head; return q; }, update: (d) => { verb = 'update'; data = d; return q; }, insert: (d) => { verb = 'insert'; data = d; return q; },
      upsert: (d, o) => { verb = 'insert'; data = d; conflict = o.onConflict; return q; },
      eq: (k, v) => { where.push([k, '=', v]); return q; }, neq: (k, v) => { where.push([k, '<>', v]); return q; },
      order: (k, o) => { order = ` order by ${k}${o?.ascending === false ? ' desc' : ''}`; return q; }, limit: (n) => { lim = ` limit ${Number(n)}`; return q; },
      maybeSingle: () => run(true), then: (a, b) => run(false).then(a, b),
    };
    return q;
  };
  return { from, rpc: async (name, a = {}) => {
    const k = Object.keys(a);
    try { return { data: (await asRole(role, `select public.${name}(${k.map((x, i) => `${x} => $${i + 1}`).join(', ')}) as r`, k.map((x) => (a[x] !== null && typeof a[x] === 'object' && !Array.isArray(a[x]) ? JSON.stringify(a[x]) : a[x] ?? null)))).rows[0]?.r ?? null, error: null }; }
    catch (e) { return { data: null, error: { message: e.message } }; }
  } };
};

// ---------------------------------------------------------------- the functions, built as Supabase would run them
const ENV = { SUPABASE_URL: 'https://local.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'service', SUPABASE_ANON_KEY: 'anon', PAYSTACK_SECRET_KEY: 'sk_test_local', ADMIN_EMAILS: ' Boss@Example.com, second@example.com', VIDEO_FREE_STORIES_PER_DAY: process.env.SERVE ? '500' : '12' };
async function load(entry) {
  const out = `${HERE}/${path.basename(path.dirname(entry))}.video.bundle.mjs`;
  await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error', plugins: [{ name: 'stub', setup(b) { b.onResolve({ filter: /^https:\/\/esm\.sh\// }, () => ({ path: `${HERE}/stub-supabase.mjs` })); } }] });
  let handler; globalThis.Deno = { env: { get: (k) => ENV[k] }, serve: (h) => { handler = h; } };
  await import(`${out}?${Math.random()}`); fs.unlinkSync(out);
  return handler;
}
const app = await load(`${HERE}/../functions/video-app/index.ts`);
const primegram = process.env.HOOK ? await load(process.env.HOOK) : null;
const ask = async (action, body = {}) => { const r = await app(new Request('https://local/fn', { method: 'POST', body: JSON.stringify({ action, ...body }) })); return { http: r.status, ...(await r.json()) }; };
const hash = (s) => Buffer.from(s.padEnd(32, '.').slice(0, 32)).toString('hex');
const start = (who, script, more = {}) => ask('start', { token: who.token, hash: hash(script), title: script, device: who.device, net: who.net, ...more });
const admin = (who, what, args) => ask('admin', { token: who.token, what, args });
const me = async (who) => (await ask('me', { token: who.token })).account;

// ---------------------------------------------------------------- Paystack's test mode
const paid = new Map(), disabled = [], plans = new Map(), customers = new Map(); let down = false;
const secret = async (raw, key = ENV.PAYSTACK_SECRET_KEY) => { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']); return Buffer.from(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(raw))).toString('hex'); };
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  // Primegram's webhook passes our messages on.
  if (url.startsWith('https://local.supabase.co/functions/v1/')) return url.endsWith('/video-app') ? app(new Request(url, init)) : new Response('{}', { status: 599 });
  if (!url.startsWith('https://api.paystack.co/') || init.headers?.Authorization !== `Bearer ${ENV.PAYSTACK_SECRET_KEY}`) throw new Error(`unexpected ${url}`);
  if (down) return Response.json({ status: false, message: 'down' }, { status: 503 });
  const where = url.slice('https://api.paystack.co'.length), b = init.body ? JSON.parse(init.body) : null, ok = (data) => Response.json({ status: true, data });
  if (where === '/plan') { const plan_code = `PLN_${plans.size + 1}`; plans.set(plan_code, b); return ok({ plan_code }); }
  if (where === '/customer') { if (!customers.has(b.email)) customers.set(b.email, `CUS_${customers.size + 1}`); return ok({ customer_code: customers.get(b.email) }); }
  if (where === '/transaction/initialize') {
    if (!customers.has(b.email)) customers.set(b.email, `CUS_${customers.size + 1}`);
    paid.set(b.reference, { ...b, status: 'abandoned', customer: { customer_code: customers.get(b.email) }, channel: b.channels[0] });
    return ok({ authorization_url: `https://checkout.paystack.com/${b.reference}`, reference: b.reference });
  }
  if (where === '/subscription/disable') { disabled.push(b.code); return ok({}); }
  const t = paid.get(decodeURIComponent(where.split('/').pop()));
  return t ? ok({ ...t, authorization: { last4: '4081' }, gateway_response: t.status === 'success' ? 'Approved' : 'Declined' }) : Response.json({ status: false, message: 'Transaction reference not found' }, { status: 400 });
};
/** What Paystack sends, by the way it takes live: to Primegram's webhook, which passes ours on. */
async function hook(event, data, { key } = {}) {
  const raw = JSON.stringify({ event, data });
  return (primegram ?? app)(new Request('https://local/hook', { method: 'POST', headers: { 'x-paystack-signature': await secret(raw, key) }, body: raw }));
}
async function pay(reference, status = 'success', change = {}) { const t = paid.get(reference); Object.assign(t, { status }, change); return hook(status === 'success' ? 'charge.success' : 'charge.failed', { reference, status, amount: t.amount, currency: 'KES', metadata: t.metadata, plan: t.plan ? { plan_code: t.plan } : {}, customer: t.customer }); }
const days = (iso) => (new Date(iso) - Date.now()) / 86400000;

if (process.env.SERVE) {
  // For the browser test: the function on http, plus a way to set the scene.
  const people = { free: await person('Amina'), boss: await person('Boss', { admin: true }), sam: await person('Sam', { old: true }) };
  await me(people.sam);
  await sql(`update video_plan_limits set queue_after = null`); // stories come one after another in the test
  http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString(), send = (code, body, h = {}) => { res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', ...h }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
    if (req.url === '/test/people') return send(200, people);
    if (req.url === '/test/sql') return sql(JSON.parse(raw).q).then((r) => send(200, r), (e) => send(500, { error: e.message }));
    if (req.url === '/test/pay') { const { reference, status } = JSON.parse(raw); return send((await pay(reference, status)).status, {}); }
    const r = await app(new Request('https://local/fn', { method: req.method, headers: req.headers, body: raw || undefined }));
    send(r.status, await r.text());
  }).listen(Number(process.env.SERVE), '127.0.0.1', () => console.log('serving'));
} else {
  // ================================================================ 1. the free limit
  const amina = Object.assign(await person('amina'), { device: 'a'.repeat(64), net: 'n'.repeat(64) });
  let a = await me(amina);
  check('first visit makes a profile: free, 0 of 2, 720p, watermark, no series', a.plan === 'free' && a.limit === 2 && a.used === 0 && a.width === 720 && a.watermark && !a.series, a);
  check('source: new people come from the video app, old ones from primegram', (await one('select source from video_profiles where user_id = $1', [amina.id])).source === 'video_app' && (await me(await person('old', { old: true })), (await one(`select source from video_profiles v join auth.users u on u.id = v.user_id where email = 'old@example.com'`)).source === 'primegram'));
  const g1 = await start(amina, 'one'); const g1b = await start(amina, 'one');
  check('the same script again is the same video and costs nothing', g1.id === g1b.id && g1b.again && g1b.account.used === 1 && !g1b.receipt, g1b);
  const g2 = await start(amina, 'two');
  check('video 2 of 2', g2.http === 200 && g2.account.left === 0, g2);
  const g3 = await start(amina, 'three');
  check('TEST 1: video 3 is blocked with "limit" (402), not an error', g3.http === 402 && g3.code === 'limit' && !g3.id && g3.account.used === 2, g3);
  check('no more scripts either once the videos are used', (await ask('story', { token: amina.token })).code === 'limit');
  check('the same account in another browser or incognito is blocked too', (await start({ token: amina.token, device: 'b'.repeat(64) }, 'four')).code === 'limit');

  const race = await person('race');
  const many = await Promise.all(Array.from({ length: 7 }, (_, i) => start(race, `race ${i}`)));
  check('seven clicks at the same moment still make two videos', many.filter((x) => x.id).length === 2 && (await me(race)).used === 2, many.map((x) => x.code ?? 'ok'));

  // Refunds
  const rita = await person('rita'), r1 = await start(rita, 'r1');
  check('our fault: the server gives the video back, once', (await ask('refund', { receipt: r1.receipt, error: 'no voice' })).refunded === true && (await me(rita)).used === 0 && (await ask('refund', { receipt: r1.receipt })).refunded === false && (await me(rita)).used === 0);
  check('a made-up receipt gives nothing', (await ask('refund', { receipt: 'f'.repeat(64) })).refunded === false && (await ask('refund', {})).refunded === false);
  const cheat = await start(rita, 'r2'); await start(rita, 'r2');
  check('the receipt trick (start it yourself, let the website voice it, hand in the receipt) fails', (await ask('refund', { receipt: cheat.receipt })).refunded === false && (await me(rita)).used === 1);
  const done = await ask('report', { token: rita.token, id: cheat.id, ok: true });
  check('a finished video cannot be reported as failed afterwards', done.http === 200 && (await ask('report', { token: rita.token, id: cheat.id, ok: false, error: 'x' })).refunded === false && (await me(rita)).used === 1);
  await admin(Object.assign(await person('helper', { admin: true })), 'reset', { user: rita.id });
  let backs = 0; for (let i = 0; i < 4; i++) { const g = await start(rita, `fail ${i}`); if (g.id && (await ask('report', { token: rita.token, id: g.id, ok: false, error: 'The encoder was closed.' })).refunded) backs++; }
  check('failed exports are given back, at most twice a day', backs === 2 && (await me(rita)).used === 2, `${backs}`);
  check('nobody can report somebody else\'s video', (await ask('report', { token: amina.token, id: cheat.id, ok: false })).code === 'bad');

  // Many accounts on one phone
  const got = []; for (let i = 0; i < 4; i++) { const p = Object.assign(await person(`multi${i}`), { device: 'd'.repeat(64), net: 'm'.repeat(64) }); for (const s of ['x', 'y']) got.push((await start(p, s)).code ?? 'ok'); }
  check('four free accounts on one phone share four videos', got.filter((x) => x === 'ok').length === 4, got);

  // Midnight in Nairobi
  await sql(`update video_profiles set daily_reset_date = daily_reset_date - 1 where user_id = $1`, [amina.id]);
  a = await me(amina);
  check('a new day in Nairobi: 0 of 2 again, next reset at 21:00 UTC', a.used === 0 && new Date(a.resets_at).toISOString().endsWith('T21:00:00.000Z') && days(a.resets_at) <= 1, a);

  // Stories
  check('Part 2 needs a plan', (await ask('story', { token: amina.token, later: true })).code === 'plan');
  const q = []; for (let i = 0; i < 4; i++) q.push(await ask('story', { token: amina.token }));
  check('the queue: free people wait when it is busy', q.slice(0, 3).every((x) => x.http === 200) && q[3].code === 'queue' && q[3].http === 429 && q[3].wait >= 3 && q[3].wait <= 60, q[3]);
  check('without signing in, nothing works (401)', (await Promise.all(['me', 'story', 'start', 'report', 'history', 'checkout', 'cancel', 'admin'].map((x) => ask(x, { token: 'nobody', hash: hash('z') })))).every((x) => x.http === 401));

  // ================================================================ 2. the admin
  const boss = await person('boss', { admin: true, old: true });
  const eight = []; for (let i = 0; i < 12; i++) eight.push(await start(boss, `boss ${i}`));
  check('TEST 2: the admin makes 12 videos: no limit, 1080p, no watermark', eight.every((x) => x.id && x.width === 1080 && !x.watermark) && eight.at(-1).account.limit === null && eight.at(-1).account.plan === 'admin', eight.at(-1));
  check('the admin never waits in the queue, and has series', (await ask('story', { token: boss.token, later: true })).http === 200);
  check('the admin is never charged', (await ask('checkout', { token: boss.token, plan: 'creator_month', method: 'mpesa' })).code === 'admin');
  check('ADMIN_EMAILS works too, with any capitals', (await me(await person('second'))).admin === true && (await me(await person('boss2', { email: 'BOSS@example.com' }))).admin === true);
  const fake = await person('fake', { email: 'fake@x.com' }); await sql('update auth.users set email = $2, email_confirmed_at = null where id = $1', [fake.id, 'second@example.com']);
  check('an address nobody confirmed does not make an admin', (await me(fake)).admin === false);

  // ================================================================ 3. payments
  const wanjiru = await person('wanjiru', { old: true });
  let c = await ask('checkout', { token: wanjiru.token, plan: 'creator_month', method: 'mpesa', site: 'https://evil.example' });
  const t = paid.get(c.reference);
  check('checkout: Paystack\'s page, KES 799, M-Pesa, back to our own site only', c.url.startsWith('https://checkout.paystack.com/') && t.amount === 79900 && t.currency === 'KES' && t.channels[0] === 'mobile_money' && t.callback_url === 'https://auroraprime.co.ke/blocktown/payment' && !t.plan, t);
  check('coming back without paying gives nothing', (await ask('verify', { reference: c.reference })).status === 'pending' && (await me(wanjiru)).plan === 'free');
  const forged = JSON.stringify({ event: 'charge.success', data: { reference: c.reference, status: 'success', amount: 79900, currency: 'KES' } });
  const direct = (sig, raw = forged) => app(new Request('https://local/hook', { method: 'POST', headers: { 'x-paystack-signature': sig }, body: raw }));
  check('a webhook with a wrong signature is refused (401)', (await direct('0'.repeat(128))).status === 401 && (await direct('')).status === 401 && (await direct(await secret(forged, 'sk_wrong'))).status === 401);
  check('even a signed message is not believed: Paystack is asked', (await direct(await secret(forged))).status === 200 && (await me(wanjiru)).plan === 'free');
  await pay(c.reference);
  a = await me(wanjiru);
  check('TEST 3: a paid M-Pesa payment turns on Creator through the webhook: 30 a day, 1080p, no watermark, series', a.plan === 'creator' && a.limit === 30 && a.width === 1080 && !a.watermark && a.series && days(a.expires_at) > 27 && days(a.expires_at) < 32, a);
  const until = a.expires_at; await pay(c.reference); await pay(c.reference); await ask('verify', { reference: c.reference });
  check('the same webhook three times and a check on top count once', (await me(wanjiru)).expires_at === until && (await one('select count(*)::int as n from video_payments where user_id = $1', [wanjiru.id])).n === 1);
  await start(wanjiru, 's1'); await start(wanjiru, 's2'); check('and a third video works', (await start(wanjiru, 's3')).id);
  c = await ask('checkout', { token: wanjiru.token, plan: 'creator_week', method: 'mpesa' }); await Promise.all([pay(c.reference), pay(c.reference), ask('verify', { reference: c.reference })]);
  check('one more week is added to the end, once, even when three messages arrive together', Math.abs(days((await me(wanjiru)).expires_at) - days(until) - 7) < 0.01);
  c = await ask('checkout', { token: wanjiru.token, plan: 'studio_month', method: 'mpesa' }); await pay(c.reference); a = await me(wanjiru);
  check('moving up to Studio keeps the value of the days left', a.plan === 'studio' && a.limit === 100 && days(a.expires_at) > 46 && days(a.expires_at) < 53, `${days(a.expires_at)}`);

  const less = await person('less'); c = await ask('checkout', { token: less.token, plan: 'studio_month', method: 'mpesa' }); await pay(c.reference, 'success', { amount: 1000 });
  check('paying less than the price gives nothing', (await me(less)).plan === 'free' && (await one('select status from video_payments where paystack_reference = $1', [c.reference])).status === 'failed');
  c = await ask('checkout', { token: less.token, plan: 'creator_week', method: 'mpesa' }); await pay(c.reference, 'success', { currency: 'NGN' });
  check('paying in another currency gives nothing', (await me(less)).plan === 'free');
  c = await ask('checkout', { token: less.token, plan: 'creator_week', method: 'mpesa' }); await pay(c.reference, 'failed');
  check('a failed payment is marked as failed', (await me(less)).plan === 'free' && (await one('select status from video_payments where paystack_reference = $1', [c.reference])).status === 'failed');
  c = await ask('checkout', { token: less.token, plan: 'creator_week', method: 'mpesa' });
  check('cancelled at the checkout', (await ask('verify', { reference: c.reference, cancelled: true })).status === 'cancelled' && (await one('select status from video_payments where paystack_reference = $1', [c.reference])).status === 'cancelled');
  await pay(c.reference); check('money that arrives after all still counts', (await me(less)).plan === 'creator');
  c = await ask('checkout', { token: rita.token, plan: 'creator_week', method: 'mpesa' }); Object.assign(paid.get(c.reference), { status: 'success' }); down = true;
  const retry = await hook('charge.success', { reference: c.reference, metadata: {} }); down = false;
  check('Paystack cannot be asked: the webhook answers with an error, so it is sent again', retry.status >= 500 && (await me(rita)).plan === 'free' && (await pay(c.reference)).status === 200 && (await me(rita)).plan === 'creator', `${retry.status}`);
  down = true; c = await ask('checkout', { token: rita.token, plan: 'studio_month', method: 'mpesa' }); down = false;
  check('Paystack is down at the checkout: a clear message, nothing charged', c.http === 502 && /Nothing was charged/.test(c.error), c);
  check('fake plans and a frontend that says "paid" change nothing', (await ask('checkout', { token: race.token, plan: 'studio_free', method: 'mpesa' })).code === 'bad' && (await ask('verify', { reference: `vid_${'0'.repeat(32)}`, status: 'success', plan: 'studio' })).status !== 'paid' && (await me(race)).plan === 'free');

  // A card renews
  const kip = await person('kip'); c = await ask('checkout', { token: kip.token, plan: 'creator_month', method: 'card' });
  const first = paid.get(c.reference), code = first.plan;
  check('by card: a monthly Paystack plan of KES 799, made the first time', first.channels[0] === 'card' && plans.get(code)?.interval === 'monthly' && plans.get(code).amount === 79900);
  await hook('subscription.create', { subscription_code: 'SUB_kip', email_token: 'tok', plan: { plan_code: code }, customer: first.customer, next_payment_date: new Date(Date.now() + 30 * 864e5).toISOString(), authorization: { last4: '4081' } });
  await pay(c.reference); a = await me(kip);
  check('the subscription is known, whichever message comes first', a.plan === 'creator' && a.subscription.status === 'active' && a.subscription.card === '4081', a);
  check('no second subscription to the same plan', (await ask('checkout', { token: kip.token, plan: 'creator_month', method: 'card' })).code === 'bad');
  const e1 = a.expires_at; paid.set('renewal_1', { ...first, reference: 'renewal_1', status: 'success' });
  const renew = () => hook('charge.success', { reference: 'renewal_1', plan: { plan_code: code }, customer: first.customer, amount: 79900, currency: 'KES', metadata: 0 });
  await renew(); await renew(); a = await me(kip);
  check('Paystack charges the card again: one more month, once', days(a.expires_at) - days(e1) > 27 && days(a.expires_at) - days(e1) < 32, a.expires_at);
  c = await ask('checkout', { token: kip.token, plan: 'studio_month', method: 'card' }); const up = paid.get(c.reference);
  await pay(c.reference); await hook('subscription.create', { subscription_code: 'SUB_kip2', email_token: 'tok2', plan: { plan_code: up.plan }, customer: up.customer });
  check('a new plan by card stops the old subscription', disabled.includes('SUB_kip') && (await me(kip)).plan === 'studio');
  await hook('subscription.disable', { subscription_code: 'SUB_kip', plan: { plan_code: code }, customer: first.customer });
  check('the end of the old one does not touch the new one', (await me(kip)).subscription.status === 'active');
  await hook('invoice.payment_failed', { subscription: { subscription_code: 'SUB_kip2' }, customer: up.customer });
  check('a renewal that fails shows, and the paid time stays', (await me(kip)).subscription.status === 'past_due' && (await me(kip)).plan === 'studio');
  a = await ask('cancel', { token: kip.token });
  check('cancel: the card stops, the paid time stays', disabled.includes('SUB_kip2') && a.account.subscription.status === 'cancelled' && a.account.plan === 'studio');

  // ================================================================ 4. the end of a plan
  await start(wanjiru, 'last one'); await sql(`update video_profiles set plan_expires_at = now() - interval '1 second' where user_id = $1`, [wanjiru.id]);
  a = await me(wanjiru);
  check('TEST 4: an ended plan is free again by itself: 2 a day, 720p, watermark; old videos stay in the list', a.plan === 'free' && a.limit === 2 && a.watermark && a.width === 720 && (await ask('history', { token: wanjiru.token })).videos.length >= 4, a);
  check('and the next video is blocked, because 4 were made today', (await start(wanjiru, 'after')).code === 'limit');

  // ================================================================ 5. Primegram
  check('TEST 5: sign-in keys still work and no Primegram data was touched', (await one('select ai_user($1) as id', [amina.token])).id === amina.id && (await shape()) === before && (await one('select count(*)::int as n from transactions')).n === 0);
  if (primegram) {
    const buyer = await person('buyer'), ref = `pg_${'1'.repeat(32)}`;
    await sql('grant all on all tables in schema public to service_role; grant all on all sequences in schema public to service_role');
    const r = await hook('charge.success', { reference: ref, amount: 50000, currency: 'KES', fees: 750, metadata: { payment_type: 'topup', buyer_id: buyer.id, amount_kes: 500 }, customer: { customer_code: 'CUS_pg' }, channel: 'mobile_money' });
    check('Primegram: a wallet top-up still goes through its own webhook', r.status === 200 && Number((await one('select amount from wallet_transactions where user_id = $1', [buyer.id]))?.amount) === 500);
    const p = await hook('charge.success', { reference: 'their_renewal', amount: 50000, currency: 'KES', plan: { plan_code: 'PLN_primegram_pro' }, customer: { customer_code: 'CUS_pg' }, metadata: { buyer_id: buyer.id } });
    check('Primegram: a Premium renewal still turns on Premium, not a video plan', p.status === 200 && (await one('select tier from premium_grants where uid = $1', [buyer.id]))?.tier === 'pro' && !(await one('select 1 from video_payments where paystack_reference = $1', ['their_renewal'])));
    check('Primegram: a wrong signature is still refused', (await hook('charge.success', { reference: ref }, { key: 'wrong' })).status === 401);
  } else console.log('skip  Primegram\'s own webhook (set HOOK)');

  // ================================================================ 6. nobody helps themselves
  check('TEST 6: the admin panel answers 403 to everybody else', (await Promise.all(['stats', 'users', 'grant', 'ban', 'reset', 'failed'].map((x) => admin(amina, x, { user: amina.id, plan: 'studio' })))).every((x) => x.http === 403) && (await me(amina)).plan === 'free');
  const tries = async (role, uid, qs) => (await Promise.all(qs.map((x) => asRole(role, x, [], uid).then(() => x, () => null)))).filter(Boolean);
  const writes = [`update video_profiles set plan = 'studio' where user_id = '${amina.id}'`, `insert into video_payments (user_id, paystack_reference, amount, plan, status) values ('${amina.id}', 'x', 1, 'creator_week', 'paid')`, `delete from video_generations`, `select * from video_subscriptions`, `select receipt_hash from video_generations`, `select * from video_admin_log`,
    `select video_paid('x', 1, 'x', 'x', 'x')`, `select video_admin('${boss.token}', null, 'stats', '{}')`, `select video_me('${amina.token}', array['amina@example.com'])`, `select _video_apply('${amina.id}', 'studio_month', false)`, `select video_owns('x', 'y', 'z')`];
  const through = [...await tries('anon', null, writes), ...await tries('authenticated', amina.id, writes)];
  check('straight at the database: no writing, no secrets, no server functions', through.length === 0, through);
  const mine = (await asRole('authenticated', 'select user_id from video_profiles', [], amina.id)).rows, all = (await asRole('authenticated', 'select user_id from video_profiles', [], boss.id)).rows;
  check('row level security: people see their own row, the admin sees all, visitors nothing', mine.length === 1 && mine[0].user_id === amina.id && all.length > 10 && !(await tries('anon', null, ['select user_id from video_profiles'])).length);

  // The panel
  const s = await admin(boss, 'stats');
  check('admin: numbers', s.users > 10 && s.videos_today > 15 && s.revenue >= 799 + 299 + 1499 && s.studio >= 1 && s.payments.length > 5, s);
  const u = (await admin(boss, 'users', { q: 'AMINA' })).users;
  check('admin: finds a person', u.length === 1 && u[0].id === amina.id && u[0].email === 'amina@example.com');
  await admin(boss, 'grant', { user: amina.id, plan: 'studio', days: 10 }); a = await me(amina);
  check('admin: gives a plan', a.plan === 'studio' && Math.abs(days(a.expires_at) - 10) < 0.01);
  await admin(boss, 'revoke', { user: amina.id }); check('admin: takes it away', (await me(amina)).plan === 'free');
  await start(amina, 'k1'); await start(amina, 'k2'); await admin(boss, 'reset', { user: amina.id }); check('admin: starts somebody\'s day again', (await me(amina)).used === 0);
  await admin(boss, 'ban', { user: amina.id, reason: 'spam' });
  check('admin: a banned person makes nothing and buys nothing (403), and Primegram still knows them', (await start(amina, 'k3')).http === 403 && (await ask('story', { token: amina.token })).code === 'banned' && (await ask('checkout', { token: amina.token, plan: 'creator_week' })).code === 'banned' && (await one('select connect_banned($1) as b', [amina.id])).b === false);
  await admin(boss, 'unban', { user: amina.id }); check('admin: and may come back', (await start(amina, 'k3')).id);
  check('admin: an admin cannot be banned', (await admin(boss, 'ban', { user: boss.id })).code === 'bad');
  check('admin: failed exports with the reason', (await admin(boss, 'failed')).failed.some((x) => x.error === 'The encoder was closed.' && x.refunded));
  check('admin: every change is written down', (await one('select count(*)::int as n from video_admin_log')).n >= 6);

  console.log(`\n${passed} passed, ${failed} failed`);
  await pool.end(); process.exit(failed ? 1 : 0);
}
