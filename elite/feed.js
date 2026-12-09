// PrimeGram Elite: Home feed (10 posts at a time), likes, comments and posting a photo.
// Images load only when scrolled to; videos load only when tapped; photos are shrunk on the phone before upload.
import * as api from './api.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const PAGE = 10;
const COLS = 'id,user_id,caption,media_url,media_type,media_items,thumbnail_url,likes_count,hide_likes,allow_comments,created_at';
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
  const rows = await api.db(`profiles?select=user_id,username,display_name,avatar_url,is_verified&user_id=in.(${ids.join(',')})`).catch(() => []);
  return Object.fromEntries(rows.map(p => [p.user_id, p]));
}

/** One post's picture or video. Videos show their cover and only download when tapped. */
function media(p) {
  const items = Array.isArray(p.media_items) ? p.media_items : [];
  const extra = items.length > 1 ? `<span class="count">1/${items.length}</span>` : '';
  if (p.media_type === 'video') {
    return `<button class="media video" data-src="${esc(p.media_url)}" aria-label="Play video">
      ${p.thumbnail_url ? `<img src="${esc(p.thumbnail_url)}" alt="" loading="lazy" decoding="async">` : ''}<span class="play">▶ Tap to play</span></button>`;
  }
  if (p.media_url && p.media_type !== 'text') {
    return `<div class="media"><img src="${esc(p.media_url)}" alt="" loading="lazy" decoding="async">${extra}</div>`;
  }
  return '';
}

function card(p, who, liked) {
  const u = who[p.user_id];
  return `<article class="post" data-id="${p.id}" data-owner="${p.user_id}">
    <a class="post-head" href="#/u/${p.user_id}">${avatar(u)}<span class="grow"><b>${esc(u?.username || 'user')}</b>${u?.is_verified ? ' <span class="tick">✓</span>' : ''}</span><span class="muted small">${ago(p.created_at)}</span></a>
    ${media(p)}
    <div class="post-actions">
      <button class="act like" data-on="${liked ? 1 : 0}" aria-label="Like">${heart(liked)}</button>
      ${p.allow_comments === false ? '' : '<button class="act comments" aria-label="Comments"><svg viewBox="0 0 24 24"><path d="M4 5h16v11H8l-4 4z"/></svg></button>'}
      <span class="muted small likes">${p.hide_likes ? '' : `${p.likes_count} likes`}</span>
    </div>
    ${p.caption ? `<p class="caption"><b>${esc(u?.username || '')}</b> ${withMentions(p.caption)}</p>` : ''}
    <div class="comments-box" hidden></div>
  </article>`;
}

