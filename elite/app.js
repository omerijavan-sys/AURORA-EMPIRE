// PrimeGram Elite: app shell, hash router and Login / Signup / Logout.
import * as api from './api.js';
import { startBadge } from './alerts.js';
import { watch } from './autoplay.js';

const main = document.getElementById('main');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
watch(main); // videos play by themselves when on screen (not with Data saver)
const show = html => { main.innerHTML = `<div class="view">${html}</div>`; window.scrollTo(0, 0); };

/* ---------- Auth ---------- */
// Google's "G", drawn inline so the button costs no extra download.
const G = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.2C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.8c4.3-4 6.9-9.9 6.9-17.2z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.8l7.9-6.2z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.8c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.2C6.6 42.6 14.6 48 24 48z"/></svg>';

function authView(mode = 'login', message = '') {
  document.body.classList.remove('in');
  if (mode === 'forgot') return forgotView();
  const signup = mode === 'signup';
  show(`<div class="auth">
    <p class="logo">PrimeGram <b>Elite</b></p>
    <p class="sub">Fast and light. Same account as PrimeGram X.</p>
    <a class="btn google" id="google" href="${api.googleUrl()}">${G}<span>Continue with Google</span></a>
    <p class="or"><span>or</span></p>
    <div class="tabs"><button data-m="login" class="${signup ? '' : 'on'}">Log in</button><button data-m="signup" class="${signup ? 'on' : ''}">Sign up</button></div>
    <form id="authForm" novalidate>
      ${signup ? '<input class="field" name="name" placeholder="Full name" autocomplete="name" maxlength="50" required>' : ''}
      <input class="field" name="email" type="email" placeholder="Email" autocomplete="email" required>
      <input class="field" name="password" type="password" placeholder="Password" autocomplete="${signup ? 'new-password' : 'current-password'}" minlength="6" required>
      <p class="error" id="authErr">${esc(message)}</p>
      <button class="btn" type="submit">${signup ? 'Create account' : 'Log in'}</button>
    </form>
    ${signup ? '' : '<button class="link-btn" id="forgot">Forgot password?</button>'}
  </div>`);
  document.getElementById('forgot')?.addEventListener('click', () => forgotView());
  document.getElementById('google').addEventListener('click', e => { e.currentTarget.classList.add('busy'); e.currentTarget.lastChild.textContent = 'Opening Google…'; });
  main.querySelectorAll('.tabs button').forEach(b => { b.onclick = () => authView(b.dataset.m); });
  const form = document.getElementById('authForm'), err = document.getElementById('authErr');
  form.onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(form);
    const name = String(f.get('name') ?? '').trim(), email = String(f.get('email')).trim(), password = String(f.get('password'));
    if (signup && name.length < 2) return void (err.textContent = 'Enter your name.');
    if (!/^\S+@\S+\.\S+$/.test(email)) return void (err.textContent = 'Enter a valid email.');
    if (password.length < 6) return void (err.textContent = 'Password must be at least 6 characters.');
    const btn = form.querySelector('button');
    btn.disabled = true; err.textContent = '';
    try {
      if (signup) {
        const r = await api.signUp(name, email, password);
        if (r.confirm) {
          show('<div class="auth"><p class="logo">Check your email</p><p class="note">We sent you a link. Open it to confirm your account, then log in.</p><button class="btn" id="toLogin">Log in</button></div>');
          document.getElementById('toLogin').onclick = () => authView('login');
          return;
        }
      } else {
        await api.signIn(email, password);
      }
      location.hash = '#/feed';
      route();
    } catch (x) {
      err.textContent = /invalid login/i.test(x.message) ? 'Wrong email or password.' : x.message;
      btn.disabled = false;
    }
  };
}

