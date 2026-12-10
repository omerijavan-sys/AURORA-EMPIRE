// PrimeGram Elite: what every video in the app does when it can't play properly.
// - Android draws a grey box with a play icon on any video without a poster. Every video gets one: its cover,
//   or an invisible picture, so the grey icon never shows.
// - Some videos (often iPhone videos in HEVC) play their sound on a phone that can't draw their picture:
//   the person hears it over a grey screen. Those, and videos that fail to download, are swapped for their cover
//   with "This video can't play here" and a link that opens it in the phone's own video player.

/** A 1×1 invisible GIF. */
export const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const bad = new Set(); // videos that already failed on this phone: don't download them again

export const failedBefore = url => bad.has(url);

/** The cover shown in place of a video that can't play. `kind` keeps the same size: 'media', 'video-in' or 'reel-cover'. */
export function cantPlay(url, thumb, kind = 'media', why = 'picture') {
  const box = document.createElement('div');
  box.className = `${kind} cant`;
  const text = why === 'load' ? 'This video didn’t load.' : 'This video can’t play here.';
  box.innerHTML = `${thumb && thumb !== BLANK ? `<img src="${esc(thumb)}" alt="" decoding="async">` : ''}
    <span class="cant-msg"><span>${text}</span><a href="${esc(url)}" target="_blank" rel="noopener">Open in video player ↗</a></span>`;
  return box;
}

/** Gives the video a poster and calls fail('picture' | 'load') once if it can't show. */
export function guard(v, fail) {
  if (!v.getAttribute('poster')) v.poster = BLANK;
  let done = false;
  const give = why => {
    if (done || !v.isConnected) return;
    done = true;
    bad.add(v.getAttribute('src') || v.currentSrc);
    fail(why);
  };
  v.addEventListener('error', () => { if (v.getAttribute('src')) give('load'); });
  // A video whose picture can't be decoded reports no size, but still plays its sound.
  v.addEventListener('loadedmetadata', () => { if (!v.videoWidth) give('picture'); });
  v.addEventListener('playing', () => {
    if (!v.videoWidth) return give('picture');
    // Some phones know the size but still draw nothing: check that pictures actually arrive.
    if (!('requestVideoFrameCallback' in v)) return;
    let frames = false;
    v.requestVideoFrameCallback(() => { frames = true; });
    const from = v.currentTime;
    setTimeout(() => { if (!frames && !v.paused && v.currentTime - from > 1) give('picture'); }, 2500);
  });
}

/** Swaps a video, or its tap-to-play cover, for the "can't play" cover of the same size. */
export function swap(el, url, thumb, why) {
  const kind = el.matches('.reel-cover, .reel-video') ? 'reel-cover' : el.matches('.video-in') ? 'video-in' : 'media';
  const box = cantPlay(url, thumb, kind, why);
  el.replaceWith(box);
  return box;
}

/** The cover picture of a tap-to-play cover, loaded or not yet. */
export const coverOf = el => { const img = el.querySelector?.('img'); return img ? img.getAttribute('src') || img.dataset.src : ''; };
