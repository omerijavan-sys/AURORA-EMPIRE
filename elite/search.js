// PrimeGram Elite: Search people (username or name) and posts (caption).
// Asks the server only after typing stops, and drops answers to older searches.
import * as api from './api.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// Characters that would break a PostgREST filter are removed; * is its wildcard.
const clean = q => q.replace(/[,()*%\\"]/g, ' ').trim().slice(0, 40);
const like = q => encodeURIComponent(`*${q}*`);
const initial = p => esc((p.display_name || p.username || '?').trim().charAt(0).toUpperCase());
const avatar = p => p.avatar_url
  ? `<img class="av" src="${esc(p.avatar_url)}" alt="" loading="lazy" width="40" height="40">`
  : `<span class="av">${initial(p)}</span>`;
const isImage = u => /\.(jpe?g|png|webp|gif)(\?|$)/i.test(u || '');

let tab = 'people', seq = 0, timer = 0, lastQ = '';

export function searchView(main) {
  main.innerHTML = `<div class="view">
    <input class="field" id="q" type="search" placeholder="Search" autocomplete="off" enterkeyhint="search" maxlength="40" value="${esc(lastQ)}">
    <div class="tabs"><button data-t="people" class="${tab === 'people' ? 'on' : ''}">People</button><button data-t="posts" class="${tab === 'posts' ? 'on' : ''}">Posts</button></div>
    <div id="results"><p class="empty">Type at least 2 letters.</p></div>
  </div>`;
  const input = main.querySelector('#q');
  const go = () => { clearTimeout(timer); timer = setTimeout(() => run(input.value), 400); };
  input.oninput = go;
  input.onkeydown = e => { if (e.key === 'Enter') { clearTimeout(timer); run(input.value); input.blur(); } };
  main.querySelectorAll('.tabs button').forEach(b => {
    b.onclick = () => {
      tab = b.dataset.t;
      main.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
      run(input.value);
    };
  });
  if (lastQ) run(lastQ);
}

async function run(raw) {
  lastQ = raw;
  const box = document.getElementById('results');
  if (!box) return;
  const q = clean(raw);
  const mine = ++seq;
  if (q.length < 2) { box.innerHTML = '<p class="empty">Type at least 2 letters.</p>'; return; }
  box.innerHTML = '<p class="empty">Searching…</p>';
  try {
    const html = tab === 'people' ? await people(q) : await posts(q);
    if (mine === seq) box.innerHTML = html;
  } catch (e) {
    if (mine === seq) box.innerHTML = `<p class="empty">${esc(e.message)}</p>`;
  }
}

async function people(q) {
  const rows = await api.db(`profiles?select=user_id,username,display_name,avatar_url,is_verified&or=(username.ilike.${like(q)},display_name.ilike.${like(q)})&limit=20`);
  if (!rows.length) return '<p class="empty">No people found.</p>';
  return '<ul class="list">' + rows.map(p => `<li><a class="row" href="#/u/${esc(p.user_id)}">${avatar(p)}
    <span class="grow"><b>${esc(p.display_name || p.username)}</b>${p.is_verified ? ' <span class="tick">✓</span>' : ''}<br><span class="muted">@${esc(p.username)}</span></span></a></li>`).join('') + '</ul>';
}

async function posts(q) {
  const rows = await api.db(`posts?select=id,user_id,caption,media_url,thumbnail_url,media_type,likes_count,created_at&caption=ilike.${like(q)}&is_adult=eq.false&media_type=neq.story&order=created_at.desc&limit=20`);
  if (!rows.length) return '<p class="empty">No posts found.</p>';
  const ids = [...new Set(rows.map(r => r.user_id))].join(',');
  const owners = await api.db(`profiles?select=user_id,username&user_id=in.(${ids})`).catch(() => []);
  const name = Object.fromEntries(owners.map(o => [o.user_id, o.username]));
  return '<ul class="list">' + rows.map(p => {
    const pic = p.thumbnail_url || (isImage(p.media_url) ? p.media_url : '');
    return `<li class="row">${pic ? `<img class="thumb" src="${esc(pic)}" alt="" loading="lazy" width="56" height="56">` : '<span class="thumb"></span>'}
      <span class="grow"><a href="#/u/${esc(p.user_id)}"><b>@${esc(name[p.user_id] || 'user')}</b></a><br>${esc((p.caption || '').slice(0, 120))}<br><span class="muted">${p.likes_count} likes</span></span></li>`;
  }).join('') + '</ul>';
}

/** A person's public card, opened from search results. Full profiles come with the Profile feature. */
export async function userView(main, id) {
  main.innerHTML = '<div class="view"><p class="empty">Loading…</p></div>';
  try {
    const [p] = await api.db(`profiles?select=user_id,username,display_name,avatar_url,bio,is_verified&user_id=eq.${encodeURIComponent(id)}&limit=1`);
    if (!p) { main.innerHTML = '<div class="view"><p class="empty">User not found.</p></div>'; return; }
    main.innerHTML = `<div class="view"><div class="row">${avatar(p)}<span class="grow"><b>${esc(p.display_name || p.username)}</b>${p.is_verified ? ' <span class="tick">✓</span>' : ''}<br><span class="muted">@${esc(p.username)}</span></span></div>
      ${p.bio ? `<p class="note">${esc(p.bio)}</p>` : ''}
      ${p.user_id !== api.user()?.id ? `<a class="btn" href="#/messages/${esc(p.user_id)}">Message</a><br>` : ''}
      <a class="btn line" href="#/search">Back to search</a></div>`;
  } catch (e) {
    main.innerHTML = `<div class="view"><p class="empty">${esc(e.message)}</p></div>`;
  }
}
