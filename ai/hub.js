// Sign in (Google or email) for the other Aurora pages (home page, Aurora Bar, Aurora Browser, HypeCraft, admin).
// Those pages send people to /ai/?return=<page>&from=<site>. This page asks for Google or email and password (the same
// Primegram X accounts, through Primegram's own Google sign-in), then asks Primegram for a one-time code that only this
// browser can trade for a key, because only it holds the secret the sign-in started with. The key then goes back to
// the page that asked, in the address fragment (never sent to a server).
// Aurora AI itself signs in with the Primegram account directly; this script only handles the hand-off and then gets
// out of the way. When it is busy it sets window.__auroraHub so the Aurora app does not start underneath it.
(() => {
  const SITE = 'https://auroraprime.co.ke';
  const MAIN = [SITE, 'https://aurora-empire.vercel.app'];
  const ORIGINS = [...MAIN, 'https://www.auroraprime.co.ke'];
  const BASE = 'https://nrtvvddlnreqskzqksss.supabase.co';
  const KEY = 'sb_publishable_162c4qCCxAvlUjAXeczauw_ir2m2XwI'; // public by design
  // Only these fixed places, never an address taken from the link.
  const BACK = { browser: '/browser/', home: '/?skip=1', bar: '/bar/', hypecraft: '/hypecraft/', 'hypecraft-app': '', blocktown: '/blocktown/', 'blocktown-app': '' };
  // The HypeCraft and BlockTown Stories Android apps sign in here in the phone's browser (Google refuses to sign in inside apps), then the key
  // goes back to that app only: Android delivers an intent link with a package name to that one app.
  const APPS = { 'hypecraft-app': ['HypeCraft', 'hypecraft', 'signin'], 'blocktown-app': ['BlockTown Stories', 'blocktown', 'auth'] };
  const appLink = (scheme, host, account) => `intent://${host}?account=${account}#Intent;scheme=${scheme};package=ke.co.primegramx.${scheme};end`;
  const WAIT = 20 * 60 * 1000;

  const params = new URLSearchParams(location.search);
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const wanted = has(BACK, params.get('return')) ? params.get('return') : '';
  const fromWanted = ORIGINS.includes(params.get('from')) ? params.get('from') : '';
  // Coming back from Google: the session is in the address, and a sign-in this script started is waiting for it.
  const comeback = /^#(access_token|error)=/.test(location.hash) && (() => { try { const p = JSON.parse(localStorage.getItem('ai:signin')); return !!(p && p.google); } catch { return false; } })();
  if (!comeback && !wanted) return; // nothing to hand off: Aurora AI opens as normal

  window.__auroraHub = true;
  const store = {
    get(key, fallback) { try { const v = localStorage.getItem(`ai:${key}`); return v === null ? fallback : JSON.parse(v); } catch { return fallback; } },
    set(key, value) { try { value === null ? localStorage.removeItem(`ai:${key}`) : localStorage.setItem(`ai:${key}`, JSON.stringify(value)); } catch { /* private browsing */ } },
  };
  const valid = a => (a && a.token && a.profile && Date.parse(a.expires_at) > Date.now() ? a : null);
  const base64 = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  const random = n => base64(crypto.getRandomValues(new Uint8Array(n)));

  // A plain screen while the hand-off runs.
  const screen = (text, link) => {
    const paint = () => {
      let box = document.getElementById('hub');
      if (!box) {
        box = document.createElement('main');
        box.id = 'hub';
        box.setAttribute('role', 'status');
        box.style.cssText = 'position:fixed;inset:0;z-index:999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:24px;text-align:center;background:#07061a;color:#fff;font:16px/1.5 system-ui,-apple-system,sans-serif';
        document.body.append(box);
      }
      const orb = document.createElement('img');
      orb.src = '/aurora/orb-rim.webp'; orb.alt = ''; orb.width = 96; orb.height = 96;
      const p = document.createElement('p'); p.textContent = text; p.style.margin = '0';
      box.replaceChildren(orb, p);
      if (link) {
        const a = document.createElement('a');
        a.href = link.href; a.textContent = link.text;
        a.style.cssText = 'color:#000;background:linear-gradient(90deg,#22d3ee,#d946ef);padding:10px 18px;border-radius:999px;font-weight:700;text-decoration:none';
        box.append(a);
      }
    };
    if (document.body) paint(); else document.addEventListener('DOMContentLoaded', paint, { once: true });
  };
  const failed = text => screen(text, { href: '/ai/', text: 'Open Aurora AI' });

  const leaveTo = (key, from) => {
    if (has(APPS, key)) { backToApp(...APPS[key]); return; }
    const to = ORIGINS.includes(from) ? from : location.origin;
    let url = to + BACK[key];
    const got = valid(store.get('account', null));
    if (got) {
      const { token, profile, expires_at } = got;
      url += `#ae-account=${base64(new TextEncoder().encode(JSON.stringify({ token, profile, expires_at })))}`;
    }
    location.replace(url);
  };
  const backToApp = (name, scheme, host) => {
    const got = valid(store.get('account', null));
    if (!got) { failed('That sign-in didn’t finish. Go back to ' + name + ' and try again.'); return; }
    const { token, profile, expires_at } = got;
    const url = appLink(scheme, host, base64(new TextEncoder().encode(JSON.stringify({ token, profile, expires_at }))));
    screen(`Signed in. Opening ${name}…`, { href: url, text: `Back to ${name}` });
    location.href = url; // Chrome may need the tap on the button instead
  };
  const rpc = async (name, body, jwt) => {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 15000);
    try {
      const response = await fetch(`${BASE}/rest/v1/rpc/${name}`, {
        method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json', ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}) }, body: JSON.stringify(body), signal: stop.signal,
      });
      const text = await response.text();
      const answer = text ? JSON.parse(text) : null;
      if (response.ok) return answer;
      throw Object.assign(new Error('refused'), { say: answer?.code === 'P0001' ? answer.message : '' });
    } finally { clearTimeout(timer); }
  };

  const auth = async (path, body) => {
    const response = await fetch(`${BASE}/auth/v1/${path}`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const text = await response.text();
    const answer = text ? JSON.parse(text) : {};
    if (!response.ok) throw Object.assign(new Error('refused'), { say: answer.error_description || answer.msg || answer.message || '' });
    return answer;
  };

  // With a Primegram session in hand: ask for a one-time code, trade it for a key, go back to the page that asked.
  const finish = async (jwt, pending) => {
    try {
      const code = await rpc('connect_approve', { p_app: 'aurora-ai', p_challenge: pending.challenge }, jwt);
      const got = await rpc('connect_exchange', { p_app: 'aurora-ai', p_code: code, p_verifier: pending.verifier });
      if (!got) { failed('That sign-in didn’t finish. Go back and try again.'); return; }
      store.set('signin', null);
      store.set('account', got);
      if (pending.back && has(BACK, pending.back)) leaveTo(pending.back, pending.from); else location.replace('/ai/');
    } catch (error) { failed(error.say || 'That didn’t go through. Check your connection and try again.'); }
  };

  const form = pending => {
    document.getElementById('hub')?.remove();
    const paint = () => {
      const box = document.createElement('main');
      box.id = 'hub';
      box.style.cssText = 'position:fixed;inset:0;z-index:999;overflow:auto;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center;background:#07061a;color:#fff;font:16px/1.5 system-ui,-apple-system,sans-serif';
      const el = (tag, css, text) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text) e.textContent = text; return e; };
      const orb = document.createElement('img'); orb.src = '/aurora/orb-rim.webp'; orb.alt = ''; orb.width = 96; orb.height = 96;
      const title = el('h1', 'margin:0;font-size:20px;letter-spacing:.3em', 'AURORA');
      const lead = el('p', 'margin:0;max-width:320px;color:rgba(255,255,255,.7);font-size:14px', 'Sign in to Aurora Empire with Google or your email. It is the same account as Primegram X.');
      const inner = el('div', 'display:flex;flex-direction:column;gap:12px;width:100%;max-width:320px');
      const field = 'width:100%;box-sizing:border-box;border-radius:16px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.1);color:#fff;padding:12px 16px;font:inherit;font-size:14px';
      const btn = 'border:0;border-radius:999px;padding:12px 16px;font:inherit;font-size:14px;font-weight:700;cursor:pointer';
      let up = false, busy = false;

      const google = el('button', `${btn};background:#fff;color:#000;display:flex;align-items:center;justify-content:center;gap:8px`);
      google.type = 'button';
      google.innerHTML = '<svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
      google.append(document.createTextNode('Continue with Google'));
      google.onclick = () => {
        store.set('signin', { ...pending, google: true, at: Date.now() });
        // Back to this same address: the sign-in's secret is kept per site. It has to be on Supabase's redirect URL list.
        location.assign(`${BASE}/auth/v1/authorize?${new URLSearchParams({ provider: 'google', redirect_to: `${location.origin}/ai/` })}`);
      };

      const f = el('form', 'display:flex;flex-direction:column;gap:12px');
      const name = el('input', field); name.placeholder = 'Your name'; name.autocomplete = 'name'; name.hidden = true;
      const email = el('input', field); email.type = 'email'; email.placeholder = 'Email'; email.autocomplete = 'email'; email.required = true;
      const pass = el('input', field); pass.type = 'password'; pass.placeholder = 'Password'; pass.minLength = 6; pass.required = true; pass.autocomplete = 'current-password';
      const go = el('button', `${btn};background:linear-gradient(90deg,#22d3ee,#d946ef);color:#000`, 'Sign in'); go.type = 'submit';
      const msg = el('p', 'margin:0;font-size:13px;min-height:1em'); msg.setAttribute('role', 'status');
      const say = (t, bad) => { msg.textContent = t; msg.style.color = bad ? '#fda4af' : '#6ee7b7'; };
      const toggle = el('button', 'background:none;border:0;color:rgba(255,255,255,.6);text-decoration:underline;font:inherit;font-size:12px;cursor:pointer', 'New here? Create an account');
      toggle.type = 'button';
      toggle.onclick = () => {
        up = !up; name.hidden = !up; name.required = up;
        go.textContent = up ? 'Create account' : 'Sign in';
        pass.autocomplete = up ? 'new-password' : 'current-password';
        toggle.textContent = up ? 'Have an account? Sign in' : 'New here? Create an account';
        say('');
      };
      f.onsubmit = async e => {
        e.preventDefault();
        if (busy) return;
        busy = true; go.disabled = google.disabled = true; say('');
        try {
          let session;
          if (up) {
            const made = await auth('signup', { email: email.value.trim(), password: pass.value, data: { full_name: name.value.trim() } });
            session = made.access_token ? made : null;
            if (!session) { say('Check your email to confirm your account, then sign in.'); return; }
          } else {
            session = await auth('token?grant_type=password', { email: email.value.trim(), password: pass.value });
          }
          store.set('signin', { ...pending, at: Date.now() });
          screen('Signing you in…');
          await finish(session.access_token, store.get('signin', pending));
        } catch (err) {
          say(err.say === 'Invalid login credentials' ? 'That email and password don’t match an account.' : (err.say || 'That didn’t go through. Check your connection and try again.'), true);
        } finally { busy = false; go.disabled = google.disabled = false; }
      };
      f.append(name, email, pass, go);
      const note = el('p', 'margin:0;max-width:320px;color:rgba(255,255,255,.4);font-size:11px', 'Forgot your password? Reset it at primegramx.co.ke.');
      inner.append(google, f, msg, toggle);
      box.append(orb, title, lead, inner, note);
      document.body.append(box);
      email.focus();
    };
    if (document.body) paint(); else document.addEventListener('DOMContentLoaded', paint, { once: true });
  };

  const start = async (back, from) => {
    try {
      const verifier = random(32), st = random(16);
      const challenge = base64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
      const pending = { verifier, challenge, state: st, at: Date.now(), back, from };
      store.set('signin', pending);
      if (store.get('signin', null)?.state !== st) { failed('This browser isn’t keeping data, so it can’t sign you in. Leave private browsing and try again.'); return; }
      form(pending);
    } catch { failed('This browser is too old to sign in safely.'); }
  };

  // Back from Google.
  const returned = async () => {
    const pending = store.get('signin', null);
    const h = new URLSearchParams(location.hash.slice(1));
    history.replaceState(null, '', location.pathname);
    if (!pending || !pending.google || Date.now() - pending.at > WAIT) { failed('That sign-in didn’t start here, or took too long. Go back and try again.'); return; }
    const jwt = h.get('access_token');
    if (!jwt) { store.set('signin', null); failed(`Google sign-in didn’t finish${h.get('error_description') ? `: ${h.get('error_description').replace(/\+/g, ' ')}` : ''}.`); return; }
    await finish(jwt, pending);
  };

  if (comeback) { screen('Signing you in…'); returned(); return; }
  history.replaceState(null, '', location.pathname);
  // Already signed in: straight back. Otherwise ask how to sign in.
  // The form runs on whichever Aurora address the person is on. It used to move to aurora-empire.vercel.app first, which
  // left people whose network can't reach that address on an error page.
  if (valid(store.get('account', null))) leaveTo(wanted, fromWanted);
  else { store.set('account', null); start(wanted, fromWanted); }
})();
