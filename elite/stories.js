// PrimeGram Elite: Stories. The row of circles on Home and the full-screen viewer.
// Same data as PrimeGram X: a story is a post with media_type 'story', shown for 24 hours.
// Photos stay 5 seconds, videos play to the end. Only the story on screen and the next photo download.
// Circles use profile photos, never story pictures, so the row itself costs almost no data.
import * as api from './api.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const DAY = 24 * 3600 * 1000;
export const PHOTO_MS = 5000;
const SEEN_KEY = 'elite:seen-stories';
const COLS = 'id,user_id,media_url,thumbnail_url,caption,music_title,music_artist,created_at';
const isVideo = u => /\.(mp4|webm|mov|m4v)(\?|$)/i.test(u || '');
const ago = t => {
  const s = Math.max(1, (Date.now() - Date.parse(t)) / 1000);
  return s < 3600 ? `${Math.max(1, Math.floor(s / 60))}m` : `${Math.floor(s / 3600)}h`;
};
const face = (p, size) => p?.avatar_url
  ? `<img class="av" src="${esc(p.avatar_url)}" alt="" loading="lazy" width="${size}" height="${size}" style="width:${size}px;height:${size}px">`
  : `<span class="av" style="width:${size}px;height:${size}px">${esc((p?.display_name || p?.username || '?').charAt(0).toUpperCase())}</span>`;

/* ---------- Which stories this phone has watched (kept 24 hours) ---------- */
function seenMap() {
  try {
    const m = JSON.parse(localStorage.getItem(SEEN_KEY)) || {};
    const now = Date.now();
    for (const id of Object.keys(m)) if (m[id] < now) delete m[id];
    return m;
  } catch { return {}; }
}
function markSeen(id) {
  const m = seenMap();
  m[id] = Date.now() + DAY;
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(m)); } catch { /* private mode: rings just stay */ }
}

/** Stories from the last 24 hours, grouped by person: mine first, then people with unwatched stories, newest first. */
export function group(rows, me, seen = seenMap()) {
  const by = new Map();
  for (const r of [...rows].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))) {
    if (!by.has(r.user_id)) by.set(r.user_id, []);
    by.get(r.user_id).push(r); // oldest first inside a person's stories, like PrimeGram X
  }
  const groups = [...by.values()].map(items => ({ user_id: items[0].user_id, items, unseen: items.some(s => !seen[s.id]), latest: Date.parse(items.at(-1).created_at) }));
  return groups.sort((a, b) => (b.user_id === me) - (a.user_id === me) || b.unseen - a.unseen || b.latest - a.latest);
}

/* ---------- The row on Home ---------- */
export async function storiesRow(box) {
  const me = api.user().id;
  let rows;
  try {
    rows = await api.db(`posts?select=${COLS}&media_type=eq.story&created_at=gte.${encodeURIComponent(new Date(Date.now() - DAY).toISOString())}&order=created_at.desc&limit=60`);
  } catch { box.hidden = true; return; } // stories are extra: if they fail, Home still works
  if (!document.body.contains(box)) return;
  rows = rows.filter(r => r.media_url);
  if (!rows.length) { box.hidden = true; return; }
  const ids = [...new Set(rows.map(r => r.user_id))];
  const people = Object.fromEntries((await api.db(`profiles?select=user_id,username,display_name,avatar_url&user_id=in.(${ids.join(',')})`).catch(() => [])).map(p => [p.user_id, p]));
  if (!document.body.contains(box)) return;

  const paint = () => {
    const groups = group(rows, me);
    box.hidden = false;
    box.innerHTML = `<div class="stories-row" role="list">${groups.map((g, i) => {
      const p = people[g.user_id];
      const name = g.user_id === me ? 'Your story' : p?.username || 'user';
      return `<button class="story-dot${g.unseen ? ' unseen' : ''}" role="listitem" data-i="${i}" aria-label="${esc(name)}${g.unseen ? ', new' : ''}">
        <span class="ring">${face(p, 58)}</span><span class="nm">${esc(name)}</span></button>`;
    }).join('')}</div>`;
    box.onclick = e => {
      const b = e.target.closest('.story-dot');
      if (b) openViewer(groups, Number(b.dataset.i), people, paint);
    };
  };
  paint();
}

/* ---------- The full-screen viewer ---------- */
let viewer = null; // only one at a time

