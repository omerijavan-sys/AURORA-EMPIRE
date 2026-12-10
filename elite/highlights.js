// PrimeGram Elite: story highlights. Your stories, kept as circles on your profile after their 24 hours.
// - The row of circles under a profile's bio; tap one to watch it in the story viewer.
// - Your own profile has "New": pick from your past stories and give it a name.
// - In the story viewer, "＋ Highlight" adds the story on screen to a highlight.
// Needs story_highlights and story_highlight_items; until the database has them, the row stays hidden.
import * as api from './api.js';
import { openViewer } from './stories.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const COLS = 'id,user_id,media_url,thumbnail_url,caption,music_title,music_artist,views_count,created_at';
const isVideo = u => /\.(mp4|webm|mov|m4v)(\?|$)/i.test(u || '');
/** A picture for a story: its cover for a video, the photo itself otherwise. */
const pic = s => s.thumbnail_url || (isVideo(s.media_url) ? '' : s.media_url) || '';
const https = u => (/^https:\/\//.test(u || '') ? u : null);
const day = t => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/* ---------- The row on a profile ---------- */
export async function highlightsRow(box, userId, own, person) {
  let list;
  try {
    list = await api.db(`story_highlights?select=id,title,cover_url,created_at&user_id=eq.${encodeURIComponent(userId)}&order=created_at.asc&limit=50`);
  } catch { box.hidden = true; return; } // the database doesn't have highlights yet
  if (!box.isConnected) return;
  if (!list.length && !own) { box.hidden = true; return; }
  box.hidden = false;
  box.innerHTML = `<div class="hl-row" role="list">
    ${own ? '<button class="hl hl-new" role="listitem" aria-label="New highlight"><span class="hl-ring"><span class="hl-plus">+</span></span><span class="hl-name">New</span></button>' : ''}
    ${list.map(h => `<button class="hl" role="listitem" data-id="${h.id}" aria-label="Highlight ${esc(h.title)}">
      <span class="hl-ring">${h.cover_url ? `<img src="${esc(h.cover_url)}" alt="" loading="lazy" decoding="async">` : `<span class="hl-letter">${esc(h.title.charAt(0).toUpperCase())}</span>`}</span>
      <span class="hl-name">${esc(h.title)}</span></button>`).join('')}
  </div>`;
  const refresh = () => highlightsRow(box, userId, own, person);
  box.onclick = async e => {
    const b = e.target.closest('.hl');
    if (!b || b.disabled) return;
    if (b.classList.contains('hl-new')) return newHighlight(refresh);
    const h = list.find(x => x.id === b.dataset.id);
    b.disabled = true;
    try {
      const items = await api.db(`story_highlight_items?select=post_id,created_at&highlight_id=eq.${h.id}&order=created_at.asc&limit=100`);
      // Each story is read through the posts table's own rules: a followers-only story stays hidden from others.
      const stories = items.length ? await api.db(`posts?select=${COLS}&id=in.(${items.map(i => i.post_id).join(',')})`) : [];
      const order = Object.fromEntries(items.map((i, n) => [i.post_id, n]));
      const ready = stories.filter(s => s.media_url).sort((a, c) => order[a.id] - order[c.id]);
      if (!ready.length) { alert(own ? 'This highlight is empty. Add stories to it from the story viewer.' : 'Nothing to show in this highlight.'); return; }
      openViewer([{ user_id: userId, items: ready, unseen: false }], 0, { [userId]: person }, { highlight: { id: h.id, title: h.title }, onHighlightChange: refresh });
    } catch (x) { alert(x.message); } finally { b.disabled = false; }
  };
}

/* ---------- New highlight: pick from your past stories ---------- */
async function newHighlight(done) {
  const me = api.user().id;
  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  sheet.innerHTML = `<div class="sheet-bg"></div><section class="sheet-box hl-sheet" role="dialog" aria-label="New highlight">
    <header><b>New highlight</b><button class="sheet-x" aria-label="Close">×</button></header>
    <input class="field" name="title" maxlength="30" placeholder="Highlight name" autocomplete="off">
    <p class="muted small hl-hint">Choose stories to keep on your profile.</p>
    <div class="hl-pick"><p class="muted small">Loading your stories…</p></div>
    <p class="error hl-err"></p>
    <button class="btn" disabled>Add</button>
  </section>`;
  document.body.append(sheet);
  const close = () => sheet.remove();
  sheet.querySelector('.sheet-bg').onclick = sheet.querySelector('.sheet-x').onclick = close;
  const grid = sheet.querySelector('.hl-pick'), err = sheet.querySelector('.hl-err'), add = sheet.querySelector('.btn'), title = sheet.querySelector('input');
  let stories = [];
  try {
    stories = (await api.db(`posts?select=${COLS}&user_id=eq.${me}&media_type=eq.story&order=created_at.desc&limit=60`)).filter(s => s.media_url);
  } catch (x) { grid.innerHTML = `<p class="muted small">${esc(x.message)}</p>`; return; }
  if (!sheet.isConnected) return;
  grid.innerHTML = stories.length ? stories.map(s => `<label class="hl-tile">
      <input type="checkbox" value="${s.id}">${pic(s) ? `<img src="${esc(pic(s))}" alt="" loading="lazy" decoding="async">` : '<span>▶</span>'}
      <span class="hl-day">${day(s.created_at)}</span><i aria-hidden="true">✓</i></label>`).join('')
    : '<p class="muted small">You have no stories yet. <a href="#/story/new">Add one</a>, then keep it here.</p>';
  const picked = () => [...grid.querySelectorAll('input:checked')].map(i => i.value);
  const ready = () => { add.disabled = !picked().length || !title.value.trim(); add.textContent = picked().length ? `Add ${picked().length}` : 'Add'; };
  grid.onchange = ready; title.oninput = ready;
  title.focus();
  add.onclick = async () => {
    const ids = picked(), name = title.value.trim().slice(0, 30);
    add.disabled = true; err.textContent = '';
    try {
      // Newest first in the picker; a highlight plays oldest first, like stories do.
      const chosen = stories.filter(s => ids.includes(s.id)).reverse();
      const [h] = await api.db('story_highlights', { method: 'POST', body: { user_id: me, title: name, cover_url: https(pic(chosen[0])) }, headers: { Prefer: 'return=representation' } });
      await api.db('story_highlight_items', { method: 'POST', body: chosen.map(s => ({ highlight_id: h.id, post_id: s.id })), headers: { Prefer: 'return=minimal' } });
      close();
      done();
    } catch (x) { err.textContent = x.message; add.disabled = false; }
  };
}

/* ---------- "＋ Highlight" in the story viewer ---------- */
/** Shows a panel over the viewer to add `story` to one of your highlights or a new one. Resolves when it closes. */
export function addToHighlight(viewerEl, story) {
  return new Promise(resolve => {
    const me = api.user().id;
    viewerEl.querySelector('.story-panel')?.remove();
    viewerEl.insertAdjacentHTML('beforeend', `<div class="story-panel hl-panel" role="dialog" aria-label="Add to highlight">
      <div class="panel-head"><b>Add to highlight</b><button class="panel-close" aria-label="Close">×</button></div>
      <div class="panel-list"><p class="muted small">Loading…</p></div>
      <form class="story-reply in-panel hl-new-form"><input name="t" maxlength="30" placeholder="New highlight name" autocomplete="off" enterkeyhint="done"><button>Create</button></form>
      <p class="panel-err error"></p></div>`);
    const panel = viewerEl.querySelector('.hl-panel'), list = panel.querySelector('.panel-list'), err = panel.querySelector('.panel-err');
    // Closed by its ×, by Escape (the viewer removes any open panel) or when the viewer closes.
    const gone = new MutationObserver(() => { if (!panel.isConnected) { gone.disconnect(); resolve(); } });
    gone.observe(viewerEl.parentNode || document.body, { childList: true, subtree: true });
    const finish = text => {
      list.innerHTML = `<p class="hl-done">✓ ${esc(text)}</p>`;
      panel.querySelector('form').remove();
      setTimeout(() => panel.remove(), 900);
    };
    const put = async (id, name) => {
      try {
        await api.db('story_highlight_items', { method: 'POST', body: { highlight_id: id, post_id: story.id }, headers: { Prefer: 'return=minimal' } });
        finish(`Added to ${name}`);
      } catch (x) {
        if (x.status === 409) finish(`Already in ${name}`);
        else err.textContent = x.message;
      }
    };
    api.db(`story_highlights?select=id,title,cover_url&user_id=eq.${me}&order=created_at.asc&limit=50`).then(rows => {
      list.innerHTML = rows.length ? rows.map(h => `<button class="hl-choice" data-id="${h.id}" data-title="${esc(h.title)}">
        <span class="hl-ring small">${h.cover_url ? `<img src="${esc(h.cover_url)}" alt="">` : `<span class="hl-letter">${esc(h.title.charAt(0).toUpperCase())}</span>`}</span>${esc(h.title)}</button>`).join('')
        : '<p class="muted small">No highlights yet. Name one below.</p>';
    }, x => { list.innerHTML = `<p class="muted small">${/does not exist|not find|404/i.test(x.message) ? 'Highlights aren’t switched on yet.' : esc(x.message)}</p>`; });
    panel.addEventListener('click', e => {
      if (e.target.closest('.panel-close')) return panel.remove();
      const c = e.target.closest('.hl-choice');
      if (c && !c.disabled) { c.disabled = true; put(c.dataset.id, c.dataset.title); }
    });
    panel.querySelector('form').onsubmit = async e => {
      e.preventDefault();
      const name = e.target.t.value.trim().slice(0, 30);
      if (!name) return;
      e.target.querySelector('button').disabled = true;
      try {
        const [h] = await api.db('story_highlights', { method: 'POST', body: { user_id: me, title: name, cover_url: https(pic(story)) }, headers: { Prefer: 'return=representation' } });
        await put(h.id, name);
      } catch (x) { err.textContent = x.message; e.target.querySelector('button').disabled = false; }
    };
  });
}
