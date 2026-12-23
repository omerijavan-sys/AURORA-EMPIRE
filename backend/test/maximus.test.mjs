// Maximus Code (Maximus Engine LTE500): the router on its own, then aurora-ai-chat answering with it.
// No real model is called: the providers, Supabase and the catalog are stood in for.
// Run: ESBUILD=/path/to/esbuild/lib/main.js node backend/test/maximus.test.mjs
import path from 'node:path'; import os from 'node:os';
const HERE = path.dirname(new URL(import.meta.url).pathname);
const FN = path.join(HERE, '..', 'functions');
const { build } = await import(process.env.ESBUILD || '/tmp/tools/node_modules/esbuild/lib/main.js');
let passed = 0, failed = 0;
const check = (l, ok, x = '') => { if (ok) { passed++; console.log('ok  ', l); } else { failed++; console.log('FAIL', l, typeof x === 'string' ? x : JSON.stringify(x)); } };

// ---------------------------------------------------------------- the engine on its own
await build({ entryPoints: [`${FN}/_shared/maximus-engine.ts`], bundle: true, format: 'esm', platform: 'node', outfile: `${os.tmpdir()}/maximus-engine.bundle.mjs`, logLevel: 'error' });
const E = await import(`${os.tmpdir()}/maximus-engine.bundle.mjs?${Math.random()}`);
const T = (q, o) => E.classify(q, o).task;
const cases = [
  ['TypeError: cannot read properties of undefined (reading "map") in my React list', undefined, 'debug'],
  ['my login page is not working after I deployed it', undefined, 'debug'],
  ['Why does this loop never end?\n```js\nwhile(i<3){}\n```', undefined, 'debug'],
  ['Plan the architecture for a food delivery app with M-Pesa payments', undefined, 'plan'],
  ['Which database should I use for a chat app, and how should I structure it?', undefined, 'plan'],
  ['Build a full e-commerce website with a cart and checkout in React', undefined, 'ui'],
  ['Write a Python script that renames every photo in a folder by its date', undefined, 'build'],
  ['Create a REST API in Node with Express for a todo list', undefined, 'build'],
  ['Refactor this to use async/await\n```js\nfetch(u).then(r=>r.json())\n```', undefined, 'edit'],
  ['make the button blue and bigger', { codeBefore: true }, 'ui'],
  ['rename the function to loadUsers', { codeBefore: true }, 'edit'],
  ['Explain what a closure is in JavaScript', undefined, 'explain'],
  ['What is the difference between let and const?', undefined, 'explain'],
  ['Design a glassmorphism landing page for my music app', undefined, 'ui'],
  ['regex for a Kenyan phone number', undefined, 'quick'],
  ['what is this error', { photo: true }, 'photo'],
];
for (const [q, o, want] of cases) check(`classify: ${want} for "${q.split('\n')[0].slice(0, 60)}"`, T(q, o) === want, T(q, o));
check('a big build on Lite or Pro is planned first', E.classify('Build a complete social media app with posts, likes, comments and a feed').plan === true);
check('a small build is not planned', E.classify('Write a function that reverses a string').plan === false);
check('debugging is never planned', E.classify('Fix this error in my whole e-commerce platform: TypeError x is undefined').plan === false);

