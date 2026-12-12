// PrimeGram Elite: tagging people in posts (post_tags).
// The post's owner picks up to 20 people on the Create screen or in Edit post. Tagged people get an alert,
// see the post under Tagged on their profile, and can take themselves off it.
// post_tags is new: until the database has it, every part of this stays hidden.
import * as api from './api.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const clean = q => q.replace(/[,()*%\\"]/g, ' ').trim().replace(/^@/, '').slice(0, 30);
const avatar = (p, size = 28) => p?.avatar_url
  ? `<img class="av" src="${esc(p.avatar_url)}" alt="" loading="lazy" width="${size}" height="${size}" style="width:${size}px;height:${size}px">`
  : `<span class="av" style="width:${size}px;height:${size}px">${esc((p?.display_name || p?.username || '?').charAt(0).toUpperCase())}</span>`;
export const MAX_TAGS = 20;
const PEOPLE = 'user_id,username,display_name,avatar_url';
export const TAG_ICON = '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/></svg>';

/** Tagged people by post id, for every post on screen. */
const tags = new Map();
let ready = null;

/** True once the database answers for post_tags. Asked once per visit. */
export function tagsReady() {
  ready = ready || api.db('post_tags?select=post_id&limit=1').then(() => true, () => { ready = null; return false; });
  return ready;
}

/** The people tagged in these posts, kept for tagsFor(). Fails quietly: no tags shown. */
export async function loadTags(ids) {
  if (!ids.length || !await tagsReady()) return;
  try {
    const rows = await api.db(`post_tags?select=post_id,user_id,created_at&post_id=in.(${ids.join(',')})&order=created_at`);
    const people = rows.length ? await api.db(`profiles?select=${PEOPLE}&user_id=in.(${[...new Set(rows.map(r => r.user_id))].join(',')})`) : [];
    const who = Object.fromEntries(people.map(p => [p.user_id, p]));
    ids.forEach(id => tags.set(id, []));
    rows.forEach(r => { if (who[r.user_id]) tags.get(r.post_id).push(who[r.user_id]); });
  } catch { /* the posts show without tags */ }
}

export const tagsFor = id => tags.get(id) ?? [];
export const setTags = (id, people) => tags.set(id, people);

/** The tag button on a post's photo or video, or the "with @a" line on a text post. */
export function tagMarkup(id, hasMedia) {
  const list = tagsFor(id);
  if (!list.length) return { onMedia: '', line: '' };
  const names = list.slice(0, 2).map(u => `<a href="#/u/${u.user_id}">@${esc(u.username)}</a>`).join(list.length === 2 ? ' and ' : ', ');
  const rest = list.length > 2 ? ` and <button class="link tag-more">${list.length - 2} ${list.length === 3 ? 'other' : 'others'}</button>` : '';
  return {
    onMedia: hasMedia ? `<button class="tag-btn" aria-label="${list.length === 1 ? '1 person' : `${list.length} people`} tagged" aria-expanded="false">${TAG_ICON}</button>` : '',
    line: `<p class="tagged muted small"><button class="tag-list" aria-label="See who is tagged">${TAG_ICON}</button><span>with ${names}${rest}</span></p>`,
  };
}

