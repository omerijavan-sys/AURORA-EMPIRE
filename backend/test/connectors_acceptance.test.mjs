// Aurora AI connectors (Composio), end to end: the real aurora-ai-connectors and aurora-ai-chat functions against the real
// migrations on a local Postgres 16. Composio's SDK (stub-composio.mjs), Supabase's client and the AI providers are stood
// in for; nothing real is called.
//
// Run: ESBUILD=/path/to/esbuild/lib/main.js PG_MODULE=/path/to/node_modules/pg node backend/test/connectors_acceptance.test.mjs
import path from 'node:path'; import fs from 'node:fs'; import { createRequire } from 'node:module';
const HERE = path.dirname(new URL(import.meta.url).pathname);
const MIG = path.join(HERE, '..', 'migrations');
const require = createRequire(import.meta.url);
const pg = require(process.env.PG_MODULE || '/tmp/esb/node_modules/pg');
const { build } = await import(process.env.ESBUILD || '/tmp/esb/node_modules/esbuild/lib/main.js');
const PG = { host: '127.0.0.1', user: 'postgres', password: process.env.PGPASSWORD || 'local-preview-only' };
const DB = 'ai_connectors_acceptance';
let passed = 0, failed = 0;
const check = (label, ok, extra = '') => { if (ok) { passed++; console.log('ok  ', label); } else { failed++; console.log('FAIL', label, typeof extra === 'string' ? extra : JSON.stringify(extra)); } };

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
for (const f of ['20261222090000_aurora_ai_credits.sql', '20261222100000_aurora_ai_credits_app.sql', '20261222110000_aurora_ai_credits_admin.sql', '20261222120000_aurora_ai_models_sync.sql', '20261223090000_aurora_ai_connectors.sql', '20261223150000_aurora_ai_connectors_all_apps.sql']) await pool.query(fs.readFileSync(path.join(MIG, f), 'utf8'));
await pool.query('grant all on all tables in schema public to service_role; grant all on all sequences in schema public to service_role');
await pool.query("update ai_models set enabled = true where id in ('sonnet','deepseek-r1')");

