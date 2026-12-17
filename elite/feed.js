// PrimeGram Elite: Home feed (10 posts at a time), likes, comments, and the photo helpers the Create screen uses.
// Images load only when scrolled to; videos load only when tapped; photos are shrunk on the phone before upload.
import * as api from './api.js';
import { badge } from './badge.js';
import { onManageClick } from './manage.js';
import { storiesRow } from './stories.js';
import { saver } from './prefs.js';
import { guard, swap, coverOf, failedBefore } from './video.js';
import { follow as followSound, start as startVideo } from './sound.js';
import { loadTags, tagMarkup, toggleTagPanel } from './tags.js';
import { follow } from './privacy.js';
import { musicLine } from './music.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const PAGE = 10;
const COLS = 'id,user_id,caption,media_url,media_type,media_items,thumbnail_url,likes_count,hide_likes,allow_comments,visibility,location,created_at,music_title,music_artist,music_url,music_start,music_len,music_volume';
const ago = t => {
  const s = Math.max(1, (Date.now() - Date.parse(t)) / 1000);
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 604800) return `${Math.floor(s / 86400)}d`;
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};
const avatar = (p, size = 36) => p?.avatar_url
  ? `<img class="av" src="${esc(p.avatar_url)}" alt="" loading="lazy" width="${size}" height="${size}" style="width:${size}px;height:${size}px">`
  : `<span class="av" style="width:${size}px;height:${size}px">${esc((p?.display_name || p?.username || '?').charAt(0).toUpperCase())}</span>`;
const heart = on => `<svg viewBox="0 0 24 24" class="${on ? 'liked' : ''}"><path d="M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z"/></svg>`;
// Shows @names in bold; everything else stays plain text.
const withMentions = t => esc(t).replace(/@([A-Za-z0-9_.]{2,30})/g, '<b>@$1</b>');

async function profiles(ids) {
  if (!ids.length) return {};
  const rows = await api.db(`profiles?select=user_id,username,display_name,avatar_url,is_verified,is_official,badge&user_id=in.(${ids.join(',')})`).catch(() => []);
  return Object.fromEntries(rows.map(p => [p.user_id, p]));
}

/** One post's picture or video. Videos show their cover and only download when tapped. */
function media(p) {
  const items = (Array.isArray(p.media_items) ? p.media_items : []).filter(i => i && typeof i.url === 'string' && i.url);
  const lite = saver();
  if (items.length > 1) return carousel(items, lite);
  if (p.media_type === 'video') {
    return `<button class="media video" data-src="${esc(p.media_url)}" aria-label="Play video">
      ${p.thumbnail_url && !lite ? `<img src="${esc(p.thumbnail_url)}" alt="" loading="lazy" decoding="async">` : ''}<span class="play">▶ Tap to play</span></button>`;
  }
  if (p.media_url && p.media_type !== 'text') {
    // Data saver: the photo downloads only when tapped.
    if (lite) return `<button class="media tapload" data-src="${esc(p.media_url)}" aria-label="Load photo"><span class="play">📷 Tap to load photo</span></button>`;
    return `<div class="media"><img src="${esc(p.media_url)}" alt="" loading="lazy" decoding="async"></div>`;
  }
  return '';
}

/* ---------- Swipeable photos (posts with 2+ photos or videos) ----------
   Swiping uses the browser's own scroll snapping: no library, no animation code.
   Only the first photo loads with the post; the next one loads when the person touches the post,
   and the rest load one ahead as they swipe, so unseen photos never use data. */
function slide(item, i, lite) {
  const src = esc(item.url), n = i + 1;
  if (item.type === 'video') {
    const cover = item.thumb ? `<img ${i || lite ? 'data-src' : 'src'}="${esc(item.thumb)}" alt="" decoding="async">` : '';
    return `<div class="slide vid"><button class="video-in" data-src="${src}" aria-label="Play video ${n}">${cover}<span class="play">▶ Tap to play</span></button></div>`;
  }
  return `<div class="slide"><img ${i || lite ? 'data-src' : 'src'}="${src}" alt="Photo ${n}" ${i ? '' : 'loading="lazy" '}decoding="async"></div>`;
}

