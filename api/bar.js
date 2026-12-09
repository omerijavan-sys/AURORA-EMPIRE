import { generateText, gateway } from 'ai';
import { createBarHandler } from '../lib/bar-server.js';
import { blobStore } from '../lib/bar-store.js';
import { askAurora, toMessages } from '../lib/aurora-api.js';

const BASE = 'https://nrtvvddlnreqskzqksss.supabase.co';
const KEY = 'sb_publishable_162c4qCCxAvlUjAXeczauw_ir2m2XwI'; // public by design

// Checks the Aurora AI key with Primegram. Null when it is not a working sign-in or the person has no username.
const whoami = async token => {
  const response = await fetch(`${BASE}/rest/v1/rpc/ai_me`, {
    method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_token: token }), signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('primegram');
  const card = await response.json();
  return card?.profile?.username ? { username: card.profile.username } : card ? { username: '' } : null;
};

// 1) Primegram's own Aurora AI (its provider keys live in Primegram's aurora-ai-chat, so none is stored here), using the person's
// Aurora key. 2) The Vercel AI Gateway, when this project has one. BAR_MODEL (comma separated) overrides the gateway models.
const MODELS = (process.env.BAR_MODEL || 'anthropic/claude-sonnet-5.5,anthropic/claude-haiku-5.5,anthropic/claude-sonnet-4.5').split(',').map(m => m.trim()).filter(Boolean);
const fromPrimegram = async ({ token, system, prompt, images }) => {
  const photo = images[0] ? `data:${images[0].type};base64,${images[0].base64}` : '';
  const brief = `${system}\n\n${prompt}`;
  const ask = 'Write the site. Follow the output format exactly: the NOTE line, then the line ---HTML---, then the complete document. Nothing else.';
  return askAurora({ token, messages: toMessages(brief, ask, photo), signal: AbortSignal.timeout(100_000) });
};
const fromGateway = async ({ system, prompt, images, kind }) => {
  let last;
  const messages = [{ role: 'user', content: images.length ? [{ type: 'text', text: prompt }, ...images.map(i => ({ type: 'image', image: i.base64, mediaType: i.type }))] : prompt }];
  for (const id of MODELS) {
    try {
      const { text } = await generateText({ model: gateway(id), system, messages, maxOutputTokens: kind === 'code' ? 12000 : 2800, temperature: 0.85, abortSignal: AbortSignal.timeout(kind === 'code' ? 80_000 : 45_000) });
      if (text) return text;
    } catch (error) { last = error; }
  }
  throw last ?? new Error('no model');
};
const generate = async args => {
  let first;
  if (args.token) {
    try { return await fromPrimegram({ ...args, images: args.images ?? [] }); } catch (error) {
      first = error;
      if (error?.status === 429 || error?.status === 401) throw error; // the person should hear about their limit or sign-in; the gateway will not fix that
    }
  }
  try { return await fromGateway({ ...args, images: args.images ?? [] }); } catch (error) { throw first ?? error; }
};

// AURA_ADMINS: comma-separated Primegram usernames allowed to open /admin/ (set on the Vercel project).
const handle = createBarHandler({ store: blobStore, whoami, generate, admins: String(process.env.AURA_ADMINS ?? '').split(',') });
// GET /api/bar?health=1 : proves storage works (writes and reads a small file and a small picture). No AI is called and nothing private is shown.
const health = async () => {
  const out = { storage: { json: false, binary: false, list: false }, time: new Date().toISOString() };
  try {
    await blobStore.put('health/ping.json', { t: out.time }); out.storage.json = (await blobStore.get('health/ping.json'))?.t === out.time;
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]); await blobStore.putBinary('health/ping.bin', bytes, 'image/jpeg');
    const back = await blobStore.getBinary('health/ping.bin'); out.storage.binary = !!back && back.bytes.length === bytes.length;
    out.storage.list = (await blobStore.list('health/')).length >= 2;
  } catch (error) { out.error = String(error?.message ?? error).slice(0, 160); }
  return new Response(JSON.stringify(out), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
};
export default { fetch: request => (request.method === 'GET' && new URL(request.url).searchParams.has('health') ? health() : handle(request)) };
