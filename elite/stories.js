// PrimeGram Elite: Stories. The row of circles on Home and the full-screen viewer.
// Same data as PrimeGram X: a story is a post with media_type 'story', shown for 24 hours.
// Photos stay 5 seconds, videos play to the end. Only the story on screen and the next photo download.
// Circles use profile photos, never story pictures, so the row itself costs almost no data.
// Like PrimeGram X: reactions and comments also reach the owner as a message; the owner sees how many people watched.
import { BLANK } from './video.js';
import { follow as followSound, start as startVideo, toggleSound, icon, label as soundLabel, soundOn } from './sound.js';
import * as api from './api.js';
import { removeFiles } from './manage.js';
import { addToHighlight } from './highlights.js';
import { hold as holdVideos } from './autoplay.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const DAY = 24 * 3600 * 1000;
export const PHOTO_MS = 5000;
export const REACTIONS = ['❤️', '😂', '😮', '🔥', '👏'];
const SEEN_KEY = 'elite:seen-stories';
const COLS = 'id,user_id,media_url,thumbnail_url,caption,music_title,music_artist,views_count,visibility,created_at';
const STAR = '<svg class="star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8 6.6 19.7l1.1-6.1L3.2 9.4l6.1-.8z"/></svg>';
const closeOnly = g => g.items.some(s => s.visibility === 'close_friends');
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
  let rows = [];
  try {
    rows = (await api.db(`posts?select=${COLS}&media_type=eq.story&created_at=gte.${encodeURIComponent(new Date(Date.now() - DAY).toISOString())}&order=created_at.desc&limit=60`))
      .filter(r => r.media_url);
  } catch { /* stories are extra: if they fail, Home still works and you can still add one */ }
  if (!document.body.contains(box)) return;
  const ids = [...new Set([me, ...rows.map(r => r.user_id)])];
  const people = Object.fromEntries((await api.db(`profiles?select=user_id,username,display_name,avatar_url&user_id=in.(${ids.join(',')})`).catch(() => [])).map(p => [p.user_id, p]));
  if (!document.body.contains(box)) return;

  const paint = () => {
    const groups = group(rows, me);
    const mine = groups[0]?.user_id === me;
    // "Your story" is always first: it opens your stories when you have some, and its + adds one.
    const own = `<div class="story-item" role="listitem">
      ${mine ? `<button class="story-dot${groups[0].unseen ? ' unseen' : ''}${closeOnly(groups[0]) ? ' cf' : ''}" data-i="0" aria-label="Your story">` : '<a class="story-dot" href="#/story/new" aria-label="Add to your story">'}
        <span class="ring">${face(people[me], 58)}</span><span class="nm">Your story</span>${mine ? '</button>' : '</a>'}
      <a class="add-story" href="#/story/new" aria-label="Add to your story">+</a></div>`;
    box.hidden = false;
    box.innerHTML = `<div class="stories-row" role="list">${own}${groups.map((g, i) => {
      if (g.user_id === me) return '';
      const name = people[g.user_id]?.username || 'user';
      return `<div class="story-item" role="listitem"><button class="story-dot${g.unseen ? ' unseen' : ''}${closeOnly(g) ? ' cf' : ''}" data-i="${i}" aria-label="${esc(name)}${g.unseen ? ', new' : ''}${closeOnly(g) ? ', close friends' : ''}">
        <span class="ring">${face(people[g.user_id], 58)}</span><span class="nm">${esc(name)}</span></button></div>`;
    }).join('')}</div>`;
    box.onclick = e => {
      const b = e.target.closest('button.story-dot');
      if (b) openViewer(groups, Number(b.dataset.i), people, { onClose: paint, onDelete: id => { rows = rows.filter(r => r.id !== id); } });
    };
  };
  paint();
}

/* ---------- The full-screen viewer ---------- */
let viewer = null; // only one at a time

/** Opens the full-screen viewer. With `highlight` ({ id, title }), it plays that highlight: the title shows instead of
 *  the name, and its owner can remove a story, rename or delete the highlight (onHighlightChange tells the profile). */
