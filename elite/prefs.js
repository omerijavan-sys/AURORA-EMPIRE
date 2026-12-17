// PrimeGram Elite: Settings, laid out like Instagram Lite's "Settings and activity": a search box, then sections of
// rows with an icon each. Account, privacy, close friends, dark mode, data saver, sound, the rest of PrimeGram X, log out.
// The heaviest PrimeGram X features (calls, live video, movies...) need more than a low-end phone or slow data
// can give, so Elite opens them in PrimeGram X instead of rebuilding them.
import * as api from './api.js';
import { myPrivacy, setPrivacy } from './privacy.js';
import { closeFriendsCount } from './closefriends.js';
import { soundOn, setSound } from './sound.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const PRIMEGRAM_X = 'https://primegramx.co.ke';
const SAVER_KEY = 'elite:data-saver';

/** Data saver: photos wait for a tap instead of loading by themselves. */
export const saver = () => { try { return localStorage.getItem(SAVER_KEY) === '1'; } catch { return false; } };
/** Dark mode is the default; the choice is kept on this phone. */
export const theme = () => document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'light' ? '#ffffff' : '#000000');
  try { localStorage.setItem('elite:theme', t); } catch { /* private mode */ }
}
const setSaver = on => { try { on ? localStorage.setItem(SAVER_KEY, '1') : localStorage.removeItem(SAVER_KEY); } catch { /* private mode */ } };

/** PrimeGram X features opened in PrimeGram X (path, label, what it is). */
export const MORE = [
  ['/live/new', '🔴 Go live', 'Live video with your followers'],
  ['/messages', '📞 Calls', 'Voice and video calls'],
  ['/meet', '👥 Meet', 'Group video calls'],
  ['/random', '🎲 Random video chat', 'Meet someone new'],
  ['/crush', '💘 Crush', 'Find your match'],
  ['/movies', '🎬 Movies', 'Watch movies'],
  ['/sports', '⚽ Sports', 'Scores and matches'],
  ['/discover', '🧭 Discover', 'Trending on PrimeGram'],
  ['/top', '🏆 Top creators', 'The most followed creators'],
  ['/bots', '🤖 AI bots', 'Chat with AI characters'],
  ['/forge', '🛠️ Forge', 'Build with AI'],
  ['/wallet', '💸 Send or top up money', 'M-Pesa, send and withdraw'],
];