export function openViewer(groups, gi, people, onClose = () => {}) {
  viewer?.close();
  const me = api.user()?.id;
  let si = Math.max(0, groups[gi].items.findIndex(s => !seenMap()[s.id])); // start at the first unwatched one
  let timer = 0, started = 0, done = 0, paused = false, held = false, holdT = 0, media = null;
  const counted = new Set();

  const el = document.createElement('div');
  el.className = 'story-viewer';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Stories');
  el.tabIndex = -1;
  document.body.append(el);
  document.body.classList.add('no-scroll');
  // The phone's back button closes the viewer instead of leaving Home.
  history.pushState({ eliteStory: true }, '');
  const onPop = () => close(true);
  window.addEventListener('popstate', onPop);

  function close(fromBack = false) {
    if (!el.isConnected) return;
    cancelAnimationFrame(timer);
    if (media?.tagName === 'VIDEO') { media.pause(); media.removeAttribute('src'); media.load(); }
    window.removeEventListener('popstate', onPop);
    document.removeEventListener('visibilitychange', onHide);
    el.remove();
    document.body.classList.remove('no-scroll');
    viewer = null;
    if (!fromBack && history.state?.eliteStory) history.back();
    onClose();
  }
  viewer = { close: () => close() };

  const story = () => groups[gi].items[si];
  const bars = () => el.querySelectorAll('.bars i');
  const fill = p => { const b = bars()[si]; if (b) b.style.setProperty('--p', Math.min(1, Math.max(0, p))); };

  function next() {
    if (si < groups[gi].items.length - 1) si++;
    else if (gi < groups.length - 1) { gi++; si = 0; }
    else return close();
    show();
  }
  function back() {
    if (si > 0) si--;
    else if (gi > 0) { gi--; si = groups[gi].items.length - 1; }
    else { done = 0; started = performance.now(); if (media?.tagName === 'VIDEO') media.currentTime = 0; return; }
    show();
  }

  function tick() {
    cancelAnimationFrame(timer);
    if (paused || !media) return;
    if (media.tagName === 'VIDEO') {
      if (media.duration) fill(media.currentTime / media.duration);
    } else {
      const p = (done + performance.now() - started) / PHOTO_MS;
      fill(p);
      if (p >= 1) return next();
    }
    timer = requestAnimationFrame(tick);
  }
  function pause(on) {
    if (paused === on) return;
    paused = on;
    el.classList.toggle('paused', on);
    if (media?.tagName === 'VIDEO') { if (on) media.pause(); else media.play().catch(() => {}); }
    else if (media) { if (on) done += performance.now() - started; else started = performance.now(); }
    if (!on) tick();
  }
  const onHide = () => { if (document.hidden) pause(true); };
  document.addEventListener('visibilitychange', onHide);

  function show() {
    cancelAnimationFrame(timer);
    if (media?.tagName === 'VIDEO') { media.pause(); media.removeAttribute('src'); media.load(); }
    media = null; done = 0; paused = false; el.classList.remove('paused');
    const s = story(), g = groups[gi], p = people[g.user_id];
    const music = s.music_title ? `<p class="story-music">♪ ${esc(s.music_title)}${s.music_artist ? ` · ${esc(s.music_artist)}` : ''}</p>` : '';
    const caption = s.caption && s.caption !== 'Story' ? `<p class="story-cap">${esc(s.caption)}</p>` : '';
    el.innerHTML = `<div class="bars">${g.items.map((_, k) => `<i style="--p:${k < si ? 1 : 0}"></i>`).join('')}</div>
      <div class="story-top">${face(p, 32)}<b>${esc(g.user_id === me ? 'Your story' : p?.username || 'user')}</b><span class="t">${ago(s.created_at)}</span>
        <button class="story-close" aria-label="Close stories">×</button></div>
      <div class="story-stage"><p class="story-wait">Loading…</p></div>
      <div class="story-foot">${caption}${music}</div>`;
    const stage = el.querySelector('.story-stage');
    if (isVideo(s.media_url)) {
      const v = document.createElement('video');
      v.playsInline = true; v.preload = 'auto';
      if (s.thumbnail_url) v.poster = s.thumbnail_url;
      v.onplaying = () => { stage.querySelector('.story-wait')?.remove(); tick(); };
      v.onended = next;
      v.onerror = () => failed(stage);
      v.src = s.media_url;
      stage.append(v);
      media = v;
      v.play().catch(() => { v.muted = true; v.play().catch(() => {}); }); // some phones only allow muted autoplay
    } else {
      const img = new Image();
      img.alt = s.caption && s.caption !== 'Story' ? s.caption : 'Story';
      img.decoding = 'async';
      // The 5 seconds start only once the photo is on screen, so slow data never skips a story.
      img.onload = () => { if (story() !== s) return; stage.querySelector('.story-wait')?.remove(); media = img; started = performance.now(); tick(); preloadNext(); };
      img.onerror = () => failed(stage);
      img.src = s.media_url;
      stage.append(img);
    }
    markSeen(s.id);
    if (g.user_id !== me && !counted.has(s.id)) { counted.add(s.id); api.rpc('register_post_view', { _post_id: s.id }).catch(() => {}); }
    el.focus();
  }

  function failed(stage) {
    stage.innerHTML = '<p class="story-wait">This story could not load.<br>Tap to go on.</p>';
    media = null;
  }

  function preloadNext() {
    const g = groups[gi], n = g.items[si + 1] ?? groups[gi + 1]?.items[0];
    if (n && !isVideo(n.media_url)) new Image().src = n.media_url; // videos are not preloaded: they may never be watched
  }

  /* Tap left third = back, the rest = next; press and hold = pause; swipe down = close. */
  let downX = 0, downY = 0;
  el.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    downX = e.clientX; downY = e.clientY; held = false;
    clearTimeout(holdT);
    holdT = setTimeout(() => { held = true; pause(true); }, 220);
  });
  el.addEventListener('pointerup', e => {
    if (e.target.closest('.story-close')) return close();
    if (e.target.closest('button')) return;
    clearTimeout(holdT);
    if (held) { held = false; pause(false); return; }
    if (e.clientY - downY > 80 && Math.abs(e.clientX - downX) < 60) return close();
    if (e.clientX < el.clientWidth * 0.35) back(); else next();
  });
  el.addEventListener('pointercancel', () => { clearTimeout(holdT); if (held) { held = false; pause(false); } });
  el.addEventListener('contextmenu', e => e.preventDefault()); // a long press must pause, not open the phone's menu
  el.addEventListener('keydown', e => {
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowRight') next();
    else if (e.key === 'ArrowLeft') back();
    else if (e.key === ' ') { e.preventDefault(); pause(!paused); }
  });

  show();
  return viewer;
}