export function openViewer(groups, gi, people, { onClose = () => {}, onDelete = () => {}, highlight = null, onHighlightChange = () => {} } = {}) {
  viewer?.close();
  const me = api.user()?.id;
  let si = highlight ? 0 : Math.max(0, groups[gi].items.findIndex(s => !seenMap()[s.id])); // start at the first unwatched one
  let timer = 0, started = 0, done = 0, paused = false, held = false, holdT = 0, media = null, panelOpen = false;
  const counted = new Set();

  const el = document.createElement('div');
  el.className = 'story-viewer';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Stories');
  el.tabIndex = -1;
  document.body.append(el);
  document.body.classList.add('no-scroll');
  holdVideos(true, el); // posts behind the viewer stop: only the story plays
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
    holdVideos(false); // back on the feed: autoplay picks again
    if (!fromBack && history.state?.eliteStory) history.back();
    onClose();
  }
  viewer = { close: () => close() };

  const story = () => groups[gi].items[si];
  const owner = () => groups[gi].user_id;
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

  function footer(s) {
    const music = s.music_title ? `<p class="story-music">♪ ${esc(s.music_title)}${s.music_artist ? ` · ${esc(s.music_artist)}` : ''}</p>` : '';
    const caption = s.caption && s.caption !== 'Story' ? `<p class="story-cap">${esc(s.caption)}</p>` : '';
    if (owner() === me) {
      if (highlight) {
        return `${caption}${music}<div class="story-own">
          <span class="seen">👁 Seen by ${Number(s.views_count) || 0}</span>
          <button class="s-hl-out">Remove from highlight</button><button class="s-hl-name">Rename</button><button class="s-hl-del">Delete highlight</button></div>`;
      }
      return `${caption}${music}<div class="story-own">
        <span class="seen">👁 Seen by ${Number(s.views_count) || 0}</span>
        <button class="s-com">💬 Comments</button><button class="s-hl">＋ Highlight</button><button class="s-del">Delete</button></div>`;
    }
    const name = esc(people[owner()]?.username || 'them');
    return `${caption}${music}<div class="reacts">${REACTIONS.map(r => `<button class="react" data-r="${r}" aria-label="React ${r}">${r}</button>`).join('')}</div>
      <form class="story-reply"><input name="t" maxlength="500" placeholder="Comment to ${name}…" autocomplete="off" enterkeyhint="send"><button class="s-send">Send</button></form>
      <button class="s-com link">View comments</button><p class="story-note" aria-live="polite"></p>`;
  }

  function show() {
    cancelAnimationFrame(timer);
    if (media?.tagName === 'VIDEO') { media.pause(); media.removeAttribute('src'); media.load(); }
    media = null; done = 0; paused = false; panelOpen = false; el.classList.remove('paused');
    const s = story(), g = groups[gi], p = people[g.user_id];
    el.innerHTML = `<div class="bars">${g.items.map((_, k) => `<i style="--p:${k < si ? 1 : 0}"></i>`).join('')}</div>
      <div class="story-top">${face(p, 32)}<b>${esc(highlight ? highlight.title : g.user_id === me ? 'Your story' : p?.username || 'user')}</b><span class="t">${ago(s.created_at)}</span>${s.visibility === 'close_friends' ? `<span class="cf-tag">${STAR}Close friends</span>` : ''}
        ${isVideo(s.media_url) ? `<button class="s-mute" aria-label="${soundLabel()}" aria-pressed="${soundOn()}">${icon()}</button>` : ''}<button class="story-close" aria-label="Close stories">×</button></div>
      <div class="story-stage"><p class="story-wait">Loading…</p></div>
      <div class="story-foot">${footer(s)}</div>`;
    const stage = el.querySelector('.story-stage');
    if (isVideo(s.media_url)) {
      const v = document.createElement('video');
      v.playsInline = true; v.preload = 'auto';
      followSound(v); // the app's one sound setting, shared with the feed and Reels
      v.poster = s.thumbnail_url || BLANK; // no grey Android play icon while it loads
      v.onplaying = () => { stage.querySelector('.story-wait')?.remove(); tick(); };
      v.onended = next;
      v.onerror = () => failed(stage);
      v.src = s.media_url;
      stage.append(v);
      media = v;
      startVideo(v); // some phones only allow muted autoplay
    } else {
      const img = new Image();
      img.alt = s.caption && s.caption !== 'Story' ? s.caption : 'Story';
      img.decoding = 'async';
      // The 5 seconds start only once the photo is on screen, so slow data never skips a story.
      img.onload = () => { if (story() !== s) return; stage.querySelector('.story-wait')?.remove(); media = img; started = performance.now(); if (!paused) tick(); preloadNext(); };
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

  const note = text => { const n = el.querySelector('.story-note'); if (n) n.textContent = text; };
  /** A message to the story's owner, the way PrimeGram X sends story reactions and comments. */
  const tell = content => api.db('messages', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: { sender_id: me, receiver_id: owner(), content } });

  async function react(btn) {
    btn.disabled = true;
    try { await tell(`Reacted to your story: ${btn.dataset.r}`); note(`Sent ${btn.dataset.r}`); }
    catch (x) { note(x.message); }
    btn.disabled = false;
  }

  async function sendComment(form, after) {
    const text = form.t.value.trim();
    if (!text) return;
    const s = story(), btn = form.querySelector('button');
    btn.disabled = true;
    try {
      await api.db('story_comments', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: { story_id: s.id, user_id: me, content: text } });
      if (owner() !== me) tell(`Commented on your story: ${text}`).catch(() => {}); // like PrimeGram X; the comment is saved either way
      form.t.value = '';
      note('Comment sent');
      after?.();
    } catch (x) { note(x.message); el.querySelector('.panel-err') && (el.querySelector('.panel-err').textContent = x.message); }
    btn.disabled = false;
  }

  async function openComments() {
    panelOpen = true; pause(true);
    const s = story();
    el.querySelector('.story-panel')?.remove();
    el.insertAdjacentHTML('beforeend', `<div class="story-panel" role="dialog" aria-label="Comments">
      <div class="panel-head"><b>Comments</b><button class="panel-close" aria-label="Close comments">×</button></div>
      <div class="panel-list"><p class="muted small">Loading…</p></div>
      <form class="story-reply in-panel"><input name="t" maxlength="500" placeholder="Add a comment…" autocomplete="off" enterkeyhint="send"><button>Post</button></form>
      <p class="panel-err error"></p></div>`);
    const list = el.querySelector('.panel-list');
    const load = async () => {
      try {
        const rows = await api.db(`story_comments?select=id,user_id,content,created_at&story_id=eq.${s.id}&order=created_at.asc&limit=100`);
        const ids = [...new Set(rows.map(r => r.user_id))].filter(id => !people[id]);
        if (ids.length) (await api.db(`profiles?select=user_id,username,display_name,avatar_url&user_id=in.(${ids.join(',')})`).catch(() => [])).forEach(p => { people[p.user_id] = p; });
        if (!list.isConnected) return;
        list.innerHTML = rows.length ? rows.map(c => `<p class="comment" data-id="${c.id}"><b>${esc(people[c.user_id]?.username || 'user')}</b> ${esc(c.content)}
          ${c.user_id === me || owner() === me ? `<button class="c-del" data-id="${c.id}" aria-label="Delete comment">✕</button>` : ''}</p>`).join('')
          : '<p class="muted small">No comments yet.</p>';
      } catch (x) { list.innerHTML = `<p class="muted small">${esc(x.message)}</p>`; }
    };
    el.querySelector('.story-panel form').onsubmit = e => { e.preventDefault(); sendComment(e.target, load); };
    await load();
  }
  function closeComments() {
    el.querySelector('.story-panel')?.remove();
    panelOpen = false; pause(false);
  }

  async function deleteComment(btn) {
    btn.disabled = true;
    try {
      await api.db(`story_comments?id=eq.${btn.dataset.id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      btn.closest('.comment').remove();
    } catch (x) { btn.disabled = false; el.querySelector('.panel-err').textContent = x.message; }
  }

  async function deleteStory(btn) {
    pause(true);
    if (!confirm('Delete this story? Its comments go too.')) { pause(false); return; }
    const s = story();
    btn.disabled = true; btn.textContent = 'Deleting…';
    try {
      const rows = await api.db(`posts?id=eq.${s.id}&user_id=eq.${me}&select=id`, { method: 'DELETE', headers: { Prefer: 'return=representation' } });
      if (!rows?.length) throw new Error('This story could not be deleted.');
    } catch (x) { alert(x.message); btn.disabled = false; btn.textContent = 'Delete'; pause(false); return; }
    removeFiles(s);
    onDelete(s.id);
    const g = groups[gi];
    g.items.splice(si, 1);
    if (!g.items.length) { groups.splice(gi, 1); return close(); }
    si = Math.min(si, g.items.length - 1);
    show();
  }

  /* ---------- Highlights ---------- */
  async function toHighlight() {
    panelOpen = true; pause(true);
    await addToHighlight(el, story());
    panelOpen = false; pause(false);
  }
  async function outOfHighlight(btn) {
    const s = story();
    btn.disabled = true;
    try {
      await api.db(`story_highlight_items?highlight_id=eq.${highlight.id}&post_id=eq.${s.id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    } catch (x) { btn.disabled = false; alert(x.message); return; }
    onHighlightChange();
    const g = groups[gi];
    g.items.splice(si, 1);
    if (!g.items.length) return close();
    si = Math.min(si, g.items.length - 1);
    show();
  }
  async function renameHighlight() {
    pause(true);
    const title = prompt('Highlight name', highlight.title)?.trim();
    if (title && title !== highlight.title) {
      try {
        await api.db(`story_highlights?id=eq.${highlight.id}`, { method: 'PATCH', body: { title: title.slice(0, 30) }, headers: { Prefer: 'return=minimal' } });
        highlight.title = title.slice(0, 30);
        el.querySelector('.story-top b').textContent = highlight.title;
        onHighlightChange();
      } catch (x) { alert(x.message); }
    }
    pause(false);
  }
  async function deleteHighlight() {
    pause(true);
    if (!confirm(`Delete the highlight "${highlight.title}"? The stories themselves stay.`)) { pause(false); return; }
    try {
      await api.db(`story_highlights?id=eq.${highlight.id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    } catch (x) { alert(x.message); pause(false); return; }
    onHighlightChange();
    close();
  }

  /* Tap left third = back, the rest = next; press and hold = pause; swipe down = close.
     Buttons, the comment box and the comments panel are left alone. */
  const busyArea = t => t.closest('button, input, form, .story-panel, .reacts, .story-own');
  let downX = 0, downY = 0, downOk = false;
  el.addEventListener('pointerdown', e => {
    downOk = !busyArea(e.target) && !panelOpen;
    if (!downOk) return;
    downX = e.clientX; downY = e.clientY; held = false;
    clearTimeout(holdT);
    holdT = setTimeout(() => { held = true; pause(true); }, 220);
  });
  el.addEventListener('pointerup', e => {
    if (!downOk) return;
    downOk = false;
    clearTimeout(holdT);
    if (held) { held = false; pause(false); return; }
    if (e.clientY - downY > 80 && Math.abs(e.clientX - downX) < 60) return close();
    if (e.clientX < el.clientWidth * 0.35) back(); else next();
  });
  el.addEventListener('pointercancel', () => { clearTimeout(holdT); if (held) { held = false; pause(false); } });
  el.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.classList.contains('story-close')) close();
    else if (b.classList.contains('s-mute')) {
      // A video the phone forced to mute while the setting is on: this tap just lets it play with sound.
      if (media?.tagName === 'VIDEO' && media.muted && soundOn()) { media.muted = false; media.play().catch(() => {}); b.textContent = icon(); }
      else toggleSound();
    }
    else if (b.classList.contains('react')) react(b);
    else if (b.classList.contains('s-com')) openComments();
    else if (b.classList.contains('panel-close')) closeComments();
    else if (b.classList.contains('c-del')) deleteComment(b);
    else if (b.classList.contains('s-del')) deleteStory(b);
    else if (b.classList.contains('s-hl')) toHighlight();
    else if (b.classList.contains('s-hl-out')) outOfHighlight(b);
    else if (b.classList.contains('s-hl-name')) renameHighlight();
    else if (b.classList.contains('s-hl-del')) deleteHighlight();
  });
  el.addEventListener('submit', e => {
    if (e.target.classList.contains('in-panel')) return; // handled by the panel
    e.preventDefault();
    sendComment(e.target);
  });
  // Typing a comment pauses the story; leaving the box carries on.
  el.addEventListener('focusin', e => { if (e.target.tagName === 'INPUT') pause(true); });
  el.addEventListener('focusout', e => { if (e.target.tagName === 'INPUT' && !panelOpen) setTimeout(() => { if (!el.contains(document.activeElement) || document.activeElement.tagName !== 'INPUT') pause(false); }, 0); });
  el.addEventListener('contextmenu', e => e.preventDefault()); // a long press must pause, not open the phone's menu
  el.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') { if (e.key === 'Escape') e.target.blur(); return; }
    if (e.key === 'Escape') { if (panelOpen) closeComments(); else close(); }
    else if (panelOpen) return;
    else if (e.key === 'ArrowRight') next();
    else if (e.key === 'ArrowLeft') back();
    else if (e.key === ' ') { e.preventDefault(); pause(!paused); }
  });

  show();
  return viewer;
}
