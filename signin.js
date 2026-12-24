// Sign in with Google or email, shared by the home page and Aurora Bar.
// Sign-in is a window on this page: Google or email, using Primegram's accounts. Email finishes here. Google comes back through /ai/signin/ (a small page of its own; Google may only return to addresses under /ai/), which hands the
// key back here in the address fragment (never sent to a server); this script stores it and removes it at once.
(() => {
  const AI = 'https://auroraprime.co.ke/ai/';
  const BASE = 'https://nrtvvddlnreqskzqksss.supabase.co';
  const KEY = 'sb_publishable_162c4qCCxAvlUjAXeczauw_ir2m2XwI'; // public by design
  const STORE = 'ae:account';
  const MARK = '#ae-account=';
  const listeners = [];

  const read = () => { try { return JSON.parse(localStorage.getItem(STORE)); } catch { return null; } };
  const write = v => { try { v ? localStorage.setItem(STORE, JSON.stringify(v)) : localStorage.removeItem(STORE); } catch { /* private browsing */ } };
  const valid = a => (a && typeof a.token === 'string' && a.token.length <= 100 && a.profile && typeof a.profile === 'object' && Date.parse(a.expires_at) > Date.now() ? a : null);

  // Takes the key out of the address. True if there was a good one.
  const arrive = () => {
    if (!location.hash.startsWith(MARK)) return false;
    let good = false;
    try {
      const b = location.hash.slice(MARK.length).replaceAll('-', '+').replaceAll('_', '/');
      const text = new TextDecoder().decode(Uint8Array.from(atob(b), c => c.charCodeAt(0)));
      const got = JSON.parse(text);
      if (valid(got)) { write({ token: got.token, profile: { username: got.profile.username, display_name: got.profile.display_name, avatar_url: got.profile.avatar_url, is_verified: !!got.profile.is_verified }, expires_at: got.expires_at }); good = true; }
    } catch { /* ignore a damaged link */ }
    history.replaceState(null, '', location.pathname + location.search);
    return good;
  };
  arrive();

  const account = () => valid(read());
  // ---------- the sign-in window (Google or email, on this page) ----------
  const ORIGINS = ['https://auroraprime.co.ke', 'https://www.auroraprime.co.ke', 'https://aurora-empire.vercel.app'];
  const b64 = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  const random = n => b64(crypto.getRandomValues(new Uint8Array(n)));
  const call = async (url, body, jwt) => {
    const r = await fetch(url, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json', ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}) }, body: JSON.stringify(body) });
    const t = await r.text();
    const a = t ? JSON.parse(t) : null;
    if (!r.ok) throw new Error((a && (a.error_description || a.msg || a.message)) || 'That didn’t go through. Check your connection and try again.');
    return a;
  };
  const GOOGLE = '<svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
  // Straight to Google. Google returns to the sign-in page, which brings them back here.
  const withGoogle = async (ret, say = () => {}) => {
    try {
      const verifier = random(32), state = random(16);
      const challenge = b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
      const origin = ORIGINS.includes(location.origin) ? location.origin : ORIGINS[0];
      localStorage.setItem('ai:signin', JSON.stringify({ verifier, challenge, state, at: Date.now(), back: ret, from: origin, google: true }));
      location.assign(`${BASE}/auth/v1/authorize?${new URLSearchParams({ provider: 'google', redirect_to: `${origin}/ai/signin/?return=${ret}&from=${encodeURIComponent(origin)}` })}`);
    } catch { say('This browser can’t sign you in safely. Try another browser.'); }
  };
  const signIn = (ret = 'home') => {
    if (document.getElementById('ae-signin')) return;
    const el = (tag, css, text) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text) e.textContent = text; return e; };
    const back = el('div', 'position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(5,6,16,.78);backdrop-filter:blur(6px);overflow:auto');
    back.id = 'ae-signin';
    const card = el('div', 'width:100%;max-width:340px;display:flex;flex-direction:column;gap:12px;padding:26px 22px;border-radius:24px;background:#0d0b24;border:1px solid rgba(255,255,255,.14);color:#fff;font:15px/1.5 system-ui,-apple-system,sans-serif;text-align:center');
    card.setAttribute('role', 'dialog'); card.setAttribute('aria-modal', 'true'); card.setAttribute('aria-label', 'Sign in');
    const field = 'width:100%;box-sizing:border-box;border-radius:16px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.1);color:#fff;padding:12px 16px;font:inherit;font-size:14px';
    const btn = 'border:0;border-radius:999px;padding:12px 16px;font:inherit;font-size:14px;font-weight:700;cursor:pointer';
    const close = () => { back.remove(); document.removeEventListener('keydown', esc); };
    const esc = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', esc);
    back.addEventListener('click', e => { if (e.target === back) close(); });

    const head = el('h2', 'margin:0;font-size:20px', 'Sign in');
    const lead = el('p', 'margin:0;color:rgba(255,255,255,.65);font-size:13px', 'Use Google or your email to sign in to Aurora Empire.');
    const google = el('button', `${btn};background:#fff;color:#000;display:flex;align-items:center;justify-content:center;gap:8px`);
    google.type = 'button'; google.innerHTML = GOOGLE; google.append(document.createTextNode('Continue with Google'));
    google.onclick = () => withGoogle(ret, t => say(t, true));
    const f = el('form', 'display:flex;flex-direction:column;gap:12px');
    const name = el('input', field); name.placeholder = 'Your name'; name.autocomplete = 'name'; name.hidden = true;
    const email = el('input', field); email.type = 'email'; email.placeholder = 'Email'; email.autocomplete = 'email'; email.required = true;
    const pass = el('input', field); pass.type = 'password'; pass.placeholder = 'Password'; pass.minLength = 6; pass.required = true; pass.autocomplete = 'current-password';
    const go = el('button', `${btn};background:linear-gradient(90deg,#22d3ee,#d946ef);color:#000`, 'Sign in'); go.type = 'submit';
    const msg = el('p', 'margin:0;font-size:13px;min-height:1em'); msg.setAttribute('role', 'status');
    const say = (t, bad) => { msg.textContent = t; msg.style.color = bad ? '#fda4af' : '#6ee7b7'; };
    const toggle = el('button', 'background:none;border:0;color:rgba(255,255,255,.6);text-decoration:underline;font:inherit;font-size:12px;cursor:pointer', 'New here? Create an account');
    toggle.type = 'button';
    let up = false, busy = false;
    toggle.onclick = () => { up = !up; name.hidden = !up; name.required = up; go.textContent = up ? 'Create account' : 'Sign in'; pass.autocomplete = up ? 'new-password' : 'current-password'; toggle.textContent = up ? 'Have an account? Sign in' : 'New here? Create an account'; say(''); };
    f.onsubmit = async e => {
      e.preventDefault();
      if (busy) return;
      busy = true; go.disabled = google.disabled = true; say(''); const label = go.textContent; go.textContent = up ? 'Creating your account…' : 'Signing in…';
      try {
        let session;
        if (up) {
          const made = await call(`${BASE}/auth/v1/signup`, { email: email.value.trim(), password: pass.value, data: { full_name: name.value.trim() } });
          session = made && made.access_token ? made : null;
          if (!session) { say('Check your email to confirm your account, then sign in.'); return; }
        } else session = await call(`${BASE}/auth/v1/token?grant_type=password`, { email: email.value.trim(), password: pass.value });
        const verifier = random(32);
        const challenge = b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
        const code = await call(`${BASE}/rest/v1/rpc/connect_approve`, { p_app: 'aurora-ai', p_challenge: challenge }, session.access_token);
        const got = await call(`${BASE}/rest/v1/rpc/connect_exchange`, { p_app: 'aurora-ai', p_code: code, p_verifier: verifier });
        if (!valid(got)) throw new Error('That sign-in didn’t finish. Try again.');
        write({ token: got.token, profile: { username: got.profile.username, display_name: got.profile.display_name, avatar_url: got.profile.avatar_url, is_verified: !!got.profile.is_verified }, expires_at: got.expires_at });
        close(); paint(); listeners.forEach(fn => fn(account()));
      } catch (err) {
        say(err.message === 'Invalid login credentials' ? 'That email and password don’t match an account.' : err.message, true);
      } finally { busy = false; go.disabled = google.disabled = false; go.textContent = label; }
    };
    f.append(name, email, pass, go);
    const x = el('button', 'background:none;border:0;color:rgba(255,255,255,.5);font:inherit;font-size:12px;cursor:pointer', 'Cancel'); x.type = 'button'; x.onclick = close;
    card.append(head, lead, google, f, msg, toggle, x);
    back.append(card);
    document.body.append(back);
    email.focus();
  };
  const signOut = async () => {
    const a = read();
    write(null);
    if (a?.token) { try { await fetch(`${BASE}/rest/v1/rpc/ai_sign_out`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_token: a.token }) }); } catch { /* it expires by itself */ } }
    paint();
    listeners.forEach(f => f(null));
  };
  window.AuroraAccount = { get: account, signIn, google: withGoogle, signOut, onChange: f => listeners.push(f) };
  // An Android app that is already open gets its key this way, without loading the page again.
  addEventListener('hashchange', () => { if (arrive()) { paint(); listeners.forEach(f => f(account())); } });

  // ---------- the circle ----------
  const btn = document.getElementById('signin');
  const menu = document.getElementById('acct-menu');
  const ret = btn?.dataset.return || 'home';
  const person = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8.5" r="3.6"/><path d="M4.5 20c.8-4 3.8-6 7.5-6s6.7 2 7.5 6"/></svg>';
  function paint() {
    if (!btn) return;
    const a = account();
    btn.replaceChildren();
    if (!a) {
      btn.classList.remove('on');
      btn.setAttribute('aria-label', 'Sign in');
      btn.setAttribute('aria-expanded', 'false');
      btn.title = 'Sign in';
      btn.innerHTML = person;
      if (menu) menu.hidden = true;
      return;
    }
    const p = a.profile, name = p.display_name || p.username || 'Aurora member';
    btn.classList.add('on');
    btn.setAttribute('aria-label', `Account: ${name}`);
    btn.title = name;
    if (typeof p.avatar_url === 'string' && /^https:\/\//.test(p.avatar_url)) {
      const img = new Image(); img.alt = ''; img.referrerPolicy = 'no-referrer'; img.src = p.avatar_url;
      img.onerror = () => { btn.replaceChildren(document.createTextNode(name[0].toUpperCase())); };
      btn.append(img);
    } else btn.append(document.createTextNode(name[0].toUpperCase()));
    if (menu) {
      menu.replaceChildren();
      const who = document.createElement('p'); who.className = 'who';
      const strong = document.createElement('strong'); strong.textContent = name;
      const small = document.createElement('span'); small.textContent = p.username ? `@${p.username}` : '';
      who.append(strong, small);
      const bar = document.createElement('a'); bar.href = '/bar/'; bar.textContent = 'Aura Code: my websites';
      const out = document.createElement('button'); out.type = 'button'; out.textContent = 'Sign out'; out.onclick = signOut;
      menu.append(who, bar, out);
    }
  }
  if (btn) {
    btn.addEventListener('click', () => {
      if (!account()) { signIn(ret); return; }
      if (!menu) return;
      menu.hidden = !menu.hidden;
      btn.setAttribute('aria-expanded', String(!menu.hidden));
    });
    document.addEventListener('click', e => { if (menu && !menu.hidden && !menu.contains(e.target) && !btn.contains(e.target)) { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); } });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && menu && !menu.hidden) { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); btn.focus(); } });
    paint();
  }
})();
