// PrimeGram Elite: videos play by themselves, muted, like PrimeGram X — but light enough for a low-end phone:
// only the one video that is mostly on screen plays, it starts loading only when it gets there, and when it
// scrolls away its video is taken out completely (stops the download and frees the phone's memory).
// Tap a playing video to turn the sound on or off: the setting is shared by every video in the app (sound.js).
// With Data saver on, nothing plays by itself: videos wait for a tap, as before.
// Photo posts with a song are in the same queue: only one thing ever plays — one video, or one post's song, or
// the story on top. A song plays only while sound is on (a muted song is pointless); the 🔇 on the post turns it on.

import { guard, swap, coverOf, failedBefore } from './video.js';
import { soundOn, setSound, follow, start as startVideo, toggleSound, icon, label as soundLabel } from './sound.js';

/** The tap-to-play covers in the feed, in posts with several photos/videos, and in Reels. */
const COVERS = 'button.media.video, button.video-in, button.reel-cover, .post-media[data-music]';
const isMusic = el => el.matches('.post-media[data-music]');
const badSongs = new Set(); // songs that failed to load on this phone: not tried again this visit
const SHOW = 0.6; // how much of a video must be on screen for it to play

const saverOn = () => { try { return localStorage.getItem('elite:data-saver') === '1'; } catch { return false; } };
let current = null; // the cover whose video is playing
let held = null; // the full-screen view (the story viewer) on top, if any: nothing behind it plays
const holding = () => !!held?.isConnected;
const seen = new Map(); // cover -> how much of it is on screen (0..1)

const io = 'IntersectionObserver' in window && new IntersectionObserver(entries => {
  for (const e of entries) seen.set(e.target, e.isIntersecting ? e.intersectionRatio : 0);
  pick();
}, { threshold: [0, 0.25, SHOW, 0.8, 1] });

function pick() {
  let best = null, most = SHOW - 0.001;
  for (const [cover, r] of seen) {
    if (!cover.isConnected) { seen.delete(cover); continue; }
    if (isMusic(cover) && (!soundOn() || badSongs.has(cover.dataset.music))) continue;
    if (r > most) { best = cover; most = r; }
  }
  if (best === current) return;
  stop();
  if (best && !holding() && !saverOn() && !document.hidden) start(best);
}

function start(cover) {
  if (isMusic(cover)) return startSong(cover);
  // A video that already failed on this phone is not downloaded again.
  if (failedBefore(cover.dataset.src)) { seen.delete(cover); swap(cover, cover.dataset.src, coverOf(cover), failedBefore(cover.dataset.src)); return; }
  current = cover;
  const v = document.createElement('video');
  v.className = 'auto';
  follow(v);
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
  mute.textContent = icon();
  cover.append(v, mute);
  cover.classList.add('autoplaying');
  const label = cover.querySelector('.play');
  if (label) { label.dataset.text = label.textContent; label.textContent = ''; label.classList.add('spin'); } // a spinner until the picture starts
  cover.setAttribute('aria-label', soundLabel());
  // Shown once the first picture is ready, so the cover stays until then (no black flash).
  v.addEventListener('playing', () => cover.classList.add('live'), { once: true });
  startVideo(v); // muted if the phone refuses sound before a first tap
}

/** Plays a post's song: from music_start, looping over music_len seconds, as PrimeGram X does. */
function startSong(box) {
  current = box;
  const url = box.dataset.music, from = Number(box.dataset.mstart) || 0, len = Math.max(5, Number(box.dataset.mlen) || 30);
  const a = document.createElement('audio');
  a.className = 'auto-song';
  a.preload = 'auto';
  a.volume = Math.min(1, Math.max(0, Number(box.dataset.mvol) || 1));
  // Jumps only where the phone says it can: on a server that can't seek, jumping would restart the song every time.
  const canSeek = () => { const r = a.seekable; return r.length > 0 && r.end(r.length - 1) >= from; };
  const toStart = () => { if (canSeek()) try { a.currentTime = from; } catch { /* not seekable yet */ } };
  a.addEventListener('loadedmetadata', toStart, { once: true });
  // Keeps to the chosen part: jumps to the start once the phone can seek there, and back at its end.
  a.addEventListener('timeupdate', () => { if (a.currentTime >= from + len || (a.currentTime < from - 0.5 && canSeek())) toStart(); });
  a.addEventListener('ended', () => { toStart(); a.play().catch(() => {}); });
  a.addEventListener('playing', () => box.classList.add('song-live'));
  a.addEventListener('error', () => {
    if (!a.getAttribute('src')) return; // taken out on purpose
    badSongs.add(url);
    const b = box.querySelector('.music-btn');
    if (b) { b.textContent = '♪'; b.disabled = true; b.setAttribute('aria-label', 'This song can’t play here'); }
    if (current === box) { stop(); pick(); }
  });
  a.src = url;
  box.append(a);
  box.classList.add('song-on');
  paintSong(box);
  // A phone that wants a tap before any sound: the song waits, and a tap on 🔇/🔊 starts it.
  a.play().catch(() => { if (current === box) { box.classList.add('song-wait'); paintSong(box); } });
}

