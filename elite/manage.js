// PrimeGram Elite: the "⋯" menu on your own posts. Edit the caption, location and settings, or delete the post.
// Deleting removes the post's reel, likes, comments and alerts in the database (PrimeGram X's own cascade),
// then the post's own photo and video files from the person's folder, so they stop using storage.
import * as api from './api.js';
import { card, seen } from './feed.js';
import { settingsFields, readSettings, watchSettings } from './settings.js';
import { tagsReady, tagsFor, tagPicker, saveTags } from './tags.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Handles clicks inside a post that belong to the menu. Returns true when it handled the click. */
export function onManageClick(e, post) {
  const t = e.target.closest('.more, .menu button, .edit-box button');
  if (!t) return false;
  if (t.classList.contains('more')) toggleMenu(post);
  else if (t.dataset.do === 'edit') openEdit(post);
  else if (t.dataset.do === 'delete') remove(post, t);
  else if (t.dataset.do === 'close') closeAll(post);
  else if (t.dataset.do === 'save') save(post, t);
  else return false;
  return true;
}

function closeAll(post) {
  post.querySelector('.menu')?.remove();
  post.querySelector('.edit-box')?.remove();
  post.querySelector('.caption')?.removeAttribute('hidden');
  post.querySelector('.more')?.setAttribute('aria-expanded', 'false');
}

function toggleMenu(post) {
  const open = post.querySelector('.menu');
  closeAll(post);
  if (open) return;
  post.querySelector('.more').setAttribute('aria-expanded', 'true');
  post.querySelector('.post-top').insertAdjacentHTML('afterend', `<div class="menu" role="menu">
    <button role="menuitem" data-do="edit">Edit post</button>
    <button role="menuitem" data-do="delete" class="danger">Delete post</button>
    <button role="menuitem" data-do="close">Cancel</button>
  </div>`);
}

function openEdit(post) {
  const { p } = seen.get(post.dataset.id) ?? {};
  if (!p) return;
  closeAll(post);
  post.querySelector('.caption')?.setAttribute('hidden', '');
  post.querySelector('.post-actions').insertAdjacentHTML('afterend', `<div class="edit-box">
    <textarea class="field area" name="cap" maxlength="2200" placeholder="Write a caption…">${esc(p.caption)}</textarea>
    <div class="edit-tags" hidden></div>
    ${settingsFields(p, true)}
    <p class="error"></p>
    <div class="edit-actions"><button class="btn line" data-do="close">Cancel</button><button class="btn" data-do="save">Save</button></div>
  </div>`);
  const box = post.querySelector('.edit-box');
  watchSettings(box);
  box.querySelector('textarea').focus();
  tagsReady().then(on => {
    const t = box.querySelector('.edit-tags');
    if (!on || !t?.isConnected) return;
    t.hidden = false;
    box._tags = { before: tagsFor(p.id), picker: tagPicker(t, tagsFor(p.id)) };
  });
}

async function save(post, btn) {
  const id = post.dataset.id, { p, u } = seen.get(id) ?? {}, box = post.querySelector('.edit-box'), err = box.querySelector('.error');
  if (!p) return;
  const caption = box.querySelector('[name=cap]').value.trim() || null;
  if (!caption && p.media_type === 'text') { err.textContent = 'A post without a photo or video needs some text.'; return; }
  const changes = { caption, ...readSettings(box) };
  btn.disabled = true; btn.textContent = 'Saving…'; err.textContent = '';
  try {
    const rows = await api.db(`posts?id=eq.${id}&user_id=eq.${api.user().id}&select=id`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: changes });
    if (!rows?.length) throw new Error('This post could not be changed. It may have been deleted.');
    // PrimeGram X does not pass edits on to the post's copy in Reels, so update that too.
    let reelNote = '';
    if (p.media_type === 'video') {
      try { await api.db(`reels?source_post_id=eq.${id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: changes }); }
      catch (x) { reelNote = `Saved, but the copy in Reels was not updated (${x.message}).`; }
    }
    if (box._tags) {
      const failed = await saveTags(id, box._tags.before, box._tags.picker.people());
      if (failed.length) reelNote = `${reelNote ? reelNote + ' ' : 'Saved, but '}${failed.map(n => '@' + n).join(', ')} could not be tagged or untagged.`.trim();
    }
    const next = { ...p, ...changes };
    const liked = post.querySelector('.like')?.dataset.on === '1';
    const tmp = document.createElement('div');
    tmp.innerHTML = card(next, { [next.user_id]: u }, liked);
    post.replaceWith(tmp.firstElementChild);
    if (reelNote) alert(reelNote);
  } catch (x) {
    err.textContent = x.message;
    btn.disabled = false; btn.textContent = 'Save';
  }
}

async function remove(post, btn) {
  const id = post.dataset.id, { p } = seen.get(id) ?? {};
  if (!p) return;
  const what = p.media_type === 'video' ? 'This also removes it from Reels, with its likes and comments.' : 'Its likes and comments go too.';
  if (!confirm(`Delete this post? ${what} This can't be undone.`)) return;
  btn.disabled = true; btn.textContent = 'Deleting…';
  try {
    const rows = await api.db(`posts?id=eq.${id}&user_id=eq.${api.user().id}&select=id`, { method: 'DELETE', headers: { Prefer: 'return=representation' } });
    if (!rows?.length) throw new Error('This post could not be deleted. It may already be gone.');
  } catch (x) {
    alert(x.message);
    btn.disabled = false; btn.textContent = 'Delete post';
    return;
  }
  seen.delete(id);
  removeFiles(p); // not awaited: the post is already gone, and leftover files only use storage
  if (location.hash.startsWith('#/p/')) { location.hash = '#/profile'; return; }
  post.remove();
}

/** The post's own files in the person's folder. Links to anyone else's files, or other sites, are never touched. */
export function ownFiles(p, me = api.user().id) {
  const prefix = `${api.SUPABASE}/storage/v1/object/public/media/`;
  const urls = [p.media_url, p.thumbnail_url, ...(Array.isArray(p.media_items) ? p.media_items.flatMap(i => [i?.url, i?.thumb]) : [])];
  return [...new Set(urls.filter(u => typeof u === 'string' && u.startsWith(`${prefix}${me}/`))
    .map(u => decodeURIComponent(u.slice(prefix.length).split('?')[0]))
    .filter(n => !n.includes('..')))];
}

export async function removeFiles(p) {
  const names = ownFiles(p);
  if (!names.length) return;
  try {
    await fetch(`${api.SUPABASE}/storage/v1/object/media`, {
      method: 'DELETE',
      headers: { apikey: api.KEY, Authorization: `Bearer ${await api.token()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefixes: names }),
    });
  } catch { /* offline: the files stay, nothing else breaks */ }
}
