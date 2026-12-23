// aurora-ai-models and _shared/aurora-ai-models.ts: provider lists read with stand-in provider answers.
// ESBUILD=…/esbuild/lib/main.js node backend/test/models_sync.test.mjs
import path from 'node:path';
const HERE = path.dirname(new URL(import.meta.url).pathname);
const ESBUILD = process.env.ESBUILD || '/tmp/esb/node_modules/esbuild/lib/main.js';
const FN = path.join(HERE, '..', 'functions');
const { build } = await import(ESBUILD);
let passed = 0, failed = 0; const check = (l, ok, x = '') => { if (ok) passed++; else { failed++; console.log('FAIL', l, x); } };
const bundle = async (entry, out) => {
  await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error',
    plugins: [{ name: 'stub', setup(b) { b.onResolve({ filter: /^https:\/\/esm\.sh\// }, () => ({ path: `${HERE}/stub-supabase.mjs` })); } }] });
  return import(out + '?' + Math.random());
};

// ---------- the pure helpers ----------
const M = await bundle(`${FN}/_shared/aurora-ai-models.ts`, `${HERE}/aurora-ai-models-shared.bundle.mjs`);
const ID = /^[a-z0-9][a-z0-9-]{1,40}$/;
check('id from a Claude model', M.modelId('anthropic', 'claude-sonnet-4-6') === 'cl-claude-sonnet-4-6');
check('id from an OpenRouter model', M.modelId('openrouter', 'deepseek/deepseek-v4-flash:free') === 'or-deepseek-deepseek-v4-flash-free');
const long = M.modelId('nvidia', 'nvidia/llama-3.3-nemotron-super-49b-v1.5-instruct-extra-long');
check('long ids are shortened and still valid', ID.test(long) && long.length <= 41, long);
check('long ids stay unique', long !== M.modelId('nvidia', 'nvidia/llama-3.3-nemotron-super-49b-v1.5-instruct-extra-longer'));
check('names: GPT', M.prettyName('gpt-4.1-mini') === 'GPT-4.1 mini');
check('names: Nvidia', M.prettyName('meta/llama-3.3-70b-instruct') === 'Llama 3.3 70b instruct');
check('names: DeepSeek', M.prettyName('deepseek-reasoner') === 'DeepSeek reasoner');
const c = (p, id, price, free) => { const t = M.classify(p, id, price, free); return `${t.plan}/${t.credits}`; };
check('Haiku is Free, 1', c('anthropic', 'claude-haiku-5-5') === 'free/1');
check('Sonnet is Lite, 5', c('anthropic', 'claude-sonnet-5-6') === 'lite/5');
check('Opus is Pro, 20', c('anthropic', 'claude-opus-5-6') === 'pro/20');
check('Fable is Ultra, 50', c('anthropic', 'claude-fable-5-2') === 'ultra/50');
check('Gemini Flash is Free', c('google', 'gemini-2.5-flash') === 'free/1');
check('Gemini Pro is Lite, 5', c('google', 'gemini-2.5-pro') === 'lite/5');
check('GPT mini is Lite, 1', c('openai', 'gpt-4o-mini') === 'lite/1');
check('GPT-5 is Pro, 20', c('openai', 'gpt-5') === 'pro/20' && c('openai', 'o3') === 'pro/20');
check('Grok mini is Lite', c('xai', 'grok-3-mini') === 'lite/1');
check('Groq and Nvidia are Free', c('groq', 'llama-3.3-70b-versatile') === 'free/1' && c('nvidia', 'meta/llama-3.1-405b-instruct') === 'free/1');
check('OpenRouter free is Free', c('openrouter', 'x/y:free', 0, true) === 'free/1');
check('OpenRouter by price', c('openrouter', 'a/cheap', 0.6) === 'lite/1' && c('openrouter', 'a/mid', 15) === 'lite/5' && c('openrouter', 'a/big', 25) === 'pro/20' && c('openrouter', 'a/huge', 75) === 'ultra/50');

// ---------- each provider's list ----------
const answers = {
  'api.anthropic.com': (u) => u.includes('after_id') ? { data: [{ id: 'claude-opus-5-6', display_name: 'Claude Opus 5.6' }], has_more: false }
    : { data: [{ id: 'claude-haiku-5-5', display_name: 'Claude Haiku 5.5' }, { id: 'claude-sonnet-5-6', display_name: 'Claude Sonnet 5.6' }], has_more: true, last_id: 'claude-sonnet-5-6' },
  'api.openai.com': () => ({ data: ['gpt-5', 'gpt-5-mini', 'gpt-4o', 'gpt-4o-2024-05-13', 'gpt-4o-realtime-preview', 'gpt-4o-mini-tts', 'o3', 'o3-pro', 'text-embedding-3-small', 'dall-e-3', 'whisper-1', 'gpt-image-1', 'gpt-5-codex', 'chatgpt-4o-latest', 'davinci-002'].map((id) => ({ id })) }),
  'generativelanguage.googleapis.com': () => ({ models: [
    { name: 'models/gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-2.5-pro', displayName: 'Gemini 2.5 Pro', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-embedding-001', displayName: 'Embedding', supportedGenerationMethods: ['embedContent'] },
    { name: 'models/gemini-2.5-flash-image', displayName: 'Nano Banana', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemma-3-27b-it', displayName: 'Gemma 3 27B', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-2.5-flash-preview-tts', displayName: 'TTS', supportedGenerationMethods: ['generateContent'] }] }),
  'api.x.ai': () => ({ data: ['grok-4', 'grok-3-mini', 'grok-2-image-1212', 'grok-imagine-video'].map((id) => ({ id })) }),
  'openrouter.ai': () => ({ data: [
    { id: 'deepseek/deepseek-v4-flash:free', name: 'DeepSeek: V4 Flash (free)', pricing: { prompt: '0', completion: '0' }, architecture: { output_modalities: ['text'] } },
    { id: 'anthropic/claude-opus-4.8', name: 'Anthropic: Claude Opus 4.8', pricing: { prompt: '0.000005', completion: '0.000025' }, architecture: { output_modalities: ['text'] } },
    { id: 'openrouter/auto', name: 'Auto', pricing: { prompt: '-1', completion: '-1' }, architecture: { output_modalities: ['text'] } },
    { id: 'black-forest-labs/flux', name: 'Flux', pricing: { prompt: '0', completion: '0' }, architecture: { output_modalities: ['image'] } }] }),
  'integrate.api.nvidia.com': () => ({ data: ['meta/llama-3.3-70b-instruct', 'nvidia/nv-embedqa-e5-v5', 'nvidia/llama-3.1-nemoguard-8b-content-safety', 'deepseek-ai/deepseek-r1'].map((id) => ({ id })) }),
  'api.groq.com': () => ({ data: [{ id: 'llama-3.3-70b-versatile', active: true }, { id: 'whisper-large-v3', active: true }, { id: 'old-model', active: false }] }),
  'api.deepseek.com': () => ({ data: [{ id: 'deepseek-chat' }, { id: 'deepseek-reasoner' }] }),
};
const seen = [];
const get = async (url, headers) => { seen.push({ url, headers }); const a = answers[new URL(url).host]; if (!a) throw new Error('no ' + url); return a(url); };
const ids = async (p) => (await M.listProvider(p, 'k', get)).map((m) => m.provider_model);
check('Claude: every page', JSON.stringify(await ids('anthropic')) === JSON.stringify(['claude-haiku-5-5', 'claude-sonnet-5-6', 'claude-opus-5-6']));
check('Claude: key in x-api-key', seen.some((s) => s.url.includes('anthropic') && s.headers['x-api-key'] === 'k' && s.headers['anthropic-version']));
check('OpenAI: chat models only, no snapshots or Responses-only ones', JSON.stringify(await ids('openai')) === JSON.stringify(['gpt-5', 'gpt-5-mini', 'gpt-4o', 'o3', 'chatgpt-4o-latest']), JSON.stringify(await ids('openai')));
check('Gemini: chat models only', JSON.stringify(await ids('google')) === JSON.stringify(['gemini-2.5-flash', 'gemini-2.5-pro']), JSON.stringify(await ids('google')));
check('Gemini: key in a header, not the address', seen.some((s) => s.url.includes('generativelanguage') && s.headers['x-goog-api-key'] === 'k' && !s.url.includes('key=')));
check('Grok: no picture models', JSON.stringify(await ids('xai')) === JSON.stringify(['grok-4', 'grok-3-mini']));
const or = await M.listProvider('openrouter', 'k', get);
check('OpenRouter: text models, no auto router', JSON.stringify(or.map((m) => m.provider_model)) === JSON.stringify(['deepseek/deepseek-v4-flash:free', 'anthropic/claude-opus-4.8']));
check('OpenRouter: free and priced', or[0].min_plan === 'free' && or[0].credits === 1 && or[1].min_plan === 'pro' && or[1].credits === 20 && or[0].tagline.startsWith('Free'), JSON.stringify(or));
check('Nvidia: chat models only', JSON.stringify(await ids('nvidia')) === JSON.stringify(['meta/llama-3.3-70b-instruct', 'deepseek-ai/deepseek-r1']));
check('Groq: active chat models', JSON.stringify(await ids('groq')) === JSON.stringify(['llama-3.3-70b-versatile']));
check('DeepSeek: both', JSON.stringify(await ids('deepseek')) === JSON.stringify(['deepseek-chat', 'deepseek-reasoner']));
for (const p of M.PROVIDERS) for (const m of await M.listProvider(p, 'k', get)) check(`${p}: valid row ${m.id}`, ID.test(m.id) && m.name && ['free', 'lite', 'pro', 'ultra', 'max'].includes(m.min_plan) && m.credits >= 1);

// ---------- the function ----------
let handler; const env = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service', ANTHROPIC_API_KEY: 'ak', OPENROUTER_API_KEY: 'ok' };
globalThis.Deno = { env: { get: (k) => env[k] }, serve: (h) => { handler = h; } };
await bundle(`${FN}/aurora-ai-models/index.ts`, `${HERE}/aurora-ai-models.bundle.mjs`);
let rpcs = [], claim = true, adminOk = true, healthClaim = false;
const featured = { data: [{ id: 'krypton' }, { id: 'opus' }], error: null };
globalThis.__mockClient = (url, key) => ({ from: () => ({ select: () => ({ not: () => ({ eq: async () => featured }) }) }), rpc: async (name, args) => {
  rpcs.push({ name, args, key });
  if (name === '_ai_models_sync_claim') return { data: claim, error: null };
  if (name === '_ai_model_health_claim') return { data: healthClaim, error: null };
  if (name === 'ai_admin_model_providers') return adminOk ? { data: {}, error: null } : { data: null, error: { message: 'Admins only' } };
  return { data: { saved: 1 }, error: null };
} });
const realFetch = globalThis.fetch;
let healthCalls = [];
globalThis.fetch = async (url, init) => {
  if (String(url).endsWith('/functions/v1/aurora-ai-chat')) { healthCalls.push({ auth: init.headers.Authorization, body: JSON.parse(init.body) }); return new Response(JSON.stringify({ results: [{ id: 'krypton', ok: true }] }), { status: 200 }); }
  const host = new URL(String(url)).host; const a = answers[host]; if (!a) return new Response('no', { status: 404 }); return new Response(JSON.stringify(a(String(url))), { status: 200 });
};
const post = (body, headers = {}) => handler(new Request('https://f/x', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }));

let r = await post({ action: 'ping' }); let d = await r.json();
const saves = rpcs.filter((x) => x.name === '_ai_models_sync_save');
check('ping starts a sync', r.status === 200 && d.started === true);
check('every provider is saved', saves.length === 8, saves.length);
check('providers with a key are read', saves.find((x) => x.args.p_provider === 'anthropic').args.p_models.length === 3 && saves.find((x) => x.args.p_provider === 'openrouter').args.p_ok === true);
check('providers without a key are marked so', saves.filter((x) => !x.args.p_has_key).length === 6 && saves.find((x) => x.args.p_provider === 'openai').args.p_has_key === false);
check('no key goes to the database', !JSON.stringify(saves).includes('"ak"') && !JSON.stringify(saves).includes('"ok"'));
check('sync marked done', rpcs.some((x) => x.name === '_ai_models_sync_done'));
check('claimed without force', rpcs.find((x) => x.name === '_ai_models_sync_claim').args.p_force === false);
rpcs = []; claim = false;
d = await (await post({ action: 'ping' })).json();
check('fresh list: ping does nothing', d.started === false && !rpcs.some((x) => x.name === '_ai_models_sync_save'));

// a provider that fails keeps its list
claim = true; rpcs = [];
answers['openrouter.ai'] = () => { throw new Error('down'); };
const orig = globalThis.fetch;
globalThis.fetch = async (url, init) => String(url).includes('openrouter') ? new Response('err', { status: 503 }) : orig(url, init);
await (await post({ action: 'ping' })).json();
const orSave = rpcs.find((x) => x.name === '_ai_models_sync_save' && x.args.p_provider === 'openrouter');
check('failed provider saved as not ok, with the reason', orSave.args.p_ok === false && /503/.test(orSave.args.p_error) && orSave.args.p_models.length === 0, JSON.stringify(orSave.args));

// admin refresh
rpcs = [];
r = await post({ action: 'sync' });
check('refresh needs a session', r.status === 401);
adminOk = false;
r = await post({ action: 'sync' }, { Authorization: 'Bearer a.b.c' });
check('refresh is for admins only', r.status === 403 && !rpcs.some((x) => x.name === '_ai_models_sync_claim'));
adminOk = true; claim = false;
r = await post({ action: 'sync' }, { Authorization: 'Bearer a.b.c' });
check('refresh waits if one just ran', r.status === 429);
claim = true;
r = await post({ action: 'sync' }, { Authorization: 'Bearer a.b.c' }); d = await r.json();
check('admin refresh answers per provider', r.status === 200 && d.ok && d.providers.length === 8 && d.providers.find((p) => p.provider === 'anthropic').models === 3, JSON.stringify(d));
check('admin check runs as the admin', rpcs.find((x) => x.name === 'ai_admin_model_providers').key === 'anon');
check('admin refresh claims with force', rpcs.find((x) => x.name === '_ai_models_sync_claim').args.p_force === true);
// the picker's models are tested every 6 hours, and on an admin's word
rpcs = []; claim = false; healthClaim = true; healthCalls = [];
d = await (await post({ action: 'ping' })).json();
check('stale test: ping starts one', d.started === true && healthCalls.length === 1 && !rpcs.some((x) => x.name === '_ai_models_sync_save'));
check('test asks aurora-ai-chat with the service key for the picks', healthCalls[0].auth === 'Bearer service' && healthCalls[0].body.action === 'health' && JSON.stringify(healthCalls[0].body.models) === '["krypton","opus"]');
healthClaim = false; healthCalls = [];
r = await post({ action: 'test' }, { Authorization: 'Bearer a.b.c' });
check('admin test waits if one just ran', r.status === 429 && !healthCalls.length);
healthClaim = true;
r = await post({ action: 'test' }, { Authorization: 'Bearer a.b.c' }); d = await r.json();
check('admin test answers with the results', r.status === 200 && d.results.length === 1 && d.results[0].ok === true);
adminOk = false;
r = await post({ action: 'test' }, { Authorization: 'Bearer a.b.c' });
check('admin test is for admins only', r.status === 403);
adminOk = true; healthClaim = false;
r = await post({ action: 'nope' });
check('unknown action refused', r.status === 400);
globalThis.fetch = realFetch;

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
