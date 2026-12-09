// PrimeGram Elite: a tiny Supabase client using plain fetch (no library).
// Same database and accounts as PrimeGram X.
const BASE = 'https://nrtvvddlnreqskzqksss.supabase.co';
export const KEY = 'sb_publishable_162c4qCCxAvlUjAXeczauw_ir2m2XwI'; // public by design
const STORE = 'elite:session';

const load = () => { try { return JSON.parse(localStorage.getItem(STORE)); } catch { return null; } };
let session = load();
const save = s => {
  session = s;
  try { s ? localStorage.setItem(STORE, JSON.stringify(s)) : localStorage.removeItem(STORE); } catch { /* private mode */ }
};

/** One request. Throws an Error with .status (0 = no connection) and a message a person can read. */
async function call(path, { method = 'GET', body, token, headers = {} } = {}) {
  const h = { apikey: KEY, ...headers };
  if (body !== undefined) h['Content-Type'] = 'application/json';
  if (token) h.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw Object.assign(new Error('No connection. Check your data and try again.'), { status: 0 });
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const msg = data?.msg || data?.error_description || data?.message || data?.error || `Something went wrong (${res.status})`;
    throw Object.assign(new Error(msg), { status: res.status });
  }
  return data;
}

const keep = d => {
  save({
    access_token: d.access_token,
    refresh_token: d.refresh_token,
    expires_at: d.expires_at || Math.floor(Date.now() / 1000) + d.expires_in,
    user: { id: d.user.id, email: d.user.email },
  });
  return session;
};

let refreshing = null;
/** A valid access token, refreshed when it is about to expire. Null when signed out. */
export async function token() {
  if (!session) return null;
  if (session.expires_at - 60 > Date.now() / 1000) return session.access_token;
  refreshing ||= call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: session.refresh_token } })
    .then(keep, e => { if (e.status === 400 || e.status === 401) save(null); throw e; })
    .finally(() => { refreshing = null; });
  return (await refreshing).access_token;
}

export const user = () => session?.user ?? null;

export async function signIn(email, password) {
  return keep(await call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } }));
}

/** Returns { confirm: true } when the account must be confirmed by email first. */
export async function signUp(name, email, password) {
  const redirect = encodeURIComponent(location.origin + location.pathname);
  const d = await call(`/auth/v1/signup?redirect_to=${redirect}`, { method: 'POST', body: { email, password, data: { full_name: name } } });
  if (d?.access_token) { keep(d); return { confirm: false }; }
  return { confirm: true };
}

export async function signOut() {
  const t = session?.access_token;
  save(null);
  if (t) { try { await call('/auth/v1/logout', { method: 'POST', token: t }); } catch { /* token expires by itself */ } }
}

/** Database (PostgREST) request as the signed-in person, e.g. db('profiles?select=username&limit=5'). */
export async function db(path, opts = {}) {
  return call('/rest/v1/' + path, { ...opts, token: await token() });
}

/** How many rows match, e.g. count('follows?following_id=eq.ID'). Downloads no rows, only the number. */
export async function count(path) {
  const t = await token();
  let res;
  try {
    res = await fetch(`${BASE}/rest/v1/${path}${path.includes('?') ? '&' : '?'}select=id&limit=1`, {
      method: 'HEAD', headers: { apikey: KEY, Prefer: 'count=exact', ...(t ? { Authorization: `Bearer ${t}` } : {}) },
    });
  } catch {
    throw Object.assign(new Error('No connection. Check your data and try again.'), { status: 0 });
  }
  if (!res.ok) throw Object.assign(new Error(`Something went wrong (${res.status})`), { status: res.status });
  const n = Number((res.headers.get('content-range') || '').split('/')[1]);
  return Number.isFinite(n) ? n : 0;
}

/** Call a database function, e.g. rpc('my_function', { p_x: 1 }). */
export const rpc = (name, args = {}) => db('rpc/' + name, { method: 'POST', body: args });

/** Signs in from an email-confirmation link (tokens arrive in the address fragment). */
export function fromLink() {
  if (!location.hash.includes('access_token=')) return;
  const p = new URLSearchParams(location.hash.slice(1));
  const t = p.get('access_token');
  try {
    const claims = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    save({ access_token: t, refresh_token: p.get('refresh_token'), expires_at: Number(p.get('expires_at')) || claims.exp, user: { id: claims.sub, email: claims.email } });
  } catch { /* damaged link: ignore */ }
  history.replaceState(null, '', location.pathname + location.search);
}

export const SUPABASE = BASE;
