// PrimeGram Elite: Profiles (yours and others), Follow / Unfollow, Edit profile, Followers / Following lists.
import * as api from './api.js';
import { badge } from './badge.js';
import { saver } from './prefs.js';
import { shrinkPhoto, uploadPhoto } from './feed.js';
import { highlightsRow } from './highlights.js';
import { tagsReady, TAG_ICON } from './tags.js';
import { follow, cancelRequest, requested, LOCK } from './privacy.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const GRID = 18;
const avatar = (p, size = 40) => p?.avatar_url
  ? `<img class="av" src="${esc(p.avatar_url)}" alt="" loading="lazy" width="${size}" height="${size}" style="width:${size}px;height:${size}px">`
  : `<span class="av" style="width:${size}px;height:${size}px">${esc((p?.display_name || p?.username || '?').charAt(0).toUpperCase())}</span>`;
const isImage = u => /\.(jpe?g|png|webp|gif)(\?|$)/i.test(u || '');
// Each person's cover band gets its own two colours, picked from their id, so profiles look different at a glance.
const BANDS = [['#1a73e8', '#7b3fe4'], ['#d81b60', '#f4511e'], ['#00897b', '#1a73e8'], ['#7b3fe4', '#d81b60'], ['#f4511e', '#f9a825'], ['#3949ab', '#00897b']];
const band = id => { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return BANDS[h % BANDS.length]; };
const num = n => n >= 1e6 ? `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0).replace(/\.0$/, '')}M` : n >= 1e4 ? `${(n / 1e3).toFixed(n < 1e5 ? 1 : 0).replace(/\.0$/, '')}K` : String(n);
const PCOLS = 'user_id,username,display_name,avatar_url,bio,is_verified,is_official,badge';
// is_private is new: before the database has it, ask without it.
const getProfile = id => api.db(`profiles?select=${PCOLS},is_private&user_id=eq.${encodeURIComponent(id)}&limit=1`)
  .catch(x => (x.status === 400 ? api.db(`profiles?select=${PCOLS}&user_id=eq.${encodeURIComponent(id)}&limit=1`) : Promise.reject(x)));
const fail = (main, msg) => { main.innerHTML = `<div class="view"><p class="empty">${esc(msg)}</p></div>`; };