function forgotView() {
  show(`<div class="auth">
    <p class="logo">Reset password</p>
    <p class="sub">We'll email you a link to choose a new password.</p>
    <form id="forgotForm" novalidate>
      <input class="field" name="email" type="email" placeholder="Email" autocomplete="email" required>
      <p class="error" id="fErr"></p>
      <button class="btn" type="submit">Send link</button>
    </form>
    <button class="link-btn" id="back">Back to log in</button>
  </div>`);
  document.getElementById('back').onclick = () => authView('login');
  const form = document.getElementById('forgotForm'), err = document.getElementById('fErr');
  form.onsubmit = async e => {
    e.preventDefault();
    const email = form.email.value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) return void (err.textContent = 'Enter a valid email.');
    const btn = form.querySelector('button');
    btn.disabled = true; err.textContent = '';
    try {
      await api.recover(email);
      show(`<div class="auth"><p class="logo">Check your email</p><p class="note">If ${esc(email)} has a PrimeGram account, a link to choose a new password is on its way.</p><button class="btn" id="toLogin">Back to log in</button></div>`);
      document.getElementById('toLogin').onclick = () => authView('login');
    } catch (x) { err.textContent = x.message; btn.disabled = false; }
  };
}

/* ---------- Screens ---------- */
// Each screen's code downloads the first time it is opened, so the app starts with only what Home needs.
// If the person has moved on to another screen while the code downloaded, the old screen is not drawn over it.
const lazy = (file, fn) => async (...a) => {
  const at = location.hash, m = await import(file);
  if (location.hash === at) return fn(m, ...a);
};
const views = {
  feed: lazy('./feed.js', m => m.feedView(main)),
  search: lazy('./search.js', m => m.searchView(main)),
  u: lazy('./profile.js', (m, id) => m.profileView(main, id)),
  p: lazy('./feed.js', (m, id) => m.postView(main, id)),
  followers: lazy('./profile.js', (m, id) => m.followListView(main, id, 'followers')),
  following: lazy('./profile.js', (m, id) => m.followListView(main, id, 'following')),
  reels: lazy('./reels.js', (m, id) => m.reelsView(main, id)),
  alerts: lazy('./alerts.js', m => m.alertsView(main)),
  requests: lazy('./privacy.js', m => m.requestsView(main)),
  friends: lazy('./closefriends.js', m => m.closeFriendsView(main)),
  messages: lazy('./messages.js', (m, id) => m.messagesView(main, id)),
  wallet: lazy('./wallet.js', m => m.walletView(main)),
  ai: lazy('./ai.js', m => m.aiView(main)),
  create: lazy('./create.js', m => m.createView(main)),
  story: lazy('./storypost.js', m => m.storyComposer(main)),
  settings: lazy('./prefs.js', (m, arg) => m.settingsView(main, arg)),
  profile: lazy('./profile.js', (m, arg) => (arg === 'edit' ? m.editView(main) : m.profileView(main))),
};

/* ---------- Router ---------- */
function route() {
  if (!api.user()) { const msg = link.error || ''; link.error = ''; return authView('login', msg); }
  document.body.classList.add('in');
  startBadge();
  const [hashName, arg] = location.hash.replace(/^#\/?/, '').split('/');
  const name = views[hashName] ? hashName : 'feed';
  const view = views[name];
  const tab = { u: arg === api.user().id ? 'profile' : 'search', p: 'feed', story: 'feed', settings: 'profile', followers: 'profile', following: 'profile', requests: 'alerts', friends: 'profile' }[name] ?? name;
  document.body.classList.toggle('reels-on', name === 'reels');
  document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('on', a.dataset.v === tab));
  const at = location.hash;
  main.innerHTML = '<p class="empty">Loading…</p>'; // replaced in the same frame once the screen's code is there
  view(arg && decodeURIComponent(arg)).catch(e => {
    // A screen's code could not download (offline, or a new version replaced it): say so instead of a blank page.
    if (location.hash !== at) return;
    show(`<p class="empty">Could not open this screen. Check your connection.<br><br><button class="btn line small" id="retry">Try again</button></p>`);
    document.getElementById('retry').onclick = () => location.reload();
    console.warn(e);
  });
}

const link = api.fromLink();
if (link.recovery) location.hash = '#/settings/password';
// The Android app hands a Google sign-in back by loading this page again with the tokens in the hash. When the page
// is already open, only the hash changes and the page does not reload, so read the sign-in here as well.
window.addEventListener('hashchange', () => {
  const back = api.fromLink();
  if (back.error) link.error = back.error;
  if (back.recovery) { location.hash = '#/settings/password'; return; }
  route();
});
route();

// Install as an app and open fast on slow data (not on localhost tests, where the files change all the time).
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
