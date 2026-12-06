// Talks to Primegram's Aurora AI (the aurora-ai-chat function), which holds Primegram's own provider keys.
// The person's Aurora key (from "Sign in with Primegram") is what lets the request through; no provider key lives here.
const BASE = 'https://nrtvvddlnreqskzqksss.supabase.co';
const CHUNK = 7600; // the function refuses a single message over 8000 characters, so long text is sent as several turns

/** Long instructions (and the current site, when changing one) are split into numbered turns; the last turn asks for the work. */
export function toMessages(text, ask, photoUrl) {
  const parts = [];
  for (let i = 0; i < text.length; i += CHUNK) parts.push(text.slice(i, i + CHUNK));
  const out = [];
  parts.forEach((p, i) => {
    out.push({ role: 'user', content: `[context ${i + 1} of ${parts.length}; store it, answer only "Noted."]\n${p}` });
    out.push({ role: 'assistant', content: 'Noted.' });
  });
  out.push({ role: 'user', content: photoUrl ? [{ type: 'text', text: ask }, { type: 'image_url', image_url: { url: photoUrl } }] : ask });
  return out.slice(-29);
}

/** Reads the streamed answer to the end. Throws an Error with .status and .say for the cases a person should be told about. */
export async function askAurora({ token, messages, signal, fetchImpl = fetch }) {
  const response = await fetchImpl(`${BASE}/functions/v1/aurora-ai-chat`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', apikey: 'sb_publishable_162c4qCCxAvlUjAXeczauw_ir2m2XwI' },
    body: JSON.stringify({ messages, token, save: false }), signal,
  });
  if (!response.ok) {
    let say = '';
    try { say = (await response.json())?.error ?? ''; } catch { /* not JSON */ }
    throw Object.assign(new Error(say || `aurora ${response.status}`), { status: response.status, say });
  }
  const reader = response.body.getReader(), dec = new TextDecoder();
  let buf = '', text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith('data: ') || line.slice(6) === '[DONE]') continue;
      try { text += JSON.parse(line.slice(6)).choices?.[0]?.delta?.content ?? ''; } catch { /* not a content line */ }
    }
  }
  return text;
}
