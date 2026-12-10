// PrimeGram Elite: Settings. Account, data saver, password, log out, and the rest of PrimeGram X.
// The heaviest PrimeGram X features (calls, live video, movies...) need more than a low-end phone or slow data
// can give, so Elite opens them in PrimeGram X instead of rebuilding them.
import * as api from './api.js';
import { myPrivacy, setPrivacy } from './privacy.js';
import { closeFriendsCount, STAR } from './closefriends.js';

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

export function settingsView(main, arg) {
  if (arg === 'password') return passwordView(main);
  const u = api.user();
  main.innerHTML = `<div class="view prefs">
    <h2>Settings</h2>
    <p class="sub-h">Account</p>
    <ul class="list">
      <li class="row"><span class="grow">Email<br><span class="muted small">${esc(u.email || '')}</span></span></li>
      <li><a class="row go" href="#/profile/edit"><span class="grow">Edit profile</span>›</a></li>
      <li><a class="row go" href="#/settings/password"><span class="grow">Change password</span>›</a></li>
    </ul>
    <a class="row go" id="cfRow" href="#/friends" hidden><span class="grow">${STAR}Close friends<br><span class="muted small" id="cfN">Share stories with just them</span></span>›</a>
    <label class="switch flat" id="privateRow" hidden><span>Private account<small>Only people you confirm can follow you and see your posts, reels and stories. People who follow you now stay.</small></span><input type="checkbox" id="private"></label>
    <p class="error" id="privateErr"></p>
    <p class="sub-h">Look</p>
    <label class="switch flat"><span>Dark mode<small>Easier on the eyes at night, and saves battery on many phones.</small></span><input type="checkbox" id="dark"${theme() === 'dark' ? ' checked' : ''}></label>
    <p class="sub-h">Data</p>
    <label class="switch flat"><span>Data saver<small>Photos load only when you tap them. Videos never play by themselves.</small></span><input type="checkbox" id="saver"${saver() ? ' checked' : ''}></label>
    <p class="sub-h">More from PrimeGram X</p>
    <p class="muted small">These open in PrimeGram X, the full app, with the same account.</p>
    <ul class="list">${MORE.map(([path, label, what]) => `<li><a class="row go" href="${PRIMEGRAM_X}${path}" target="_blank" rel="noopener"><span class="grow">${esc(label)}<br><span class="muted small">${esc(what)}</span></span>↗</a></li>`).join('')}</ul>
    <p class="sub-h">About</p>
    <ul class="list">
      <li><a class="row go" href="${PRIMEGRAM_X}/terms" target="_blank" rel="noopener"><span class="grow">Terms</span>↗</a></li>
      <li><a class="row go" href="${PRIMEGRAM_X}/privacy" target="_blank" rel="noopener"><span class="grow">Privacy</span>↗</a></li>
      <li><a class="row go" href="${PRIMEGRAM_X}/help" target="_blank" rel="noopener"><span class="grow">Help</span>↗</a></li>
      <li><a class="row go danger-text" href="${PRIMEGRAM_X}/delete-account" target="_blank" rel="noopener"><span class="grow">Delete account</span>↗</a></li>
    </ul>
    <button class="btn line" id="logout">Log out</button>
    <p class="muted small center">PrimeGram Elite · the light PrimeGram</p>
  </div>`;
  const priv = document.getElementById('private'), privErr = document.getElementById('privateErr');
  closeFriendsCount().then(n => {
    const r = document.getElementById('cfRow');
    if (n == null || !r) return;
    r.hidden = false;
    if (n) document.getElementById('cfN').textContent = n === 1 ? '1 person' : `${n} people`;
  });
  myPrivacy().then(on => {
    if (on == null || !priv.isConnected) return;
    priv.checked = on;
    document.getElementById('privateRow').hidden = false;
  });
  priv.onchange = async () => {
    const on = priv.checked;
    if (!on && !confirm('Make your account public? Anyone can then see your posts and follow you, and everyone waiting for you to confirm becomes a follower.')) { priv.checked = true; return; }
    priv.disabled = true; privErr.textContent = '';
    try { await setPrivacy(on); } catch (x) { priv.checked = !on; privErr.textContent = x.message; }
    priv.disabled = false;
  };
  document.getElementById('saver').onchange = e => setSaver(e.target.checked);
  document.getElementById('dark').onchange = e => setTheme(e.target.checked ? 'dark' : 'light');
  document.getElementById('logout').onclick = async () => { await api.signOut(); location.hash = ''; location.reload(); };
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
