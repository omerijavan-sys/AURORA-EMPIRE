// PrimeGram Elite: posting a story. One photo (shrunk on the phone) or one video up to 30 MB,
// an optional caption and who can see it. Saved exactly as PrimeGram X saves stories:
// a post with media_type 'story', caption 'Story' when none is given, gone from the row after 24 hours.
import { BLANK } from './video.js';
import * as api from './api.js';
import { shrinkPhoto, uploadPhoto, uploadFile } from './feed.js';
import { readVideo, VIDEO_TYPES, MAX_VIDEO_MB } from './create.js';
import { closeFriendsCount, STAR } from './closefriends.js';
import { hasGallery, openGallery } from './gallery.js';

const mb = n => `${(n / 1048576).toFixed(1)} MB`;

export function storyComposer(main) {
  main.innerHTML = `<div class="view create story-new">
    <h2>New story</h2>
    <div class="story-preview" id="sPrev" hidden></div>
    <label class="btn line pick" id="sPick">Choose photo or video<input type="file" id="sFile" accept="image/*,video/*" hidden></label>
    <p class="muted small" id="sInfo">A photo, or a video up to ${MAX_VIDEO_MB} MB. Stories disappear after 24 hours.</p>
    <input class="field" id="sCap" placeholder="Add a caption (optional)" maxlength="500" autocomplete="off">
    <fieldset class="who plain">
      <legend>Who can see it</legend>
      <label><input type="radio" name="svis" value="public" checked> Everyone</label>
      <label><input type="radio" name="svis" value="followers"> Only my followers</label>
      <label class="cf-pick" id="cfPick" hidden><input type="radio" name="svis" value="close_friends"> ${STAR}Close friends <span class="muted small" id="cfInfo"></span></label>
      <a class="small" id="cfEdit" href="#/friends" hidden>Edit close friends</a>
    </fieldset>
    <div class="progress" id="sBar" hidden><span></span></div>
    <p class="error" id="sErr"></p>
    <button class="btn" id="sShare" disabled>Share to your story</button>
  </div>`;
  const $ = id => document.getElementById(id);
  closeFriendsCount().then(n => {
    if (n == null || !document.body.contains($('cfPick'))) return;
    $('cfPick').hidden = false; $('cfEdit').hidden = false;
    $('cfInfo').textContent = n ? `· ${n === 1 ? '1 person' : `${n} people`}` : '· no one yet';
    if (!n) $('cfPick').querySelector('input').disabled = true;
    $('cfEdit').textContent = n ? 'Edit close friends' : 'Choose your close friends';
  });
  const prev = $('sPrev'), info = $('sInfo'), err = $('sErr'), share = $('sShare'), bar = $('sBar');
  let pick = null; // { kind: 'photo', blob } or { kind: 'video', file, type, cover }
  let url = '', coverUrl = '';
  const free = () => { if (url) URL.revokeObjectURL(url); if (coverUrl) URL.revokeObjectURL(coverUrl); url = coverUrl = ''; };
  window.addEventListener('hashchange', free, { once: true });
  const progress = v => { bar.hidden = v == null; bar.firstElementChild.style.width = `${Math.round((v ?? 0) * 100)}%`; };

  $('sFile').onchange = () => {
    const f = $('sFile').files[0];
    $('sFile').value = '';
    useFile(f);
  };
  // In the Elite Android app the phone's photos and videos open inside Elite; browsers use the phone's picker.
  $('sPick').addEventListener('click', async e => {
    if (!hasGallery() || e.target.tagName === 'INPUT') return;
    e.preventDefault();
    const got = await openGallery({ tab: 'all', tabs: ['all', 'photos', 'videos'], max: 1, title: 'New story' });
    if (!document.body.contains(prev)) return;
    if (got === 'browse') return $('sFile').click();
    if (got) useFile(got.files[0]);
  });
  async function useFile(f) {
    if (!f) return;
    err.textContent = ''; share.disabled = true;
    free(); pick = null; prev.hidden = true;
    const type = VIDEO_TYPES[f.type] ? f.type : /\.(mov)$/i.test(f.name) ? 'video/quicktime' : '';
    try {
      if (type || f.type.startsWith('video/')) {
        if (!VIDEO_TYPES[type || f.type]) throw new Error('Choose an MP4, WebM or MOV video.');
        if (f.size > MAX_VIDEO_MB * 1048576) throw new Error(`This video is ${mb(f.size)}. Choose one up to ${MAX_VIDEO_MB} MB.`);
        info.textContent = 'Reading video…';
        const { duration, cover } = await readVideo(f);
        pick = { kind: 'video', file: f, type: type || f.type, cover };
        url = URL.createObjectURL(f); coverUrl = cover ? URL.createObjectURL(cover) : '';
        prev.innerHTML = `<video src="${url}" poster="${coverUrl || BLANK}" controls playsinline preload="none"></video>`;
        info.textContent = `Video · ${Math.round(duration)} s · ${mb(f.size)} to upload`;
      } else {
        info.textContent = 'Preparing photo…';
        const blob = await shrinkPhoto(f);
        pick = { kind: 'photo', blob };
        url = URL.createObjectURL(blob);
        prev.innerHTML = `<img src="${url}" alt="Your story">`;
        info.textContent = `Photo · ${Math.max(1, Math.round(blob.size / 1024))} KB to upload`;
      }
      if (!document.body.contains(prev)) return;
      prev.hidden = false; share.disabled = false;
      $('sPick').firstChild.textContent = 'Choose another';
    } catch (x) {
      err.textContent = x.message;
      info.textContent = `A photo, or a video up to ${MAX_VIDEO_MB} MB. Stories disappear after 24 hours.`;
    }
  }

  share.onclick = async () => {
    if (!pick) return;
    share.disabled = true; err.textContent = '';
    try {
      let media_url, thumbnail_url = null;
      if (pick.kind === 'photo') {
        share.textContent = 'Uploading…';
        media_url = await uploadPhoto(pick.blob, done => progress(done / pick.blob.size));
      } else {
        const coverSize = pick.cover?.size ?? 0, total = pick.file.size + coverSize;
        if (pick.cover) thumbnail_url = await uploadPhoto(pick.cover, done => progress(done / total));
        media_url = await uploadFile(pick.file, { type: pick.type, ext: VIDEO_TYPES[pick.type] }, done => {
          progress((coverSize + done) / total);
          share.textContent = `Uploading… ${Math.floor(((coverSize + done) / total) * 100)}%`;
        });
      }
      share.textContent = 'Sharing…';
      await api.db('posts', {
        method: 'POST', headers: { Prefer: 'return=minimal' },
        body: {
          user_id: api.user().id, media_type: 'story', media_url, thumbnail_url,
          caption: $('sCap').value.trim() || 'Story',
          visibility: main.querySelector('input[name=svis]:checked').value,
        },
      });
      free();
      location.hash = '#/feed';
    } catch (x) {
      err.textContent = x.message;
      progress(null);
      share.textContent = 'Try again';
      share.disabled = false;
    }
  };
}
