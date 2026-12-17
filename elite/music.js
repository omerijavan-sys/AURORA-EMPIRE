// PrimeGram Elite: music on posts, from PrimeGram's own music, as in PrimeGram X.
// The songs come from the same two places PrimeGram X's music picker uses: songs uploaded to PrimeGram
// (the music_tracks table) and the Audius catalogue (free, no key), searched with app_name=Primegram.
// A post keeps its song in the same columns PrimeGram X uses, so a song added here plays in PrimeGram X too:
// music_title, music_artist, music_art_url, music_url, music_youtube_id (the song's id), music_start, music_len, music_volume.
import * as api from './api.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const CLIP = 30; // seconds of the song that play with the post, as in PrimeGram X
const AUDIUS = 'https://api.audius.co';
const APP = 'Primegram';

/* ---------- Finding songs ---------- */
let host = null; // an Audius server, asked for once
async function audiusHost() {
  if (host) return host;
  const r = await fetch(AUDIUS);
  if (!r.ok) throw new Error('Music search is not available right now.');
  host = (await r.json()).data?.find(Boolean) || null;
  if (!host) throw new Error('Music search is not available right now.');
  return host;
}
const fromAudius = (t, h) => ({
  id: String(t.id), title: t.title || 'Untitled', artist: t.user?.name || 'Independent artist',
  art: t.artwork?.['150x150'] || t.artwork?.['480x480'] || null,
  url: `${h}/v1/tracks/${encodeURIComponent(t.id)}/stream?app_name=${APP}`,
  duration: typeof t.duration === 'number' ? t.duration : null,
});
async function audius(q) {
  const h = await audiusHost();
  const u = new URL(q ? `${h}/v1/tracks/search` : `${h}/v1/tracks/trending`);
  if (q) u.searchParams.set('query', q);
  u.searchParams.set('app_name', APP);
  u.searchParams.set('limit', '20');
  const r = await fetch(u);
  if (!r.ok) throw new Error('Music search is not available right now.');
  return ((await r.json()).data ?? []).filter(t => t?.id && t.is_streamable !== false).map(t => fromAudius(t, h));
}
async function uploaded(q) {
  const safe = q.replace(/[%,*()]/g, ' ').trim();
  const rows = await api.db(`music_tracks?select=id,title,artist,audio_url,cover_url,duration&order=created_at.desc&limit=10`
    + (safe ? `&or=(title.ilike.*${encodeURIComponent(safe)}*,artist.ilike.*${encodeURIComponent(safe)}*)` : ''));
  return rows.filter(r => r.audio_url).map(r => ({ id: `up_${r.id}`, title: r.title || 'Untitled', artist: r.artist || 'PrimeGram creator', art: r.cover_url, url: r.audio_url, duration: r.duration ?? null }));
}

/** PrimeGram's songs for a search (or the newest and trending ones when the search is empty).
    Songs uploaded to PrimeGram come first; a song with the same title is listed once. */
export async function searchMusic(q = '') {
  q = q.trim();
  const [a, b] = await Promise.allSettled([uploaded(q), audius(q)]);
  const mine = a.status === 'fulfilled' ? a.value : [], world = b.status === 'fulfilled' ? b.value : [];
  if (!mine.length && b.status === 'rejected') throw b.reason; // nothing to show: say why
  const titles = new Set(mine.map(s => s.title.toLowerCase()));
  return [...mine, ...world.filter(s => !titles.has(s.title.toLowerCase()))].slice(0, 30);
}

/** The columns a post saves for its song (all null when it has none). */
export function musicColumns(song) {
  if (!song) return {};
  return {
    music_title: song.title, music_artist: song.artist, music_art_url: song.art || null, music_url: song.url,
    music_youtube_id: song.id, music_start: Math.max(0, Math.round(song.start || 0)), music_len: CLIP, music_volume: 1,
  };
}

/** "♪ Song · Artist" for a post that has a song. */
export const musicLine = p => p.music_title ? `${p.music_title}${p.music_artist ? ` · ${p.music_artist}` : ''}` : '';

