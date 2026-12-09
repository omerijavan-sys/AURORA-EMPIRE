// PrimeGram Elite: 1-to-1 Messages. Chat list and conversation, kept fresh by light polling
// (every 4 s in a chat, 15 s on the list, paused when the app is in the background).
import * as api from './api.js';
import { refreshBadge } from './alerts.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const COLS = 'id,sender_id,receiver_id,content,media_url,read,created_at';
const LIVE = `&deleted_at=is.null`;
const PAGE = 40;
const isId = s => /^[0-9a-f-]{36}$/i.test(s || '');

const time = t => {
  const d = new Date(t), now = new Date();
  return d.toDateString() === now.toDateString()
    ? d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};
const avatar = p => p?.avatar_url
  ? `<img class="av" src="${esc(p.avatar_url)}" alt="" loading="lazy" width="40" height="40">`
  : `<span class="av">${esc((p?.display_name || p?.username || '?').charAt(0).toUpperCase())}</span>`;
// Photos are not downloaded until tapped, to save data.
const text = m => m.content ? esc(m.content) : '';
const media = m => m.media_url ? `<a class="photo" href="${esc(m.media_url)}" target="_blank" rel="noopener">Photo · tap to open</a>` : '';
const hidden = me => `&hidden_by=not.cs.${encodeURIComponent(`{${me}}`)}`;

async function profiles(ids) {
  if (!ids.length) return {};
  const rows = await api.db(`profiles?select=user_id,username,display_name,avatar_url&user_id=in.(${ids.join(',')})`).catch(() => []);
  return Object.fromEntries(rows.map(p => [p.user_id, p]));
}

/* One poll timer for whichever screen is open; replaced on every screen change. */
let timer = 0;
function poll(fn, ms, el) {
  clearInterval(timer);
  timer = setInterval(() => {
    if (!document.body.contains(el)) return clearInterval(timer);
    if (document.visibilityState === 'visible' && navigator.onLine) fn();
  }, ms);
}

/* ---------- Chat list ---------- */
export async function messagesView(main, other) {
  clearInterval(timer);
  if (isId(other)) return chatView(main, other);
  main.innerHTML = '<div class="view"><h2>Messages</h2><ul class="list" id="chats"></ul><p class="empty" id="chatsNote">Loading…</p></div>';
  const list = document.getElementById('chats'), note = document.getElementById('chatsNote');
  const me = api.user().id;
  let who = {};
  const load = async () => {
    try {
      const rows = await api.db(`messages?select=${COLS}&or=(sender_id.eq.${me},receiver_id.eq.${me})${LIVE}${hidden(me)}&order=created_at.desc&limit=200`);
      const chats = new Map();
      for (const m of rows) {
        const id = m.sender_id === me ? m.receiver_id : m.sender_id;
        const c = chats.get(id) ?? { last: m, unread: 0 };
        if (m.receiver_id === me && !m.read) c.unread++;
        chats.set(id, c);
      }
      const missing = [...chats.keys()].filter(id => !who[id]);
      if (missing.length) Object.assign(who, await profiles(missing));
      if (!document.body.contains(list)) return;
      list.innerHTML = [...chats].map(([id, c]) => {
        const p = who[id];
        const mine = c.last.sender_id === me ? 'You: ' : '';
        return `<li><a class="row${c.unread ? ' unread' : ''}" href="#/messages/${id}">${avatar(p)}
          <span class="grow"><b>${esc(p?.display_name || p?.username || 'User')}</b><br>
          <span class="muted">${mine}${esc((c.last.content || (c.last.media_url ? 'Photo' : '')).slice(0, 60))}</span></span>
          <span class="muted small">${time(c.last.created_at)}${c.unread ? `<br><span class="dot">${c.unread}</span>` : ''}</span></a></li>`;
      }).join('');
      note.textContent = chats.size ? '' : 'No messages yet. Find someone in Search and tap Message.';
    } catch (e) {
      if (!list.children.length) note.textContent = e.message;
    }
  };
  await load();
  poll(load, 15000, list);
}