function carousel(items, lite) {
  const n = items.length;
  return `<div class="media carousel" role="group" aria-roledescription="carousel" aria-label="${n} photos">
    <div class="track" tabindex="0">${items.map((it, i) => slide(it, i, lite)).join('')}</div>
    ${lite ? `<button class="tapall" aria-label="Load photos"><span class="play">📷 Tap to load ${n} photos</span></button>` : ''}
    <span class="count" aria-live="polite">1/${n}</span>
    <button class="arrow prev" aria-label="Previous photo" hidden>‹</button>
    <button class="arrow next" aria-label="Next photo">›</button>
    <div class="dots" aria-hidden="true">${items.map((_, i) => `<i${i ? '' : ' class="on"'}></i>`).join('')}</div>
  </div>`;
}

/** Loads the photo at index i (and its video cover) if it has not loaded yet. */
function wake(track, i) {
  track.children[i]?.querySelectorAll('img[data-src]').forEach(img => { img.src = img.dataset.src; img.removeAttribute('data-src'); });
}

function onSlide(track) {
  const box = track.parentElement, w = track.clientWidth || 1;
  const i = Math.round(track.scrollLeft / w), n = track.children.length;
  wake(track, i); wake(track, i + 1);
  if (box.dataset.i === String(i)) return;
  box.dataset.i = i;
  box.querySelector('.count').textContent = `${i + 1}/${n}`;
  box.querySelectorAll('.dots i').forEach((d, k) => d.classList.toggle('on', k === i));
  box.querySelector('.prev').hidden = i === 0;
  box.querySelector('.next').hidden = i === n - 1;
}