// Free uses only Free-plan models; Lite adds Lite; Pro adds Pro (the plans of the live catalog, Dec 23, 2026)
const PLAN = {
  krypton: 'free', aether: 'free', 'nv-nvidia-nemotron-3-nano-omni-30b-c2a31d': 'free', 'or-meta-llama-llama-4-maverick': 'free', 'deepseek-free': 'free', 'or-meta-muse-ember-1-1': 'free', 'gemini-flash': 'free',
  vortex: 'lite', 'oa-gpt-5-4-mini': 'lite', haiku: 'lite', 'nv-nvidia-nemotron-3-5-super-vl-120b-a12b': 'lite', 'or-mistralai-mistral-large-4-0': 'lite', 'or-moonshotai-kimi-k3-1-pro': 'lite', 'or-qwen-qwen4-max': 'lite',
  'deepseek-r1': 'lite', 'or-x-ai-grok-4-7': 'lite', 'gemini-pro': 'lite', 'or-meta-muse-spark-1-3': 'lite', 'oa-gpt-5-5': 'lite', sonnet: 'lite',
  'nv-nvidia-nemotron-3-ultra-550b-a55b': 'pro', opus: 'pro',
};
const RANK = { free: 0, lite: 1, pro: 2 };
for (const tier of ['free', 'lite', 'pro']) {
  const pool = E.poolOf(tier);
  const outside = pool.filter((id) => !(id in PLAN) || RANK[PLAN[id]] > RANK[tier]);
  check(`${tier}: every model is in the catalog and on the ${tier} plan or below`, outside.length === 0, outside);
  check(`${tier}: every part of the job has models`, Object.values(E.ROUTES[tier]).every((l) => l.length >= 2));
}
check('free has no planning stage', E.PLANNERS.free.length === 0);

// health: passed first (in route order), then untested, failed ones only when nothing else is left
const now = Date.parse('2026-12-23T20:00:00Z');
const H = new Map([['a', { ok: false, tested_at: '2026-12-23T13:47:56Z' }], ['b', { ok: true, tested_at: '2026-12-23T13:47:56Z' }], ['d', { ok: true, tested_at: '2026-12-20T00:00:00Z' }], ['e', { ok: true, tested_at: '2026-12-23T13:47:56Z' }]]);
const all = new Set(['a', 'b', 'c', 'd', 'e']);
check('order: passed first, then untested or stale, failed left out', JSON.stringify(E.order(['a', 'b', 'c', 'd', 'e'], H, all, now)) === JSON.stringify(['b', 'e', 'c', 'd']), E.order(['a', 'b', 'c', 'd', 'e'], H, all, now));
check('order: switched-off models are left out', !E.order(['a', 'b', 'c'], H, new Set(['a', 'c']), now).includes('b'));
check('order: failed models are tried when nothing else is left', JSON.stringify(E.order(['a'], H, all, now)) === '["a"]');

