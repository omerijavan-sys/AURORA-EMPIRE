// PrimeGram Elite: what every video in the app does when it can't play properly.
// - Android draws a grey box with a play icon on any video without a poster. Every video gets one: its cover,
//   or an invisible picture, so the grey icon never shows.
// - Some videos (often iPhone videos in HEVC) play their sound on a phone that can't draw their picture:
//   the person hears it over a grey screen. Those, and videos that fail to download, are swapped for their cover
//   with "This video can't play here" and a link that opens it in the phone's own video player.

/** A 1×1 invisible GIF. */
export const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const bad = new Map(); // videos that already failed on this phone, and why: don't download them again

/** Why this video failed before on this phone ('picture' or 'load'), or undefined. */
export const failedBefore = url => bad.get(url);

/** The cover shown in place of a video that can't play. `kind` keeps the same size: 'media', 'video-in' or 'reel-cover'. */
export function cantPlay(url, thumb, kind = 'media', why = 'picture') {
  const box = document.createElement('div');
  box.className = `${kind} cant`;
  const text = why === 'load' ? 'This video didn’t load.' : 'This video can’t play here.';
  box.innerHTML = `${thumb && thumb !== BLANK ? `<img src="${esc(thumb)}" alt="" decoding="async">` : ''}
    <span class="cant-msg"><span>${text}</span><a href="${esc(url)}" target="_blank" rel="noopener">Open in video player ↗</a></span>`;
  return box;
}

/** Pictures the phone has decoded so far, or null where it can't tell. */
function framesDecoded(v) {
  const q = v.getVideoPlaybackQuality?.();
  if (q && typeof q.totalVideoFrames === 'number') return q.totalVideoFrames;
  return typeof v.webkitDecodedFrameCount === 'number' ? v.webkitDecodedFrameCount : null;
}

/** Gives the video a poster and calls fail('picture' | 'load') once if it can't show.
    Only clear signs count: many Android phones report a video's size only once it plays, and a slow
    connection is not a broken video, so neither of those is ever called "can't play". */
export function guard(v, fail) {
  if (!v.getAttribute('poster')) v.poster = BLANK;
  let done = false, checking = false, shows = false;
  const give = (why, remember) => {
    if (done || !v.isConnected) return;
    done = true;
    if (remember) bad.set(v.getAttribute('src') || v.currentSrc, why);
    fail(why);
  };
  v.addEventListener('error', () => {
    if (!v.getAttribute('src')) return; // the app took the video out on purpose
    const code = v.error?.code;
    if (code === 1) return; // download stopped on purpose (scrolled away)
    // 4: the file is missing or of a kind the phone can't read: don't download it again this visit.
    // 2 or 3: the download broke, perhaps only this time on slow data: it is tried again next time it shows.
    give('load', code === 4);
  });
  // A video whose picture can't be drawn still plays its sound: after a few seconds of playing, check that
  // pictures really arrive. Checked once, while the app is on screen, so a slow start is never a false alarm.
  v.addEventListener('playing', () => {
    if (checking || done || shows) return;
    checking = true;
    const from = v.currentTime, rvfc = 'requestVideoFrameCallback' in v;
    let drawn = false;
    if (rvfc) v.requestVideoFrameCallback(() => { drawn = true; });
    setTimeout(() => {
      checking = false;
      if (done || !v.isConnected || v.paused || document.hidden) return;
      if (v.currentTime - from < 1.5) return; // still buffering: no verdict yet
      const decoded = framesDecoded(v);
      const noPicture = decoded !== null ? decoded === 0 && !drawn : !v.videoWidth && !(rvfc && drawn);
      if (noPicture) give('picture', true); else shows = true; // it shows: no more checks
    }, 3000);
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
