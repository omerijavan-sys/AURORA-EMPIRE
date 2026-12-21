// Aurora AI 4.0 credits, step 6: the four checks asked for, end to end.
//   1. A Free user is blocked from Opus.
//   2. A Lite user is charged 5 credits for Sonnet.
//   3. A user with 0 credits is blocked.
//   4. A successful Paystack test payment upgrades the plan.
// The real edge functions (aurora-ai-chat, aurora-ai-billing, aurora-ai-paystack-webhook) run against the real
// credit migrations on a local Postgres 16. Only the outside world is stood in for: Supabase's client (which sends
// each call to that Postgres as Supabase would), Paystack's API (answering as its test mode does) and the AI
// providers (no real model is called and nothing is paid).
//
// Run: ESBUILD=/path/to/esbuild/lib/main.js PG_MODULE=/path/to/node_modules/pg node backend/test/credits_acceptance.test.mjs
// Needs Postgres on 127.0.0.1 (user postgres, password from PGPASSWORD or local-preview-only).
import path from 'node:path'; import fs from 'node:fs'; import { createRequire } from 'node:module';
const HERE = path.dirname(new URL(import.meta.url).pathname);
const MIG = path.join(HERE, '..', 'migrations');
const require = createRequire(import.meta.url);
const pg = require(process.env.PG_MODULE || '/tmp/esb/node_modules/pg');
const { build } = await import(process.env.ESBUILD || '/tmp/esb/node_modules/esbuild/lib/main.js');
const PG = { host: '127.0.0.1', user: 'postgres', password: process.env.PGPASSWORD || 'local-preview-only' };
const DB = 'ai_credits_acceptance';
let passed = 0, failed = 0;
const check = (label, ok, extra = '') => { if (ok) { passed++; console.log('ok  ', label); } else { failed++; console.log('FAIL', label, typeof extra === 'string' ? extra : JSON.stringify(extra)); } };

// ---------------------------------------------------------------- a fresh database with every credits migration
{
  const c = new pg.Client({ ...PG, database: 'postgres' }); await c.connect();
  for (const r of ['anon', 'authenticated', 'service_role']) if (!(await c.query('select 1 from pg_roles where rolname = $1', [r])).rowCount) await c.query(`create role ${r} nologin`);
  await c.query('alter role service_role bypassrls');
  await c.query(`drop database if exists ${DB} with (force)`);
  await c.query(`create database ${DB} encoding 'UTF8' template template0 locale 'C.UTF-8'`);
  await c.end();
}
const pool = new pg.Pool({ ...PG, database: DB, max: 6 });
const sql = async (q, a = []) => (await pool.query(q, a)).rows;
const one = async (q, a = []) => (await sql(q, a))[0];
for (const f of [path.join(HERE, 'base.sql'), path.join(HERE, 'live_stub.sql')]) await pool.query(fs.readFileSync(f, 'utf8'));
await pool.query('grant usage on schema public, auth, extensions to service_role');
for (const f of ['20261222090000_aurora_ai_credits.sql', '20261222100000_aurora_ai_credits_app.sql', '20261222110000_aurora_ai_credits_admin.sql', '20261222120000_aurora_ai_models_sync.sql']) await pool.query(fs.readFileSync(path.join(MIG, f), 'utf8'));
// Supabase gives service_role every table; the functions read ai_payments with it
await pool.query('grant all on all tables in schema public to service_role; grant all on all sequences in schema public to service_role');
// the provider keys for these models are set on the server in this test, so an admin has switched them on
await pool.query("update ai_models set enabled = true where id in ('sonnet','opus')");

const people = {};
async function person(name, { anonymous = false } = {}) {
  const id = crypto.randomUUID();
  await sql('insert into auth.users (id, is_anonymous, email) values ($1, $2, $3)', [id, anonymous, `${name}@example.com`]);
  await sql('insert into profiles (user_id, display_name, username) values ($1, $2, $3)', [id, name, name]);
  return people[name] = { id, token: `test.${id}.sig` };
}
const account = (id) => one('select plan, subscription_status, credits_balance, topup_credits, daily_credits_used from ai_accounts where user_id = $1', [id]);

