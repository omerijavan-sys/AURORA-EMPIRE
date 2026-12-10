// PrimeGram Elite: Reels. The reel on screen plays by itself, muted (autoplay.js); with Data saver a reel
// downloads only when tapped. Only one plays at a time.
// Like PrimeGram X's Reels page, this shows every reel, including the ones the database makes from video posts.
import * as api from './api.js';
import { guard, swap, coverOf, failedBefore } from './video.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const PAGE = 5;
const COLS = 'id,user_id,video_url,thumbnail_url,caption,likes_count,hide_likes,created_at';
const heart = on => `<svg viewBox="0 0 24 24" class="${on ? 'liked' : ''}"><path d="M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z"/></svg>`;
const avatar = p => p?.avatar_url
  ? `<img class="av" src="${esc(p.avatar_url)}" alt="" loading="lazy" width="36" height="36" style="width:36px;height:36px">`
  : `<span class="av" style="width:36px;height:36px">${esc((p?.display_name || p?.username || '?').charAt(0).toUpperCase())}</span>`;

let playing = null; // { video, cover } of the reel that is playing now

/** Puts the cover back on the playing reel, which also stops its download and frees memory. */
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
window.addEventListener('hashchange', stop);

function card(r, who, liked) {
  const u = who[r.user_id];
  return `<article class="reel" data-id="${r.id}">
    <button class="reel-cover" data-src="${esc(r.video_url)}" aria-label="Play reel">
      ${r.thumbnail_url ? `<img src="${esc(r.thumbnail_url)}" alt="" loading="lazy" decoding="async">` : ''}
      <span class="play">▶ Tap to play</span></button>
    <div class="post-actions">
      <a class="post-head grow" href="#/u/${r.user_id}">${avatar(u)}<b>${esc(u?.username || 'user')}</b></a>
      <button class="act like" data-on="${liked ? 1 : 0}" aria-label="Like">${heart(liked)}</button>
      <span class="muted small likes">${r.hide_likes ? '' : r.likes_count}</span>
    </div>
    ${r.caption ? `<p class="caption">${esc(r.caption)}</p>` : ''}
  </article>`;
}

export async function reelsView(main) {
  stop();
  main.innerHTML = `<div class="view"><h2>Reels</h2>
    ${(() => { try { return localStorage.getItem('elite:data-saver') === '1'; } catch { return false; } })() ? '<p class="muted small saver">Data saver is on: reels only download when you tap play.</p>' : ''}
    <div id="reels"></div><p class="empty" id="reelsMore">Loading…</p></div>`;
  const list = document.getElementById('reels'), more = document.getElementById('reelsMore');
  const me = api.user().id;
  let before = null;

  list.onclick = e => {
    const cover = e.target.closest('.reel-cover');
    if (cover) return play(cover);
    const like = e.target.closest('.like');
    if (like) toggleLike(like.closest('.reel'), like, me);
  };

  const load = async () => {
    more.textContent = 'Loading…';
    try {
      const rows = await api.db(`reels?select=${COLS}&video_url=not.is.null&order=created_at.desc&limit=${PAGE}`
        + (before ? `&created_at=lt.${encodeURIComponent(before)}` : ''));
      const ids = rows.map(r => r.id), users = [...new Set(rows.map(r => r.user_id))];
      const [people, likes] = await Promise.all([
        users.length ? api.db(`profiles?select=user_id,username,display_name,avatar_url&user_id=in.(${users.join(',')})`).catch(() => []) : [],
        ids.length ? api.db(`reel_likes?select=reel_id&user_id=eq.${me}&reel_id=in.(${ids.join(',')})`).catch(() => []) : [],
      ]);
      if (!document.body.contains(list)) return;
      const who = Object.fromEntries(people.map(p => [p.user_id, p]));
      const mine = new Set(likes.map(l => l.reel_id));
      list.insertAdjacentHTML('beforeend', rows.map(r => card(r, who, mine.has(r.id))).join(''));
      before = rows.at(-1)?.created_at ?? before;
      if (!list.children.length) more.textContent = 'No reels yet.';
      else if (rows.length === PAGE) { more.innerHTML = '<button class="btn line">Load more</button>'; more.firstChild.onclick = load; }
      else more.textContent = "You're all caught up.";
    } catch (e) {
      more.innerHTML = `${esc(e.message)}<br><br><button class="btn line small">Try again</button>`;
      more.querySelector('button').onclick = load;
    }
  };
  await load();
}

function play(cover) {
  stop();
  const url = cover.dataset.src, thumb = coverOf(cover);
  if (failedBefore(url)) { swap(cover, url, thumb, 'picture'); return; }
  const v = document.createElement('video');
  v.className = 'reel-video';
  v.preload = 'none';
  v.controls = true;
  v.playsInline = true;
  v.loop = true;
  if (thumb) v.poster = thumb;
  guard(v, why => { if (playing?.video === v) playing = null; swap(v, url, thumb, why); });
  v.src = url;
  cover.replaceWith(v);
  playing = { video: v, cover };
  v.play().catch(() => { /* the phone wants another tap: the controls are there */ });
}

async function toggleLike(reel, btn, me) {
  if (btn.disabled) return;
  const id = reel.dataset.id, on = btn.dataset.on !== '1';
  const count = reel.querySelector('.likes'), n = parseInt(count.textContent, 10);
  const paint = state => {
    btn.dataset.on = state ? 1 : 0;
    btn.innerHTML = heart(state);
    if (!Number.isNaN(n)) count.textContent = Math.max(0, n + (state === on ? (on ? 1 : -1) : 0));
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
