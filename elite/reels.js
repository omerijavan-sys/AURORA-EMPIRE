// PrimeGram Elite: Reels, full screen, one reel at a time: swipe up for the next one.
// The reel on screen plays by itself, muted (autoplay.js); tap it for sound. With Data saver a reel downloads
// only when tapped. Like, comment, repost, save and share sit on the right, as in PrimeGram X; double-tap likes.
// Like PrimeGram X's Reels page, this shows every reel, including the ones the database makes from video posts.
import * as api from './api.js';
import { badge } from './badge.js';
import { guard, swap, coverOf, failedBefore } from './video.js';
import { follow as followSound, start as startVideo } from './sound.js';
import { follow } from './privacy.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const withMentions = t => esc(t).replace(/@([A-Za-z0-9_.]{2,30})/g, '<b>@$1</b>');
const PAGE = 5;
const COLS = 'id,user_id,video_url,thumbnail_url,caption,likes_count,views_count,hide_likes,allow_comments,music_title,music_artist,created_at';
const num = n => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${+(n / 1e3).toFixed(1)}K` : String(n ?? 0));
const ago = t => {
  const s = (Date.now() - new Date(t)) / 1000;
  return s < 60 ? 'now' : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
};
const saverOn = () => { try { return localStorage.getItem('elite:data-saver') === '1'; } catch { return false; } };
const icon = d => `<svg viewBox="0 0 24 24">${d}</svg>`;
const ICONS = {
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z"/>',
  comment: '<path d="M4 5h16v11H8l-4 4z"/>',
  repost: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 013-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 01-3 3H3"/>',
  save: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  share: '<path d="M21 3L10 14M21 3l-7 18-4-7-7-4z"/>',
};
const avatar = (p, size = 32) => p?.avatar_url
  ? `<img class="av" src="${esc(p.avatar_url)}" alt="" loading="lazy" width="${size}" height="${size}" style="width:${size}px;height:${size}px">`
  : `<span class="av" style="width:${size}px;height:${size}px">${esc((p?.display_name || p?.username || '?').charAt(0).toUpperCase())}</span>`;

let playing = null; // { video, cover } of a reel played by tapping (Data saver)

/** Puts the cover back on the reel played by tapping, which also stops its download and frees memory. */
function stop() {
  if (!playing) return;
  const { video, cover } = playing;
  playing = null;
  video.pause();
  video.removeAttribute('src');
  video.load();
  video.replaceWith(cover);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) playing?.video.pause(); });
window.addEventListener('hashchange', () => { stop(); closeSheet(); });

function card(r, s) {
  const u = s.who[r.user_id], me = api.user().id;
  const liked = s.liked.has(r.id), saved = s.saved.has(r.id), reposted = s.reposted.has(r.id);
  const follow = r.user_id !== me && !s.follows.has(r.user_id);
  const comments = s.comments[r.id] || 0;
  const music = r.music_title ? `${r.music_title}${r.music_artist ? ` · ${r.music_artist}` : ''}` : 'Original audio';
  return `<article class="reel" data-id="${r.id}" data-owner="${r.user_id}">
    <button class="reel-cover" data-src="${esc(r.video_url)}" aria-label="Play reel">
      ${r.thumbnail_url ? `<img src="${esc(r.thumbnail_url)}" alt="" loading="lazy" decoding="async">` : ''}
      <span class="play">▶ Tap to play</span></button>
    <div class="reel-rail">
      <button class="ract like" data-on="${liked ? 1 : 0}" aria-label="Like" aria-pressed="${liked}">${icon(ICONS.heart)}<span class="likes" data-n="${r.likes_count || 0}" data-hide="${r.hide_likes && r.user_id !== me ? 1 : 0}">${r.hide_likes && r.user_id !== me ? '' : num(r.likes_count)}</span></button>
      ${r.allow_comments === false ? '' : `<button class="ract rcomments" aria-label="Comments">${icon(ICONS.comment)}<span class="ncomments" data-n="${comments}">${num(comments)}</span></button>`}
      <button class="ract repost" data-on="${reposted ? 1 : 0}" aria-label="Repost" aria-pressed="${reposted}">${icon(ICONS.repost)}<span>${reposted ? 'Reposted' : 'Repost'}</span></button>
      <button class="ract save" data-on="${saved ? 1 : 0}" aria-label="Save" aria-pressed="${saved}">${icon(ICONS.save)}<span>${saved ? 'Saved' : 'Save'}</span></button>
      <button class="ract rshare" aria-label="Share">${icon(ICONS.share)}<span>Share</span></button>
    </div>
    <div class="reel-info">
      <div class="reel-who"><a href="#/u/${r.user_id}">${avatar(u)}<b>${esc(u?.username || 'user')}</b>${badge(u)}</a>${follow ? '<button class="rfollow">Follow</button>' : ''}</div>
      ${r.caption ? `<p class="reel-caption">${withMentions(r.caption)}</p>` : ''}
      <p class="reel-meta"><span class="reel-music">♪ ${esc(music)}</span>${r.views_count ? ` · ${num(r.views_count)} views` : ''} · ${ago(r.created_at)}</p>
    </div>
    <span class="burst" aria-hidden="true">${icon(ICONS.heart)}</span>
  </article>`;
}

export async function reelsView(main, startId) {
  stop();
  main.innerHTML = `<div class="reels-wrap" id="reels"><p class="empty reels-more" id="reelsMore">Loading…</p></div>
    ${saverOn() ? '<p class="reels-saver">Data saver is on: reels download when you tap play.</p>' : ''}`;
  const list = document.getElementById('reels'), more = document.getElementById('reelsMore');
  const me = api.user().id;
  const s = { who: {}, liked: new Set(), saved: new Set(), reposted: new Set(), follows: new Set(), comments: {} };
  const byId = {};
  let before = null, busy = false, done = false;

  list.onclick = e => {
    const reel = e.target.closest('.reel');
    if (!reel) return;
    const r = byId[reel.dataset.id];
    const b = e.target.closest('button');
    if (!b) return;
    if (b.matches('.reel-cover')) return play(b);
    if (b.matches('.like')) return toggleLike(reel, b);
    if (b.matches('.rcomments')) return openComments(r, reel);
    if (b.matches('.repost')) return toggleRow(b, 'reel_reposts', r.id, 'Repost', 'Reposted');
    if (b.matches('.save')) return toggleRow(b, 'reel_saves', r.id, 'Save', 'Saved');
    if (b.matches('.rshare')) return share(r);
    if (b.matches('.rfollow')) return followFrom(b, r.user_id, list);
  };
  // Double-tap the video: like it, with a heart, as in PrimeGram X.
  let lastTap = 0;
  list.addEventListener('pointerup', e => {
    const cover = e.target.closest('.reel-cover, .reel-video, .cant');
    if (!cover) return;
    const now = Date.now();
    if (now - lastTap < 300) {
      lastTap = 0;
      const reel = cover.closest('.reel'), like = reel.querySelector('.like');
      if (like.dataset.on !== '1') toggleLike(reel, like);
      reel.classList.remove('burst-on'); void reel.offsetWidth; reel.classList.add('burst-on');
    } else lastTap = now;
  });

  // A reel counts as viewed after 2 seconds on screen.
  const counted = new Set(), timers = new Map();
  const views = 'IntersectionObserver' in window && new IntersectionObserver(entries => {
    for (const e of entries) {
      const id = e.target.dataset.id;
      if (e.isIntersecting && e.intersectionRatio > 0.6 && !counted.has(id)) {
        timers.set(id, setTimeout(() => { counted.add(id); if (e.target.dataset.owner !== me) api.rpc('register_reel_view', { _reel_id: id }).catch(() => {}); }, 2000));
      } else { clearTimeout(timers.get(id)); timers.delete(id); }
    }
  }, { threshold: [0, 0.6, 1] });
  // The next reels load by themselves when the person reaches the last one.
  const nearEnd = 'IntersectionObserver' in window && new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) load(); }, { rootMargin: '0px 0px 100% 0px' });

  const add = async rows => {
    rows = rows.filter(r => !byId[r.id]);
    const ids = rows.map(r => r.id), users = [...new Set(rows.map(r => r.user_id))].filter(u => !s.who[u]);
    const inIds = `in.(${ids.join(',')})`;
    const none = () => [];
    const [people, likes, saves, reposts, follows, comments] = ids.length ? await Promise.all([
      users.length ? api.db(`profiles?select=user_id,username,display_name,avatar_url,is_verified,is_official,badge&user_id=in.(${users.join(',')})`).catch(none) : [],
      api.db(`reel_likes?select=reel_id&user_id=eq.${me}&reel_id=${inIds}`).catch(none),
      api.db(`reel_saves?select=reel_id&user_id=eq.${me}&reel_id=${inIds}`).catch(none),
      api.db(`reel_reposts?select=reel_id&user_id=eq.${me}&reel_id=${inIds}`).catch(none),
      users.length ? api.db(`follows?select=following_id&follower_id=eq.${me}&following_id=in.(${users.join(',')})`).catch(none) : [],
      api.db(`reel_comments?select=reel_id&reel_id=${inIds}&limit=2000`).catch(none),
    ]) : [[], [], [], [], [], []];
    people.forEach(p => { s.who[p.user_id] = p; });
    likes.forEach(l => s.liked.add(l.reel_id));
    saves.forEach(l => s.saved.add(l.reel_id));
    reposts.forEach(l => s.reposted.add(l.reel_id));
    follows.forEach(f => s.follows.add(f.following_id));
    comments.forEach(c => { s.comments[c.reel_id] = (s.comments[c.reel_id] || 0) + 1; });
    if (!document.body.contains(list)) return;
    rows.forEach(r => { byId[r.id] = r; });
    more.insertAdjacentHTML('beforebegin', rows.map(r => card(r, s)).join(''));
    rows.forEach(r => views && views.observe(list.querySelector(`.reel[data-id="${r.id}"]`)));
  };

  const load = async () => {
    if (busy || done) return;
    busy = true;
    more.textContent = 'Loading…';
    try {
      const rows = await api.db(`reels?select=${COLS}&video_url=not.is.null&order=created_at.desc&limit=${PAGE}`
        + (before ? `&created_at=lt.${encodeURIComponent(before)}` : ''));
      before = rows.at(-1)?.created_at ?? before;
      await add(rows);
      if (!document.body.contains(list)) return;
      done = rows.length < PAGE;
      if (!list.querySelector('.reel')) more.textContent = 'No reels yet.';
      else if (!done) { more.innerHTML = '<button class="btn line small">Load more</button>'; more.firstChild.onclick = load; }
      else more.textContent = 'You’re all caught up.';
      if (nearEnd) { nearEnd.disconnect(); const last = [...list.querySelectorAll('.reel')].at(-1); if (last && !done) nearEnd.observe(last); }
    } catch (e) {
      more.innerHTML = `${esc(e.message)}<br><br><button class="btn line small">Try again</button>`;
      more.querySelector('button').onclick = load;
    }
    busy = false;
  };

  // A shared link (#/reels/<id>) opens that reel first.
  if (startId) await api.db(`reels?select=${COLS}&id=eq.${encodeURIComponent(startId)}&limit=1`).then(add).catch(() => {});
  await load();
  list.scrollTop = 0; // start on the first reel
}

function play(cover) {
  stop();
  const url = cover.dataset.src, thumb = coverOf(cover);
  if (failedBefore(url)) { swap(cover, url, thumb, failedBefore(url)); return; }
  const v = document.createElement('video');
  v.className = 'reel-video';
  v.preload = 'none';
  v.controls = true;
  v.playsInline = true;
  v.loop = true;
  followSound(v); // the app's one sound setting; its mute button changes it for every video
  if (thumb) v.poster = thumb;
  guard(v, why => { if (playing?.video === v) playing = null; swap(v, url, thumb, why); });
  v.src = url;
  cover.replaceWith(v);
  playing = { video: v, cover };
  startVideo(v); // if the phone still wants another tap, the controls are there
}

async function toggleLike(reel, btn) {
  if (btn.disabled) return;
  const me = api.user().id, id = reel.dataset.id, on = btn.dataset.on !== '1';
  const count = reel.querySelector('.likes'), n = Number(count.dataset.n) || 0;
  const paint = state => {
    btn.dataset.on = state ? 1 : 0;
    btn.setAttribute('aria-pressed', state);
    const now = Math.max(0, n + (state === on ? (on ? 1 : -1) : 0));
    count.dataset.n = now;
    if (count.dataset.hide !== '1') count.textContent = num(now);
  };
  paint(on);
  btn.disabled = true;
  try {
    if (on) await api.db('reel_likes', { method: 'POST', body: { reel_id: id, user_id: me }, headers: { Prefer: 'return=minimal' } });
    else await api.db(`reel_likes?reel_id=eq.${id}&user_id=eq.${me}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
  } catch (x) {
    if (!(on && x.status === 409)) paint(!on);
  }
  btn.disabled = false;
}