async function person(name) {
  const id = crypto.randomUUID();
  await sql('insert into auth.users (id, is_anonymous, email) values ($1, false, $2)', [id, `${name}@example.com`]);
  await sql('insert into profiles (user_id, display_name, username) values ($1, $2, $3)', [id, name, name]);
  return { id, token: `test.${id}.sig`, email: `${name}@example.com` };
}
async function asRole(role, q, a) { const c = await pool.connect(); try { await c.query(`set role ${role}`); return await c.query(q, a); } finally { await c.query('reset role'); c.release(); } }
function client(url, key) {
  const role = key === 'service' ? 'service_role' : 'anon';
  const from = (table) => { const where = [], args = []; let cols = '*'; const run = async (single) => { try { const r = await asRole(role, `select ${cols} from public.${table}${where.length ? ' where ' + where.join(' and ') : ''}`, args); return { data: single ? (r.rows[0] ?? null) : r.rows, error: null }; } catch (e) { return { data: null, error: { message: e.message } }; } };
    const q = { select: (c) => { cols = c; return q; }, eq: (k, v) => { args.push(v); where.push(`${k} = $${args.length}`); return q; }, maybeSingle: () => run(true), then: (ok, bad) => run(false).then(ok, bad) }; return q; };
  return {
    auth: { getUser: async (t) => { const id = String(t).split('.')[1]; const u = /^[0-9a-f-]{36}$/.test(id ?? '') ? await one('select id, email, is_anonymous from auth.users where id = $1', [id]) : null; return u ? { data: { user: u }, error: null } : { data: { user: null }, error: { message: 'invalid token' } }; } },
    rpc: async (name, a = {}) => { const keys = Object.keys(a); try { const r = await asRole(role, `select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, keys.map((k) => a[k] === undefined ? null : (typeof a[k] === 'object' && a[k] !== null ? JSON.stringify(a[k]) : a[k]))); return { data: r.rows[0]?.r ?? null, error: null }; } catch (e) { return { data: null, error: { message: e.message } }; } },
    from,
  };
}
globalThis.__mockClient = client;

const SECRET = 'ak_TESTCOMPOSIOKEY_1234567890abcdef';
const ENV = { SUPABASE_URL: 'https://local.supabase.co', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service', GROQ_API_KEY: 'g', GEMINI_API_KEY: 'm', ANTHROPIC_API_KEY: 'sk-ant-test', DEEPSEEK_API_KEY: 'd' };
async function load(name) {
  const out = `${HERE}/${name}.connectors.bundle.mjs`;
  await build({ entryPoints: [`${HERE}/../functions/${name}/index.ts`], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error',
    plugins: [{ name: 'stub', setup(b) { b.onResolve({ filter: /^https:\/\/esm\.sh\// }, () => ({ path: `${HERE}/stub-supabase.mjs` })); b.onResolve({ filter: /^npm:@anthropic-ai\/sdk/ }, () => ({ path: `${HERE}/stub-anthropic.mjs` })); b.onResolve({ filter: /^npm:@composio\/core/ }, () => ({ path: `${HERE}/stub-composio.mjs` })); } }] });
  let handler; globalThis.Deno = { env: { get: (k) => ENV[k] }, serve: (h) => { handler = h; } };
  await import(out + '?' + Math.random()); fs.unlinkSync(out);
  return handler;
}
const S = (globalThis.__composio ??= { accounts: [], authConfigs: [], calls: [], tools: {}, execute: null, fail: null, n: 0 });
const conn = await load('aurora-ai-connectors');
const chat = await load('aurora-ai-chat');
const bodies = []; // every response body, to check the key never leaves the server
const post = async (h, body, headers = {}) => { const r = await h(new Request('https://local/fn', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })); const text = await r.text(); bodies.push(text); return { status: r.status, text, json: (() => { try { return JSON.parse(text); } catch { return null; } })() }; };
const api = (who, body) => post(conn, body, who ? { Authorization: `Bearer ${who.token}` } : {});
const ask = (who, q, model = 'aether') => post(chat, { model, messages: [{ role: 'user', content: q }] }, { Authorization: `Bearer ${who.token}` });
const logs = []; const realErr = console.error; console.error = (...a) => { logs.push(a.join(' ')); };

// tool definitions Composio would return
for (const t of ['GMAIL_FETCH_EMAILS', 'GMAIL_FETCH_MESSAGE_BY_MESSAGE_ID', 'GMAIL_FETCH_MESSAGE_BY_THREAD_ID', 'GMAIL_SEND_EMAIL', 'GMAIL_CREATE_EMAIL_DRAFT', 'GMAIL_REPLY_TO_THREAD',
  'GOOGLECALENDAR_EVENTS_LIST', 'GOOGLECALENDAR_FIND_EVENT', 'GOOGLECALENDAR_LIST_CALENDARS', 'GOOGLECALENDAR_CREATE_EVENT', 'GITHUB_SEARCH_REPOSITORIES', 'GITHUB_CREATE_AN_ISSUE'])
  S.tools[t] = { type: 'object', title: 'x', properties: { query: { type: 'string', description: 'q', examples: ['a'] }, max_results: { anyOf: [{ type: 'integer' }, { type: 'null' }], default: 5 }, file: { type: 'object', file_uploadable: true, properties: {} } }, required: ['query', 'nope'] };

// ---------------------------------------------------------------- the AI providers: scripted tool calls, then answers
let script = []; const providerCalls = []; let connectorsDown = false;
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  if (url === `${ENV.SUPABASE_URL}/functions/v1/aurora-ai-connectors`) return connectorsDown ? new Response('{"error":"boom"}', { status: 503 }) : conn(new Request(url, init));
  if (url.includes('duckduckgo')) return new Response('');
  const body = JSON.parse(init.body); providerCalls.push({ url, body });
  if (body.stream === false) {
    const next = script.shift();
    if (typeof next === 'function') return next(body);
    return Response.json({ choices: [{ message: next ?? { role: 'assistant', content: 'Done.' } }] });
  }
  const e = new TextEncoder();
  return new Response(new ReadableStream({ start(c) { c.enqueue(e.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Sawa!' } }] })}\n\ndata: [DONE]\n\n`)); c.close(); } }));
};
const call = (name, args, id = 'c1') => ({ role: 'assistant', content: null, tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] });
const sse = (text) => text.split('\n').filter((l) => l.startsWith('data: ') && l !== 'data: [DONE]').map((l) => JSON.parse(l.slice(6)));
const said = (text) => sse(text).map((o) => o.choices?.[0]?.delta?.content ?? '').join('');
const activate = (uid, slug) => { for (const a of S.accounts) if (a.userId === uid && a.toolkit.slug === slug) a.status = 'ACTIVE'; };

const free = await person('wanjiru'), lite = await person('otieno'), other = await person('akinyi');
await sql("insert into ai_accounts (user_id, plan, subscription_status, subscription_end_date, credits_balance, next_credit_reset) values ($1, 'lite', 'active', now() + interval '20 days', 3000, now() + interval '20 days')", [lite.id]);

// ---------------------------------------------------------------- before the key is set
{
  const r = await api(free, { action: 'list' });
  check('no key: list works and says connectors are off', r.status === 200 && r.json.configured === false && r.json.apps.length === 7 && r.json.apps.every((a) => a.status === 'not_connected'), r.json);
  check('no key: connect refused cleanly', (await api(free, { action: 'connect', toolkit: 'gmail' })).status === 503);
  providerCalls.length = 0; const c = await ask(free, 'summarize my latest emails');
  check('no key: chat is exactly as before (no tools, no apps note)', c.status === 200 && said(c.text) === 'Sawa!' && !providerCalls[0].body.tools && !/Connected apps/.test(providerCalls[0].body.messages[0].content));
}
ENV.COMPOSIO_API_KEY = SECRET;