/* Outline icons for the rows, as in Instagram Lite's settings (24×24, drawn with the text colour). */
const I = {
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M15 8l2 2"/>',
  bell: '<path d="M6 16v-5a6 6 0 0112 0v5l2 2H4z"/><path d="M10 21a2 2 0 004 0"/>',
  wallet: '<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18M16 15h2"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  moon: '<path d="M20 14.5A8 8 0 119.5 4a6.5 6.5 0 0010.5 10.5z"/>',
  data: '<path d="M5 20v-4M10 20v-8M15 20V8M20 20V4"/>',
  sound: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 9a4 4 0 010 6M19 6.5a8 8 0 010 11"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 114 2c-1 .6-1.5 1.2-1.5 2.5M12 17h.01"/>',
  doc: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h7"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  out: '<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/>',
};
const svg = (name, cls = 'ig-ic') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${I[name]}</svg>`;
/** One row: icon, words (and a value on the right), then ›, or ↗ for PrimeGram X. */
const row = ({ href, icon, emoji, text, sub = '', value = '', ext = false, id = '', cls = '', hidden = false }) =>
  `<a class="ig-row ${cls}" href="${href}"${ext ? ' target="_blank" rel="noopener"' : ''}${id ? ` id="${id}"` : ''}${hidden ? ' hidden' : ''}>
    ${emoji ? `<span class="ig-ic ig-emoji" aria-hidden="true">${emoji}</span>` : svg(icon)}
    <span class="ig-text">${text}${sub ? `<small>${sub}</small>` : ''}</span>
    ${value ? `<span class="ig-val">${value}</span>` : ''}${ext ? '<span class="ig-go" aria-hidden="true">↗</span>' : svg('next', 'ig-go')}</a>`;
/** One switch row (the checkbox stays a real checkbox, drawn as a toggle). */
const toggle = ({ icon, text, sub, id, on = false, rowId = '', hidden = false }) =>
  `<label class="ig-row ig-switch"${rowId ? ` id="${rowId}"` : ''}${hidden ? ' hidden' : ''}>${svg(icon)}
    <span class="ig-text">${text}<small>${sub}</small></span><input type="checkbox" role="switch" id="${id}"${on ? ' checked' : ''}></label>`;
const section = (title, rows) => `<section class="ig-sec"><h3 class="ig-h">${title}</h3>${rows.join('')}</section>`;

export function settingsView(main, arg) {
  if (arg === 'password') return passwordView(main);
  const u = api.user();
  main.innerHTML = `<div class="view prefs ig-settings">
    <header class="ig-top"><a class="ig-back" href="#/profile" aria-label="Back to your profile">${svg('back')}</a><h2>Settings and activity</h2></header>
    <label class="ig-search">${svg('search')}<input type="search" id="setSearch" placeholder="Search" autocomplete="off" aria-label="Search settings"></label>
    <div id="setList">
    ${section('Your account', [
      row({ href: '#/profile/edit', icon: 'user', text: 'Edit profile', sub: 'Name, username, photo and bio' }),
      `<div class="ig-row">${svg('mail')}<span class="ig-text">Email<small>${esc(u.email || '')}</small></span></div>`,
      row({ href: '#/settings/password', icon: 'key', text: 'Password', sub: 'Change your password' }),
    ])}
    ${section('How you use PrimeGram', [
      row({ href: '#/alerts', icon: 'bell', text: 'Notifications' }),
      row({ href: '#/wallet', icon: 'wallet', text: 'Wallet', sub: 'Your PrimeGram balance' }),
    ])}
    ${section('Who can see your content', [
      toggle({ icon: 'lock', text: 'Private account', sub: 'Only people you confirm can follow you and see your posts, reels and stories. People who follow you now stay.', id: 'private', rowId: 'privateRow', hidden: true }),
      row({ href: '#/friends', icon: 'star', text: 'Close friends', sub: '<span id="cfN">Share stories with just them</span>', id: 'cfRow', hidden: true }),
    ])}
    ${section('Your app and media', [
      toggle({ icon: 'moon', text: 'Dark mode', sub: 'Easier on the eyes at night, and saves battery on many phones.', id: 'dark', on: theme() === 'dark' }),
      toggle({ icon: 'data', text: 'Data saver', sub: 'Photos load only when you tap them. Videos and songs never play by themselves.', id: 'saver', on: saver() }),
      toggle({ icon: 'sound', text: 'Sound', sub: 'Videos and songs on posts play with sound.', id: 'soundPref', on: soundOn() }),
    ])}
    ${section('More from PrimeGram X', [
      '<p class="ig-note">These open in PrimeGram X, the full app, with the same account.</p>',
      ...MORE.map(([path, label, what]) => {
        const [emoji, ...words] = label.split(' ');
        return row({ href: `${PRIMEGRAM_X}${path}`, emoji, text: esc(words.join(' ')), sub: esc(what), ext: true });
      }),
    ])}
    ${section('More info and support', [
      row({ href: `${PRIMEGRAM_X}/help`, icon: 'help', text: 'Help', ext: true }),
      row({ href: `${PRIMEGRAM_X}/privacy`, icon: 'shield', text: 'Privacy', sub: 'Privacy policy', ext: true }),
      row({ href: `${PRIMEGRAM_X}/terms`, icon: 'doc', text: 'Terms', sub: 'Terms of use', ext: true }),
      `<div class="ig-row">${svg('info')}<span class="ig-text">About<small>PrimeGram Elite · the light PrimeGram</small></span></div>`,
    ])}
    <section class="ig-sec ig-login"><h3 class="ig-h">Login</h3>
      <button class="ig-row ig-blue" id="logout">${svg('out')}<span class="ig-text">Log out <span id="whoOut"></span></span></button>
      ${row({ href: `${PRIMEGRAM_X}/delete-account`, icon: 'trash', text: 'Delete account', ext: true, cls: 'ig-danger' })}
    </section>
    <p class="ig-none" id="setNone" hidden>No results</p>
    </div>
    <p class="error" id="privateErr"></p>
  </div>`;
  const $ = id => document.getElementById(id);
  const priv = $('private'), privErr = $('privateErr');
  closeFriendsCount().then(n => {
    const r = $('cfRow');
    if (n == null || !r) return;
    r.hidden = false;
    if (n) $('cfN').textContent = n === 1 ? '1 person' : `${n} people`;
    filter();
  });
  myPrivacy().then(on => {
    if (on == null || !priv.isConnected) return;
    priv.checked = on;
    $('privateRow').hidden = false;
    filter();
  });
  api.db(`profiles?select=username&user_id=eq.${u.id}&limit=1`).then(([p]) => { if (p?.username && $('whoOut')) $('whoOut').textContent = p.username; }).catch(() => {});
  priv.onchange = async () => {
    const on = priv.checked;
    if (!on && !confirm('Make your account public? Anyone can then see your posts and follow you, and everyone waiting for you to confirm becomes a follower.')) { priv.checked = true; return; }
    priv.disabled = true; privErr.textContent = '';
    try { await setPrivacy(on); } catch (x) { priv.checked = !on; privErr.textContent = x.message; }
    priv.disabled = false;
  };
  $('saver').onchange = e => setSaver(e.target.checked);
  $('dark').onchange = e => setTheme(e.target.checked ? 'dark' : 'light');
  $('soundPref').onchange = e => setSound(e.target.checked);
  $('logout').onclick = async () => { await api.signOut(); location.hash = ''; location.reload(); };

  // Search: shows only the rows whose words match, and hides sections left empty.
  const search = $('setSearch');
  function filter() {
    const q = search.value.trim().toLowerCase();
    let any = false;
    main.querySelectorAll('.ig-sec').forEach(sec => {
      let shown = 0;
      sec.querySelectorAll('.ig-row').forEach(r => {
        const match = !q || r.textContent.toLowerCase().includes(q);
        r.classList.toggle('ig-out', !match);
        if (match && !r.hidden) shown++; // rows this account doesn't have (old database) stay hidden
      });
      sec.querySelector('.ig-note')?.classList.toggle('ig-out', !!q);
      sec.hidden = !shown;
      if (shown) any = true;
    });
    $('setNone').hidden = any;
  }
  search.oninput = filter;
  filter();
}

function passwordView(main) {
  main.innerHTML = `<div class="view prefs">
    <h2>New password</h2>
    <form id="pwForm" novalidate>
      <input class="field" name="pw" type="password" placeholder="New password" autocomplete="new-password" minlength="6" required>
      <input class="field" name="pw2" type="password" placeholder="Type it again" autocomplete="new-password" minlength="6" required>
      <p class="error" id="pwErr"></p>
      <button class="btn" type="submit">Save password</button>
    </form>
  </div>`;
  const form = document.getElementById('pwForm'), err = document.getElementById('pwErr');
  form.onsubmit = async e => {
    e.preventDefault();
    const pw = form.pw.value, pw2 = form.pw2.value;
    if (pw.length < 6) return void (err.textContent = 'Password must be at least 6 characters.');
    if (pw !== pw2) return void (err.textContent = 'The two passwords are different.');
    const btn = form.querySelector('button');
    btn.disabled = true; err.textContent = '';
    try {
      await api.setPassword(pw);
      main.querySelector('.view').innerHTML = '<h2>Password saved</h2><p class="note">Use it next time you log in, in Elite and in PrimeGram X.</p><a class="btn" href="#/feed">Done</a>';
    } catch (x) { err.textContent = x.message; btn.disabled = false; }
  };
}
