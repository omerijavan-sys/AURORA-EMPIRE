// PrimeGram Elite: Alerts from the real notifications table, plus the unread count on the Alerts tab.
import * as api from './api.js';
import { waiting } from './privacy.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const PAGE = 30;
const SAY = {
  follow: 'started following you',
  like: 'liked your post',
  reel_like: 'liked your reel',
  comment: 'commented on your post',
  mention: 'mentioned you',
  message: 'sent you a message',
  follow_request: 'requested to follow you',
  follow_accept: 'accepted your follow request',
};

const ago = t => {
  const s = Math.max(1, (Date.now() - Date.parse(t)) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 604800) return `${Math.floor(s / 86400)}d`;
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};
const avatar = p => p?.avatar_url
  ? `<img class="av" src="${esc(p.avatar_url)}" alt="" loading="lazy" width="40" height="40">`
  : `<span class="av">${esc((p?.display_name || p?.username || '?').charAt(0).toUpperCase())}</span>`;
const link = n => n.type === 'message' ? `#/messages/${n.actor_id}` : n.type === 'follow_request' ? '#/requests' : n.post_id ? `#/p/${n.post_id}` : `#/u/${n.actor_id}`;

async function page(before) {
  const rows = await api.db(`notifications?select=id,actor_id,type,post_id,body,read,created_at&order=created_at.desc&limit=${PAGE}`
    + (before ? `&created_at=lt.${encodeURIComponent(before)}` : ''));
  const ids = [...new Set(rows.map(r => r.actor_id).filter(Boolean))];
  const people = ids.length ? await api.db(`profiles?select=user_id,username,display_name,avatar_url&user_id=in.(${ids.join(',')})`).catch(() => []) : [];
  const who = Object.fromEntries(people.map(p => [p.user_id, p]));
  return { rows, who };
}

// A tag in a post arrives as a 'mention' with this body (see the post_tags migration).
const TAGGED = 'tagged you in a post';
const item = (n, who) => {
  const p = who[n.actor_id], tagged = n.type === 'mention' && n.body === TAGGED;
  return `<li><a class="row${n.read ? '' : ' unread'}" href="${link(n)}">${avatar(p)}
    <span class="grow"><b>${esc(p?.username ? '@' + p.username : 'Someone')}</b> ${tagged ? TAGGED : SAY[n.type] ?? ''}
    ${n.body && !tagged && !['like', 'follow', 'follow_request', 'follow_accept'].includes(n.type) ? `<br><span class="muted">${esc(n.body)}</span>` : ''}</span>
    <span class="muted small">${ago(n.created_at)}</span></a></li>`;
};

export async function alertsView(main) {
  main.innerHTML = '<div class="view"><h2>Alerts</h2><div id="reqRow"></div><ul class="list" id="alertList"></ul><p class="empty" id="alertMore">Loading…</p></div>';
  const list = document.getElementById('alertList'), more = document.getElementById('alertMore');
  // Follow requests sit above the alerts while any are waiting, as on Instagram.
  waiting().then(n => {
    const row = document.getElementById('reqRow');
    if (!n || !row) return;
    row.innerHTML = `<a class="row go req-row" href="#/requests"><span class="req-dot" aria-hidden="true"></span><span class="grow"><b>Follow requests</b><br><span class="muted small">${n === 1 ? '1 person is' : `${n} people are`} waiting for you to confirm</span></span>›</a>`;
  });
  let last = null;
  const load = async () => {
    more.textContent = 'Loading…';
    try {
      const { rows, who } = await page(last);
      if (!document.body.contains(list)) return;
      list.insertAdjacentHTML('beforeend', rows.map(n => item(n, who)).join(''));
      last = rows.at(-1)?.created_at ?? last;
      if (!list.children.length) more.textContent = 'No alerts yet. Likes, comments, follows, mentions, tags and messages show up here.';
      else if (rows.length === PAGE) { more.innerHTML = '<button class="btn line">Load more</button>'; more.firstChild.onclick = load; }
      else more.textContent = '';
      if (rows.some(n => !n.read)) markAllRead();
    } catch (e) {
      more.innerHTML = `${esc(e.message)}<br><br><button class="btn line small">Try again</button>`;
      more.querySelector('button').onclick = load;
    }
  };
  await load();
}

async function markAllRead() {
  const me = api.user();
  if (!me) return;
  try {
    await api.db(`notifications?user_id=eq.${me.id}&read=eq.false`, { method: 'PATCH', body: { read: true }, headers: { Prefer: 'return=minimal' } });
    setBadge(0);
  } catch { /* stays unread; tried again next time */ }
}

/* ---------- Unread count on the Alerts tab ---------- */
const setBadge = n => {
  const b = document.getElementById('badge');
  if (!b) return;
  b.hidden = !n;
  b.textContent = n > 99 ? '99+' : String(n);
};

export async function refreshBadge() {
  if (!api.user() || !navigator.onLine) return;
  try {
    const rows = await api.db('notifications?select=id&read=eq.false&limit=100');
    setBadge(rows.length);
  } catch { /* keep the old number */ }
}

let started = false;
/** Checks every 30 seconds while the app is open and on screen; never in the background. */
export function startBadge() {
  if (started) return;
  started = true;
  refreshBadge();
  setInterval(() => { if (document.visibilityState === 'visible') refreshBadge(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshBadge(); });
}