/* ---------- Feed ---------- */
export async function feedView(main) {
  main.innerHTML = `<div class="view">
    <button class="btn" id="newPost">+ New post</button>
    <div id="composeBox"></div>
    <div id="posts"></div>
    <p class="empty" id="feedMore">Loading…</p>
  </div>`;
  const list = document.getElementById('posts'), more = document.getElementById('feedMore');
  document.getElementById('newPost').onclick = () => compose(document.getElementById('composeBox'), () => feedView(main));
  list.onclick = onPostClick;
  const me = api.user().id;
  let before = null;

  const load = async () => {
    more.textContent = 'Loading…';
    try {
      const rows = await api.db(`posts?select=${COLS}&media_type=neq.story&is_adult=eq.false&order=created_at.desc&limit=${PAGE}`
        + (before ? `&created_at=lt.${encodeURIComponent(before)}` : ''));
      const ids = rows.map(r => r.id);
      const [who, likes] = await Promise.all([
        profiles([...new Set(rows.map(r => r.user_id))]),
        ids.length ? api.db(`post_likes?select=post_id&user_id=eq.${me}&post_id=in.(${ids.join(',')})`).catch(() => []) : [],
      ]);
      if (!document.body.contains(list)) return;
      const mine = new Set(likes.map(l => l.post_id));
      list.insertAdjacentHTML('beforeend', rows.map(p => card(p, who, mine.has(p.id))).join(''));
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

/** Like, comments and video taps for any list of post cards (feed now, profiles later). */
export function onPostClick(e) {
  const post = e.target.closest('.post');
  if (!post) return;
  const video = e.target.closest('.media.video');
  if (video) {
    const v = document.createElement('video');
    v.src = video.dataset.src; v.controls = true; v.autoplay = true; v.playsInline = true; v.preload = 'none';
    v.className = 'media';
    video.replaceWith(v);
    return;
  }
  if (e.target.closest('.like')) return toggleLike(post, e.target.closest('.like'));
  if (e.target.closest('.comments')) return toggleComments(post);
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
async function toggleComments(post) {
  const box = post.querySelector('.comments-box');
  if (!box.hidden) { box.hidden = true; return; }
  box.hidden = false;
  box.innerHTML = '<p class="muted small">Loading comments…</p>';
  const id = post.dataset.id, me = api.user().id;
  const line = (c, who) => `<p class="comment"><b>${esc(who[c.user_id]?.username || 'user')}</b> ${withMentions(c.content)}</p>`;
  try {
    const rows = await api.db(`post_comments?select=id,user_id,content,created_at&post_id=eq.${id}&order=created_at.desc&limit=30`);
    rows.reverse();
    const who = await profiles([...new Set(rows.map(c => c.user_id))]);
    box.innerHTML = `<div class="comment-list">${rows.map(c => line(c, who)).join('') || '<p class="muted small">No comments yet.</p>'}</div>
      <form class="composer inline"><input class="field" name="t" placeholder="Add a comment… (@name to mention)" maxlength="500" autocomplete="off"><button class="btn small" type="submit">Post</button></form>`;
  } catch (e) {
    box.innerHTML = `<p class="muted small">${esc(e.message)}</p>`;
    return;
  }
  const form = box.querySelector('form'), listEl = box.querySelector('.comment-list');
  form.onsubmit = async e => {
    e.preventDefault();
    const content = form.t.value.trim();
    if (!content) return;
    const btn = form.querySelector('button');
    btn.disabled = true;
    try {
      await api.db('post_comments', { method: 'POST', body: { post_id: id, user_id: me, content }, headers: { Prefer: 'return=minimal' } });
      listEl.querySelector('.muted')?.remove();
      listEl.insertAdjacentHTML('beforeend', `<p class="comment"><b>You</b> ${withMentions(content)}</p>`);
      form.t.value = '';
    } catch (x) {
      alert(x.message);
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

/** Uploads to the person's own folder in the public "media" bucket (same as PrimeGram X) and returns the public link. */
export async function uploadPhoto(blob) {
  const me = api.user().id, path = `${me}/${Date.now()}.jpg`;
  let res;
  try {
    res = await fetch(`${api.SUPABASE}/storage/v1/object/media/${path}`, {
      method: 'POST',
      headers: { apikey: api.KEY, Authorization: `Bearer ${await api.token()}`, 'Content-Type': 'image/jpeg', 'cache-control': 'max-age=31536000' },
      body: blob,
    });
  } catch {
    throw new Error('No connection. Check your data and try again.');
  }
  if (!res.ok) throw new Error(`Upload failed (${res.status})`);
  return `${api.SUPABASE}/storage/v1/object/public/media/${path}`;
}

function compose(box, done) {
  if (box.innerHTML) { box.innerHTML = ''; return; }
  box.innerHTML = `<form class="compose" id="composeForm">
    <label class="btn line pick">Choose photo<input type="file" name="photo" accept="image/*" hidden></label>
    <img id="preview" alt="" hidden>
    <textarea class="field area" name="caption" placeholder="Write a caption… (@name to mention)" maxlength="2200"></textarea>
    <p class="error" id="postErr"></p>
    <button class="btn" type="submit">Post</button>
  </form>`;
  const form = box.querySelector('form'), err = box.querySelector('#postErr'), preview = box.querySelector('#preview');
  let photo = null;
  form.photo.onchange = async () => {
    const f = form.photo.files[0];
    if (!f) return;
    err.textContent = 'Preparing photo…';
    try {
      photo = await shrinkPhoto(f);
      if (preview.src) URL.revokeObjectURL(preview.src);
      preview.src = URL.createObjectURL(photo);
      preview.hidden = false;
      err.textContent = `Photo ready (${Math.round(photo.size / 1024)} KB)`;
    } catch (x) { photo = null; err.textContent = x.message; }
  };
  form.onsubmit = async e => {
    e.preventDefault();
    const caption = form.caption.value.trim();
    if (!photo && !caption) { err.textContent = 'Choose a photo or write something.'; return; }
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      let media_url = null;
      if (photo) { err.textContent = 'Uploading…'; media_url = await uploadPhoto(photo); }
      err.textContent = 'Posting…';
      await api.db('posts', { method: 'POST', body: { user_id: api.user().id, caption: caption || null, media_url, media_type: photo ? 'image' : 'text' }, headers: { Prefer: 'return=minimal' } });
      if (preview.src) URL.revokeObjectURL(preview.src);
      done();
    } catch (x) {
      err.textContent = x.message;
      btn.disabled = false;
    }
  };
}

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
    ]);
    box.innerHTML = card(p, who, likes.length > 0);
    box.onclick = onPostClick;
  } catch (e) {
    box.innerHTML = `<p class="empty">${esc(e.message)}</p>`;
  }
}
