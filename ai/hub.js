// Sign in with Primegram for the other Aurora pages (home page, Aurora Bar, Aurora Browser, HypeCraft, admin).
// Those pages send people to /ai/?return=<page>&from=<site>. Primegram asks the person, then sends back a one-time code
// to /ai/#signin&..., which only this browser can trade for a key, because only it holds the secret the sign-in started
// with. The key then goes back to the page that asked, in the address fragment (never sent to a server).
// Aurora AI itself signs in with the Primegram account directly; this script only handles the hand-off and then gets
// out of the way. When it is busy it sets window.__auroraHub so the Aurora app does not start underneath it.
(() => {
  const SITE = 'https://auroraprime.co.ke';
  const MAIN = [SITE, 'https://aurora-empire.vercel.app'];
  const ORIGINS = [...MAIN, 'https://www.auroraprime.co.ke'];
  const CONNECT = 'https://primegramx.co.ke/connect';
  // Primegram sends Aurora AI sign-ins back to this address only, and the secret a sign-in needs is kept per site, so a
  // sign-in asked for anywhere else starts here instead. The key still goes back to the site that asked.
  const RETURNS = 'https://aurora-empire.vercel.app';
  const BASE = 'https://nrtvvddlnreqskzqksss.supabase.co';
  const KEY = 'sb_publishable_162c4qCCxAvlUjAXeczauw_ir2m2XwI'; // public by design
  const ANSWER = '#signin&';
  // Only these fixed places, never an address taken from the link.
  const BACK = { browser: '/browser/', home: '/?skip=1', bar: '/bar/', hypecraft: '/hypecraft/', 'hypecraft-app': '' };
  // The HypeCraft Android app signs in here in the phone's browser (Google refuses to sign in inside apps), then the key
  // goes back to that app only: Android delivers an intent link with a package name to that one app.
  const APP = 'intent://signin?account={}#Intent;scheme=hypecraft;package=ke.co.primegramx.hypecraft;end';
  const WAIT = 20 * 60 * 1000;

  const params = new URLSearchParams(location.search);
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const wanted = has(BACK, params.get('return')) ? params.get('return') : '';
  const fromWanted = ORIGINS.includes(params.get('from')) ? params.get('from') : '';
  if (!location.hash.startsWith(ANSWER) && !wanted) return; // nothing to hand off: Aurora AI opens as normal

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

  // On Android's browser, try the Primegram app first and fall back to the normal page.
  const connectLink = q => {
    const plain = `${CONNECT}?${q}`;
    if (!/Android/i.test(navigator.userAgent) || /;\s*wv\)/.test(navigator.userAgent) || /Aurora\w*Android/.test(navigator.userAgent)) return plain;
    return `intent://primegramx.co.ke/connect?${q}#Intent;scheme=https;package=com.primegram.app;S.browser_fallback_url=${encodeURIComponent(plain)};end`;
  };
  const leaveTo = (key, from) => {
    if (key === 'hypecraft-app') { backToApp(); return; }
    const to = ORIGINS.includes(from) ? from : location.origin;
    let url = to + BACK[key];
    const got = valid(store.get('account', null));
    if (got) {
      const { token, profile, expires_at } = got;
      url += `#ae-account=${base64(new TextEncoder().encode(JSON.stringify({ token, profile, expires_at })))}`;
    }
    location.replace(url);
  };
  const backToApp = () => {
    const got = valid(store.get('account', null));
    if (!got) { failed('That sign-in didn’t finish. Go back to HypeCraft and try again.'); return; }
    const { token, profile, expires_at } = got;
    const url = APP.replace('{}', base64(new TextEncoder().encode(JSON.stringify({ token, profile, expires_at }))));
    screen('Signed in. Opening HypeCraft…', { href: url, text: 'Back to HypeCraft' });
    location.href = url; // Chrome may need the tap on the button instead
  };
  const rpc = async (name, body) => {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 15000);
    try {
      const response = await fetch(`${BASE}/rest/v1/rpc/${name}`, {
        method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: stop.signal,
      });
      const text = await response.text();
      const answer = text ? JSON.parse(text) : null;
      if (response.ok) return answer;
      throw Object.assign(new Error('refused'), { say: answer?.code === 'P0001' ? answer.message : '' });
    } finally { clearTimeout(timer); }
  };

  const start = async (back, from) => {
    try {
      const verifier = random(32), st = random(16);
      const challenge = base64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
      store.set('signin', { verifier, state: st, at: Date.now(), back, from });
      if (store.get('signin', null)?.state !== st) { failed('This browser isn’t keeping data, so it can’t sign you in. Leave private browsing and try again.'); return; }
      location.assign(connectLink(new URLSearchParams({ app: 'aurora-ai', channel: 'web', state: st, challenge })));
    } catch { failed('This browser is too old to sign in safely.'); }
  };

  const finish = async answer => {
    const pending = store.get('signin', null);
    if (!pending || answer.get('state') !== pending.state || Date.now() - pending.at > WAIT) { failed('That sign-in didn’t start here, or took too long. Go back and try again.'); return; }
    store.set('signin', null);
    const back = () => { if (pending.back && has(BACK, pending.back)) { leaveTo(pending.back, pending.from); return true; } return false; };
    if (answer.get('error')) { if (!back()) location.replace('/ai/'); return; }
    try {
      const got = await rpc('connect_exchange', { p_app: 'aurora-ai', p_code: answer.get('code'), p_verifier: pending.verifier });
      if (!got) { failed('That sign-in didn’t finish. Go back and try again.'); return; }
      store.set('account', got);
      if (!back()) location.replace('/ai/');
    } catch (error) { failed(error.say || 'That didn’t go through. Check your connection and try again.'); }
  };

  screen('Signing you in with Primegram…');
  if (location.hash.startsWith(ANSWER)) {
    const answer = new URLSearchParams(location.hash.slice(ANSWER.length));
    history.replaceState(null, '', location.pathname);
    finish(answer);
  } else {
    history.replaceState(null, '', location.pathname);
    // Already signed in: straight back. Otherwise straight to Primegram.
    if (valid(store.get('account', null))) leaveTo(wanted, fromWanted);
    else if (location.origin !== RETURNS && ORIGINS.includes(location.origin)) {
      const q = new URLSearchParams({ return: wanted });
      if (wanted !== 'hypecraft-app') q.set('from', fromWanted || location.origin);
      location.replace(`${RETURNS}/ai/?${q}`);
    } else { store.set('account', null); start(wanted, fromWanted); }
  }
})();