// ---------------------------------------------------------------- Supabase's client, sending each call to that Postgres
async function asRole(role, q, a) {
  const c = await pool.connect();
  try { await c.query(`set role ${role}`); return await c.query(q, a); } finally { await c.query('reset role'); c.release(); }
}
function client(url, key) {
  const role = key === 'service' ? 'service_role' : 'anon';
  const from = (table) => {
    const where = [], args = []; let cols = '*', order = '', lim = '';
    const run = async (single) => {
      try {
        const r = await asRole(role, `select ${cols} from public.${table}${where.length ? ' where ' + where.join(' and ') : ''}${order}${lim}`, args);
        return { data: single ? (r.rows[0] ?? null) : r.rows, error: null };
      } catch (e) { return { data: null, error: { message: e.message } }; }
    };
    const q = {
      select: (c) => { cols = c; return q; },
      eq: (k, v) => { args.push(v); where.push(`${k} = $${args.length}`); return q; },
      gt: (k, v) => { args.push(v); where.push(`${k} > $${args.length}`); return q; },
      order: (k, o) => { order = ` order by ${k}${o?.ascending === false ? ' desc' : ''}`; return q; },
      limit: (n) => { lim = ` limit ${Number(n)}`; return run(false); },
      maybeSingle: () => run(true),
      then: (ok, bad) => run(false).then(ok, bad),
    };
    return q;
  };
  return {
    auth: {
      // Supabase Auth checks the token; here a token is "test.<user id>.sig" for a user that exists
      getUser: async (t) => {
        const id = String(t).split('.')[1];
        const u = /^[0-9a-f-]{36}$/.test(id ?? '') ? await one('select id, email, is_anonymous from auth.users where id = $1', [id]) : null;
        return u ? { data: { user: u }, error: null } : { data: { user: null }, error: { message: 'invalid token' } };
      },
    },
    rpc: async (name, a = {}) => {
      const keys = Object.keys(a);
      try {
        const r = await asRole(role, `select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, keys.map((k) => a[k] === undefined ? null : a[k]));
        return { data: r.rows[0]?.r ?? null, error: null };
      } catch (e) { return { data: null, error: { message: e.message } }; }
    },
    from,
  };
}
globalThis.__mockClient = client;

// ---------------------------------------------------------------- the edge functions, built as Supabase would run them
const ENV = { SUPABASE_URL: 'https://local.supabase.co', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service', GROQ_API_KEY: 'g', GEMINI_API_KEY: 'm', ANTHROPIC_API_KEY: 'sk-ant-test', PAYSTACK_SECRET_KEY: 'sk_test_local' };
async function load(name) {
  const out = `${HERE}/${name}.acceptance.bundle.mjs`;
  await build({ entryPoints: [`${HERE}/../functions/${name}/index.ts`], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error',
    plugins: [{ name: 'stub', setup(b) { b.onResolve({ filter: /^https:\/\/esm\.sh\// }, () => ({ path: `${HERE}/stub-supabase.mjs` })); b.onResolve({ filter: /^npm:@anthropic-ai\/sdk/ }, () => ({ path: `${HERE}/stub-anthropic.mjs` })); } }] });
  let handler; globalThis.Deno = { env: { get: (k) => ENV[k] }, serve: (h) => { handler = h; } };
  await import(out + '?' + Math.random()); fs.unlinkSync(out);
  return handler;
}
const chat = await load('aurora-ai-chat');
const billing = await load('aurora-ai-billing');
const webhook = await load('aurora-ai-paystack-webhook');
const post = (h, body, headers = {}) => h(new Request('https://local/fn', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }));
const ask = (who, model, question = 'Habari', history = []) => post(chat, { model, messages: [...history, { role: 'user', content: question }] }, { Authorization: `Bearer ${who.token}` });

// ---------------------------------------------------------------- the outside world: Paystack's test mode and the AI providers
const paystack = new Map(); let providerCalls = 0;
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  if (url.startsWith('https://api.paystack.co/')) {
    if (init.headers?.Authorization !== `Bearer ${ENV.PAYSTACK_SECRET_KEY}`) return new Response(JSON.stringify({ status: false, message: 'Invalid key' }), { status: 401 });
    if (url.endsWith('/transaction/initialize')) {
      const b = JSON.parse(init.body);
      paystack.set(b.reference, { ...b, status: 'abandoned' });
      return Response.json({ status: true, data: { authorization_url: `https://checkout.paystack.com/${b.reference}`, access_code: 'x', reference: b.reference } });
    }
    const m = url.match(/\/transaction\/verify\/(.+)$/);
    if (m) {
      const t = paystack.get(decodeURIComponent(m[1]));
      if (!t) return Response.json({ status: false, message: 'Transaction reference not found' }, { status: 400 });
      return Response.json({ status: true, data: { id: 1, status: t.status, reference: t.reference, amount: t.amount, currency: t.currency, channel: 'mobile_money', fees: Math.round(t.amount * 0.015), metadata: t.metadata, gateway_response: t.status === 'success' ? 'Approved' : 'Declined' } });
    }
    return new Response('{}', { status: 404 });
  }
  if (url.includes('duckduckgo')) return new Response('');
  providerCalls++; // Groq, Gemini or anyone else: answer in the OpenAI stream format
  const e = new TextEncoder();
  return new Response(new ReadableStream({ start(c) { c.enqueue(e.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Sawa!' } }] })}\n\ndata: [DONE]\n\n`)); c.close(); } }));
};
const claude = () => (globalThis.__anthropicCalls ?? []).length;
// Paystack's test mode: the person pays with a test card or test M-Pesa number, then Paystack sends the signed webhook
async function payInTestMode(reference, outcome = 'success') {
  const t = paystack.get(reference); t.status = outcome;
  const raw = JSON.stringify({ event: outcome === 'success' ? 'charge.success' : 'charge.failed', data: { reference, amount: t.amount, currency: t.currency, status: outcome, metadata: t.metadata } });
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(ENV.PAYSTACK_SECRET_KEY), { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  const sig = Buffer.from(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(raw))).toString('hex');
  return webhook(new Request('https://local/hook', { method: 'POST', headers: { 'content-type': 'application/json', 'x-paystack-signature': sig }, body: raw }));
}
const checkout = async (who, body) => (await post(billing, { action: 'checkout', method: 'mpesa', ...body }, { Authorization: `Bearer ${who.token}` })).json();

// ================================================================= 1. A Free user is blocked from Opus
console.log('\n1. Free user blocked from Opus');
{
  const free = await person('wanjiku');
  const before = claude();
  const r = await ask(free, 'opus'); const j = await r.json();
  check('the chat answers 403 with the plan needed', r.status === 403 && j.upgrade === true && j.needs === 'pro', j);
  check('the message names Opus and Pro', /Opus.*comes with Aurora AI Pro/.test(j.error), j.error);
  check('Claude was never called', claude() === before);
  const a = await account(free.id);
  check('no credits were taken', a.plan === 'free' && a.daily_credits_used === 0, a);
  check('nothing was logged as a charge', (await one("select count(*)::int n from ai_credit_transactions where user_id = $1 and kind = 'charge'", [free.id])).n === 0);
  const ok = await ask(free, 'aether'); await ok.text();
  check('the same person can still use a Free model (1 credit)', ok.status === 200 && ok.headers.get('X-Credits-Cost') === '1' && ok.headers.get('X-Credits-Left') === '49');
}

// ================================================================= 2. A Lite user is charged 5 credits for Sonnet
console.log('\n2. Lite user charged 5 credits for Sonnet');
{
  const lite = await person('otieno');
  const pay = await checkout(lite, { kind: 'plan', plan: 'lite' });
  await payInTestMode(pay.reference);
  check('the Lite plan is active with 3,000 credits', (await account(lite.id)).credits_balance === 3000);
  globalThis.__anthropicReply = ['Hello ', 'from Sonnet'];
  const before = claude();
  const r = await ask(lite, 'sonnet'); const text = await r.text();
  check('Sonnet answers', r.status === 200 && text.includes('from Sonnet'), text.slice(0, 200));
  check('Claude was called once, with the Sonnet model', claude() === before + 1 && globalThis.__anthropicCalls.at(-1).params.model === 'claude-sonnet-5-6');
  check('the answer says 5 credits were used', r.headers.get('X-Credits-Cost') === '5' && r.headers.get('X-Credits-Left') === '2995', [r.headers.get('X-Credits-Cost'), r.headers.get('X-Credits-Left')]);
  const a = await account(lite.id);
  check('3,000 became 2,995 in the database', a.credits_balance === 2995, a);
  const t = await one("select amount, model, from_plan, from_topup from ai_credit_transactions where user_id = $1 and kind = 'charge' order by id desc limit 1", [lite.id]);
  check('the charge is logged: -5 for Sonnet, from plan credits', t.amount === -5 && t.model === 'sonnet' && t.from_plan === -5 && t.from_topup === 0, t);
  // a long chat costs double, and a failed answer gives the credits back
  const page = 'word '.repeat(1500); // 7,500 characters, about 1,900 tokens a message
  const history = Array.from({ length: 6 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: page }));
  const r2 = await ask(lite, 'sonnet', 'Sum up our chat', history); await r2.text();
  check('a chat over 8,000 tokens costs 10', r2.headers.get('X-Credits-Cost') === '10' && (await account(lite.id)).credits_balance === 2985);
  globalThis.__anthropicReply = new Error('overloaded');
  const r3 = await ask(lite, 'sonnet'); await r3.text();
  check('when Claude fails, the 5 credits come back', (await account(lite.id)).credits_balance === 2985 && (await one("select count(*)::int n from ai_credit_transactions where user_id = $1 and kind = 'refund'", [lite.id])).n === 1);
  globalThis.__anthropicReply = undefined;
  const r4 = await ask(lite, 'opus'); const j4 = await r4.json();
  check('Lite is still blocked from Opus', r4.status === 403 && j4.needs === 'pro');
}

// ================================================================= 3. A user with 0 credits is blocked
console.log('\n3. User with 0 credits blocked');
{
  const broke = await person('kamau');
  const first = await ask(broke, 'aether'); await first.text(); // their first message today: 1 credit
  // then 49 more through the day (set directly, so the test doesn't trip the 10-a-minute limit)
  await sql("update ai_accounts set daily_credits_used = 50 where user_id = $1", [broke.id]);
  const a = await account(broke.id);
  check('they have used all 50 of today\'s credits', a.daily_credits_used === 50 && a.topup_credits === 0, a);
  const calls = providerCalls, before = claude();
  const r = await ask(broke, 'aether'); const j = await r.json();
  check('the chat answers 402 "Out of credits, upgrade or top up"', r.status === 402 && j.error === 'Out of credits, upgrade or top up', j);
  check('the answer asks the app to show the upgrade button', j.upgrade === true && j.credits === true);
  check('no AI provider was called', providerCalls === calls && claude() === before);
  const p = await checkout(broke, { kind: 'topup', kes: 100 });
  check('a KSh 100 top-up gives 1,000 credits', p.credits === 1000 && p.amount_kes === 100, p);
  await payInTestMode(p.reference);
  const r2 = await ask(broke, 'aether'); await r2.text();
  check('after topping up they can chat again, from top-up credits', r2.status === 200 && (await account(broke.id)).topup_credits === 999);
}

// ================================================================= 4. A successful Paystack test payment upgrades the plan
console.log('\n4. Paystack test payment upgrades the plan');
{
  const buyer = await person('achieng');
  const before = await account(buyer.id);
  const c = await checkout(buyer, { kind: 'plan', plan: 'pro' });
  check('checkout returns a Paystack link for KSh 799', /^https:\/\/checkout\.paystack\.com\//.test(c.authorization_url) && c.amount_kes === 799, c);
  const init = paystack.get(c.reference);
  check('Paystack was asked for KSh 799 in KES, with the buyer and plan in the metadata', init.amount === 79900 && init.currency === 'KES' && init.metadata.buyer_id === buyer.id && init.metadata.plan === 'pro');
  const v0 = await (await post(billing, { action: 'verify', reference: c.reference }, { Authorization: `Bearer ${buyer.token}` })).json();
  check('before paying, nothing changes', v0.status !== 'success' && (await account(buyer.id))?.plan !== 'pro', v0);
  const hook = await payInTestMode(c.reference);
  check('the signed webhook is accepted', hook.status === 200);
  const a = await account(buyer.id);
  check('the plan is Pro, active, with 10,000 credits', a.plan === 'pro' && a.subscription_status === 'active' && a.credits_balance === 10000, a);
  const p = await one('select status, amount_kes from ai_payments where reference = $1', [c.reference]);
  check('the payment is marked paid', p.status === 'paid' && p.amount_kes === 799, p);
  check("it is in Primegram X's payments too", (await one("select count(*)::int n from transactions where reference = $1 and payment_type = 'premium' and status = 'success'", [c.reference])).n === 1);
  const again = await payInTestMode(c.reference); await again.text();
  check('Paystack sending the webhook twice adds nothing', (await account(buyer.id)).credits_balance === 10000);
  globalThis.__anthropicReply = ['Opus here'];
  const r = await ask(buyer, 'opus'); const t = await r.text();
  check('now Opus works, for 20 credits', r.status === 200 && t.includes('Opus here') && (await account(buyer.id)).credits_balance === 9980, t.slice(0, 200));
  // a forged webhook does nothing
  const other = await person('mutua');
  const fake = await checkout(other, { kind: 'plan', plan: 'max' });
  const raw = JSON.stringify({ event: 'charge.success', data: { reference: fake.reference } });
  const f = await webhook(new Request('https://local/hook', { method: 'POST', headers: { 'x-paystack-signature': 'ab'.repeat(64) }, body: raw }));
  check('a webhook without Paystack\'s signature is refused', f.status === 401 && (await account(other.id))?.plan !== 'max');
  // signed, but Paystack says it wasn't paid
  const h2 = await payInTestMode(fake.reference, 'failed'); await h2.text();
  check('a failed test payment leaves them on Free', (await account(other.id))?.plan !== 'max' && (await one('select status from ai_payments where reference = $1', [fake.reference])).status === 'failed');
  // when the plan runs out, they go back to Free
  await sql("update ai_accounts set subscription_end_date = now() - interval '1 minute' where user_id = $1", [buyer.id]);
  const r2 = await ask(buyer, 'opus'); const j2 = await r2.json();
  check('an expired plan drops to Free and Opus is blocked again', r2.status === 403 && j2.needs === 'pro' && (await account(buyer.id)).plan === 'free', j2);
}

await pool.end();
{ const c = new pg.Client({ ...PG, database: 'postgres' }); await c.connect(); await c.query(`drop database if exists ${DB} with (force)`); await c.end(); }
console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
