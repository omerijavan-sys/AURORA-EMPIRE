// PrimeGram Elite: Create screen. Up to 10 photos (shrunk on the phone one at a time) or one video,
// a caption, a location and post settings.
// Same rows as PrimeGram X: the first photo is media_url, and posts with 2+ photos list every photo in media_items.
// A video post is media_type 'video' with a cover in thumbnail_url; the database copies it into Reels by itself.
import { BLANK } from './video.js';
import * as api from './api.js';
import { shrinkPhoto, uploadPhoto, uploadFile } from './feed.js';
import { settingsFields, readSettings, watchSettings } from './settings.js';
import { tagsReady, tagPicker, saveTags } from './tags.js';
import { musicPicker, musicColumns } from './music.js';
import { hasGallery, openGallery } from './gallery.js';

export const MAX_PHOTOS = 10;
export const MAX_VIDEO_MB = 30;
export const VIDEO_TYPES = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };
const kb = n => `${Math.max(1, Math.round(n / 1024))} KB`;
const mb = n => `${(n / 1048576).toFixed(1)} MB`;
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Reads a video's length and takes a small JPEG cover from about the first second, all on the phone.
 *  Resolves { duration, cover } (cover may be null), or rejects when the phone cannot play the file at all. */
export function readVideo(file) {
  return new Promise((ok, bad) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    let done = false;
    const finish = (fn, value) => {
      if (done) return;
      done = true; clearTimeout(timer);
      v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url);
      fn(value);
    };
    const timer = setTimeout(() => (Number.isFinite(v.duration) ? finish(ok, { duration: v.duration, cover: null })
      : finish(bad, new Error('This video could not be read. Try an MP4 video.'))), 15000);
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    v.onerror = () => finish(bad, new Error('This video format can\'t be played here. Try an MP4 video.'));
    v.onloadedmetadata = () => { v.currentTime = Math.min(1, (v.duration || 0) / 4); };
    // Some phones report 'seeked' before the frame is ready; drawing then gives a blank cover, so wait for it.
    v.onseeked = () => (v.readyState >= 2 ? draw() : v.addEventListener('loadeddata', draw, { once: true }));
    const draw = () => {
      const k = Math.min(1, 720 / Math.max(v.videoWidth || 1, v.videoHeight || 1));
      const c = document.createElement('canvas');
      c.width = Math.round(v.videoWidth * k) || 0; c.height = Math.round(v.videoHeight * k) || 0;
      if (!c.width || !c.height) return finish(ok, { duration: v.duration, cover: null }); // audio only or unknown size
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      c.toBlob(blob => { c.width = c.height = 0; finish(ok, { duration: v.duration, cover: blob }); }, 'image/jpeg', 0.7);
    };
    v.src = url;
  });
}