/* ---------- The picker on the New post screen ---------- */
/** Draws "Add music" in `box`. `get()` gives the chosen song ({ ...song, start }) or null. */
export function musicPicker(box) {
  let song = null, results = [], timer = 0, ask = 0;
  const preview = new Audio();
  preview.preload = 'none';
  let previewing = null; // id of the song being previewed
  const stopPreview = () => { preview.pause(); previewing = null; box.querySelectorAll('.m-play').forEach(b => { b.textContent = '▶'; b.setAttribute('aria-label', 'Preview'); }); };
  const playFrom = (url, at, id) => {
    stopPreview();
    previewing = id;
    if (preview.src !== url) preview.src = url;
    const go = () => { try { preview.currentTime = at; } catch { /* not seekable yet */ } preview.play().catch(() => {}); };
    preview.readyState >= 1 ? go() : preview.addEventListener('loadedmetadata', go, { once: true });
    if (preview.readyState < 1) preview.load();
  };
  // A preview stops at the end of the 30-second part, like the post will.
  preview.addEventListener('timeupdate', () => { if (song && previewing === 'chosen' && preview.currentTime >= song.start + CLIP) preview.currentTime = song.start; });

  const paint = () => {
    stopPreview();
    if (song) {
      const len = song.duration && song.duration > CLIP ? song.duration : 0;
      box.innerHTML = `<div class="m-chosen">
        ${song.art ? `<img src="${esc(song.art)}" alt="" width="44" height="44">` : '<span class="m-art">♪</span>'}
        <span class="grow"><b>${esc(song.title)}</b><span class="muted small">${esc(song.artist)}</span></span>
        <button type="button" class="m-play" data-chosen aria-label="Preview">▶</button>
        <button type="button" class="m-remove" aria-label="Remove music">×</button></div>
        ${len ? `<label class="m-start"><span class="muted small">Starts at <b id="mAt">${clock(song.start)}</b> · plays ${CLIP} seconds</span>
          <input type="range" id="mStart" min="0" max="${Math.floor(len - CLIP)}" step="1" value="${Math.round(song.start)}"></label>` : ''}`;
      return;
    }
    box.innerHTML = '<button type="button" class="btn line pick m-add" id="mAdd">♪ Add music</button>';
  };

  const sheet = () => {
    box.innerHTML = `<div class="m-sheet">
      <div class="m-head"><b>Add music</b><button type="button" class="m-close" aria-label="Close">×</button></div>
      <input class="field" id="mQ" type="search" placeholder="Search PrimeGram music" autocomplete="off" enterkeyhint="search">
      <ul class="m-list" id="mList" aria-live="polite"><li class="muted small m-note">Loading songs…</li></ul></div>`;
    const input = box.querySelector('#mQ');
    input.oninput = () => { clearTimeout(timer); timer = setTimeout(() => load(input.value), 350); };
    load('');
  };

  async function load(q) {
    const mine = ++ask, list = box.querySelector('#mList');
    if (!list) return;
    try {
      results = await searchMusic(q);
      if (mine !== ask || !list.isConnected) return;
      list.innerHTML = results.length ? results.map((s, i) => `<li class="m-song">
          <button type="button" class="m-pick" data-i="${i}">${s.art ? `<img src="${esc(s.art)}" alt="" width="44" height="44" loading="lazy">` : '<span class="m-art">♪</span>'}
          <span class="grow"><b>${esc(s.title)}</b><span class="muted small">${esc(s.artist)}${s.duration ? ` · ${clock(s.duration)}` : ''}</span></span></button>
          <button type="button" class="m-play" data-i="${i}" aria-label="Preview">▶</button></li>`).join('')
        : `<li class="muted small m-note">No songs found${q ? ` for “${esc(q)}”` : ''}.</li>`;
    } catch (x) {
      if (mine === ask && list.isConnected) list.innerHTML = `<li class="error m-note">${esc(x.message)}</li>`;
    }
  }

  box.addEventListener('click', e => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.id === 'mAdd') return sheet();
    if (t.classList.contains('m-close')) return paint();
    if (t.classList.contains('m-remove')) { song = null; return paint(); }
    if (t.classList.contains('m-pick')) { song = { ...results[Number(t.dataset.i)], start: 0 }; return paint(); }
    if (t.classList.contains('m-play')) {
      const id = t.hasAttribute('data-chosen') ? 'chosen' : t.dataset.i;
      if (previewing === id) return stopPreview();
      const s = id === 'chosen' ? song : results[Number(id)];
      playFrom(s.url, id === 'chosen' ? song.start : 0, id);
      t.textContent = '❚❚'; t.setAttribute('aria-label', 'Stop preview');
    }
  });
  box.addEventListener('input', e => {
    if (e.target.id !== 'mStart') return;
    song.start = Number(e.target.value);
    box.querySelector('#mAt').textContent = clock(song.start);
  });
  box.addEventListener('change', e => {
    if (e.target.id !== 'mStart') return;
    playFrom(song.url, song.start, 'chosen'); // hear the part that will play
    const b = box.querySelector('[data-chosen]'); if (b) { b.textContent = '❚❚'; b.setAttribute('aria-label', 'Stop preview'); }
  });
  window.addEventListener('hashchange', () => { stopPreview(); preview.removeAttribute('src'); preview.load(); }, { once: true });
  paint();
  return {
    get: () => song,
    clear: () => { song = null; paint(); },
    stop: stopPreview,
    show: on => { box.hidden = !on; if (!on) { song = null; paint(); } },
  };
}
