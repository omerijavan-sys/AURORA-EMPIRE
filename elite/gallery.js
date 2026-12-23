// PrimeGram Elite: the phone's photos and videos, shown inside Elite (like Instagram's New post), so posting
// never opens the Files app or another gallery app.
// Only the Elite Android app (1.3 and later) can do this: it reads the phone's photos and videos after Android's
// "Allow access to photos and videos" and hands them to the page through window.EliteGallery (MainActivity.Gallery).
// In a browser there is no such bridge, and the buttons keep opening the phone's own picker.

const G = () => (typeof window.EliteGallery === 'object' && window.EliteGallery) || null;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const PAGE = 60;
const CHUNK = 1 << 20; // 1 MB of the file per call to the app

/** True inside the Elite Android app that can show the gallery. */
export const hasGallery = () => !!G() && typeof G().list === 'function';

/** Reads one photo or video from the phone into a File, in 1 MB pieces. `onProgress(0..1)` follows along. */
async function readFile(item, onProgress) {
  const g = G(), parts = [];
  let at = 0;
  try {
    for (;;) {
      const b64 = g.read(item.k, at, CHUNK);
      if (b64 == null) throw new Error('This file could not be read. Try another one.');
      if (b64 === '') break;
      const bin = atob(b64), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      parts.push(bytes);
      at += bytes.length;
      onProgress?.(item.s ? Math.min(1, at / item.s) : 0);
      await new Promise(r => setTimeout(r)); // lets the screen update between pieces
    }
  } finally {
    g.done();
  }
  const ext = (item.m.split('/')[1] || (item.t === 'video' ? 'mp4' : 'jpg')).replace('quicktime', 'mov').replace('jpeg', 'jpg');
  return new File(parts, item.n || `${item.t}-${item.k}.${ext}`, { type: item.m });
}

/**
 * Opens the gallery over the screen. Resolves { kind: 'photo' | 'video', files: File[] } with what the person chose,
 * 'browse' when they asked for the phone's own picker instead, or null when they closed it.
 *   tab:   'photos', 'videos' or 'all' to start on;  tabs: which tabs to offer.
 *   max:   how many photos one post can take (a video is always one).
 *   title: the heading.
 */