/** Save and Repost: one row per person and reel. */
async function toggleRow(btn, table, id, off, onText) {
  if (btn.disabled) return;
  const me = api.user().id, on = btn.dataset.on !== '1';
  const paint = state => { btn.dataset.on = state ? 1 : 0; btn.setAttribute('aria-pressed', state); btn.lastElementChild.textContent = state ? onText : off; };
  paint(on);
  btn.disabled = true;
  try {
    if (on) await api.db(table, { method: 'POST', body: { reel_id: id, user_id: me }, headers: { Prefer: 'return=minimal' } });
    else await api.db(`${table}?reel_id=eq.${id}&user_id=eq.${me}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    tell(on ? (table === 'reel_saves' ? 'Saved' : 'Reposted to your followers') : (table === 'reel_saves' ? 'Removed from saved' : 'Repost removed'));
  } catch (x) {
    if (!(on && x.status === 409)) { paint(!on); tell(x.message); }
  }
  btn.disabled = false;
}

async function followFrom(btn, userId, list) {
  btn.disabled = true;
  let now;
  try { now = await follow(userId); } catch (x) { btn.disabled = false; return tell(x.message); }
  // Following someone hides Follow on all of their reels.
  list.querySelectorAll(`.reel[data-owner="${userId}"] .rfollow`).forEach(b => { b.textContent = now === 'requested' ? 'Requested' : 'Following'; b.classList.add('on'); b.disabled = true; });
}

async function share(r) {
  const url = `${location.origin}${location.pathname}#/reels/${r.id}`;
  if (navigator.share) {
    try { await navigator.share({ title: 'Reel on PrimeGram', text: r.caption || '', url }); return; } catch (x) { if (x.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); tell('Link copied'); } catch { prompt('Copy this link', url); }
}

function tell(text) {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('p'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = text; t.hidden = false;
  clearTimeout(tell.timer);
  tell.timer = setTimeout(() => { t.hidden = true; }, 2200);
}

/* ---------- Comments: a sheet over the reel ---------- */
function closeSheet() { document.getElementById('reelSheet')?.remove(); }

async function openComments(r, reel) {
  closeSheet();
  const me = api.user().id;
  const sheet = document.createElement('div');
  sheet.id = 'reelSheet';
  sheet.className = 'sheet';
  sheet.innerHTML = `<div class="sheet-bg"></div><section class="sheet-box" role="dialog" aria-label="Comments">
    <header><b>Comments</b><button class="sheet-x" aria-label="Close">×</button></header>
    <div class="sheet-list"><p class="muted small">Loading comments…</p></div>
    <form class="composer inline"><input class="field" name="t" placeholder="Add a comment…" maxlength="1000" autocomplete="off"><button class="btn small" type="submit">Post</button></form>
  </section>`;
  document.body.append(sheet);
  sheet.querySelector('.sheet-bg').onclick = sheet.querySelector('.sheet-x').onclick = closeSheet;
  const listEl = sheet.querySelector('.sheet-list'), form = sheet.querySelector('form');
  const line = (c, u) => `<div class="rc">${avatar(u, 30)}<p><b>${esc(u?.username || 'user')}</b> <span class="muted small">${ago(c.created_at)}</span><br>${withMentions(c.content)}</p></div>`;
  try {
    const rows = await api.db(`reel_comments?select=id,user_id,content,created_at&reel_id=eq.${r.id}&order=created_at.desc&limit=50`);
    const ids = [...new Set(rows.map(c => c.user_id))];
    const people = ids.length ? await api.db(`profiles?select=user_id,username,display_name,avatar_url&user_id=in.(${ids.join(',')})`).catch(() => []) : [];
    const who = Object.fromEntries(people.map(p => [p.user_id, p]));
    listEl.innerHTML = rows.map(c => line(c, who[c.user_id])).join('') || '<p class="muted small sheet-none">No comments yet. Start the conversation.</p>';
  } catch (e) { listEl.innerHTML = `<p class="muted small">${esc(e.message)}</p>`; }
  form.t.focus({ preventScroll: true });
  form.onsubmit = async e => {
    e.preventDefault();
    const content = form.t.value.trim();
    if (!content) return;
    const btn = form.querySelector('button');
    btn.disabled = true;
    try {
      await api.db('reel_comments', { method: 'POST', body: { reel_id: r.id, user_id: me, content }, headers: { Prefer: 'return=minimal' } });
      listEl.querySelector('.sheet-none')?.remove();
      listEl.insertAdjacentHTML('afterbegin', line({ content, created_at: new Date().toISOString() }, { username: 'You' }));
      form.t.value = '';
      const n = reel.querySelector('.ncomments');
      if (n) { n.dataset.n = Number(n.dataset.n) + 1; n.textContent = num(Number(n.dataset.n)); }
    } catch (x) { tell(x.message); }
    btn.disabled = false;
  };
}