/* ---------- Profile page ---------- */
export async function profileView(main, id) {
  const me = api.user().id;
  id = id || me;
  const own = id === me;
  main.innerHTML = '<div class="view"><p class="empty">Loading…</p></div>';
  let p, followers, following, iFollow, posts, asked_;
  try {
    [[p], followers, following, iFollow, posts, asked_] = await Promise.all([
      getProfile(id),
      api.count(`follows?following_id=eq.${encodeURIComponent(id)}`),
      api.count(`follows?follower_id=eq.${encodeURIComponent(id)}`),
      own ? [] : api.db(`follows?select=id&follower_id=eq.${me}&following_id=eq.${encodeURIComponent(id)}&limit=1`),
      api.count(`posts?user_id=eq.${encodeURIComponent(id)}&media_type=neq.story`).catch(() => null),
      own ? false : requested(id),
    ]);
  } catch (e) { return fail(main, e.message); }
  if (!p) return fail(main, 'User not found.');
  let following_ = iFollow.length > 0, waiting_ = asked_;
  // A private account shows only its header to people who don't follow it.
  const locked = !own && p.is_private && !following_;
  const stat = (href, inner) => locked ? `<span>${inner}</span>` : `<a href="${href}">${inner}</a>`;

  const [c1, c2] = band(id);
  main.innerHTML = `<div class="view profile">
    <div class="prof-band" style="background:linear-gradient(120deg,${c1},${c2})"></div>
    <div class="prof-head">
      <span class="prof-av">${avatar(p, 92)}</span>
      <button class="prof-share" id="shareProfile" aria-label="Share profile"><svg viewBox="0 0 24 24"><path d="M12 15V3M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 002 2h10a2 2 0 002-2v-6"/></svg></button>
    </div>
    <div class="prof-name"><b class="big">${esc(p.display_name || p.username)}</b>${badge(p)}${p.is_private ? LOCK : ''}</div>
    <p class="muted">@${esc(p.username)}</p>
    ${p.bio ? `<p class="bio">${esc(p.bio)}</p>` : own ? '<p class="bio"><a href="#/profile/edit">+ Add a bio</a></p>' : ''}
    <div class="stats">
      <span><b>${posts == null ? '–' : num(posts)}</b><small>${posts === 1 ? 'post' : 'posts'}</small></span>
      ${stat(`#/followers/${id}`, `<b id="nFollowers" data-n="${followers}">${num(followers)}</b><small id="wFollowers">${followers === 1 ? 'follower' : 'followers'}</small>`)}
      ${stat(`#/following/${id}`, `<b>${num(following)}</b><small>following</small>`)}
    </div>
    <div class="prof-actions">
      ${own
        ? '<a class="btn line" href="#/profile/edit">Edit profile</a><a class="btn line" href="#/settings">Settings</a>'
        : `<button class="btn${following_ || waiting_ ? ' line' : ''}" id="follow">${following_ ? 'Following' : waiting_ ? 'Requested' : 'Follow'}</button><a class="btn line" href="#/messages/${id}">Message</a>`}
    </div>
    ${locked ? `<div class="private-note">${LOCK}<b>This account is private</b><span class="muted">${waiting_ ? 'Your request is waiting. Once they confirm it, their photos and videos show here.' : 'Follow this account to see their photos and videos.'}</span></div>` : ''}
    <div class="hl-box" id="hlBox" hidden></div>
    <div class="prof-tabs" role="tablist"${locked ? ' hidden' : ''}>
      <button role="tab" class="on" data-kind="all" aria-selected="true"><svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>Posts</button>
      <button role="tab" data-kind="video" aria-selected="false"><svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M10 9l5 3-5 3z"/></svg>Videos</button>
      <button role="tab" data-kind="tagged" aria-selected="false" hidden>${TAG_ICON}Tagged</button>
      ${own ? '<button role="tab" data-kind="saved" aria-selected="false"><svg viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4z"/></svg>Saved</button>' : ''}
    </div>
    <div class="grid" id="grid"></div>
    <p class="empty" id="gridMore">${locked ? '' : 'Loading posts…'}</p>
  </div>`;

  tagsReady().then(on => { const t = document.querySelector('.prof-tabs [data-kind=tagged]'); if (on && t) t.hidden = false; });
  if (!locked) highlightsRow(document.getElementById('hlBox'), id, own, p); // loads beside the grid, never holds it up
  document.getElementById('shareProfile').onclick = async e => {
    const btn = e.currentTarget, url = `${location.origin}${location.pathname}#/u/${id}`;
    if (navigator.share) { try { await navigator.share({ title: `@${p.username} on PrimeGram`, url }); return; } catch (x) { if (x.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(url); btn.classList.add('done'); btn.setAttribute('aria-label', 'Link copied'); } catch { prompt('Copy this link', url); }
  };

  if (own) {
  } else {
    const btn = document.getElementById('follow'), n = document.getElementById('nFollowers');
    const bump = by => {
      const count = Math.max(0, Number(n.dataset.n) + by);
      n.dataset.n = count;
      n.textContent = num(count);
      document.getElementById('wFollowers').textContent = count === 1 ? 'follower' : 'followers';
    };
    btn.onclick = async () => {
      if (following_ && p.is_private && !confirm(`Unfollow @${p.username}? You'll have to ask again to see their posts.`)) return;
      btn.disabled = true;
      try {
        if (following_) {
          await api.db(`follows?follower_id=eq.${me}&following_id=eq.${id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
          following_ = false; bump(-1);
          if (p.is_private) return profileView(main, id); // their posts are no longer yours to see
        } else if (waiting_) {
          await cancelRequest(id);
          waiting_ = false;
        } else if (await follow(id) === 'requested') {
          waiting_ = true;
        } else {
          following_ = true; bump(1);
          if (locked) return profileView(main, id); // they went public meanwhile
        }
      } catch (x) { alert(x.message); }
      btn.textContent = following_ ? 'Following' : waiting_ ? 'Requested' : 'Follow';
      btn.classList.toggle('line', following_ || waiting_);
      btn.disabled = false;
      const note = document.querySelector('.private-note .muted');
      if (note) note.textContent = waiting_ ? 'Your request is waiting. Once they confirm it, their photos and videos show here.' : 'Follow this account to see their photos and videos.';
    };
  }

  if (locked) return;
  const grid = document.getElementById('grid'), more = document.getElementById('gridMore');
  let before = null, kind = 'all', asked = 0;
  document.querySelector('.prof-tabs').onclick = e => {
    const tab = e.target.closest('button');
    if (!tab || tab.dataset.kind === kind) return;
    kind = tab.dataset.kind;
    document.querySelectorAll('.prof-tabs button').forEach(b => { b.classList.toggle('on', b === tab); b.setAttribute('aria-selected', b === tab); });
    grid.innerHTML = ''; before = null;
    load();
  };
  const tile = r => {
    const pic = r.thumbnail_url || (r.media_type !== 'video' && isImage(r.media_url) ? r.media_url : '');
    return `<a class="tile" href="#/p/${r.id}">${pic && !saver() ? `<img src="${esc(pic)}" alt="" loading="lazy" decoding="async">` : `<span>${esc((r.caption || (r.media_type === 'video' ? '▶ Video' : '')).slice(0, 60))}</span>`}${Array.isArray(r.media_items) && r.media_items.length > 1 ? '<i aria-label="Several photos">❐</i>' : r.media_type === 'video' ? '<i>▶</i>' : ''}</a>`;
  };
  const reelTile = r => `<a class="tile" href="#/reels/${r.id}">${r.thumbnail_url && !saver() ? `<img src="${esc(r.thumbnail_url)}" alt="" loading="lazy" decoding="async">` : `<span>${esc((r.caption || '▶ Reel').slice(0, 60))}</span>`}<i aria-label="Reel">▶</i></a>`;

  /** Saved: posts and reels the person saved, newest first. Only they can see this tab. */
  const loadSaved = async mine => {
    const none = () => [];
    const [ps, rs] = await Promise.all([
      api.db(`post_saves?select=post_id,created_at&user_id=eq.${me}&order=created_at.desc&limit=60`).catch(none),
      api.db(`reel_saves?select=reel_id,created_at&user_id=eq.${me}&order=created_at.desc&limit=60`).catch(none),
    ]);
    const [posts, reels] = await Promise.all([
      ps.length ? api.db(`posts?select=id,media_url,media_type,media_items,thumbnail_url,caption&id=in.(${ps.map(x => x.post_id).join(',')})`).catch(none) : [],
      rs.length ? api.db(`reels?select=id,thumbnail_url,caption&id=in.(${rs.map(x => x.reel_id).join(',')})`).catch(none) : [],
    ]);
    if (!document.body.contains(grid) || mine !== asked) return;
    const P = Object.fromEntries(posts.map(x => [x.id, x])), R = Object.fromEntries(reels.map(x => [x.id, x]));
    const items = [...ps.filter(x => P[x.post_id]).map(x => ({ at: x.created_at, html: tile(P[x.post_id]) })),
      ...rs.filter(x => R[x.reel_id]).map(x => ({ at: x.created_at, html: reelTile(R[x.reel_id]) }))]
      .sort((a, b) => (a.at < b.at ? 1 : -1));
    grid.innerHTML = items.map(x => x.html).join('');
    more.innerHTML = items.length ? '<span class="muted small">Only you can see what you saved.</span>'
      : '<span class="prof-empty">Nothing saved yet.<br><span class="muted small">Tap the bookmark on a post or reel to keep it here. Only you can see it.</span></span>';
  };

  /** Tagged: posts this person was tagged in, newest tag first. The database hides any the viewer may not see. */
  const loadTagged = async mine => {
    const rows = await api.db(`post_tags?select=post_id,created_at&user_id=eq.${encodeURIComponent(id)}&order=created_at.desc&limit=60`);
    const posts = rows.length ? await api.db(`posts?select=id,media_url,media_type,media_items,thumbnail_url,caption&id=in.(${rows.map(x => x.post_id).join(',')})`) : [];
    if (!document.body.contains(grid) || mine !== asked) return;
    const P = Object.fromEntries(posts.map(x => [x.id, x]));
    grid.innerHTML = rows.filter(x => P[x.post_id]).map(x => tile(P[x.post_id])).join('');
    more.innerHTML = grid.children.length ? ''
      : `<span class="prof-empty">${own ? 'No posts of you yet.<br><span class="muted small">When people tag you in posts, they show up here.</span>' : 'No tagged posts yet.'}</span>`;
  };

  const load = async () => {
    const mine = ++asked; // a tab switch while loading: only the newest answer is shown
    more.textContent = 'Loading posts…';
    if (kind === 'saved') { try { await loadSaved(mine); } catch (e) { more.textContent = e.message; } return; }
    if (kind === 'tagged') { try { await loadTagged(mine); } catch (e) { more.textContent = e.message; } return; }
    try {
      const rows = await api.db(`posts?select=id,media_url,media_type,media_items,thumbnail_url,caption,created_at&user_id=eq.${encodeURIComponent(id)}&media_type=${kind === 'video' ? 'eq.video' : 'neq.story'}&order=created_at.desc&limit=${GRID}`
        + (before ? `&created_at=lt.${encodeURIComponent(before)}` : ''));
      if (!document.body.contains(grid) || mine !== asked) return;
      grid.insertAdjacentHTML('beforeend', rows.map(tile).join(''));
      before = rows.at(-1)?.created_at ?? before;
      if (!grid.children.length) more.innerHTML = `<span class="prof-empty">${kind === 'video' ? 'No videos yet.' : 'No posts yet.'}${own ? `<br><a class="btn small" href="#/create">${kind === 'video' ? 'Post a video' : 'Share your first post'}</a>` : ''}</span>`;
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
  p = p || {};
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
      const people = ids.length ? await api.db(`profiles?select=user_id,username,display_name,avatar_url,is_verified,is_official,badge&user_id=in.(${ids.join(',')})`) : [];
      const who = Object.fromEntries(people.map(p => [p.user_id, p]));
      if (!document.body.contains(list)) return;
      list.insertAdjacentHTML('beforeend', ids.filter(i => who[i]).map(i => {
        const p = who[i];
        return `<li><a class="row" href="#/u/${i}">${avatar(p)}<span class="grow"><b>${esc(p.display_name || p.username)}</b>${badge(p)}<br><span class="muted">@${esc(p.username)}</span></span></a></li>`;
      }).join(''));
      before = rows.at(-1)?.created_at ?? before;
      if (!list.children.length) more.textContent = followers ? 'No followers yet.' : 'Not following anyone yet.';
      else if (rows.length === 50) { more.innerHTML = '<button class="btn line">Load more</button>'; more.firstChild.onclick = load; }
      else more.textContent = '';
    } catch (e) { more.textContent = e.message; }
  };
  load();
}
