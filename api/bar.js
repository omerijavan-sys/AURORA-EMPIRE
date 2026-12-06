import { generateText, gateway } from 'ai';
import { createBarHandler } from '../lib/bar-server.js';
import { blobStore } from '../lib/bar-store.js';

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

// No key is stored here: Vercel signs the project into the AI Gateway. BAR_MODEL (comma separated) overrides the list.
const MODELS = (process.env.BAR_MODEL || 'anthropic/claude-sonnet-5.5,anthropic/claude-sonnet-5-5,anthropic/claude-haiku-5.5,openai/gpt-5-mini').split(',').map(m => m.trim()).filter(Boolean);
const generate = async ({ system, prompt, images = [] }) => {
  let last;
  const messages = [{ role: 'user', content: images.length ? [{ type: 'text', text: prompt }, ...images.map(i => ({ type: 'image', image: i.base64, mediaType: i.type }))] : prompt }];
  for (const id of MODELS) {
    try {
      const { text } = await generateText({ model: gateway(id), system, messages, maxOutputTokens: 2800, temperature: 0.85, abortSignal: AbortSignal.timeout(45000) });
      if (text) return text;
    } catch (error) { last = error; }
  }
  throw last ?? new Error('no model');
};

const handle = createBarHandler({ store: blobStore, whoami, generate });
export default { fetch: request => handle(request) };
