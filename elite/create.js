// PrimeGram Elite: Create screen. Up to 10 photos (shrunk on the phone one at a time) and a caption.
// Same rows as PrimeGram X: the first photo is media_url, and posts with 2+ photos list every photo in media_items.
import * as api from './api.js';
import { shrinkPhoto, uploadPhoto } from './feed.js';

export const MAX_PHOTOS = 10;
const kb = n => `${Math.max(1, Math.round(n / 1024))} KB`;

export function createView(main) {
  main.innerHTML = `<div class="view create">
    <h2>New post</h2>
    <div class="picks" id="picks"></div>
    <label class="btn line pick" id="pickBtn">+ Add photos<input type="file" id="files" accept="image/*" multiple hidden></label>
    <p class="muted small" id="size">Up to ${MAX_PHOTOS} photos. Each is made smaller on your phone to save data.</p>
    <textarea class="field area" id="caption" placeholder="Write a caption… (@name to mention)" maxlength="2200"></textarea>
    <p class="muted small count-chars" id="chars">0 / 2200</p>
    <div class="progress" id="progress" hidden><span></span></div>
    <p class="error" id="postErr"></p>
    <button class="btn" id="share">Share</button>
  </div>`;
  const $ = id => document.getElementById(id);
  const picks = $('picks'), files = $('files'), size = $('size'), err = $('postErr'), share = $('share'), caption = $('caption');
  const bar = $('progress'), fill = bar.firstElementChild;
  /** @type {{ blob: Blob, url: string }[]} */
  let photos = [];
  let busy = false;

  const paint = () => {
    picks.innerHTML = photos.map((p, i) => `<div class="pick-item"><img src="${p.url}" alt="Photo ${i + 1}">
      ${i === 0 ? '<span class="first">Cover</span>' : ''}
      <button class="remove" data-i="${i}" aria-label="Remove photo ${i + 1}">×</button></div>`).join('');
    const total = photos.reduce((n, p) => n + p.blob.size, 0);
    size.textContent = photos.length
      ? `${photos.length} of ${MAX_PHOTOS} photos · ${kb(total)} to upload`
      : `Up to ${MAX_PHOTOS} photos. Each is made smaller on your phone to save data.`;
    $('pickBtn').hidden = photos.length >= MAX_PHOTOS;
  };
  const progress = v => { bar.hidden = v == null; fill.style.width = `${Math.round((v ?? 0) * 100)}%`; };
  const leaving = () => photos.forEach(p => URL.revokeObjectURL(p.url));

  caption.oninput = () => { $('chars').textContent = `${caption.value.length} / 2200`; };

  picks.onclick = e => {
    const b = e.target.closest('.remove');
    if (!b || busy) return;
    const [gone] = photos.splice(Number(b.dataset.i), 1);
    URL.revokeObjectURL(gone.url);
    paint();
  };

  files.onchange = async () => {
    const chosen = [...files.files];
    files.value = ''; // lets the same photo be chosen again after removing it
    if (!chosen.length || busy) return;
    const room = MAX_PHOTOS - photos.length;
    const take = chosen.slice(0, room);
    busy = true; share.disabled = true; err.textContent = '';
    for (let i = 0; i < take.length; i++) {
      size.textContent = `Preparing photo ${i + 1} of ${take.length}…`;
      try {
        const blob = await shrinkPhoto(take[i]); // one at a time: keeps memory low on 1–2 GB phones
        if (!document.body.contains(picks)) return; // left the screen
        photos.push({ blob, url: URL.createObjectURL(blob) });
        paint();
      } catch (x) {
        err.textContent = `${take[i].name || 'A photo'}: ${x.message}`;
      }
    }
    if (chosen.length > room) err.textContent = `Only ${MAX_PHOTOS} photos fit in one post. ${chosen.length - room === 1 ? '1 was' : `${chosen.length - room} were`} left out.`;
    busy = false; share.disabled = false;
    paint();
  };

  share.onclick = async () => {
    const text = caption.value.trim();
    if (!photos.length && !text) { err.textContent = 'Add a photo or write something.'; return; }
    busy = true; share.disabled = true; err.textContent = '';
    const total = photos.reduce((n, p) => n + p.blob.size, 0) || 1;
    try {
      const urls = [];
      let sent = 0;
      for (let i = 0; i < photos.length; i++) {
        share.textContent = `Uploading ${i + 1} of ${photos.length}…`;
        urls.push(await uploadPhoto(photos[i].blob, done => progress((sent + done) / total)));
        sent += photos[i].blob.size;
      }
      progress(photos.length ? 1 : null);
      share.textContent = 'Sharing…';
      await api.db('posts', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: {
          user_id: api.user().id,
          caption: text || null,
          media_url: urls[0] ?? null,
          media_type: urls.length ? 'image' : 'text',
          media_items: urls.length > 1 ? urls.map(url => ({ url, type: 'image', thumb: null })) : null,
        },
      });
      leaving();
      photos = [];
      location.hash = '#/feed';
    } catch (x) {
      // Photos already uploaded stay in the person's folder; sharing again uploads fresh copies.
      err.textContent = x.message;
      progress(null);
      share.textContent = 'Try again';
      share.disabled = false;
      busy = false;
    }
  };

  window.addEventListener('hashchange', leaving, { once: true });
  paint();
}
