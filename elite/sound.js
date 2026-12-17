// PrimeGram Elite: one sound setting for every video in the app — feed, posts, Reels and stories — and for songs on posts.
// Videos start muted, as in PrimeGram X. Turning the sound on or off anywhere (the 🔇 button, a tap on a playing
// video, or the mute button in a video's own controls) changes every video, and the choice is kept on this phone.

const KEY = 'elite:sound';
const read = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
let on = read();
const quiet = new WeakSet(); // videos the phone forced to mute (autoplay with sound refused): not the person's choice

export const soundOn = () => on;
export const icon = () => (on ? '🔊' : '🔇');
export const label = () => (on ? 'Turn sound off' : 'Turn sound on');

/** Paints every sound button and icon on the page. */
function paint() {
  document.querySelectorAll('.mute, .s-mute').forEach(b => {
    b.textContent = icon();
    if (b.tagName === 'BUTTON') { b.setAttribute('aria-label', label()); b.setAttribute('aria-pressed', String(on)); }
  });
  document.querySelectorAll('.autoplaying').forEach(c => c.setAttribute('aria-label', label()));
}

/** Sound on or off for every video, now and later. */
export function setSound(next) {
  on = !!next;
  try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* private mode: kept until the app closes */ }
  document.querySelectorAll('video').forEach(v => {
    if (v.dataset.sound !== 'app') return; // only videos that follow the setting (not the preview while posting)
    quiet.delete(v);
    v.muted = !on;
    if (on && !v.paused) v.play().catch(() => {});
  });
  paint();
  window.dispatchEvent(new Event('elite:sound')); // songs on posts follow the setting too (autoplay.js)
}

export const toggleSound = () => setSound(!on);

/** Makes a video follow the setting, and its own mute button change the setting for all videos. */
export function follow(v) {
  v.dataset.sound = 'app';
  v.muted = !on;
  v.defaultMuted = !on;
  v.addEventListener('volumechange', () => {
    if (quiet.has(v)) { if (!v.muted) quiet.delete(v); else return; }
    if (v.muted === !on) return;
    setSound(!v.muted); // the person used the video's own mute button
  });
  return v;
}

/** Plays a video; if the phone refuses sound without a tap first, plays it muted (the setting stays as it is). */
export function start(v) {
  return v.play().catch(() => {
    if (v.muted) return;
    quiet.add(v);
    v.muted = true;
    v.closest('.autoplaying')?.querySelector('.mute')?.replaceChildren('🔇');
    return v.play().catch(() => {});
  });
}

// The setting changed in another tab of the app: follow it.
window.addEventListener('storage', e => { if (e.key === KEY) setSound(e.newValue === '1'); });
