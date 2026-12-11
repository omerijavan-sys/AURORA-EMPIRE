// PrimeGram Elite: private accounts and follow requests.
// A private account's posts, reels and stories are for its followers only. Following one sends a request,
// which the person confirms or deletes under Alerts → Follow requests.
// profiles.is_private and follow_requests are new: until the database has them, Follow works as before
// and everything else here stays hidden.
import * as api from './api.js';
import { badge } from './badge.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const avatar = p => p?.avatar_url
  ? `<img class="av" src="${esc(p.avatar_url)}" alt="" loading="lazy" width="40" height="40">`
  : `<span class="av">${esc((p?.display_name || p?.username || '?').charAt(0).toUpperCase())}</span>`;
export const LOCK = '<svg class="lock" viewBox="0 0 24 24" aria-label="Private account" role="img"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/></svg>';

let ready = null;
/** True once the database has private accounts. Asked once per visit. */
export function privacyReady() {
  ready = ready || api.db('follow_requests?select=id&limit=1').then(() => true, () => { ready = null; return false; });
  return ready;
}

/** Follow someone, or ask to when their account is private. Resolves 'following' or 'requested'. */
export async function follow(userId) {
  if (await privacyReady()) return api.rpc('follow_or_request', { p_target: userId });
  try {
    await api.db('follows', { method: 'POST', body: { follower_id: api.user().id, following_id: userId }, headers: { Prefer: 'return=minimal' } });
  } catch (x) { if (x.status !== 409) throw x; }
  return 'following';
}

/** Take back a request you sent. */
export const cancelRequest = userId =>
  api.db(`follow_requests?requester_id=eq.${api.user().id}&target_id=eq.${userId}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });

/** Whether you have a request waiting with this person. */
export async function requested(userId) {
  if (!await privacyReady()) return false;
  const rows = await api.db(`follow_requests?select=id&requester_id=eq.${api.user().id}&target_id=eq.${userId}&limit=1`).catch(() => []);
  return rows.length > 0;
}

/** How many people are waiting for you to answer. null when the database has no requests yet. */
export async function waiting() {
  if (!await privacyReady()) return null;
  return api.count(`follow_requests?target_id=eq.${api.user().id}`).catch(() => null);
}

/** Your own account's setting: true, false, or null before the database has it. */
export async function myPrivacy() {
  if (!await privacyReady()) return null;
  const [p] = await api.db(`profiles?select=is_private&user_id=eq.${api.user().id}&limit=1`).catch(() => [null]);
  return p ? !!p.is_private : null;
}
export const setPrivacy = on =>
  api.db(`profiles?user_id=eq.${api.user().id}`, { method: 'PATCH', body: { is_private: on }, headers: { Prefer: 'return=minimal' } });

/* ---------- Follow requests (Alerts → Follow requests) ---------- */
export async function requestsView(main) {
  main.innerHTML = `<div class="view"><a class="back-link" href="#/alerts">‹ Alerts</a><h2>Follow requests</h2>
    <ul class="list" id="reqList"></ul><p class="empty" id="reqMore">Loading…</p></div>`;
  const list = document.getElementById('reqList'), more = document.getElementById('reqMore');
  const empty = () => { if (!list.children.length) more.textContent = 'No follow requests. When your account is private, people who ask to follow you show up here.'; };
  try {
    if (!await privacyReady()) { more.textContent = 'Follow requests are not available yet.'; return; }
    const rows = await api.db(`follow_requests?select=requester_id,created_at&target_id=eq.${api.user().id}&order=created_at.desc&limit=100`);
    const people = rows.length ? await api.db(`profiles?select=user_id,username,display_name,avatar_url,is_verified,is_official,badge&user_id=in.(${rows.map(r => r.requester_id).join(',')})`) : [];
    const who = Object.fromEntries(people.map(p => [p.user_id, p]));
    if (!document.body.contains(list)) return;
    list.innerHTML = rows.filter(r => who[r.requester_id]).map(r => {
      const p = who[r.requester_id];
      return `<li class="req" data-id="${p.user_id}"><a class="row" href="#/u/${p.user_id}">${avatar(p)}<span class="grow"><b>${esc(p.username)}</b>${badge(p)}<br><span class="muted small">${esc(p.display_name || '')}</span></span></a>
        <span class="req-actions"><button class="btn small" data-do="yes">Confirm</button><button class="btn line small" data-do="no">Delete</button></span></li>`;
    }).join('');
    more.textContent = '';
    empty();
  } catch (e) { more.textContent = e.message; return; }
  list.onclick = async e => {
    const btn = e.target.closest('button[data-do]');
    if (!btn) return;
    const li = btn.closest('li'), yes = btn.dataset.do === 'yes';
    li.querySelectorAll('button').forEach(b => { b.disabled = true; });
    try {
      await api.rpc('respond_follow_request', { p_requester: li.dataset.id, p_accept: yes });
    } catch (x) {
      // Already answered elsewhere, or they cancelled it: the request is gone either way.
      if (!/no longer there/i.test(x.message)) { li.querySelectorAll('button').forEach(b => { b.disabled = false; }); return alert(x.message); }
    }
    li.querySelector('.req-actions').innerHTML = `<span class="muted small">${yes ? 'Now follows you' : 'Request deleted'}</span>`;
    setTimeout(() => { li.remove(); empty(); }, yes ? 1500 : 600);
  };
}
