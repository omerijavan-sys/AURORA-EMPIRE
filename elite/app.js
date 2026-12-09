// PrimeGram Elite: app shell, hash router and Login / Signup / Logout.
import * as api from './api.js';
import { searchView } from './search.js';
import { alertsView, startBadge } from './alerts.js';
import { messagesView } from './messages.js';
import { feedView, postView } from './feed.js';
import { profileView, editView, followListView } from './profile.js';
import { reelsView } from './reels.js';
import { walletView } from './wallet.js';
import { aiView } from './ai.js';
import { createView } from './create.js';
import { storyComposer } from './storypost.js';

const main = document.getElementById('main');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const show = html => { main.innerHTML = `<div class="view">${html}</div>`; window.scrollTo(0, 0); };

/* ---------- Auth ---------- */
function authView(mode = 'login') {
  document.body.classList.remove('in');
  const signup = mode === 'signup';
  show(`<div class="auth">
    <p class="logo">PrimeGram <b>Elite</b></p>
    <p class="sub">Fast and light. Same account as PrimeGram X.</p>
    <div class="tabs"><button data-m="login" class="${signup ? '' : 'on'}">Log in</button><button data-m="signup" class="${signup ? 'on' : ''}">Sign up</button></div>
    <form id="authForm" novalidate>
      ${signup ? '<input class="field" name="name" placeholder="Full name" autocomplete="name" maxlength="50" required>' : ''}
      <input class="field" name="email" type="email" placeholder="Email" autocomplete="email" required>
      <input class="field" name="password" type="password" placeholder="Password" autocomplete="${signup ? 'new-password' : 'current-password'}" minlength="6" required>
      <p class="error" id="authErr"></p>
      <button class="btn" type="submit">${signup ? 'Create account' : 'Log in'}</button>
    </form>
  </div>`);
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

/* ---------- Screens ---------- */
const views = {
  feed: () => feedView(main),
  search: () => searchView(main),
  u: id => profileView(main, id),
  p: id => postView(main, id),
  followers: id => followListView(main, id, 'followers'),
  following: id => followListView(main, id, 'following'),
  reels: () => reelsView(main),
  alerts: () => alertsView(main),
  messages: id => messagesView(main, id),
  wallet: () => walletView(main),
  ai: () => aiView(main),
  create: () => createView(main),
  story: () => storyComposer(main),
  profile: arg => (arg === 'edit' ? editView(main) : profileView(main)),
};

/* ---------- Router ---------- */
function route() {
  if (!api.user()) return authView();
  document.body.classList.add('in');
  startBadge();
  const [hashName, arg] = location.hash.replace(/^#\/?/, '').split('/');
  const name = views[hashName] ? hashName : 'feed';
  const view = views[name];
  const tab = { u: arg === api.user().id ? 'profile' : 'search', p: 'feed', story: 'feed', followers: 'profile', following: 'profile' }[name] ?? name;
  document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('on', a.dataset.v === tab));
  view(arg && decodeURIComponent(arg));
}

api.fromLink();
window.addEventListener('hashchange', route);
route();