// scroll does not bubble, so one listener on the page catches every carousel (feed, single post, any later list).
document.addEventListener('scroll', e => { if (e.target.classList?.contains('track')) onSlide(e.target); }, { capture: true, passive: true });
// The first touch on a post loads its second photo, so the first swipe is not blank.
document.addEventListener('pointerdown', e => { const c = e.target.closest?.('.carousel'); if (c && !c.querySelector('.tapall')) wake(c.querySelector('.track'), 1); }, { capture: true, passive: true });
document.addEventListener('keydown', e => {
  if (!e.target.classList?.contains('track') || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  e.preventDefault();
  step(e.target, e.key === 'ArrowRight' ? 1 : -1);
});

function step(track, dir) {
  const i = Math.round(track.scrollLeft / (track.clientWidth || 1)) + dir;
  wake(track, i);
  const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  track.scrollTo({ left: i * track.clientWidth, behavior: smooth ? 'smooth' : 'auto' });
}

/** Posts on screen, by id, so the "⋯" menu can edit or delete them without downloading them again. */
export const seen = new Map();

/* ---------- Saved posts ----------
   post_saves is new: until the database has it, the Save button stays hidden. */
const saves = { on: false, mine: new Set() };
const SAVE_ICON = '<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4z"/></svg>';
/** Learns which of these posts the person saved; turns Save on once post_saves answers. */
async function loadSaves(ids) {
  if (!ids.length) return;
  try {
    const rows = await api.db(`post_saves?select=post_id&user_id=eq.${api.user().id}&post_id=in.(${ids.join(',')})`);
    saves.on = true;
    rows.forEach(r => saves.mine.add(r.post_id));
  } catch { saves.on = false; }
}
async function toggleSave(post, btn) {
  if (btn.disabled) return;
  const me = api.user().id, id = post.dataset.id, on = btn.dataset.on !== '1';
  const paint = state => { btn.dataset.on = state ? 1 : 0; btn.setAttribute('aria-pressed', state); btn.setAttribute('aria-label', state ? 'Saved' : 'Save'); state ? saves.mine.add(id) : saves.mine.delete(id); };
  paint(on);
  btn.disabled = true;
  try {
    if (on) await api.db('post_saves', { method: 'POST', body: { post_id: id, user_id: me }, headers: { Prefer: 'return=minimal' } });
    else await api.db(`post_saves?post_id=eq.${id}&user_id=eq.${me}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    toast(on ? 'Saved. Find it in your profile under Saved.' : 'Removed from saved');
  } catch (x) {
    if (!(on && x.status === 409)) { paint(!on); toast(x.message); }
  }
  btn.disabled = false;
}

export function card(p, who, liked, ncomments = 0) {
  const u = who[p.user_id];
  const mine = p.user_id === api.user()?.id;
  seen.set(p.id, { p, u });
  const m = media(p), tag = tagMarkup(p.id, !!m), song = musicLine(p);
  // A song plays with a photo or text post (a video keeps its own sound). Only songs with a file can play here.
  const items = Array.isArray(p.media_items) ? p.media_items : [];
  const playable = song && /^https:\/\//.test(p.music_url || '') && p.media_type !== 'video' && !items.some(i => i?.type === 'video');
  const songData = playable ? ` data-music="${esc(p.music_url)}" data-mstart="${Number(p.music_start) || 0}" data-mlen="${Number(p.music_len) || 30}" data-mvol="${p.music_volume ?? 1}"` : '';
  return `<article class="post" data-id="${p.id}" data-owner="${p.user_id}">
    <div class="post-top"><a class="post-head" href="#/u/${p.user_id}">${avatar(u)}<span class="grow"><b>${esc(u?.username || 'user')}</b>${badge(u)}${p.location ? `<span class="where">${esc(p.location)}</span>` : ''}${song ? `<span class="where song">♪ ${esc(song)}</span>` : ''}</span>${p.visibility === 'followers' ? '<span class="muted small" title="Only followers can see this">Followers</span>' : ''}<span class="muted small">${ago(p.created_at)}</span></a>${mine ? '<button class="more" aria-label="Post options" aria-haspopup="menu" aria-expanded="false">⋯</button>' : ''}</div>
    <div class="post-media${m ? '' : ' no-media'}"${songData}>${m || (playable ? `<div class="song-strip">♪ ${esc(song)}</div>` : '')}${playable ? '<button class="music-btn" aria-label="Play the song" aria-pressed="false">🔇</button>' : ''}<span class="burst" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z"/></svg></span>${tag.onMedia}</div>
    <div class="post-actions">
      <button class="act like" data-on="${liked ? 1 : 0}" aria-label="Like">${heart(liked)}</button>
      ${p.allow_comments === false ? '' : '<button class="act comments" aria-label="Comments"><svg viewBox="0 0 24 24"><path d="M4 5h16v11H8l-4 4z"/></svg></button>'}
      <button class="act share" aria-label="Share"><svg viewBox="0 0 24 24"><path d="M21 3L10 14M21 3l-7 18-4-7-7-4z"/></svg></button>
      <span class="muted small likes">${p.hide_likes && p.user_id !== api.user()?.id ? '' : `${p.likes_count} likes`}</span>
      ${saves.on ? `<button class="act psave" data-on="${saves.mine.has(p.id) ? 1 : 0}" aria-pressed="${saves.mine.has(p.id)}" aria-label="${saves.mine.has(p.id) ? 'Saved' : 'Save'}">${SAVE_ICON}</button>` : ''}
    </div>
    ${tag.line}
    ${p.caption ? `<p class="caption"><b>${esc(u?.username || '')}</b> ${withMentions(p.caption)}</p>` : ''}
    ${ncomments && p.allow_comments !== false ? `<button class="view-comments">View ${ncomments === 1 ? '1 comment' : `all ${ncomments} comments`}</button>` : ''}
    <div class="comments-box" hidden></div>
  </article>`;
}

/* ---------- Feed ---------- */
export async function feedView(main) {
  main.innerHTML = `<div class="view">
    <div id="stories" hidden></div>
    <a class="btn" id="newPost" href="#/create">+ New post</a>
    <div id="posts"></div>
    <p class="empty" id="feedMore">Loading…</p>
  </div>`;
  const list = document.getElementById('posts'), more = document.getElementById('feedMore');
  list.onclick = onPostClick;
  onDoubleTap(list);
  storiesRow(document.getElementById('stories')); // loads beside the feed, never holds it up
  const me = api.user().id;
  let before = null;

  const load = async () => {
    more.textContent = 'Loading…';
    try {
      const rows = await api.db(`posts?select=${COLS}&media_type=neq.story&is_adult=eq.false&order=created_at.desc&limit=${PAGE}`
        + (before ? `&created_at=lt.${encodeURIComponent(before)}` : ''));
      const ids = rows.map(r => r.id);
      const [who, likes, comments] = await Promise.all([
        profiles([...new Set(rows.map(r => r.user_id))]),
        ids.length ? api.db(`post_likes?select=post_id&user_id=eq.${me}&post_id=in.(${ids.join(',')})`).catch(() => []) : [],
        ids.length ? api.db(`post_comments?select=post_id&post_id=in.(${ids.join(',')})&limit=2000`).catch(() => []) : [],
        loadSaves(ids),
        loadTags(ids),
      ]);
      if (!document.body.contains(list)) return;
      const mine = new Set(likes.map(l => l.post_id)), n = {};
      comments.forEach(c => { n[c.post_id] = (n[c.post_id] || 0) + 1; });
      const first = !before;
      list.insertAdjacentHTML('beforeend', rows.map(p => card(p, who, mine.has(p.id), n[p.id])).join(''));
      if (first && rows.length >= 3) suggestions(list.children[2]);
      before = rows.at(-1)?.created_at ?? before;
      if (!list.children.length) more.textContent = 'No posts yet. Be the first to post!';
      else if (rows.length === PAGE) { more.innerHTML = '<button class="btn line">Load more</button>'; more.firstChild.onclick = load; }
      else more.textContent = "You're all caught up.";
    } catch (e) {
      more.innerHTML = `${esc(e.message)}<br><br><button class="btn line small">Try again</button>`;
      more.querySelector('button').onclick = load;
    }
  };
  await load();
}

/** Double-tap a photo or video: like it, with a heart, as in PrimeGram X. */
function onDoubleTap(list) {
  let last = 0, where = null;
  list.addEventListener('pointerup', e => {
    const box = e.target.closest('.post-media');
    if (!box || e.target.closest('.arrow, .cant a, .tag-btn, .music-btn')) return;
    const now = Date.now();
    if (now - last < 300 && where === box) {
      last = 0;
      const post = box.closest('.post'), like = post.querySelector('.like');
      if (like.dataset.on !== '1') toggleLike(post, like);
      box.classList.remove('burst-on'); void box.offsetWidth; box.classList.add('burst-on');
    } else { last = now; where = box; }
  });
}

/* ---------- Suggested for you ---------- */
async function suggestions(after) {
  let people;
  try { people = await api.rpc('suggested_people', { _limit: 10 }); } catch { return; }
  if (!people?.length || !after?.isConnected) return;
  const row = document.createElement('section');
  row.className = 'suggest';
  row.innerHTML = `<header><b>Suggested for you</b><button class="suggest-x" aria-label="Hide suggestions">×</button></header>
    <div class="suggest-row">${people.map(p => `<div class="suggest-card" data-id="${p.user_id}">
      <a href="#/u/${p.user_id}">${avatar(p, 64)}<b>${esc(p.username)}</b>${badge(p)}<span class="muted small">${p.followers === 1 ? '1 follower' : `${p.followers} followers`}</span></a>
      <button class="btn small">Follow</button></div>`).join('')}</div>`;
  after.after(row);
  row.onclick = async e => {
    if (e.target.closest('.suggest-x')) return row.remove();
    const btn = e.target.closest('.suggest-card .btn');
    if (!btn || btn.disabled) return;
    btn.disabled = true;
    let now;
    try { now = await follow(btn.parentElement.dataset.id); } catch (x) { btn.disabled = false; return toast(x.message); }
    btn.textContent = now === 'requested' ? 'Requested' : 'Following'; btn.classList.add('line');
  };
}

/** Like, comments and video taps for any list of post cards (feed now, profiles later). */
export function onPostClick(e) {
  const post = e.target.closest('.post');
  if (!post) return;
  if (onManageClick(e, post)) return;
  const arrow = e.target.closest('.carousel .arrow');
  if (arrow) return step(arrow.parentElement.querySelector('.track'), arrow.classList.contains('next') ? 1 : -1);
  const tap = e.target.closest('.tapload');
  if (tap) {
    const box = document.createElement('div');
    box.className = 'media';
    box.innerHTML = `<img src="${esc(tap.dataset.src)}" alt="" decoding="async">`;
    tap.replaceWith(box);
    return;
  }
  const all = e.target.closest('.tapall');
  if (all) {
    const track = all.parentElement.querySelector('.track');
    all.remove();
    wake(track, 0); wake(track, 1);
    return;
  }
  if (e.target.closest('.tag-btn, .tag-more, .tag-list')) return toggleTagPanel(post);
  if (e.target.closest('.psave')) return toggleSave(post, e.target.closest('.psave'));
  if (e.target.closest('.share')) return sharePost(post.dataset.id, e.target.closest('.share'));
  const video = e.target.closest('.media.video, .video-in');
  if (video) {
    const url = video.dataset.src, thumb = coverOf(video);
    if (failedBefore(url)) { swap(video, url, thumb, failedBefore(url)); return; }
    const v = document.createElement('video');
    if (thumb) v.poster = thumb;
    guard(v, why => swap(v, url, thumb, why));
    v.src = url; v.controls = true; v.playsInline = true; v.preload = 'none';
    followSound(v); // the app's one sound setting; its mute button changes it for every video
    v.className = video.classList.contains('video-in') ? 'video-in' : 'media';
    // Only one video plays at a time inside a post with several.
    post.querySelectorAll('video').forEach(o => o.pause());
    video.replaceWith(v);
    startVideo(v);
    return;
  }
  if (e.target.closest('.like')) return toggleLike(post, e.target.closest('.like'));
  if (e.target.closest('.comments, .view-comments')) return toggleComments(post);
}

/** Link to one post in Elite. */
export const postLink = id => `${location.origin}${location.pathname}#/p/${id}`;

/** The phone's own share sheet, or copy the link where there is none. */
async function sharePost(id, btn) {
  const url = postLink(id);
  if (navigator.share) {
    try { await navigator.share({ title: 'PrimeGram', url }); return; } catch (x) { if (x.name === 'AbortError') return; }
  }
  let ok = false;
  try { await navigator.clipboard.writeText(url); ok = true; } catch { /* no clipboard: show the link */ }
  toast(ok ? 'Link copied' : url);
  btn.blur();
}

let toastTimer = 0;
export function toast(text) {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('p'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = text; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2500);
}

async function toggleLike(post, btn) {
  if (btn.disabled) return;
  const me = api.user().id, id = post.dataset.id, on = btn.dataset.on !== '1';
  const count = post.querySelector('.likes');
  const n = parseInt(count.textContent, 10);
  const paint = state => {
    btn.dataset.on = state ? 1 : 0;
    btn.innerHTML = heart(state);
    if (!Number.isNaN(n)) count.textContent = `${Math.max(0, n + (state === on ? (on ? 1 : -1) : 0))} likes`;
  };
  paint(on);
  btn.disabled = true;
  try {
    if (on) await api.db('post_likes', { method: 'POST', body: { post_id: id, user_id: me }, headers: { Prefer: 'return=minimal' } });
    else await api.db(`post_likes?post_id=eq.${id}&user_id=eq.${me}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
  } catch (x) {
    if (!(on && x.status === 409)) paint(!on); // 409 = already liked: keep it liked
  }
  btn.disabled = false;
}

/* ---------- Comments ---------- */
async function likeComment(btn, id) {
  if (btn.disabled) return;
  const me = api.user().id, on = btn.dataset.on !== '1', count = btn.lastElementChild, n = Number(count.textContent) || 0;
  const paint = state => {
    btn.dataset.on = state ? 1 : 0; btn.setAttribute('aria-pressed', state);
    btn.firstElementChild.outerHTML = heart(state);
    const now = Math.max(0, n + (state === on ? (on ? 1 : -1) : 0));
    count.textContent = now || '';
  };
  paint(on);
  btn.disabled = true;
  try {
    if (on) await api.db('post_comment_likes', { method: 'POST', body: { comment_id: id, user_id: me }, headers: { Prefer: 'return=minimal' } });
    else await api.db(`post_comment_likes?comment_id=eq.${id}&user_id=eq.${me}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
  } catch (x) {
    if (!(on && x.status === 409)) { paint(!on); toast(x.message); }
  }
  btn.disabled = false;
}

async function toggleComments(post) {
  const box = post.querySelector('.comments-box');
  if (!box.hidden) { box.hidden = true; return; }
  box.hidden = false;
  box.innerHTML = '<p class="muted small">Loading comments…</p>';
  const id = post.dataset.id, me = api.user().id;
  // Replies need post_comments.parent_id; until the database has it, comments show without Reply.
  let rows, replies = true;
  try {
    try {
      rows = await api.db(`post_comments?select=id,user_id,content,created_at,parent_id&post_id=eq.${id}&order=created_at.desc&limit=100`);
    } catch (x) {
      if (x.status !== 400) throw x;
      replies = false;
      rows = await api.db(`post_comments?select=id,user_id,content,created_at&post_id=eq.${id}&order=created_at.desc&limit=100`);
    }
  } catch (e) {
    box.innerHTML = `<p class="muted small">${esc(e.message)}</p>`;
    return;
  }
  rows.reverse();
  // Comment likes need post_comment_likes; until the database has it, comments show without hearts.
  const ids = rows.map(c => c.id);
  const [who, likeRows] = await Promise.all([
    profiles([...new Set(rows.map(c => c.user_id))]),
    ids.length ? api.db(`post_comment_likes?select=comment_id,user_id&comment_id=in.(${ids.join(',')})&limit=5000`).catch(() => null) : [],
  ]);
  const likesOn = likeRows !== null, nLikes = {}, iLike = new Set();
  (likeRows || []).forEach(l => { nLikes[l.comment_id] = (nLikes[l.comment_id] || 0) + 1; if (l.user_id === me) iLike.add(l.comment_id); });
  const cHeart = c => likesOn && c.id ? `<button class="c-like" data-on="${iLike.has(c.id) ? 1 : 0}" aria-pressed="${iLike.has(c.id)}" aria-label="Like comment">${heart(iLike.has(c.id))}<span>${nLikes[c.id] || ''}</span></button>` : '';
  const name = c => (c.user_id === me ? 'You' : who[c.user_id]?.username || 'user');
  const line = c => `<div class="comment${c.parent_id ? ' reply' : ''}" data-id="${c.id}" data-user="${esc(who[c.user_id]?.username || '')}">
    ${cHeart(c)}<p><b>${esc(name(c))}</b> ${withMentions(c.content)}</p>
    <span class="comment-meta">${ago(c.created_at)}${replies ? ' · <button class="reply-btn">Reply</button>' : ''}</span></div>`;
  const tops = rows.filter(c => !c.parent_id), under = {};
  rows.filter(c => c.parent_id).forEach(c => (under[c.parent_id] = under[c.parent_id] || []).push(c));
  const thread = c => {
    const kids = under[c.id] || [];
    return `<div class="thread" data-top="${c.id}">${line(c)}${kids.length > 2
      ? `<button class="more-replies">View ${kids.length} replies</button><div class="replies" hidden>${kids.map(line).join('')}</div>`
      : `<div class="replies">${kids.map(line).join('')}</div>`}</div>`;
  };
  box.innerHTML = `<div class="comment-list">${tops.map(thread).join('') || '<p class="muted small none">No comments yet.</p>'}</div>
    <p class="replying" hidden><span></span><button type="button" aria-label="Cancel reply">×</button></p>
    <form class="composer inline"><input class="field" name="t" placeholder="Add a comment… (@name to mention)" maxlength="500" autocomplete="off"><button class="btn small" type="submit">Post</button></form>`;
  const form = box.querySelector('form'), listEl = box.querySelector('.comment-list'), replying = box.querySelector('.replying');
  let replyTo = null; // id of the top comment being answered
  const stopReply = () => { replyTo = null; replying.hidden = true; form.t.placeholder = 'Add a comment… (@name to mention)'; };
  replying.querySelector('button').onclick = () => { stopReply(); form.t.value = ''; };
  listEl.onclick = e => {
    const like = e.target.closest('.c-like');
    if (like) return likeComment(like, like.closest('.comment').dataset.id);
    const more = e.target.closest('.more-replies');
    if (more) { more.nextElementSibling.hidden = false; more.remove(); return; }
    const r = e.target.closest('.reply-btn');
    if (!r) return;
    const c = r.closest('.comment'), user = c.dataset.user;
    replyTo = c.closest('.thread').dataset.top;
    replying.hidden = false;
    replying.firstElementChild.textContent = `Replying to ${user ? '@' + user : 'this comment'}`;
    // Naming the person also sends them an alert (PrimeGram X's @mentions).
    if (user && !form.t.value.includes('@' + user)) form.t.value = `@${user} ${form.t.value}`;
    form.t.placeholder = 'Add a reply…';
    form.t.focus();
  };
  form.onsubmit = async e => {
    e.preventDefault();
    const content = form.t.value.trim();
    if (!content) return;
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const body = { post_id: id, user_id: me, content };
      if (replyTo) body.parent_id = replyTo;
      const [made] = await api.db('post_comments', { method: 'POST', body, headers: { Prefer: 'return=representation' } });
      const c = { id: made?.id || '', user_id: me, content, created_at: new Date().toISOString(), parent_id: replyTo };
      listEl.querySelector('.none')?.remove();
      if (replyTo) {
        const t = listEl.querySelector(`.thread[data-top="${replyTo}"]`);
        t.querySelector('.more-replies')?.click();
        t.querySelector('.replies').insertAdjacentHTML('beforeend', line(c));
      } else listEl.insertAdjacentHTML('beforeend', thread(c));
      form.t.value = '';
      stopReply();
    } catch (x) {
      toast(x.message);
    }
    btn.disabled = false;
  };
}

/* ---------- New post ---------- */
/** Shrinks a photo to at most 1080 px and about 150 KB (JPEG), so it uploads fast on 3G. */
export async function shrinkPhoto(file, maxSide = 1080) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('Could not read this photo.')); i.src = url; });
    let side = maxSide, quality = 0.72, blob;
    for (let tries = 0; tries < 4; tries++) {
      const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      const g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', quality));
      c.width = c.height = 0; // free memory early on 2 GB phones
      if (blob && blob.size <= 160000) break;
      side = Math.round(side * 0.8); quality = Math.max(0.5, quality - 0.08);
    }
    if (!blob) throw new Error('Could not prepare this photo.');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Uploads a file to the person's own folder in the public "media" bucket (same as PrimeGram X) and returns the public link.
 *  onProgress(bytesSent) is called while it uploads, so a progress bar can move on slow data. */
export async function uploadFile(blob, { type = 'image/jpeg', ext = 'jpg' } = {}, onProgress) {
  const me = api.user().id, path = `${me}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const token = await api.token();
  await new Promise((ok, bad) => {
    const x = new XMLHttpRequest();
    x.open('POST', `${api.SUPABASE}/storage/v1/object/media/${path}`);
    x.setRequestHeader('apikey', api.KEY);
    x.setRequestHeader('Authorization', `Bearer ${token}`);
    x.setRequestHeader('Content-Type', type);
    x.setRequestHeader('cache-control', 'max-age=31536000');
    if (onProgress) x.upload.onprogress = e => onProgress(e.loaded);
    x.onload = () => (x.status >= 200 && x.status < 300 ? ok()
      : bad(new Error(x.status === 413 ? 'This file is too big to upload.' : `Upload failed (${x.status})`)));
    x.onerror = () => bad(new Error('No connection. Check your data and try again.'));
    x.send(blob);
  });
  return `${api.SUPABASE}/storage/v1/object/public/media/${path}`;
}

/** A shrunk JPEG photo (see shrinkPhoto). */
export const uploadPhoto = (blob, onProgress) => uploadFile(blob, {}, onProgress);

/* ---------- One post (from a profile grid or an alert) ---------- */
export async function postView(main, id) {
  main.innerHTML = '<div class="view"><div id="onePost"><p class="empty">Loading…</p></div></div>';
  const box = document.getElementById('onePost');
  try {
    const [p] = await api.db(`posts?select=${COLS}&id=eq.${encodeURIComponent(id)}&limit=1`);
    if (!p) { box.innerHTML = '<p class="empty">This post was deleted.</p>'; return; }
    const [who, likes] = await Promise.all([
      profiles([p.user_id]),
      api.db(`post_likes?select=post_id&user_id=eq.${api.user().id}&post_id=eq.${p.id}`).catch(() => []),
      loadSaves([p.id]),
      loadTags([p.id]),
    ]);
    box.innerHTML = card(p, who, likes.length > 0);
    box.onclick = onPostClick;
    onDoubleTap(box);
  } catch (e) {
    box.innerHTML = `<p class="empty">${esc(e.message)}</p>`;
  }
}