/** Opens or closes the list of tagged people over a post. Owners remove anyone; a tagged person removes themself. */
export function toggleTagPanel(post) {
  const open = post.querySelector('.tag-panel');
  post.querySelector('.tag-btn')?.setAttribute('aria-expanded', String(!open));
  if (open) return open.remove();
  const id = post.dataset.id, me = api.user().id, owner = post.dataset.owner === me;
  const list = tagsFor(id);
  const panel = document.createElement('div');
  panel.className = 'tag-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Tagged people');
  panel.innerHTML = `<header><b>In this post</b><button class="tag-x" aria-label="Close">×</button></header>
    <ul>${list.map(u => `<li data-id="${u.user_id}"><a href="#/u/${u.user_id}">${avatar(u)}<span class="grow"><b>${esc(u.username)}</b>${u.display_name ? `<span class="muted small">${esc(u.display_name)}</span>` : ''}</span></a>
      ${u.user_id === me ? '<button class="btn line small tag-off">Remove me</button>' : owner ? `<button class="tag-rm" aria-label="Remove @${esc(u.username)}">×</button>` : ''}</li>`).join('')}</ul>
    <p class="error"></p>`;
  (post.querySelector('.post-media') || post.querySelector('.post-actions')).after(panel);
  panel.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  panel.onclick = async e => {
    if (e.target.closest('.tag-x')) return toggleTagPanel(post);
    const btn = e.target.closest('.tag-off, .tag-rm');
    if (!btn || btn.disabled) return;
    const li = btn.closest('li'), who = li.dataset.id;
    if (btn.classList.contains('tag-off') && !confirm('Remove yourself from this post? You won\'t show as tagged and it leaves your Tagged posts.')) return;
    btn.disabled = true;
    try {
      await api.db(`post_tags?post_id=eq.${id}&user_id=eq.${who}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      setTags(id, tagsFor(id).filter(u => u.user_id !== who));
      li.remove();
      repaint(post);
      if (!tagsFor(id).length) panel.remove();
    } catch (x) {
      panel.querySelector('.error').textContent = x.message;
      btn.disabled = false;
    }
  };
}

/** Redraws a post's tag button and line after a change. */
export function repaint(post) {
  const { onMedia, line } = tagMarkup(post.dataset.id, !!post.querySelector('.post-media .media, .post-media .carousel, .post-media video'));
  post.querySelector('.tag-btn')?.remove();
  post.querySelector('.tagged')?.remove();
  if (onMedia) post.querySelector('.post-media')?.insertAdjacentHTML('beforeend', onMedia);
  if (line) post.querySelector('.post-actions').insertAdjacentHTML('afterend', line);
}

/** "Tag people" field: chips for the chosen people and a search box under them.
 *  Returns { people() } with the chosen profiles, in order. */
let pickers = 0;
export function tagPicker(box, initial = []) {
  let chosen = [...initial], seq = 0, timer = 0;
  const me = api.user().id, qid = `tagQ${++pickers}`;
  box.classList.add('tag-pick');
  box.innerHTML = `<label class="lbl" for="${qid}">${TAG_ICON}Tag people</label>
    <div class="tag-chips"></div>
    <input class="field" id="${qid}" type="search" placeholder="Search by username" autocomplete="off" autocapitalize="off" maxlength="30" enterkeyhint="search">
    <ul class="tag-found" hidden></ul>`;
  const chips = box.querySelector('.tag-chips'), input = box.querySelector('input'), found = box.querySelector('.tag-found');
  const paint = () => {
    chips.innerHTML = chosen.map(u => `<span class="chip" data-id="${u.user_id}">${avatar(u, 20)}@${esc(u.username)}<button type="button" aria-label="Remove @${esc(u.username)}">×</button></span>`).join('');
    input.hidden = chosen.length >= MAX_TAGS;
    if (chosen.length >= MAX_TAGS) found.hidden = true;
  };
  const search = async raw => {
    const q = clean(raw), mine = ++seq;
    if (q.length < 1) { found.hidden = true; return; }
    let rows;
    try {
      rows = await api.db(`profiles?select=${PEOPLE}&or=(username.ilike.${encodeURIComponent(`*${q}*`)},display_name.ilike.${encodeURIComponent(`*${q}*`)})&user_id=neq.${me}&limit=8`);
    } catch (x) { rows = null; if (mine === seq) { found.hidden = false; found.innerHTML = `<li class="muted small">${esc(x.message)}</li>`; } return; }
    if (mine !== seq) return;
    const left = rows.filter(r => !chosen.some(c => c.user_id === r.user_id));
    found.hidden = false;
    found.innerHTML = left.length
      ? left.map(u => `<li><button type="button" data-id="${u.user_id}">${avatar(u)}<span class="grow"><b>${esc(u.username)}</b>${u.display_name ? `<span class="muted small">${esc(u.display_name)}</span>` : ''}</span></button></li>`).join('')
      : '<li class="muted small">No one found.</li>';
    found._rows = left;
  };
  input.oninput = () => { clearTimeout(timer); timer = setTimeout(() => search(input.value), 300); };
  input.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); search(input.value); } };
  found.onclick = e => {
    const b = e.target.closest('button[data-id]');
    if (!b) return;
    const u = found._rows.find(r => r.user_id === b.dataset.id);
    if (u && chosen.length < MAX_TAGS) chosen.push(u);
    input.value = ''; found.hidden = true; seq++;
    paint();
    input.focus();
  };
  chips.onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    chosen = chosen.filter(u => u.user_id !== b.parentElement.dataset.id);
    paint();
  };
  paint();
  return { people: () => [...chosen] };
}

/** Adds and removes tags so the post has exactly `after`. Each person is tagged on their own,
 *  so one refusal (they blocked you, say) doesn't stop the rest. Resolves the usernames that failed. */
export async function saveTags(postId, before, after) {
  const now = new Set(after.map(u => u.user_id));
  const result = new Map(before.map(u => [u.user_id, u]));
  const failed = [];
  const gone = before.filter(u => !now.has(u.user_id));
  if (gone.length) {
    try {
      await api.db(`post_tags?post_id=eq.${postId}&user_id=in.(${gone.map(u => u.user_id).join(',')})`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      gone.forEach(u => result.delete(u.user_id));
    } catch { failed.push(...gone.map(u => u.username)); }
  }
  for (const u of after.filter(u => !result.has(u.user_id))) {
    try {
      await api.db('post_tags', { method: 'POST', body: { post_id: postId, user_id: u.user_id }, headers: { Prefer: 'return=minimal' } });
      result.set(u.user_id, u);
    } catch (x) { if (x.status === 409) result.set(u.user_id, u); else failed.push(u.username); }
  }
  setTags(postId, [...result.values()]);
  return failed;
}