export function createView(main) {
  main.innerHTML = `<div class="view create">
    <h2>New post</h2>
    <div class="picks" id="picks"></div>
    <div class="video-pick" id="videoBox" hidden></div>
    <div class="pick-row">
      <label class="btn line pick" id="pickBtn">+ Photos<input type="file" id="files" accept="image/*" multiple hidden></label>
      <label class="btn line pick" id="videoBtn">+ Video<input type="file" id="videoFile" accept="video/*" hidden></label>
    </div>
    <p class="muted small" id="size"></p>
    <div class="music-box" id="musicBox"></div>
    <textarea class="field area" id="caption" placeholder="Write a caption… (@name to mention)" maxlength="2200"></textarea>
    <p class="muted small count-chars" id="chars">0 / 2200</p>
    <div id="tagBox" hidden></div>
    ${settingsFields()}
    <div class="progress" id="progress" hidden><span></span></div>
    <p class="error" id="postErr"></p>
    <button class="btn" id="share">Share</button>
  </div>`;
  const $ = id => document.getElementById(id);
  const picks = $('picks'), files = $('files'), size = $('size'), err = $('postErr'), share = $('share'), caption = $('caption');
  const videoBox = $('videoBox'), bar = $('progress'), fill = bar.firstElementChild;
  /** @type {{ blob: Blob, url: string }[]} */
  let photos = [];
  /** @type {{ file: File, ext: string, type: string, duration: number, cover: Blob | null, coverUrl: string, url: string } | null} */
  let video = null;
  let busy = false;
  const music = musicPicker($('musicBox')); // a song plays with photo and text posts; a video keeps its own sound

  const paint = () => {
    picks.innerHTML = photos.map((p, i) => `<div class="pick-item"><img src="${p.url}" alt="Photo ${i + 1}">
      ${i === 0 ? '<span class="first">Cover</span>' : ''}
      <button class="remove" data-i="${i}" aria-label="Remove photo ${i + 1}">×</button></div>`).join('');
    videoBox.hidden = !video;
    videoBox.innerHTML = video ? `<video src="${video.url}" poster="${video.coverUrl || BLANK}" controls playsinline preload="none"></video>
      <button class="remove" id="removeVideo" aria-label="Remove video">×</button>` : '';
    const total = photos.reduce((n, p) => n + p.blob.size, 0);
    size.textContent = video
      ? `Video · ${clock(video.duration)} · ${mb(video.file.size)} to upload. It will also show in Reels.`
      : photos.length
        ? `${photos.length} of ${MAX_PHOTOS} photos · ${kb(total)} to upload`
        : `Up to ${MAX_PHOTOS} photos, or one video up to ${MAX_VIDEO_MB} MB. Photos are made smaller on your phone to save data.`;
    $('pickBtn').hidden = photos.length >= MAX_PHOTOS || !!video;
    $('videoBtn').hidden = photos.length > 0 || !!video;
    if ($('musicBox').hidden !== !!video) music.show(!video);
  };
  const progress = v => { bar.hidden = v == null; fill.style.width = `${Math.round((v ?? 0) * 100)}%`; };
  const dropVideo = () => { if (video) { URL.revokeObjectURL(video.url); if (video.coverUrl) URL.revokeObjectURL(video.coverUrl); } video = null; };
  const leaving = () => { photos.forEach(p => URL.revokeObjectURL(p.url)); dropVideo(); };

  let picker = null;
  tagsReady().then(on => { if (on && document.body.contains($('tagBox'))) { $('tagBox').hidden = false; picker = tagPicker($('tagBox')); } });

  caption.oninput = () => { $('chars').textContent = `${caption.value.length} / 2200`; };

  const settings = () => readSettings(main);
  watchSettings(main);

  picks.onclick = e => {
    const b = e.target.closest('.remove');
    if (!b || busy) return;
    const [gone] = photos.splice(Number(b.dataset.i), 1);
    URL.revokeObjectURL(gone.url);
    paint();
  };
  videoBox.onclick = e => { if (e.target.id === 'removeVideo' && !busy) { dropVideo(); paint(); } };

  files.onchange = () => {
    const chosen = [...files.files];
    files.value = ''; // lets the same photo be chosen again after removing it
    addPhotos(chosen);
  };
  async function addPhotos(chosen) {
    if (!chosen.length || busy || video) return;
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
  }

  $('videoFile').onchange = () => {
    const file = $('videoFile').files[0];
    $('videoFile').value = '';
    useVideo(file);
  };
  async function useVideo(file) {
    if (!file || busy || photos.length) return;
    err.textContent = '';
    const type = VIDEO_TYPES[file.type] ? file.type : /\.mov$/i.test(file.name) ? 'video/quicktime' : /\.webm$/i.test(file.name) ? 'video/webm' : /\.mp4$/i.test(file.name) ? 'video/mp4' : '';
    if (!type) { err.textContent = 'Choose an MP4, WebM or MOV video.'; return; }
    if (file.size > MAX_VIDEO_MB * 1048576) { err.textContent = `This video is ${mb(file.size)}. Choose one up to ${MAX_VIDEO_MB} MB, or trim it first.`; return; }
    busy = true; share.disabled = true;
    size.textContent = 'Reading video…';
    try {
      const { duration, cover } = await readVideo(file);
      if (!document.body.contains(videoBox)) return;
      video = { file, type, ext: VIDEO_TYPES[type], duration, cover, coverUrl: cover ? URL.createObjectURL(cover) : '', url: URL.createObjectURL(file) };
    } catch (x) {
      err.textContent = x.message;
    }
    busy = false; share.disabled = false;
    paint();
  }

  // In the Elite Android app, + Photos and + Video open the phone's photos and videos inside Elite;
  // "Browse other files" there (and every browser) uses the phone's own picker.
  const fromGallery = async (e, tab) => {
    if (!hasGallery() || busy || e.target.tagName === 'INPUT') return; // the input's own click is the picker
    e.preventDefault();
    const got = await openGallery({ tab, max: video ? 1 : MAX_PHOTOS - photos.length, tabs: photos.length ? ['photos'] : ['photos', 'videos'] });
    if (!document.body.contains(picks)) return;
    if (got === 'browse') return (tab === 'videos' ? $('videoFile') : files).click();
    if (!got) return;
    if (got.kind === 'video') await useVideo(got.files[0]); else await addPhotos(got.files);
  };
  $('pickBtn').addEventListener('click', e => fromGallery(e, 'photos'));
  $('videoBtn').addEventListener('click', e => fromGallery(e, 'videos'));

  share.onclick = async () => {
    const text = caption.value.trim();
    if (!photos.length && !video && !text) { err.textContent = 'Add a photo or video, or write something.'; return; }
    busy = true; share.disabled = true; err.textContent = '';
    music.stop();
    const opts = settings();
    try {
      let body;
      if (video) {
        const coverSize = video.cover?.size ?? 0, total = video.file.size + coverSize;
        let thumbnail_url = null;
        if (video.cover) { share.textContent = 'Uploading cover…'; thumbnail_url = await uploadPhoto(video.cover, done => progress(done / total)); }
        share.textContent = 'Uploading video…';
        const url = await uploadFile(video.file, { type: video.type, ext: video.ext }, done => {
          progress((coverSize + done) / total);
          share.textContent = `Uploading video… ${Math.floor(((coverSize + done) / total) * 100)}%`;
        });
        body = { media_url: url, media_type: 'video', thumbnail_url, media_items: null };
      } else {
        const total = photos.reduce((n, p) => n + p.blob.size, 0) || 1;
        const urls = [];
        let sent = 0;
        for (let i = 0; i < photos.length; i++) {
          share.textContent = `Uploading ${i + 1} of ${photos.length}…`;
          urls.push(await uploadPhoto(photos[i].blob, done => progress((sent + done) / total)));
          sent += photos[i].blob.size;
        }
        body = {
          media_url: urls[0] ?? null,
          media_type: urls.length ? 'image' : 'text',
          media_items: urls.length > 1 ? urls.map(url => ({ url, type: 'image', thumb: null })) : null,
        };
      }
      progress(photos.length || video ? 1 : null);
      share.textContent = 'Sharing…';
      const rows = await api.db('posts?select=id', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: { user_id: api.user().id, caption: text || null, ...body, ...(video ? {} : musicColumns(music.get())), ...opts },
      });
      if (video && rows?.[0]?.id) await matchReel(rows[0].id, opts);
      const tagged = picker?.people() ?? [];
      if (tagged.length && rows?.[0]?.id) {
        share.textContent = 'Tagging…';
        const failed = await saveTags(rows[0].id, [], tagged);
        // The post is shared either way; say who could not be tagged instead of hiding it.
        if (failed.length) alert(`Your post was shared, but ${failed.map(n => '@' + n).join(', ')} could not be tagged. You can try again from Edit post.`);
      }
      leaving();
      photos = []; video = null;
      location.hash = '#/feed';
    } catch (x) {
      // Files already uploaded stay in the person's folder; sharing again uploads fresh copies.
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

/** The database copies a video post into Reels but leaves the reel public with default settings.
 *  Copy the post's settings onto that reel, so a followers-only video stays followers-only in Reels too. */
async function matchReel(postId, opts) {
  const defaults = opts.visibility === 'public' && !opts.hide_likes && opts.allow_comments && opts.allow_download && !opts.location;
  if (defaults) return;
  for (let tries = 0; tries < 3; tries++) {
    try {
      await api.db(`reels?source_post_id=eq.${postId}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: opts });
      return;
    } catch (x) {
      if (tries === 2) {
        // The post is shared; only its copy in Reels kept the default settings. Say so instead of hiding it.
        alert(`Your video was shared, but its settings could not be copied to Reels (${x.message}). In Reels it shows to everyone. You can delete it there.`);
        return;
      }
      await new Promise(r => setTimeout(r, 1000 * (tries + 1)));
    }
  }
}
