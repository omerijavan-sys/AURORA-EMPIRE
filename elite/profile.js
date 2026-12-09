// PrimeGram Elite: Profiles (yours and others), Follow / Unfollow, Edit profile, Followers / Following lists.
import * as api from './api.js';
import { shrinkPhoto, uploadPhoto } from './feed.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const GRID = 18;
const avatar = (p, size = 40) => p?.avatar_url
  ? `<img class="av" src="${esc(p.avatar_url)}" alt="" loading="lazy" width="${size}" height="${size}" style="width:${size}px;height:${size}px">`
  : `<span class="av" style="width:${size}px;height:${size}px">${esc((p?.display_name || p?.username || '?').charAt(0).toUpperCase())}</span>`;
const isImage = u => /\.(jpe?g|png|webp|gif)(\?|$)/i.test(u || '');
const fail = (main, msg) => { main.innerHTML = `<div class="view"><p class="empty">${esc(msg)}</p></div>`; };

/* ---------- Profile page ---------- */
export async function profileView(main, id) {
  const me = api.user().id;
  id ||= me;
  const own = id === me;
  main.innerHTML = '<div class="view"><p class="empty">Loading…</p></div>';
  let p, followers, following, iFollow;
  try {
    [[p], followers, following, iFollow] = await Promise.all([
      api.db(`profiles?select=user_id,username,display_name,avatar_url,bio,is_verified&user_id=eq.${encodeURIComponent(id)}&limit=1`),
      api.count(`follows?following_id=eq.${encodeURIComponent(id)}`),
      api.count(`follows?follower_id=eq.${encodeURIComponent(id)}`),
      own ? [] : api.db(`follows?select=id&follower_id=eq.${me}&following_id=eq.${encodeURIComponent(id)}&limit=1`),
    ]);
  } catch (e) { return fail(main, e.message); }
  if (!p) return fail(main, 'User not found.');
  let following_ = iFollow.length > 0;

  main.innerHTML = `<div class="view">
    <div class="prof-head">${avatar(p, 72)}
      <div class="grow"><b class="big">${esc(p.display_name || p.username)}</b>${p.is_verified ? ' <span class="tick">✓</span>' : ''}<br><span class="muted">@${esc(p.username)}</span></div></div>
    ${p.bio ? `<p class="bio">${esc(p.bio)}</p>` : ''}
    <div class="stats"><a href="#/followers/${id}"><b id="nFollowers">${followers}</b> <span id="wFollowers">${followers === 1 ? 'follower' : 'followers'}</span></a><a href="#/following/${id}"><b>${following}</b> following</a></div>
    <div class="prof-actions">
      ${own
        ? '<a class="btn line" href="#/profile/edit">Edit profile</a><button class="btn line" id="logout">Log out</button>'
        : `<button class="btn${following_ ? ' line' : ''}" id="follow">${following_ ? 'Following' : 'Follow'}</button><a class="btn line" href="#/messages/${id}">Message</a>`}
    </div>
    <div class="grid" id="grid"></div>
    <p class="empty" id="gridMore">Loading posts…</p>
  </div>`;

  if (own) {
    document.getElementById('logout').onclick = async () => { await api.signOut(); location.hash = ''; location.reload(); };
  } else {
    const btn = document.getElementById('follow'), n = document.getElementById('nFollowers');
    btn.onclick = async () => {
      btn.disabled = true;
      const next = !following_;
      try {
        if (next) await api.db('follows', { method: 'POST', body: { follower_id: me, following_id: id }, headers: { Prefer: 'return=minimal' } });
        else await api.db(`follows?follower_id=eq.${me}&following_id=eq.${id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
        following_ = next;
        const count = Math.max(0, Number(n.textContent) + (next ? 1 : -1));
        n.textContent = count;
        document.getElementById('wFollowers').textContent = count === 1 ? 'follower' : 'followers';
      } catch (x) {
        if (x.status === 409) following_ = true; else alert(x.message);
      }
      btn.textContent = following_ ? 'Following' : 'Follow';
      btn.classList.toggle('line', following_);
      btn.disabled = false;
    };
  }

  const grid = document.getElementById('grid'), more = document.getElementById('gridMore');
  let before = null;
  const load = async () => {
    more.textContent = 'Loading posts…';
    try {
      const rows = await api.db(`posts?select=id,media_url,media_type,media_items,thumbnail_url,caption,created_at&user_id=eq.${encodeURIComponent(id)}&media_type=neq.story&order=created_at.desc&limit=${GRID}`
        + (before ? `&created_at=lt.${encodeURIComponent(before)}` : ''));
      if (!document.body.contains(grid)) return;
      grid.insertAdjacentHTML('beforeend', rows.map(r => {
        const pic = r.thumbnail_url || (r.media_type !== 'video' && isImage(r.media_url) ? r.media_url : '');
        return `<a class="tile" href="#/p/${r.id}">${pic ? `<img src="${esc(pic)}" alt="" loading="lazy" decoding="async">` : `<span>${esc((r.caption || (r.media_type === 'video' ? '▶ Video' : '')).slice(0, 60))}</span>`}${Array.isArray(r.media_items) && r.media_items.length > 1 ? '<i aria-label="Several photos">❐</i>' : r.media_type === 'video' ? '<i>▶</i>' : ''}</a>`;
      }).join(''));
      before = rows.at(-1)?.created_at ?? before;
      if (!grid.children.length) more.textContent = 'No posts yet.';
      else if (rows.length === GRID) { more.innerHTML = '<button class="btn line">Load more</button>'; more.firstChild.onclick = load; }
      else more.textContent = '';
    } catch (e) { more.textContent = e.message; }
  };
  load();
}

/* ---------- Edit profile ---------- */
export async function editView(main) {
  const me = api.user().id;
  main.innerHTML = '<div class="view"><p class="empty">Loading…</p></div>';
  let p;
  try { [p] = await api.db(`profiles?select=username,display_name,avatar_url,bio&user_id=eq.${me}&limit=1`); } catch (e) { return fail(main, e.message); }
  p ||= {};
  main.innerHTML = `<div class="view"><h2>Edit profile</h2>
    <form id="editForm" novalidate>
      <div class="prof-head"><span id="avBox">${avatar(p, 72)}</span>
        <label class="btn line small">Change photo<input type="file" name="photo" accept="image/*" hidden></label></div>
      <label class="lbl">Name<input class="field" name="name" maxlength="50" value="${esc(p.display_name)}"></label>
      <label class="lbl">Username<input class="field" name="username" maxlength="30" autocapitalize="off" autocomplete="off" value="${esc(p.username)}"></label>
      <label class="lbl">Bio<textarea class="field area" name="bio" maxlength="160">${esc(p.bio)}</textarea></label>
      <p class="error" id="editErr"></p>
      <button class="btn" type="submit">Save</button><br>
      <a class="btn line" href="#/profile">Cancel</a>
    </form></div>`;
  const form = document.getElementById('editForm'), err = document.getElementById('editErr');
  let photo = null;
  form.photo.onchange = async () => {
    const f = form.photo.files[0];
    if (!f) return;
    err.textContent = 'Preparing photo…';
    try {
      photo = await shrinkPhoto(f, 320);
      document.getElementById('avBox').innerHTML = `<img class="av" src="${URL.createObjectURL(photo)}" alt="" style="width:72px;height:72px">`;
      err.textContent = '';
    } catch (x) { photo = null; err.textContent = x.message; }
  };
  form.onsubmit = async e => {
    e.preventDefault();
    const name = form.name.value.trim(), username = form.username.value.trim().toLowerCase().replace(/^@/, ''), bio = form.bio.value.trim();
    if (name.length < 1) return void (err.textContent = 'Enter your name.');
    if (!/^[a-z0-9_.]{3,30}$/.test(username)) return void (err.textContent = 'Username: 3–30 letters, numbers, _ or . only.');
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const body = { display_name: name, username, bio: bio || null };
      if (photo) { err.textContent = 'Uploading photo…'; body.avatar_url = await uploadPhoto(photo); }
      err.textContent = 'Saving…';
      await api.db(`profiles?user_id=eq.${me}`, { method: 'PATCH', body, headers: { Prefer: 'return=minimal' } });
      location.hash = '#/profile';
    } catch (x) {
      err.textContent = x.status === 409 || /duplicate|unique/i.test(x.message) ? 'That username is taken. Try another.' : x.message;
      btn.disabled = false;
    }
  };
}

/* ---------- Followers / Following ---------- */
export async function followListView(main, id, kind) {
  const followers = kind === 'followers';
  main.innerHTML = `<div class="view"><h2>${followers ? 'Followers' : 'Following'}</h2><ul class="list" id="people"></ul><p class="empty" id="peopleMore">Loading…</p></div>`;
  const list = document.getElementById('people'), more = document.getElementById('peopleMore');
  const col = followers ? 'follower_id' : 'following_id', other = followers ? 'following_id' : 'follower_id';
  let before = null;
  const load = async () => {
    more.textContent = 'Loading…';
    try {
      const rows = await api.db(`follows?select=${col},created_at&${other}=eq.${encodeURIComponent(id)}&order=created_at.desc&limit=50`
        + (before ? `&created_at=lt.${encodeURIComponent(before)}` : ''));
      const ids = rows.map(r => r[col]);
      const people = ids.length ? await api.db(`profiles?select=user_id,username,display_name,avatar_url,is_verified&user_id=in.(${ids.join(',')})`) : [];
      const who = Object.fromEntries(people.map(p => [p.user_id, p]));
      if (!document.body.contains(list)) return;
      list.insertAdjacentHTML('beforeend', ids.filter(i => who[i]).map(i => {
        const p = who[i];
        return `<li><a class="row" href="#/u/${i}">${avatar(p)}<span class="grow"><b>${esc(p.display_name || p.username)}</b>${p.is_verified ? ' <span class="tick">✓</span>' : ''}<br><span class="muted">@${esc(p.username)}</span></span></a></li>`;
      }).join(''));
      before = rows.at(-1)?.created_at ?? before;
      if (!list.children.length) more.textContent = followers ? 'No followers yet.' : 'Not following anyone yet.';
      else if (rows.length === 50) { more.innerHTML = '<button class="btn line">Load more</button>'; more.firstChild.onclick = load; }
      else more.textContent = '';
    } catch (e) { more.textContent = e.message; }
  };
  load();
}
