/**
 * Coming back from Google. The sign-in page (/ai/signin/) leaves Google's answer in this tab and opens the app at once; here it is
 * traded for a key while the interface is already there. On a slow connection that is the difference between waiting and working.
 */
const BASE = 'https://nrtvvddlnreqskzqksss.supabase.co/rest/v1/rpc/', KEY = 'sb_publishable_162c4qCCxAvlUjAXeczauw_ir2m2XwI'; // public by design
const NOTE = 'ae:arriving', TRIES = 3;

const note = (): string | null => {
  try {
    const n = JSON.parse(sessionStorage.getItem(NOTE) ?? 'null');
    if (typeof n?.jwt === 'string' && Date.now() - n.at < 20 * 60_000) return n.jwt;
    sessionStorage.removeItem(NOTE);
  } catch { /* private browsing, or damaged */ }
  return null;
};
const forget = () => { try { sessionStorage.removeItem(NOTE); } catch { /* private browsing */ } };

/** The server said no: trying again is of no use. */
export class NotLetIn extends Error {}

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function call<T>(name: string, body: object, jwt?: string): Promise<T> {
  const res = await fetch(BASE + name, { method: 'POST', headers: { apikey: KEY, 'content-type': 'application/json', ...(jwt ? { authorization: `Bearer ${jwt}` } : {}) }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
  if (res.ok) return await res.json() as T;
  const said = await res.json().catch(() => null) as { message?: string } | null;
  throw res.status < 500 && res.status !== 429 ? new NotLetIn(said?.message ?? '') : new Error('busy');
}

async function trade(jwt: string): Promise<AuroraSession> {
  for (let turn = 1; ; turn++) {
    try {
      const verifier = b64(crypto.getRandomValues(new Uint8Array(32)));
      const challenge = b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
      const code = await call<string>('connect_approve', { p_app: 'aurora-ai', p_challenge: challenge }, jwt);
      const got = await call<AuroraSession | null>('connect_exchange', { p_app: 'aurora-ai', p_code: code, p_verifier: verifier });
      if (!got?.token || !got.profile) throw new NotLetIn('');
      return got;
    } catch (e) {
      if (e instanceof NotLetIn || turn >= TRIES) throw e;
      await new Promise((r) => setTimeout(r, 1000 * turn));
    }
  }
}

let going: Promise<void> | null = null;
export const arriving = () => !!going || !!note();
export const leaveArrival = forget;

/** Finishes the sign-in, once. Throws if it cannot; after a lost connection it can be called again. */
export function arrive(): Promise<void> {
  if (going) return going;
  const jwt = note();
  if (!jwt) return Promise.resolve();
  going = trade(jwt).then(({ token, profile, expires_at }) => {
    if (note() !== jwt) return; // signed out meanwhile
    forget();
    going = null; // whoever hears of the key now may ask for the account
    // signin.js takes in keys that come with an address.
    const key = b64(new TextEncoder().encode(JSON.stringify({ token, profile, expires_at })));
    history.replaceState(null, '', `${location.pathname}${location.search}#ae-account=${key}`);
    dispatchEvent(new HashChangeEvent('hashchange'));
  }).catch((e) => { if (e instanceof NotLetIn) forget(); throw e; }).finally(() => { going = null; });
  return going;
}
