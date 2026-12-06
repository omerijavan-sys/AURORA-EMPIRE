// Sign in with Primegram (Google included), shared by the home page and Aurora Bar.
// The sign-in itself runs on the Aurora AI page, which Primegram is allowed to send people back to. That page hands the
// key back here in the address fragment (never sent to a server); this script stores it and removes it at once.
(() => {
  const AI = 'https://aurora-empire.vercel.app/ai/';
  const BASE = 'https://nrtvvddlnreqskzqksss.supabase.co';
  const KEY = 'sb_publishable_162c4qCCxAvlUjAXeczauw_ir2m2XwI'; // public by design
  const STORE = 'ae:account';
  const MARK = '#ae-account=';
  const listeners = [];

  const read = () => { try { return JSON.parse(localStorage.getItem(STORE)); } catch { return null; } };
  const write = v => { try { v ? localStorage.setItem(STORE, JSON.stringify(v)) : localStorage.removeItem(STORE); } catch { /* private browsing */ } };
  const valid = a => (a && typeof a.token === 'string' && a.token.length <= 100 && a.profile && typeof a.profile === 'object' && Date.parse(a.expires_at) > Date.now() ? a : null);

  if (location.hash.startsWith(MARK)) {
    try {
      const b = location.hash.slice(MARK.length).replaceAll('-', '+').replaceAll('_', '/');
      const text = new TextDecoder().decode(Uint8Array.from(atob(b), c => c.charCodeAt(0)));
      const got = JSON.parse(text);
      if (valid(got)) write({ token: got.token, profile: { username: got.profile.username, display_name: got.profile.display_name, avatar_url: got.profile.avatar_url, is_verified: !!got.profile.is_verified }, expires_at: got.expires_at });
    } catch { /* ignore a damaged link */ }
    history.replaceState(null, '', location.pathname + location.search);
  }

  const account = () => valid(read());
  const signIn = (ret = 'home') => {
    const url = new URL(AI);
    url.searchParams.set('return', ret);
    url.searchParams.set('from', location.origin);
    location.assign(url.toString());
  };
  const signOut = async () => {
    const a = read();
    write(null);
    if (a?.token) { try { await fetch(`${BASE}/rest/v1/rpc/ai_sign_out`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_token: a.token }) }); } catch { /* it expires by itself */ } }
    paint();
    listeners.forEach(f => f(null));
  };
  window.AuroraAccount = { get: account, signIn, signOut, onChange: f => listeners.push(f) };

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
      btn.setAttribute('aria-label', 'Sign in with Primegram');
      btn.setAttribute('aria-expanded', 'false');
      btn.title = 'Sign in with Primegram';
      btn.innerHTML = person;
      if (menu) menu.hidden = true;
      return;
    }
    const p = a.profile, name = p.display_name || p.username || 'Primegram member';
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
      const bar = document.createElement('a'); bar.href = '/#studio'; bar.textContent = 'Aura Code: my websites';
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