export function openGallery({ tab = 'photos', tabs = ['photos', 'videos'], max = 10, title = 'New post' } = {}) {
  const g = G();
  return new Promise(done => {
    const el = document.createElement('div');
    el.className = 'gallery';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', title);
    el.innerHTML = `<header class="g-top">
        <button class="g-x" aria-label="Close">×</button><b>${esc(title)}</b>
        <button class="g-next" disabled>Next</button></header>
      ${tabs.length > 1 ? `<div class="g-tabs" role="tablist">${tabs.map(t => `<button role="tab" data-t="${t}" aria-selected="${t === tab}">${{ photos: 'Photos', videos: 'Videos', all: 'All' }[t]}</button>`).join('')}</div>` : ''}
      <p class="g-hint muted small"></p>
      <div class="g-body"><ul class="g-grid" role="listbox" aria-multiselectable="true"></ul><p class="g-more muted small"></p></div>
      <div class="g-progress" hidden><span></span><p class="small"></p></div>
      <button class="g-browse">Browse other files</button>`;
    document.body.append(el);
    document.body.classList.add('no-scroll');
    const $ = s => el.querySelector(s);
    const grid = $('.g-grid'), more = $('.g-more'), next = $('.g-next'), hint = $('.g-hint');
    let kind = tab, offset = 0, end = false, loading = false, busy = false;
    let chosen = []; // items in the order picked
    const items = new Map(); // key -> item

    // The phone's back button closes the gallery instead of leaving the screen.
    history.pushState({ eliteGallery: true }, '');
    const onPop = () => finish(null, true);
    window.addEventListener('popstate', onPop);
    function finish(value, fromBack = false) {
      if (!el.isConnected) return;
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('elite-gallery-access', onAccess);
      thumbs.disconnect();
      el.remove();
      document.body.classList.remove('no-scroll');
      if (!fromBack && history.state?.eliteGallery) history.back();
      done(value);
    }

    const paintChoice = () => {
      grid.querySelectorAll('.g-item').forEach(li => {
        const i = chosen.findIndex(c => c.k === li.dataset.k);
        li.classList.toggle('on', i >= 0);
        li.setAttribute('aria-selected', String(i >= 0));
        li.querySelector('.g-n').textContent = i >= 0 && chosen[0].t === 'photo' ? i + 1 : i >= 0 ? '✓' : '';
      });
      next.disabled = !chosen.length;
      next.textContent = chosen.length > 1 ? `Next (${chosen.length})` : 'Next';
      hint.textContent = chosen[0]?.t === 'video' ? 'One video per post.'
        : chosen.length ? `${chosen.length} of ${max} photos` : kind === 'videos' ? 'Choose a video.' : max > 1 ? `Choose up to ${max} photos.` : 'Choose a photo or video.';
    };

    // Thumbnails are made one at a time as they scroll into view, so a long gallery never freezes the screen.
    const queue = [];
    let drawing = false;
    const draw = async () => {
      if (drawing) return;
      drawing = true;
      while (queue.length && el.isConnected) {
        const li = queue.shift();
        if (!li.isConnected || li.dataset.drawn) continue;
        li.dataset.drawn = '1';
        const src = g.thumb(li.dataset.k);
        if (src) li.querySelector('img').src = src; else li.classList.add('g-noimg');
        await new Promise(r => setTimeout(r));
      }
      drawing = false;
    };
    const thumbs = new IntersectionObserver(es => {
      for (const e of es) if (e.isIntersecting) { queue.push(e.target); thumbs.unobserve(e.target); }
      draw();
    }, { root: $('.g-body'), rootMargin: '300px' });

    async function load() {
      if (loading || end) return;
      loading = true;
      more.textContent = 'Loading…';
      let list = [];
      try { list = JSON.parse(g.list(kind, offset, PAGE) || '[]'); } catch { list = []; }
      offset += list.length;
      if (list.length < PAGE) end = true;
      grid.insertAdjacentHTML('beforeend', list.map(it => {
        items.set(it.k, it);
        return `<li class="g-item" role="option" data-k="${esc(it.k)}" aria-selected="false" aria-label="${it.t === 'video' ? `Video${it.d ? `, ${clock(it.d)}` : ''}` : 'Photo'}">
          <img alt="" decoding="async">${it.t === 'video' ? `<span class="g-dur">${it.d ? clock(it.d) : '▶'}</span>` : ''}<span class="g-n"></span></li>`;
      }).join(''));
      grid.querySelectorAll('.g-item:not([data-seen])').forEach(li => { li.dataset.seen = '1'; thumbs.observe(li); });
      more.textContent = !offset ? (kind === 'videos' ? 'No videos on this phone yet.' : kind === 'photos' ? 'No photos on this phone yet.' : 'No photos or videos on this phone yet.') : '';
      paintChoice();
      loading = false;
    }

    function show() {
      grid.innerHTML = ''; offset = 0; end = false;
      el.querySelectorAll('.g-tabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.t === kind)));
      if (!g.allowed()) {
        more.innerHTML = `<span class="g-ask"><b>Show your photos and videos here</b><br>
          Allow PrimeGram Elite to see your photos and videos, so you can choose them without leaving the app.<br>
          <button class="btn g-allow">Allow access</button></span>`;
        hint.textContent = '';
        return;
      }
      load();
    }
    function onAccess() {
      if (g.allowed()) return show();
      more.innerHTML = `<span class="g-ask">PrimeGram Elite can't see your photos and videos.<br>
        You can allow it in your phone's Settings › Apps › PrimeGram Elite › Permissions, or browse your files instead.</span>`;
    }
    window.addEventListener('elite-gallery-access', onAccess);
    $('.g-body').addEventListener('scroll', e => { const b = e.target; if (b.scrollTop + b.clientHeight > b.scrollHeight - 400) load(); }, { passive: true });

    el.addEventListener('click', async e => {
      if (busy) return;
      const t = e.target;
      if (t.closest('.g-x')) return finish(null);
      if (t.closest('.g-browse')) return finish('browse');
      if (t.closest('.g-allow')) { g.ask(); return; }
      const tabBtn = t.closest('.g-tabs button');
      if (tabBtn && tabBtn.dataset.t !== kind) { kind = tabBtn.dataset.t; return show(); }
      const li = t.closest('.g-item');
      if (li) {
        const it = items.get(li.dataset.k), at = chosen.findIndex(c => c.k === it.k);
        if (at >= 0) chosen.splice(at, 1);
        else if (it.t === 'video' || max === 1 || chosen[0]?.t === 'video') chosen = [it]; // a video, or one item, replaces the choice
        else if (chosen.length < max) chosen.push(it);
        else { hint.textContent = `Up to ${max} photos in one post.`; return; }
        return paintChoice();
      }
      if (t.closest('.g-next') && chosen.length) {
        busy = true; next.disabled = true;
        const bar = $('.g-progress'), fill = bar.querySelector('span'), note = bar.querySelector('p');
        bar.hidden = false;
        try {
          const files = [];
          for (let i = 0; i < chosen.length; i++) {
            note.textContent = chosen.length > 1 ? `Getting ${i + 1} of ${chosen.length}…` : chosen[i].t === 'video' ? 'Getting your video…' : 'Getting your photo…';
            files.push(await readFile(chosen[i], p => { fill.style.width = `${Math.round(((i + p) / chosen.length) * 100)}%`; }));
          }
          finish({ kind: chosen[0].t, files });
        } catch (x) {
          bar.hidden = true; busy = false; next.disabled = false;
          hint.textContent = x.message;
        }
      }
    });

    show();
    $('.g-x').focus();
  });
}
