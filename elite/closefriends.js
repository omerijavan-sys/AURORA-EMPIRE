// PrimeGram Elite: close friends. One private list per person; a story shared to "Close friends" is seen
// only by the people on it. Nobody is told they were added or removed, and nobody sees whose list they are on.
// close_friends is new: until the database has it, the list and the story option stay hidden.
import * as api from './api.js';
import { badge } from './badge.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const clean = q => q.replace(/[,()*%\\"]/g, ' ').trim().replace(/^@/, '').slice(0, 30);
const avatar = p => p?.avatar_url
  ? `<img class="av" src="${esc(p.avatar_url)}" alt="" loading="lazy" width="40" height="40">`
  : `<span class="av">${esc((p?.display_name || p?.username || '?').charAt(0).toUpperCase())}</span>`;
const PEOPLE = 'user_id,username,display_name,avatar_url,is_verified,is_official,badge';
export const STAR = '<svg class="star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8 6.6 19.7l1.1-6.1L3.2 9.4l6.1-.8z"/></svg>';

let ready = null;
/** True once the database has close friends. Asked once per visit. */
export function closeFriendsReady() {
  ready = ready || api.db('close_friends?select=friend_id&limit=1').then(() => true, () => { ready = null; return false; });
  return ready;
}
/** How many people are on your list (null before the database has lists). */
export async function closeFriendsCount() {
  if (!await closeFriendsReady()) return null;
  return api.count(`close_friends?owner_id=eq.${api.user().id}`, 'friend_id').catch(() => null);
}

/* ---------- Settings → Close friends ---------- */
export async function closeFriendsView(main) {
  const me = api.user().id;
  main.innerHTML = `<div class="view cf-view"><a class="back-link" href="#/settings">‹ Settings</a>
    <h2>${STAR}Close friends</h2>
    <p class="muted small">Share a story with just these people: pick <b>Close friends</b> when you post it. Nobody is told when you add or remove them.</p>
    <input class="field" id="cfQ" type="search" placeholder="Search people" autocomplete="off" autocapitalize="off" maxlength="30" enterkeyhint="search">
    <ul class="list" id="cfFound" hidden></ul>
    <p class="sub-h" id="cfHead">Your list</p>
    <ul class="list" id="cfList"></ul>
    <p class="sub-h" id="cfSugHead" hidden>Suggested: people who follow you</p>
    <ul class="list" id="cfSug"></ul>
    <p class="empty" id="cfMore">Loading…</p></div>`;
  const $ = id => document.getElementById(id);
  const list = $('cfList'), found = $('cfFound'), sug = $('cfSug'), more = $('cfMore');
  const on = new Map(); // people on the list, by id
  const row = (p, inList) => `<li class="cf-row" data-id="${p.user_id}"><a class="row" href="#/u/${p.user_id}">${avatar(p)}<span class="grow"><b>${esc(p.username)}</b>${badge(p)}<br><span class="muted small">${esc(p.display_name || '')}</span></span></a>
    <button class="btn small${inList ? ' line' : ''}" data-do="${inList ? 'remove' : 'add'}">${inList ? 'Remove' : 'Add'}</button></li>`;
  const paint = () => {
    list.innerHTML = [...on.values()].map(p => row(p, true)).join('');
    $('cfHead').textContent = on.size ? `Your list · ${on.size}` : 'Your list';
    if (!on.size) list.innerHTML = '<li class="muted small cf-none">No one yet. Add people from the search or the suggestions.</li>';
    sug.querySelectorAll('.cf-row').forEach(li => { if (on.has(li.dataset.id)) li.remove(); });
    $('cfSugHead').hidden = !sug.querySelector('.cf-row');
  };

  try {
    if (!await closeFriendsReady()) { more.textContent = 'Close friends is not available yet.'; return; }
    const rows = await api.db(`close_friends?select=friend_id,created_at&owner_id=eq.${me}&order=created_at.desc&limit=500`);
    const followers = await api.db(`follows?select=follower_id&following_id=eq.${me}&order=created_at.desc&limit=50`).catch(() => []);
    const ids = [...new Set([...rows.map(r => r.friend_id), ...followers.map(f => f.follower_id)])];
    const people = ids.length ? await api.db(`profiles?select=${PEOPLE}&user_id=in.(${ids.join(',')})`) : [];
    const who = Object.fromEntries(people.map(p => [p.user_id, p]));
    if (!document.body.contains(list)) return;
    rows.forEach(r => { if (who[r.friend_id]) on.set(r.friend_id, who[r.friend_id]); });
    sug.innerHTML = followers.map(f => who[f.follower_id]).filter(p => p && !on.has(p.user_id)).map(p => row(p, false)).join('');
    more.textContent = '';
    paint();
  } catch (e) { more.textContent = e.message; return; }

  // Search: anyone on PrimeGram except you.
  let seq = 0, timer = 0, results = [];
  const search = async () => {
    const q = clean($('cfQ').value), mine = ++seq;
    if (!q) { found.hidden = true; return; }
    try {
      results = await api.db(`profiles?select=${PEOPLE}&or=(username.ilike.${encodeURIComponent(`*${q}*`)},display_name.ilike.${encodeURIComponent(`*${q}*`)})&user_id=neq.${me}&limit=8`);
    } catch (x) { results = []; if (mine === seq) { found.hidden = false; found.innerHTML = `<li class="muted small">${esc(x.message)}</li>`; } return; }
    if (mine !== seq) return;
    found.hidden = false;
    found.innerHTML = results.length ? results.map(p => row(p, on.has(p.user_id))).join('') : '<li class="muted small cf-none">No one found.</li>';
  };
  $('cfQ').oninput = () => { clearTimeout(timer); timer = setTimeout(search, 300); };
  $('cfQ').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); search(); } };

  main.querySelector('.cf-view').onclick = async e => {
    const btn = e.target.closest('button[data-do]');
    if (!btn || btn.disabled) return;
    const id = btn.closest('li').dataset.id, add = btn.dataset.do === 'add';
    const p = on.get(id) || results.find(r => r.user_id === id) || null;
    btn.disabled = true;
    try {
      if (add) await api.db('close_friends', { method: 'POST', body: { owner_id: me, friend_id: id }, headers: { Prefer: 'return=minimal' } });
      else await api.db(`close_friends?owner_id=eq.${me}&friend_id=eq.${id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    } catch (x) {
      if (!(add && x.status === 409)) { btn.disabled = false; return alert(x.message); }
    }
    if (add) {
      const person = p || { user_id: id, username: btn.closest('li').querySelector('b')?.textContent };
      const rest = [...on];  // the newest goes first, as the list loads
      on.clear(); on.set(id, person); rest.forEach(([k, v]) => on.set(k, v));
    } else on.delete(id);
    paint();
    found.querySelectorAll(`.cf-row[data-id="${id}"]`).forEach(li => { li.outerHTML = row(on.get(id) || p, on.has(id)); });
  };
}
