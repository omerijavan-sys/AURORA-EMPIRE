// PrimeGram Elite: videos play by themselves, muted, like PrimeGram X — but light enough for a low-end phone:
// only the one video that is mostly on screen plays, it starts loading only when it gets there, and when it
// scrolls away its video is taken out completely (stops the download and frees the phone's memory).
// Tap a playing video to turn the sound on or off; the choice is kept for the next videos.
// With Data saver on, nothing plays by itself: videos wait for a tap, as before.

import { guard, swap, coverOf, failedBefore } from './video.js';

/** The tap-to-play covers in the feed, in posts with several photos/videos, and in Reels. */
const COVERS = 'button.media.video, button.video-in, button.reel-cover';
const SHOW = 0.6; // how much of a video must be on screen for it to play

const saverOn = () => { try { return localStorage.getItem('elite:data-saver') === '1'; } catch { return false; } };
let withSound = false;
let current = null; // the cover whose video is playing
const seen = new Map(); // cover -> how much of it is on screen (0..1)

const io = 'IntersectionObserver' in window && new IntersectionObserver(entries => {
  for (const e of entries) seen.set(e.target, e.isIntersecting ? e.intersectionRatio : 0);
  pick();
}, { threshold: [0, 0.25, SHOW, 0.8, 1] });

function pick() {
  let best = null, most = SHOW - 0.001;
  for (const [cover, r] of seen) {
    if (!cover.isConnected) { seen.delete(cover); continue; }
    if (r > most) { best = cover; most = r; }
  }
  if (best === current) return;
  stop();
  if (best && !saverOn() && !document.hidden) start(best);
}

function start(cover) {
  // A video that already failed on this phone is not downloaded again.
  if (failedBefore(cover.dataset.src)) { seen.delete(cover); swap(cover, cover.dataset.src, coverOf(cover), 'picture'); return; }
  current = cover;
  const v = document.createElement('video');
  v.className = 'auto';
  v.muted = !withSound;
  v.defaultMuted = !withSound;
  v.loop = true;
  v.playsInline = true;
  v.setAttribute('playsinline', '');
  v.setAttribute('aria-hidden', 'true');
  v.preload = 'auto';
  const thumb = coverOf(cover);
  if (thumb) v.poster = thumb;
  guard(v, why => { if (current === cover) { stop(); seen.delete(cover); swap(cover, cover.dataset.src, thumb, why); pick(); } });
  v.src = cover.dataset.src;
  const mute = document.createElement('span');
  mute.className = 'mute';
  mute.setAttribute('aria-hidden', 'true');
  mute.textContent = withSound ? '🔊' : '🔇';
  cover.append(v, mute);
  cover.classList.add('autoplaying');
  const label = cover.querySelector('.play');
  if (label) { label.dataset.text = label.textContent; label.textContent = ''; label.classList.add('spin'); } // a spinner until the picture starts
  cover.setAttribute('aria-label', withSound ? 'Turn sound off' : 'Turn sound on');
  // Shown once the first picture is ready, so the cover stays until then (no black flash).
  v.addEventListener('playing', () => cover.classList.add('live'), { once: true });
  v.play().catch(() => {
    // The phone refused to play with sound: try again muted.
    if (!v.muted) { v.muted = true; withSound = false; mute.textContent = '🔇'; v.play().catch(() => {}); }
  });
}

/** Takes the playing video out: the cover with its ▶ comes back. */
function stop() {
  const cover = current;
  current = null;
  if (!cover) return;
  const v = cover.querySelector('video.auto');
  if (v) { v.pause(); v.removeAttribute('src'); v.load(); v.remove(); }
  cover.querySelector('.mute')?.remove();
  cover.classList.remove('autoplaying', 'live');
  const label = cover.querySelector('.play');
  if (label?.dataset.text) { label.textContent = label.dataset.text; label.classList.remove('spin'); }
  cover.setAttribute('aria-label', 'Play video');
}

// Tap on a playing video: sound on/off (before the feed's own "tap to play" handler sees it).
document.addEventListener('click', e => {
  const cover = e.target.closest?.('.autoplaying');
  if (!cover) return;
  e.preventDefault();
  e.stopPropagation();
  const v = cover.querySelector('video.auto');
  if (!v) return;
  withSound = v.muted;
  v.muted = !withSound;
  if (withSound) v.play().catch(() => {});
  cover.querySelector('.mute').textContent = withSound ? '🔊' : '🔇';
  cover.setAttribute('aria-label', withSound ? 'Turn sound off' : 'Turn sound on');
}, true);

/** Starts watching the covers inside `root` (new posts are found by themselves). */
export function watch(root) {
  if (!io) return; // very old browser: videos stay tap-to-play
  const add = el => { if (el.matches?.(COVERS)) io.observe(el); el.querySelectorAll?.(COVERS).forEach(c => io.observe(c)); };
  add(root);
  new MutationObserver(list => {
    for (const m of list) m.addedNodes.forEach(n => { if (n.nodeType === 1) add(n); });
    if (current && !current.isConnected) stop();
  }).observe(root, { childList: true, subtree: true });
}

// Leaving the screen or the app stops the video; coming back picks again.
window.addEventListener('hashchange', stop);
document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else pick(); });