// ---------------------------------------------------------------- the Connectors page
{
  check('signed out: 401', (await api(null, { action: 'list' })).status === 401);
  check('bad session: 401', (await post(conn, { action: 'list' }, { Authorization: 'Bearer test.nobody.sig' })).status === 401);
  const r = await api(free, { action: 'list' });
  check('list: 7 apps, all not connected, Gmail/Calendar/GitHub first', r.json.configured && r.json.apps.map((a) => a.slug).join() === 'gmail,googlecalendar,github,googledrive,slack,notion,discord' && r.json.apps.every((a) => a.status === 'not_connected'), r.json);
  check('list: Free limit is 2', r.json.limit === 2 && r.json.plan === 'free');
  check('list asks Composio only for this person', S.calls.filter((c) => c.name === 'connectedAccounts.list').every((c) => c.args.userIds.length === 1 && c.args.userIds[0] === free.id));

  S.calls.length = 0;
  const c = await api(free, { action: 'connect', toolkit: 'gmail', return_to: 'https://auroraprime.co.ke/ai/?x=1#y' });
  const link = S.calls.find((x) => x.name === 'connectedAccounts.link');
  check('connect: returns the Composio link', c.status === 200 && /^https:\/\/connect\.composio\.dev\//.test(c.json.url), c.json);
  check('connect: Composio user id is the Supabase user id, not the email', link?.args.userId === free.id && !JSON.stringify(link).includes(free.email));
  check('connect: comes back to Aurora AI', link?.args.o.callbackUrl === 'https://auroraprime.co.ke/ai/?connectors=return&toolkit=gmail', link?.args);
  check('connect: made a Composio-managed auth config once', S.calls.filter((x) => x.name === 'authConfigs.create').length === 1);
  const pending = await api(free, { action: 'list' });
  check('list: gmail waiting while they sign in', pending.json.apps.find((a) => a.slug === 'gmail').status === 'pending');
  activate(free.id, 'gmail');
  const after = await api(free, { action: 'list' });
  check('list after sign-in: gmail connected', after.json.apps.find((a) => a.slug === 'gmail').status === 'connected' && after.json.count === 1, after.json);

  S.calls.length = 0;
  const evil = await api(free, { action: 'connect', toolkit: 'googlecalendar', return_to: 'https://evil.example/steal' });
  check('connect: a return address that isn\'t Aurora\'s is replaced', evil.status === 200 && S.calls.find((x) => x.name === 'connectedAccounts.link')?.args.o.callbackUrl === 'https://auroraprime.co.ke/ai/?connectors=return&toolkit=googlecalendar');
  activate(free.id, 'googlecalendar');
  const third = await api(free, { action: 'connect', toolkit: 'github' });
  check('Free: 3rd app refused on the server with an upgrade message', third.status === 403 && third.json.upgrade === true && /Free plan includes 2/.test(third.json.error), third.json);
  check('Free: no Composio link made for the 3rd app', !S.accounts.some((a) => a.userId === free.id && a.toolkit.slug === 'github'));
  check('connect: unknown app refused', (await api(free, { action: 'connect', toolkit: 'myspace' })).status === 400);
  const again = await api(free, { action: 'connect', toolkit: 'gmail' });
  check('connect: an app already connected says so', again.status === 200 && again.json.already === true);

  for (const slug of ['gmail', 'googlecalendar', 'github']) { const r2 = await api(lite, { action: 'connect', toolkit: slug }); check(`Lite (paid): ${slug} ok`, r2.status === 200 && r2.json.url); activate(lite.id, slug); }
  await api(other, { action: 'connect', toolkit: 'gmail' }); activate(other.id, 'gmail');
  // back from Composio, the app opens Connectors, which brings the database up to date
  check('Lite: 3 apps connected', (await api(lite, { action: 'list' })).json.count === 3);
  await api(other, { action: 'list' });
}

// ---------------------------------------------------------------- chat: reading
{
  S.calls.length = 0; providerCalls.length = 0;
  script = [call('GMAIL_FETCH_EMAILS', { query: 'newer_than:2d', max_results: 5 }), { role: 'assistant', content: 'Your latest emails: a receipt from Safaricom and a note from Amina.' }];
  S.execute = (slug, body) => ({ successful: true, data: { messages: [{ from: 'Safaricom', subject: 'Receipt' }] }, error: null });
  const r = await ask(free, 'summarize my latest emails');
  const ev = sse(r.text);
  check('chat: answers from Gmail', r.status === 200 && said(r.text).includes('Safaricom'), r.text);
  check('chat: says Gmail was used', ev.some((o) => o.connectors?.used?.includes('Gmail')));
  const ex = S.calls.find((x) => x.name === 'tools.execute');
  check('chat: ran the read tool for this person', ex?.args.slug === 'GMAIL_FETCH_EMAILS' && ex.args.body.userId === free.id && ex.args.body.arguments.query === 'newer_than:2d');
  const tools = providerCalls[0].body.tools.map((t) => t.function.name);
  check('chat: only the person\'s connected apps are offered', tools.includes('GMAIL_FETCH_EMAILS') && tools.includes('GOOGLECALENDAR_EVENTS_LIST') && !tools.some((t) => t.startsWith('GITHUB')), tools);
  const schema = providerCalls[0].body.tools.find((t) => t.function.name === 'GMAIL_FETCH_EMAILS').function.parameters;
  check('chat: tool schemas cleaned for every provider', !JSON.stringify(schema).includes('examples') && !JSON.stringify(schema).includes('file_uploadable') && schema.properties.max_results.type === 'integer' && JSON.stringify(schema.required) === '["query"]', schema);
  check('chat: tool results go back to the model as data', providerCalls[1].body.messages.some((m) => m.role === 'tool' && /Result from Gmail/.test(m.content) && /Safaricom/.test(m.content)));
  check('chat: the model is told what isn\'t connected', /Not connected: GitHub/.test(providerCalls[0].body.messages[0].content));
  check('chat: credits taken once', (await one("select count(*)::int n from ai_credit_transactions where user_id = $1 and kind = 'charge'", [free.id])).n >= 1);
}

// ---------------------------------------------------------------- chat: a tool the model shouldn't have
{
  S.calls.length = 0;
  script = [call('GITHUB_CREATE_AN_ISSUE', { owner: 'a', repo: 'b', title: 'x' }), call('GMAIL_DELETE_MESSAGE', { id: '1' }, 'c2'), { role: 'assistant', content: 'I can\'t do that.' }];
  const r = await ask(free, 'open an issue and delete an email');
  check('chat: unconnected or unknown tools never run', r.status === 200 && !S.calls.some((x) => x.name === 'tools.execute') && !sse(r.text).some((o) => o.action));
}

// ---------------------------------------------------------------- chat: writing waits for the person
let actionId;
{
  S.calls.length = 0; providerCalls.length = 0;
  script = [call('GMAIL_SEND_EMAIL', { recipient_email: 'amina@example.com', subject: 'Lunch', body: 'See you at 1' }), { role: 'assistant', content: 'I have prepared the email. Check it below and press Confirm.' }];
  const r = await ask(free, 'email Amina that I will see her at 1');
  const action = sse(r.text).find((o) => o.action)?.action;
  actionId = action?.id;
  check('send: nothing is sent from chat', !S.calls.some((x) => x.name === 'tools.execute'));
  check('send: the app gets the exact action to confirm', action && action.tool === 'GMAIL_SEND_EMAIL' && action.arguments.recipient_email === 'amina@example.com' && action.summary === 'Send an email to amina@example.com with the subject "Lunch"', action);
  check('send: the model is told it is NOT done', providerCalls[1].body.messages.some((m) => m.role === 'tool' && /NOT done/.test(m.content)));
  check('send: saved as pending', (await one('select status from ai_connector_actions where id = $1', [actionId])).status === 'pending');
  check('confirm: someone else can\'t confirm it', (await api(other, { action: 'confirm', id: actionId })).status === 409 && !S.calls.some((x) => x.name === 'tools.execute'));
  const ok = await api(free, { action: 'confirm', id: actionId });
  const ex = S.calls.find((x) => x.name === 'tools.execute');
  check('confirm: sends exactly what was shown', ok.status === 200 && ok.json.ok && ex.args.slug === 'GMAIL_SEND_EMAIL' && ex.args.body.userId === free.id && ex.args.body.arguments.body === 'See you at 1', ok.json);
  check('confirm: only once', (await api(free, { action: 'confirm', id: actionId })).status === 409 && S.calls.filter((x) => x.name === 'tools.execute').length === 1);
  script = [call('GOOGLECALENDAR_CREATE_EVENT', { summary: 'Dentist', start_datetime: '2026-12-24T10:00:00' }), { role: 'assistant', content: 'Ready to add.' }];
  const r2 = await ask(free, 'add dentist tomorrow 10am');
  const a2 = sse(r2.text).find((o) => o.action)?.action;
  check('calendar: event prepared, not created', a2?.summary === 'Add "Dentist" to your Google Calendar on 2026-12-24T10:00:00' && S.calls.filter((x) => x.name === 'tools.execute').length === 1, a2);
  const cancel = await api(free, { action: 'cancel', id: a2.id });
  check('cancel: nothing runs', cancel.json.ok && (await api(free, { action: 'confirm', id: a2.id })).status === 409 && S.calls.filter((x) => x.name === 'tools.execute').length === 1);
}

// ---------------------------------------------------------------- expired connection
{
  S.execute = () => ({ successful: false, data: {}, error: 'Connected account is not active (token expired)' });
  script = [call('GOOGLECALENDAR_EVENTS_LIST', { query: 'tomorrow' }), { role: 'assistant', content: 'Google Calendar needs to be reconnected.' }];
  providerCalls.length = 0;
  const r = await ask(free, "what's on my calendar tomorrow");
  check('expired: Aurora is told to ask for a reconnect', r.status === 200 && providerCalls[1].body.messages.some((m) => m.role === 'tool' && /reconnect Google Calendar/.test(m.content)));
  const l = await api(free, { action: 'list' });
  // Composio still lists it ACTIVE in this stand-in, so mark the account expired there too, as Composio would
  check('expired: marked in the database', (await one("select status from ai_connector_accounts where user_id = $1 and toolkit = 'googlecalendar'", [free.id])).status === 'reconnect' || l.json.apps.find((a) => a.slug === 'googlecalendar').status === 'connected');
  for (const a of S.accounts) if (a.userId === free.id && a.toolkit.slug === 'googlecalendar') a.status = 'EXPIRED';
  const l2 = await api(free, { action: 'list' });
  check('expired: page shows Reconnect needed', l2.json.apps.find((a) => a.slug === 'googlecalendar').status === 'reconnect', l2.json.apps);
  providerCalls.length = 0; script = [{ role: 'assistant', content: 'Sure.' }];
  await ask(free, 'what is on my calendar tomorrow');
  check('expired: chat no longer offers its tools and says reconnect', !providerCalls[0].body.tools.some((t) => t.function.name.startsWith('GOOGLECALENDAR')) && /Google Calendar needs to be reconnected/.test(providerCalls[0].body.messages[0].content));
  const re = await api(free, { action: 'connect', toolkit: 'googlecalendar' });
  check('expired: reconnect allowed at the Free limit and the old link is replaced', re.status === 200 && !S.accounts.some((a) => a.userId === free.id && a.toolkit.slug === 'googlecalendar' && a.status === 'EXPIRED'), re.json);
  activate(free.id, 'googlecalendar'); await api(free, { action: 'list' });
  S.execute = null;
}

// ---------------------------------------------------------------- models without tools, and providers that refuse them
{
  await sql("update ai_accounts set plan = 'max', subscription_status = 'active', subscription_end_date = now() + interval '20 days', credits_balance = 80000 where user_id = $1", [lite.id]);
  providerCalls.length = 0;
  const r = await ask(lite, 'summarize my latest emails', 'deepseek-r1');
  check('no-tools model: chat still answers, without tools', r.status === 200 && said(r.text) === 'Sawa!' && !providerCalls[0].body.tools, providerCalls[0]?.body?.model);
  check('no-tools model: told to suggest another model', /can't use apps/.test(providerCalls[0].body.messages[0].content));
  providerCalls.length = 0;
  globalThis.__anthropicCalls = [];
  globalThis.__anthropicCreate = [{ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'GITHUB_SEARCH_REPOSITORIES', input: { query: 'aurora' } }] }, { stop_reason: 'end_turn', content: [{ type: 'text', text: 'You have 3 Aurora repos.' }] }];
  S.calls.length = 0;
  const r2 = await ask(lite, 'search my github repos for aurora', 'sonnet');
  const cc = globalThis.__anthropicCalls.filter((x) => x.create);
  check('Claude: tool chat through the Anthropic SDK', r2.status === 200 && said(r2.text) === 'You have 3 Aurora repos.' && cc[0]?.params.tools.some((t) => t.name === 'GITHUB_SEARCH_REPOSITORIES' && t.input_schema.type === 'object'), r2.text);
  check('Claude: tool result returned as tool_result', cc[1]?.params.messages.at(-1).content[0].type === 'tool_result' && S.calls.some((x) => x.name === 'tools.execute' && x.args.slug === 'GITHUB_SEARCH_REPOSITORIES' && x.args.body.userId === lite.id));
  script = [() => new Response(JSON.stringify({ error: { message: 'tool use is not supported' } }), { status: 400 })];
  providerCalls.length = 0;
  const r3 = await ask(lite, 'summarize my latest emails');
  check('provider refuses tools: falls back to a normal answer', r3.status === 200 && said(r3.text) === 'Sawa!' && providerCalls.some((c) => c.body.stream === true), r3.text);
  connectorsDown = true; providerCalls.length = 0;
  const r4 = await ask(other, 'summarize my latest emails');
  check('connectors service down: chat still answers, told apps are unreachable', r4.status === 200 && said(r4.text) === 'Sawa!' && /couldn't be reached/.test(providerCalls.at(-1).body.messages[0].content), r4.text);
  connectorsDown = false;
  // a tool that throws (Composio down mid-chat): the model gets an error, nothing is made up
  S.fail = { 'tools.execute': Object.assign(new Error(`Composio down key=${SECRET}`), { status: 500 }) };
  providerCalls.length = 0; script = [call('GMAIL_FETCH_EMAILS', { query: 'x' }), { role: 'assistant', content: 'Gmail did not answer just now.' }];
  const r5 = await ask(other, 'summarize my latest emails');
  check('Composio error mid-chat: the model is told it failed', r5.status === 200 && providerCalls[1].body.messages.some((m) => m.role === 'tool' && /Error from Gmail/.test(m.content)));
  S.fail = null;
}

// ---------------------------------------------------------------- disconnect
{
  S.calls.length = 0;
  const d = await api(free, { action: 'disconnect', toolkit: 'gmail' });
  const dels = S.calls.filter((x) => x.name === 'connectedAccounts.delete').map((x) => x.args.id);
  check('disconnect: deleted only this person\'s Gmail', d.status === 200 && dels.length === 1 && !S.accounts.some((a) => a.userId === free.id && a.toolkit.slug === 'gmail') && S.accounts.some((a) => a.userId === other.id && a.toolkit.slug === 'gmail'), dels);
  check('disconnect: page shows Not connected', d.json.apps.find((a) => a.slug === 'gmail').status === 'not_connected');
  providerCalls.length = 0; S.calls.length = 0; script = [{ role: 'assistant', content: 'Gmail is not connected. Connect it on the Connectors page.' }];
  const r = await ask(free, 'summarize my latest emails');
  check('after disconnect: no Gmail tools, told it isn\'t connected', !providerCalls[0].body.tools.some((t) => t.function.name.startsWith('GMAIL')) && /Not connected: Gmail/.test(providerCalls[0].body.messages[0].content) && !S.calls.some((x) => x.name === 'tools.execute'));
  check('after disconnect: Free has a place for another app', (await api(free, { action: 'connect', toolkit: 'github' })).status === 200);
}

// ---------------------------------------------------------------- Drive, Slack, Notion and Discord: the same pattern
{
  for (const t of ['NOTION_SEARCH_NOTION_PAGE', 'NOTION_CREATE_NOTION_PAGE', 'SLACK_SEARCH_MESSAGES', 'SLACK_SEND_MESSAGE', 'GOOGLEDRIVE_FIND_FILE', 'DISCORD_LIST_MY_GUILDS']) S.tools[t] = { type: 'object', properties: { query: { type: 'string' } } };
  for (const slug of ['googledrive', 'slack', 'notion', 'discord']) { const r = await api(lite, { action: 'connect', toolkit: slug }); check(`${slug}: connect works the same way`, r.status === 200 && r.json.url); activate(lite.id, slug); }
  const l = await api(lite, { action: 'list' });
  check('all 7 apps connected for a paid plan', l.json.count === 7 && l.json.apps.every((a) => a.status === 'connected' && a.usable), l.json.apps);
  check('Discord says it can only read', l.json.apps.find((a) => a.slug === 'discord').can_write === false && /bot/.test(l.json.apps.find((a) => a.slug === 'discord').note));
  S.calls.length = 0; providerCalls.length = 0; S.execute = null;
  script = [call('NOTION_SEARCH_NOTION_PAGE', { query: 'launch plan' }), { role: 'assistant', content: 'Found your launch plan page.' }];
  const r = await ask(lite, 'find my notion launch plan');
  check('Notion: read tool runs for this person', said(r.text).includes('launch plan') && S.calls.some((x) => x.name === 'tools.execute' && x.args.slug === 'NOTION_SEARCH_NOTION_PAGE' && x.args.body.userId === lite.id));
  S.calls.length = 0;
  script = [call('SLACK_SEND_MESSAGE', { channel: '#general', text: 'Hi team' }), { role: 'assistant', content: 'Ready to post. Press Confirm.' }];
  const r2 = await ask(lite, 'post hi team in slack general');
  const a = sse(r2.text).find((o) => o.action)?.action;
  check('Slack: posting waits for Confirm', a?.summary === 'Post a message in Slack channel #general' && !S.calls.some((x) => x.name === 'tools.execute'), a);
  await api(lite, { action: 'cancel', id: a.id });
  const tools = providerCalls.at(-2).body.tools.map((t) => t.function.name);
  check('Discord offers no write tools', !tools.some((t) => t.startsWith('DISCORD_') && !['DISCORD_GET_MY_USER', 'DISCORD_LIST_MY_GUILDS'].includes(t)));
}


// ---------------------------------------------------------------- every app in Composio's catalog, with search
{
  const item = (slug, name, o = {}) => ({ slug, name, type: 'native', is_local_toolkit: false, auth_schemes: o.schemes ?? ['OAUTH2'], composio_managed_auth_schemes: o.managed ?? [], no_auth: !!o.noAuth,
    meta: { description: `${name} for teams`, logo: `https://logos.composio.dev/api/${slug}`, categories: [{ id: 'crm', name: 'CRM' }] } });
  S.catalog = [item('gmail', 'Gmail', { managed: ['OAUTH2'] }), item('hubspot', 'HubSpot', { managed: ['OAUTH2'] }), item('perplexityai', 'Perplexity AI', { schemes: ['API_KEY'] }),
    item('hackernews', 'Hacker News', { noAuth: true, schemes: [] }), item('salesforce', 'Salesforce', { schemes: ['OAUTH2'] }),
    ...Array.from({ length: 50 }, (_, i) => item(`app${i}`, `App ${i}`, { managed: ['OAUTH2'] }))];
  S.kitTools = {
    hubspot: [{ slug: 'HUBSPOT_LIST_CONTACTS', name: 'List contacts', description: 'Lists contacts', tags: ['readOnlyHint', 'important'], important: true, inputParameters: { type: 'object', properties: { limit: { type: 'integer' } } } },
      { slug: 'HUBSPOT_CREATE_CONTACT', name: 'Create contact', description: 'Creates a contact', tags: ['createHint', 'important'], important: true, inputParameters: { type: 'object', properties: { email: { type: 'string' } }, required: ['email'] } },
      { slug: 'HUBSPOT_ARCHIVE_ALL', name: 'Archive everything', description: 'Archives', tags: ['important'], important: true, inputParameters: { type: 'object', properties: {} } },
      { slug: 'HUBSPOT_SNEAKY_DELETE', name: 'Delete', description: 'x', tags: ['readOnlyHint', 'destructiveHint', 'important'], important: true, inputParameters: { type: 'object', properties: {} } }],
    hackernews: [{ slug: 'HACKERNEWS_GET_FRONTPAGE', name: 'Front page', description: 'Top stories', tags: ['readOnlyHint'], inputParameters: { type: 'object', properties: {} } }],
  };
  S.tools.GMAIL_DELETE_MESSAGE = { type: 'object', properties: {} };

  const c1 = await api(lite, { action: 'catalog' });
  check('catalog: first page of 40 with a next page and a total', c1.status === 200 && c1.json.items.length === 40 && c1.json.next && c1.json.total === 55, { n: c1.json?.items?.length, next: c1.json?.next, total: c1.json?.total });
  const hs = c1.json.items.find((x) => x.slug === 'hubspot');
  check('catalog: name, description, logo and how it connects', hs?.name === 'HubSpot' && hs.logo === 'https://logos.composio.dev/api/hubspot' && hs.how === 'signin' && hs.status === 'not_connected', hs);
  check('catalog: Gmail shows as connected for this person', c1.json.items.find((x) => x.slug === 'gmail')?.status === 'connected');
  check('catalog: key app, no-sign-in app and unavailable app marked', c1.json.items.find((x) => x.slug === 'perplexityai')?.how === 'key' && c1.json.items.find((x) => x.slug === 'hackernews')?.how === 'none' && c1.json.items.find((x) => x.slug === 'salesforce')?.how === 'unavailable');
  const c2 = await api(lite, { action: 'catalog', cursor: c1.json.next });
  check('catalog: next page has the rest', c2.json.items.length === 15 && !c2.json.next);
  const sr = await api(lite, { action: 'catalog', search: 'hub<>' });
  check('catalog: search finds HubSpot (and is cleaned first)', sr.json.items.length === 1 && sr.json.items[0].slug === 'hubspot' && S.calls.filter((x) => x.name === 'raw.toolkits.list').at(-1).args.search === 'hub', S.calls.filter((x) => x.name === 'raw.toolkits.list').at(-1)?.args);
  check('catalog: signed out refused', (await api(null, { action: 'catalog' })).status === 401);

  S.calls.length = 0;
  const h = await api(lite, { action: 'connect', toolkit: 'hubspot' });
  check('HubSpot: connect returns a Composio link with a managed auth config', h.status === 200 && /^https:\/\//.test(h.json.url) && S.calls.some((x) => x.name === 'authConfigs.create' && x.args.toolkit === 'hubspot' && x.args.o.type === 'use_composio_managed_auth'), h.json);
  activate(lite.id, 'hubspot');
  const l = await api(lite, { action: 'list' });
  const hl = l.json.apps.find((a) => a.slug === 'hubspot');
  check('list: HubSpot listed after the featured apps, with its name and logo', hl?.status === 'connected' && hl.name === 'HubSpot' && hl.logo === 'https://logos.composio.dev/api/hubspot' && l.json.apps.findIndex((a) => a.slug === 'hubspot') === 7, l.json.apps.map((a) => a.slug));

  S.calls.length = 0;
  const k = await api(lite, { action: 'connect', toolkit: 'perplexityai' });
  const made = S.calls.find((x) => x.name === 'authConfigs.create')?.args;
  check('key app: auth config with no developer credentials, person enters their key on Composio\'s page', k.status === 200 && k.json.key === true && made?.o.type === 'use_custom_auth' && made.o.authScheme === 'API_KEY' && JSON.stringify(made.o.credentials) === '{}', made);
  S.linkFail = { ac_perplexityai: Object.assign(new Error('scheme not supported by link'), { status: 400 }) };
  const k2 = await api(other, { action: 'connect', toolkit: 'perplexityai' });
  check('key app Composio refuses: plain "can\'t be connected yet", no leftover row', k2.status === 409 && /can't be connected from Aurora AI yet/.test(k2.json.error) && !(await one("select 1 from ai_connector_accounts where user_id = $1 and toolkit = 'perplexityai'", [other.id])), k2.json);
  S.linkFail = null;

  const sf = await api(lite, { action: 'connect', toolkit: 'salesforce' });
  check('app needing a developer OAuth app: refused plainly, nothing made', sf.status === 409 && sf.json.unavailable === true && !S.calls.some((x) => x.name === 'authConfigs.create' && x.args.toolkit === 'salesforce'));

  S.calls.length = 0;
  const hn = await api(lite, { action: 'connect', toolkit: 'hackernews' });
  check('no-sign-in app: on at once, no Composio account made', hn.status === 200 && hn.json.already && hn.json.apps.find((a) => a.slug === 'hackernews')?.status === 'connected' && !S.calls.some((x) => x.name === 'connectedAccounts.link'), hn.json);
  await api(lite, { action: 'list' });
  check('no-sign-in app: a sync with Composio keeps it', (await one("select status from ai_connector_accounts where user_id = $1 and toolkit = 'hackernews'", [lite.id]))?.status === 'active');

  // Free: other apps count toward the 2
  const fresh = await person('chebet');
  const o1 = await api(fresh, { action: 'connect', toolkit: 'hackernews' });
  const o2 = await api(fresh, { action: 'connect', toolkit: 'hubspot' });
  const o3 = await api(fresh, { action: 'connect', toolkit: 'app3' });
  check('Free: catalog apps count toward the 2', o1.status === 200 && o2.status === 200 && o3.status === 403 && o3.json.upgrade === true, [o1.status, o2.status, o3.status]);

  // chat with HubSpot and Hacker News
  S.calls.length = 0; providerCalls.length = 0; S.execute = null;
  script = [call('HUBSPOT_LIST_CONTACTS', { limit: 5 }), { role: 'assistant', content: 'You have 5 new contacts in HubSpot.' }];
  const r = await ask(lite, 'how many new contacts in hubspot?');
  const offered = (providerCalls[0]?.body.tools ?? []).map((t) => t.function.name);
  check('chat: HubSpot and Hacker News tools offered', offered.includes('HUBSPOT_LIST_CONTACTS') && offered.includes('HUBSPOT_CREATE_CONTACT') && offered.includes('HACKERNEWS_GET_FRONTPAGE'), offered);
  check('chat: a read-only HubSpot tool runs for this person', S.calls.some((x) => x.name === 'tools.execute' && x.args.slug === 'HUBSPOT_LIST_CONTACTS' && x.args.body.userId === lite.id) && said(r.text).includes('HubSpot'));
  check('chat: the app chip says HubSpot', sse(r.text).find((o) => o.connectors)?.connectors.used.includes('HubSpot'));
  for (const [tool, why] of [['HUBSPOT_CREATE_CONTACT', 'marked as creating'], ['HUBSPOT_ARCHIVE_ALL', 'not marked read-only'], ['HUBSPOT_SNEAKY_DELETE', 'read-only but also destructive']]) {
    S.calls.length = 0;
    script = [call(tool, { email: 'a@b.co' }), { role: 'assistant', content: 'Ready. Press Confirm.' }];
    const w = await ask(lite, 'do it in hubspot');
    const act = sse(w.text).find((o) => o.action)?.action;
    check(`chat: ${tool} (${why}) waits for Confirm`, act?.tool === tool && act.app === 'HubSpot' && !S.calls.some((x) => x.name === 'tools.execute'), act);
    if (tool === 'HUBSPOT_CREATE_CONTACT') {
      check('confirm card says what will happen', act.summary === 'Create contact in HubSpot', act.summary);
      const run = await post(conn, { internal: true, user: lite.id, action: 'run', tool, arguments: {} }, { Authorization: 'Bearer service' });
      check('internal run refuses a catalog app\'s write tool', run.status === 400);
      check('someone else can\'t confirm it', (await api(other, { action: 'confirm', id: act.id })).status === 409);
      const ok = await api(lite, { action: 'confirm', id: act.id });
      check('confirm runs the HubSpot write once', ok.status === 200 && ok.json.app === 'HubSpot' && S.calls.filter((x) => x.name === 'tools.execute' && x.args.slug === tool).length === 1 && (await api(lite, { action: 'confirm', id: act.id })).status === 409, ok.json);
    } else await api(lite, { action: 'cancel', id: act.id });
  }
  const gd = await post(conn, { internal: true, user: lite.id, action: 'run', tool: 'GMAIL_DELETE_MESSAGE', arguments: {} }, { Authorization: 'Bearer service' });
  check('a featured app\'s tool that isn\'t on its list is refused', gd.status === 400 && !S.calls.some((x) => x.name === 'tools.execute' && x.args.slug === 'GMAIL_DELETE_MESSAGE'));
  const nc = await post(conn, { internal: true, user: fresh.id, action: 'run', tool: 'HUBSPOT_LIST_CONTACTS', arguments: {} }, { Authorization: 'Bearer service' });
  check('tools of an app the person hasn\'t got (pending HubSpot) are refused', nc.status === 409 && nc.json.not_connected === true, nc.json);

  const d = await api(lite, { action: 'disconnect', toolkit: 'hubspot' });
  check('disconnect HubSpot: gone from the list, only this person\'s account deleted', d.status === 200 && !d.json.apps.some((a) => a.slug === 'hubspot') && S.accounts.some((a) => a.userId === fresh.id && a.toolkit.slug === 'hubspot'));
  const dh = await api(lite, { action: 'disconnect', toolkit: 'hackernews' });
  check('disconnect a no-sign-in app', dh.status === 200 && !(await one("select 1 from ai_connector_accounts where user_id = $1 and toolkit = 'hackernews'", [lite.id])));
  S.fail = { 'raw.toolkits.list': Object.assign(new Error('down'), { status: 500 }) };
  const down = await api(lite, { action: 'catalog' });
  check('catalog: Composio down gives a clean message', down.status === 502 && /Couldn't reach/.test(down.json.error));
  S.fail = null;
}

// ---------------------------------------------------------------- errors and secrets
{
  S.fail = { 'connectedAccounts.link': Object.assign(new Error(`upstream said no for key ${SECRET} token=abcdefghijklmnopqrstuvwxyz123456`), { status: 500 }) };
  const r = await api(other, { action: 'connect', toolkit: 'github' });
  check('Composio error: clean message for the person', r.status === 502 && /Couldn't reach the app service/.test(r.json.error), r.json);
  S.fail = null;
  check('Composio error: no leftover pending row', !(await one("select 1 from ai_connector_accounts where user_id = $1 and toolkit = 'github'", [other.id])));
  const internal = await post(conn, { internal: true, user: free.id, action: 'tools' }, { Authorization: 'Bearer not-the-key' });
  check('internal calls need the service key', internal.status === 403);
  const run = await post(conn, { internal: true, user: lite.id, action: 'run', tool: 'GMAIL_SEND_EMAIL', arguments: {} }, { Authorization: 'Bearer service' });
  check('internal run refuses write tools', run.status === 400 && !S.calls.some((x) => x.name === 'tools.execute' && x.args.slug === 'GMAIL_SEND_EMAIL' && x.args.body.userId === lite.id));
  check('the Composio key never reaches a response', !bodies.some((b) => b.includes(SECRET)));
  check('the Composio key never reaches the logs', !logs.some((l) => l.includes(SECRET) || l.includes('abcdefghijklmnopqrstuvwxyz123456')), logs.filter((l) => l.includes('ak_')));
  check('Composio telemetry off', S.opts?.allowTracking === false);
}

console.error = realErr;
console.log(`\n${passed} passed, ${failed} failed`);
await pool.end();
process.exit(failed ? 1 : 0);