function paintSong(box) {
  const b = box.querySelector('.music-btn');
  if (!b || b.disabled) return;
  const playing = box === current && !box.classList.contains('song-wait') && soundOn();
  b.textContent = playing ? '🔊' : '🔇';
  b.setAttribute('aria-label', playing ? 'Turn sound off' : 'Play the song');
  b.setAttribute('aria-pressed', String(playing));
}

/** Takes the playing video or song out: the cover with its ▶ comes back. */
function stop() {
  const cover = current;
  current = null;
  if (!cover) return;
  if (isMusic(cover)) {
    const a = cover.querySelector('audio.auto-song');
    if (a) { a.pause(); a.removeAttribute('src'); a.load(); a.remove(); }
    cover.classList.remove('song-on', 'song-live', 'song-wait');
    paintSong(cover);
    return;
  }
  const v = cover.querySelector('video.auto');
  if (v) { v.pause(); v.removeAttribute('src'); v.load(); v.remove(); }
  cover.querySelector('.mute')?.remove();
  cover.classList.remove('autoplaying', 'live');
  const label = cover.querySelector('.play');
  if (label?.dataset.text) { label.textContent = label.dataset.text; label.classList.remove('spin'); }
  cover.setAttribute('aria-label', 'Play video');
}

// Tap 🔇/🔊 on a post with a song: sound on (the song starts) or off (it stops).
document.addEventListener('click', e => {
  const b = e.target.closest?.('.music-btn');
  if (!b) return;
  e.preventDefault();
  e.stopPropagation();
  const box = b.closest('.post-media[data-music]');
  if (!box || b.disabled) return;
  if (box === current && box.classList.contains('song-wait')) { // the phone wanted this tap before playing sound
    box.classList.remove('song-wait');
    box.querySelector('audio.auto-song')?.play().catch(() => {});
    if (!soundOn()) setSound(true); else paintSong(box);
    return;
  }
  if (soundOn() && box === current) return setSound(false);
  if (!soundOn()) setSound(true); // starts the song through 'elite:sound' below, inside this tap
  if (box !== current && !holding()) { stop(); seen.set(box, Math.max(seen.get(box) || 0, SHOW)); start(box); }
}, true);

// Sound turned on or off anywhere in the app: a song stops when sound goes off, and may start when it comes on.
window.addEventListener('elite:sound', () => {
  if (current && isMusic(current) && !soundOn()) stop();
  pick();
  document.querySelectorAll('.post-media[data-music]').forEach(paintSong);
});

// Tap on a playing video: sound on/off (before the feed's own "tap to play" handler sees it).
document.addEventListener('click', e => {
  const cover = e.target.closest?.('.autoplaying');
  if (!cover) return;
  e.preventDefault();
  e.stopPropagation();
  const v = cover.querySelector('video.auto');
  if (!v) return;
  // A video the phone forced to mute while the setting is on: this tap just lets it play with sound.
  if (v.muted && soundOn()) { v.muted = false; v.play().catch(() => {}); cover.querySelector('.mute').textContent = icon(); return; }
  toggleSound();
}, true);

/** Holds every video behind a full-screen view (the story viewer): the autoplaying one stops, any video
    the person tapped is paused, and nothing starts until `hold(false)`, when autoplay picks again. */
export function hold(on, view = null) {
  held = on ? view : null;
  if (!on) { pick(); return; }
  stop();
  document.querySelectorAll('video').forEach(v => { if (!view?.contains(v) && !v.paused) v.pause(); });
}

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
