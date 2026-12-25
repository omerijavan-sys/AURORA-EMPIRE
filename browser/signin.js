// Neon's sign-in: Google or email, using Primegram's accounts, on this page.
// Google goes straight to Primegram's Google sign-in and comes back to Neon (no stop at Aurora AI). Either way the
// Primegram session is traded for an Aurora AI key, which Neon keeps as "ai:account" (the same key Aurora AI uses).
(function () {
  var BASE = 'https://nrtvvddlnreqskzqksss.supabase.co';
  var KEY = 'sb_publishable_162c4qCCxAvlUjAXeczauw_ir2m2XwI'; // public by design
  var ACCOUNT = 'ai:account', FLAG = 'neon:google';

  var b64 = function (bytes) { return btoa(String.fromCharCode.apply(null, bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  var call = function (url, body, jwt) {
    var headers = { apikey: KEY, 'Content-Type': 'application/json' };
    if (jwt) headers.Authorization = 'Bearer ' + jwt;
    return fetch(url, { method: 'POST', headers: headers, body: JSON.stringify(body) }).then(function (r) {
      return r.text().then(function (t) {
        var a = t ? JSON.parse(t) : null;
        if (!r.ok) throw new Error((a && (a.error_description || a.msg || a.message)) || 'That didn\u2019t go through. Check your connection and try again.');
        return a;
      });
    });
  };
  // Trades a Primegram session for an Aurora AI key and keeps it.
  var finish = function (jwt) {
    var verifier = b64(crypto.getRandomValues(new Uint8Array(32)));
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)).then(function (d) {
      return call(BASE + '/rest/v1/rpc/connect_approve', { p_app: 'aurora-ai', p_challenge: b64(new Uint8Array(d)) }, jwt);
    }).then(function (code) {
      return call(BASE + '/rest/v1/rpc/connect_exchange', { p_app: 'aurora-ai', p_code: code, p_verifier: verifier });
    }).then(function (got) {
      if (!got || !got.token || !got.profile) throw new Error('That sign-in didn\u2019t finish. Try again.');
      var p = got.profile;
      localStorage.setItem(ACCOUNT, JSON.stringify({ token: got.token, profile: { username: p.username, display_name: p.display_name, avatar_url: p.avatar_url, is_verified: !!p.is_verified }, expires_at: got.expires_at }));
    });
  };

  // In the Android app, Google sign-in happens in the phone's browser (Google refuses it inside an app). The browser
  // lands here with ?app=neon and hands the session straight back to the app.
  if (/[?&]app=neon\b/.test(location.search) && /^#(access_token|error)=/.test(location.hash) && !window.AuroraNative) {
    var back = 'neonbrowser://auth' + location.hash;
    history.replaceState(null, '', location.pathname);
    addEventListener('DOMContentLoaded', function () {
      var a = document.createElement('a');
      a.href = back; a.textContent = 'Return to Neon';
      a.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:2147483647;padding:15px 30px;border-radius:999px;background:linear-gradient(90deg,#22d3ee,#d946ef);color:#000;font:700 16px system-ui,sans-serif;text-decoration:none;white-space:nowrap;box-shadow:0 0 0 100vmax #05060b';
      document.body.appendChild(a);
      location.href = back;
    });
    return;
  }

  // Back from Google: the session is in the address. The app can deliver it to a page that is already open.
  var returned = function () {
    if (!/^#(access_token|error)=/.test(location.hash)) return;
    var params = new URLSearchParams(location.hash.slice(1));
    var waiting = localStorage.getItem(FLAG);
    history.replaceState(null, '', location.pathname + location.search);
    if (waiting && params.get('access_token')) {
      localStorage.removeItem(FLAG);
      finish(params.get('access_token')).then(function () { location.reload(); }, function () { /* Neon opens signed out; try again */ });
    }
  };
  returned();
  addEventListener('hashchange', returned);

  window.NeonSignIn = function () {
    if (document.getElementById('neon-signin')) return;
    var el = function (tag, css, text) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (text) e.textContent = text; return e; };
    var back = el('div', 'position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(5,6,16,.78);backdrop-filter:blur(6px);overflow:auto');
    back.id = 'neon-signin';
    var card = el('div', 'width:100%;max-width:340px;display:flex;flex-direction:column;gap:12px;padding:26px 22px;border-radius:24px;background:#0d0b24;border:1px solid rgba(255,255,255,.14);color:#fff;font:15px/1.5 system-ui,-apple-system,sans-serif');
    card.setAttribute('role', 'dialog'); card.setAttribute('aria-modal', 'true'); card.setAttribute('aria-label', 'Sign in');
    var field = 'width:100%;box-sizing:border-box;border-radius:16px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.1);color:#fff;padding:12px 16px;font:inherit;font-size:14px';
    var btn = 'border:0;border-radius:999px;padding:12px 16px;font:inherit;font-size:14px;font-weight:700;cursor:pointer';
    var close = function () { back.remove(); document.removeEventListener('keydown', esc); };
    var esc = function (e) { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', esc);
    back.addEventListener('click', function (e) { if (e.target === back) close(); });

    var head = el('h2', 'margin:0;font-size:20px', 'Sign in to Neon');
    var lead = el('p', 'margin:0;color:rgba(255,255,255,.65);font-size:13px', 'Use Google or your email. It is the same account as Primegram X.');
    var google = el('button', btn + ';background:#fff;color:#000', 'Continue with Google');
    google.type = 'button';
    google.onclick = function () {
      var native = window.AuroraNative;
      var inApp = !!native || /NeonAndroid\//.test(navigator.userAgent);
      if (inApp && !(native && native.openInBrowser)) { say('Google sign-in needs the newest Neon app. Use your email for now.', true); return; }
      localStorage.setItem(FLAG, '1');
      var to = location.origin + '/browser/' + (inApp ? '?app=neon' : '');
      var url = BASE + '/auth/v1/authorize?' + new URLSearchParams({ provider: 'google', redirect_to: to }).toString();
      if (inApp) { native.openInBrowser(url); say('Finish signing in in your browser.'); }
      else location.assign(url);
    };
    var f = el('form', 'display:flex;flex-direction:column;gap:12px');
    var name = el('input', field); name.placeholder = 'Your name'; name.autocomplete = 'name'; name.hidden = true;
    var email = el('input', field); email.type = 'email'; email.placeholder = 'Email'; email.autocomplete = 'email'; email.required = true;
    var pass = el('input', field); pass.type = 'password'; pass.placeholder = 'Password'; pass.minLength = 6; pass.required = true; pass.autocomplete = 'current-password';
    var go = el('button', btn + ';background:linear-gradient(90deg,#22d3ee,#d946ef);color:#000', 'Sign in'); go.type = 'submit';
    var msg = el('p', 'margin:0;font-size:13px;min-height:1em'); msg.setAttribute('role', 'status');
    var say = function (t, bad) { msg.textContent = t; msg.style.color = bad ? '#fda4af' : '#6ee7b7'; };
    var toggle = el('button', 'background:none;border:0;color:rgba(255,255,255,.6);text-decoration:underline;font:inherit;font-size:12px;cursor:pointer', 'New here? Create an account');
    toggle.type = 'button';
    var up = false, busy = false;
    toggle.onclick = function () { up = !up; name.hidden = !up; name.required = up; go.textContent = up ? 'Create account' : 'Sign in'; pass.autocomplete = up ? 'new-password' : 'current-password'; toggle.textContent = up ? 'Have an account? Sign in' : 'New here? Create an account'; };
    f.onsubmit = function (e) {
      e.preventDefault();
      if (busy) return;
      busy = true; go.disabled = google.disabled = true; say('');
      var session = up
        ? call(BASE + '/auth/v1/signup', { email: email.value.trim(), password: pass.value, data: { full_name: name.value.trim() } }).then(function (m) { if (!m || !m.access_token) throw new Error('Check your email to confirm your account, then sign in.'); return m; })
        : call(BASE + '/auth/v1/token?grant_type=password', { email: email.value.trim(), password: pass.value });
      session.then(function (s) { return finish(s.access_token); }).then(function () { location.reload(); }, function (err) {
        say(err.message === 'Invalid login credentials' ? 'That email and password don\u2019t match an account.' : err.message, true);
        busy = false; go.disabled = google.disabled = false;
      });
    };
    f.append(name, email, pass, go);
    var x = el('button', 'background:none;border:0;color:rgba(255,255,255,.5);font:inherit;font-size:12px;cursor:pointer', 'Cancel'); x.type = 'button'; x.onclick = close;
    card.append(head, lead, google, f, msg, toggle, x);
    back.append(card);
    document.body.append(back);
    email.focus();
  };
})();