/* ---------- Conversation ---------- */
async function chatView(main, other) {
  const me = api.user().id;
  const pair = `or=(and(sender_id.eq.${me},receiver_id.eq.${other}),and(sender_id.eq.${other},receiver_id.eq.${me}))`;
  main.innerHTML = `<div class="view chat">
    <div class="chat-head"><a class="icon" href="#/messages" aria-label="Back"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></a>
      <a id="chatWho" class="grow" href="#/u/${other}"><b>…</b></a></div>
    <p class="empty" id="older" hidden><button class="btn line small">Load older</button></p>
    <div id="msgs" class="msgs"><p class="empty">Loading…</p></div>
    <form class="composer" id="composer"><input class="field" name="t" placeholder="Message" autocomplete="off" maxlength="2000" enterkeyhint="send"><button class="btn small" type="submit">Send</button></form>
  </div>`;
  const box = document.getElementById('msgs'), olderBox = document.getElementById('older'), form = document.getElementById('composer');
  const seen = new Set();
  let oldest = null, newest = null, sending = 0; // no checking while a send is on its way, so it never shows twice

  profiles([other]).then(w => {
    const p = w[other];
    const el = document.getElementById('chatWho');
    if (el) el.innerHTML = `<b>${esc(p?.display_name || p?.username || 'User')}</b>${p?.username ? `<br><span class="muted small">@${esc(p.username)}</span>` : ''}`;
  });

  const bubble = m => `<div class="msg${m.sender_id === me ? ' me' : ''}" data-id="${m.id}">${text(m)}${media(m)}<span class="t">${time(m.created_at)}</span></div>`;
  const atBottom = () => window.innerHeight + window.scrollY >= document.body.scrollHeight - 80;
  const toBottom = () => window.scrollTo(0, document.body.scrollHeight);

  const markRead = async () => {
    try {
      await api.db(`messages?receiver_id=eq.${me}&sender_id=eq.${other}&read=eq.false`, { method: 'PATCH', body: { read: true }, headers: { Prefer: 'return=minimal' } });
      await api.db(`notifications?type=eq.message&actor_id=eq.${other}&read=eq.false`, { method: 'PATCH', body: { read: true }, headers: { Prefer: 'return=minimal' } });
      refreshBadge();
    } catch { /* tried again on the next new message */ }
  };

  const add = (rows, where) => {
    const fresh = rows.filter(m => !seen.has(m.id));
    fresh.forEach(m => seen.add(m.id));
    if (!fresh.length) return 0;
    box.insertAdjacentHTML(where, fresh.map(bubble).join(''));
    return fresh.length;
  };

  try {
    const rows = (await api.db(`messages?select=${COLS}&${pair}${LIVE}${hidden(me)}&order=created_at.desc&limit=${PAGE}`)).reverse();
    box.innerHTML = rows.length ? '' : '<p class="empty" id="noMsgs">Say hello 👋</p>';
    add(rows, 'beforeend');
    oldest = rows[0]?.created_at ?? null;
    newest = rows.at(-1)?.created_at ?? null;
    olderBox.hidden = rows.length < PAGE;
    toBottom();
    if (rows.some(m => m.receiver_id === me && !m.read)) markRead();
  } catch (e) {
    box.innerHTML = `<p class="empty">${esc(e.message)}</p>`;
  }

  olderBox.querySelector('button').onclick = async e => {
    e.target.disabled = true;
    try {
      const rows = (await api.db(`messages?select=${COLS}&${pair}${LIVE}${hidden(me)}&created_at=lt.${encodeURIComponent(oldest)}&order=created_at.desc&limit=${PAGE}`)).reverse();
      const h = document.body.scrollHeight;
      add(rows, 'afterbegin');
      window.scrollBy(0, document.body.scrollHeight - h);
      oldest = rows[0]?.created_at ?? oldest;
      olderBox.hidden = rows.length < PAGE;
    } catch { /* button stays for another try */ }
    e.target.disabled = false;
  };

  const check = async () => {
    if (sending) return;
    try {
      const since = newest ? `&created_at=gt.${encodeURIComponent(newest)}` : '';
      const rows = await api.db(`messages?select=${COLS}&${pair}${LIVE}${hidden(me)}${since}&order=created_at.asc&limit=50`);
      if (!rows.length) return;
      newest = rows.at(-1).created_at;
      const stay = atBottom();
      document.getElementById('noMsgs')?.remove();
      if (add(rows, 'beforeend') && stay) toBottom();
      if (rows.some(m => m.receiver_id === me && !m.read)) markRead();
    } catch { /* next tick */ }
  };
  poll(check, 4000, box);

  const send = async (content, el) => {
    el.classList.remove('failed');
    el.querySelector('.t').textContent = 'Sending…';
    sending++;
    try {
      const [m] = await api.db('messages?select=' + COLS, { method: 'POST', body: { sender_id: me, receiver_id: other, content }, headers: { Prefer: 'return=representation' } });
      seen.add(m.id);
      el.dataset.id = m.id;
      el.querySelector('.t').textContent = time(m.created_at);
      if (!newest || m.created_at > newest) newest = m.created_at;
    } catch (e) {
      el.classList.add('failed');
      el.querySelector('.t').textContent = e.status === 403 ? 'Cannot send to this person' : 'Not sent · tap to retry';
      if (e.status !== 403) el.onclick = () => { el.onclick = null; send(content, el); };
    } finally {
      sending--;
    }
  };

  form.onsubmit = e => {
    e.preventDefault();
    const input = form.t, content = input.value.trim();
    if (!content) return;
    input.value = '';
    document.getElementById('noMsgs')?.remove();
    box.insertAdjacentHTML('beforeend', `<div class="msg me">${esc(content)}<span class="t"></span></div>`);
    toBottom();
    send(content, box.lastElementChild);
  };
}