// ---------------------------------------------------------------- aurora-ai-chat with Maximus Code
const out = `${os.tmpdir()}/maximus-chat.bundle.mjs`;
await build({ entryPoints: [`${FN}/aurora-ai-chat/index.ts`], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error',
  plugins: [{ name: 'stub', setup(b) { b.onResolve({ filter: /^https:\/\/esm\.sh\// }, () => ({ path: `${HERE}/stub-supabase.mjs` })); b.onResolve({ filter: /^npm:@anthropic-ai\/sdk/ }, () => ({ path: `${HERE}/stub-anthropic.mjs` })); } }] });
const ENV = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service', GEMINI_API_KEY: 'm', OPENROUTER_API_KEY: 'or', NVIDIA_API_KEY: 'nv', ANTHROPIC_API_KEY: 'an', OPENAI_API_KEY: 'oa', DEEPSEEK_API_KEY: 'ds' };
let handler; globalThis.Deno = { env: { get: (k) => ENV[k] }, serve: (h) => { handler = h; } };
await import(`${out}?${Math.random()}`);

// the live catalog rows the engine reads, and the health test of 13:47Z on Dec 23 (OpenAI, Anthropic, DeepSeek and Gemini Pro failing)
const ROWS = Object.entries({
  krypton: ['Aurora Fast', 'aurora', ''], aether: ['Aurora Auto', 'aurora', ''], vortex: ['Aurora Code', 'aurora', ''],
  'nv-nvidia-nemotron-3-nano-omni-30b-c2a31d': ['Nemotron Nano', 'nvidia', 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning'],
  'or-meta-llama-llama-4-maverick': ['Llama', 'openrouter', 'meta-llama/llama-4-maverick'], 'deepseek-free': ['DeepSeek V', 'openrouter', 'deepseek/deepseek-v4-flash'],
  'or-meta-muse-ember-1-1': ['Muse Ember', 'openrouter', 'meta/muse-ember-1.1'], 'gemini-flash': ['Gemini Flash', 'google', 'gemini-2.5-flash'],
  haiku: ['Claude Haiku', 'anthropic', 'claude-haiku-5-5'], 'nv-nvidia-nemotron-3-5-super-vl-120b-a12b': ['Nemotron Super', 'nvidia', 'nvidia/nemotron-3.5-super-vl-120b-a12b'],
  'or-mistralai-mistral-large-4-0': ['Mistral Large', 'openrouter', 'mistralai/mistral-large-4-0'], 'or-moonshotai-kimi-k3-1-pro': ['Kimi', 'openrouter', 'moonshotai/kimi-k3.1-pro'],
  'or-qwen-qwen4-max': ['Qwen Max', 'openrouter', 'qwen/qwen4-max'], 'deepseek-r1': ['DeepSeek R', 'deepseek', 'deepseek-reasoner'], 'or-x-ai-grok-4-7': ['Grok', 'openrouter', 'x-ai/grok-4.7'],
  'gemini-pro': ['Gemini Pro', 'google', 'gemini-3.1-pro-preview'], 'or-meta-muse-spark-1-3': ['Muse Spark', 'openrouter', 'meta/muse-spark-1.3'], 'oa-gpt-5-5': ['GPT', 'openai', 'gpt-5.5'],
  sonnet: ['Claude Sonnet', 'anthropic', 'claude-sonnet-5-6'], 'nv-nvidia-nemotron-3-ultra-550b-a55b': ['Nemotron Ultra', 'nvidia', 'nvidia/nemotron-3-ultra-550b-a55b'], opus: ['Claude Opus', 'anthropic', 'claude-opus-5-6'],
}).map(([id, [name, provider, provider_model]]) => ({ id, name, provider, provider_model, enabled: true }));
const DOWN = new Set(['haiku', 'sonnet', 'opus', 'oa-gpt-5-5', 'deepseek-r1', 'gemini-pro']);
const tested = new Date(Date.now() - 6 * 3600 * 1000).toISOString();
const HEALTH = ROWS.map((r) => ({ model_id: r.id, ok: !DOWN.has(r.id), tested_at: tested }));
let charge, refunds = [], reads = [];
globalThis.__mockClient = () => ({
  auth: { getUser: async () => ({ data: { user: { id: '123e4567-e89b-42d3-a456-426614174000' } }, error: null }) },
  rpc: async (name, args) => {
    if (name === 'ai_credit_charge') return { data: charge(args), error: null };
    if (name === 'ai_credit_refund') { refunds.push(args); return { data: { ok: true }, error: null }; }
    return { data: null, error: null };
  },
  from: (t) => ({ select: () => ({
    in: async (_c, ids) => { reads.push([t, ids]); return t === 'ai_models' ? { data: ROWS.filter((r) => ids.includes(r.id)), error: null } : { data: HEALTH.filter((h) => ids.includes(h.model_id)), error: null }; },
    eq: () => ({ maybeSingle: async () => ({ data: null }) }),
  }) }),
});
const CH = (model, cost, plan) => () => ({ ok: true, tx: 9, cost, model, model_name: { 'maximus-free': 'Maximus Code Free', 'maximus-lite': 'Maximus Code Lite', 'maximus-pro': 'Maximus Code Pro' }[model], provider: 'aurora', provider_model: '', kind: 'chat', plan, features: plan === 'pro' ? ['connectors'] : [], admin: false, available: 100, plan_left: 100, topup_credits: 0, period_credits: 100 });
const sse = (parts) => new Response(new ReadableStream({ start(c) { const e = new TextEncoder(); for (const p of parts) c.enqueue(e.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: p } }] })}\n\n`)); c.enqueue(e.encode('data: [DONE]\n\n')); c.close(); } }), { status: 200 });
let calls = [], reply = () => sse(['```js\n', 'ok\n```']);
globalThis.fetch = async (url, init) => {
  url = String(url);
  if (url.includes('duckduckgo')) return new Response('');
  const body = JSON.parse(init.body); calls.push({ url, model: body.model, system: body.messages?.[0]?.content ?? '' });
  return reply(url, body);
};
globalThis.__anthropicCalls = []; globalThis.__anthropicReply = new Error('400 credit balance is too low');
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const SESSION = { Authorization: `Bearer ${b64({ alg: 'HS256' })}.${b64({ sub: 'u' })}.sig` };
const ask = async (model, content, extra = {}) => {
  calls = []; globalThis.__anthropicCalls = [];
  const r = await handler(new Request('https://f/x', { method: 'POST', headers: { 'content-type': 'application/json', ...SESSION }, body: JSON.stringify({ model, messages: [{ role: 'user', content }], ...extra }) }));
  const text = await r.text();
  const ev = text.split('\n').filter((l) => l.startsWith('data: {')).map((l) => JSON.parse(l.slice(6)));
  return { r, text, route: ev.find((e) => e.maximus)?.maximus ?? null, answer: ev.map((e) => e.choices?.[0]?.delta?.content ?? '').join('') };
};
const FREE_MODELS = new Set(['nvidia/nemotron-3-nano-omni-30b-a3b-reasoning', 'meta-llama/llama-4-maverick', 'deepseek/deepseek-v4-flash', 'meta/muse-ember-1.1', 'gemini-2.5-flash']);

charge = CH('maximus-free', 2, 'free');
let a = await ask('maximus-free', 'My Flask app crashes with KeyError: user_id when I log in');
check('free, debugging: answered and routed', a.r.status === 200 && a.route?.task === 'debug' && a.route?.tier === 'free', a.route);
check('free, debugging: Nemotron Nano (reasoning) goes first', calls[0]?.model === 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning' && a.route?.model === 'Nemotron Nano', calls.map((c) => c.model));
check('free, debugging: the coding model is told its part of the job', /Maximus Code Free/.test(calls[0]?.system) && /debugging/i.test(calls[0]?.system) && /root cause/.test(calls[0]?.system));
check('free: no planning stage', calls.length === 1);
reply = (url, body) => body.model === 'deepseek/deepseek-v4-flash' ? new Response('{"error":{"message":"busy"}}', { status: 503 }) : sse(['done']);
a = await ask('maximus-free', 'Write a Python script that renames photos by date');
check('free, new code: DeepSeek V first, then the next free model when it fails', calls[0]?.model === 'deepseek/deepseek-v4-flash' && calls[1]?.model === 'gemini-2.5-flash' && a.route?.model === 'Gemini Flash', calls.map((c) => c.model));
check('free: only Free-plan models before Aurora Auto', calls.every((c) => FREE_MODELS.has(c.model) || /groq|pollinations/.test(c.url)));
check('free: no refund when a later model answers', refunds.length === 0);
reply = () => sse(['x']);

charge = CH('maximus-pro', 15, 'pro');
a = await ask('maximus-pro', 'Why does this throw TypeError: x is not a function?\n```js\nconst x = 1; x();\n```');
check('pro, debugging: Opus and DeepSeek R (failing their last test) are skipped, Qwen Max answers', calls[0]?.model === 'qwen/qwen4-max' && globalThis.__anthropicCalls.length === 0 && a.route?.model === 'Qwen Max', calls.map((c) => c.model));

charge = CH('maximus-lite', 5, 'lite');
reply = (url, body) => sse([body.messages[0].content.includes('planning stage') ? '1. index.html: the page\n2. app.js: posts, likes and comments kept in localStorage\n3. styles.css: layout and dark mode\n4. Edge cases: empty feed, long posts' : 'CODE']);
a = await ask('maximus-lite', 'Build a complete social media app with posts, likes, comments and a feed, in plain JavaScript');
check('lite, big build: a planner (Qwen Max) writes the plan first', calls[0]?.model === 'qwen/qwen4-max' && /planning stage/.test(calls[0]?.system), calls.map((c) => c.model));
check('lite, big build: Kimi writes the code from the plan', calls[1]?.model === 'moonshotai/kimi-k3.1-pro' && /Plan:\n1\. index\.html/.test(calls[1]?.system) && /plan by Qwen Max/.test(calls[1]?.system));
check('lite, big build: the app is told the part, the model and the planner', a.route?.task === 'build' && a.route?.model === 'Kimi' && a.route?.planner === 'Qwen Max' && a.answer === 'CODE', a.route);
reply = (url, body) => body.messages[0].content.includes('planning stage') ? new Response('', { status: 402 }) : sse(['CODE']);
a = await ask('maximus-lite', 'Build a complete social media app with posts, likes, comments and a feed, in plain JavaScript');
check('lite: when no planner answers, the code is written without a plan', a.answer === 'CODE' && a.route?.planner === null && !/Plan:/.test(calls.at(-1)?.system));
reply = () => sse(['x']);
a = await ask('maximus-lite', 'Explain what a closure is in JavaScript');
check('lite, explaining: Mistral Large', calls[0]?.model === 'mistralai/mistral-large-4-0' && a.route?.task === 'explain');
reply = () => sse(['x']);
a = await ask('maximus-lite', [{ type: 'text', text: 'what does this error mean' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,iVBORw0KGgo=' } }]);
check('lite, screenshot: a vision model (Gemini Pro failing, so Nemotron Super)', calls[0]?.model === 'nvidia/nemotron-3.5-super-vl-120b-a12b' && a.route?.task === 'photo', calls.map((c) => c.model));
check('the catalog and health are read for the tier\'s models only', reads.every(([, ids]) => ids.length <= 25));

// the 6-hourly model test checks Maximus Code the way it answers a request for new code
{
  let saved = null; const keep0 = globalThis.__mockClient;
  globalThis.__mockClient = (...x) => { const c = keep0(...x); return { ...c, rpc: async (n, args) => { if (n === '_ai_model_health_save') { saved = args.p_results; return { data: 1, error: null }; } return c.rpc(n, args); },
    from: (t) => ({ select: () => ({ in: async (_c, ids) => t === 'ai_models' && ids.length === 1 && ids[0].startsWith('maximus') ? { data: [{ id: ids[0], provider: 'aurora', provider_model: '' }], error: null } : c.from(t).select().in(_c, ids) }) }) }; };
  calls = []; reply = () => sse(['OK']);
  const r = await handler(new Request('https://f/x', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer service' }, body: JSON.stringify({ action: 'health', models: ['maximus-pro'] }) }));
  const j = await r.json();
  check('model test: Maximus Code Pro answers through its new-code route (Claude Sonnet failing, so GPT failing, so Kimi)', j.results?.[0]?.ok === true && calls[0]?.model === 'moonshotai/kimi-k3.1-pro' && saved?.[0]?.id === 'maximus-pro', { j, calls: calls.map((c) => c.model) });
  globalThis.__mockClient = keep0; reply = () => sse(['x']);
}
// the catalog can't be read: Aurora Auto's models answer, nothing breaks
const keep = globalThis.__mockClient;
globalThis.__mockClient = (...x) => ({ ...keep(...x), from: () => ({ select: () => ({ in: async () => ({ data: null, error: { message: 'down' } }), eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) });
a = await ask('maximus-lite', 'Write a function that reverses a string');
check('catalog down: still answers (Aurora Auto models), without routing info', a.r.status === 200 && a.answer === 'x' && a.route === null);
globalThis.__mockClient = keep;

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
