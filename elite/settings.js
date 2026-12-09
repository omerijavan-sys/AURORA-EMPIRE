// PrimeGram Elite: the location field and "Post settings" panel, shared by the Create screen and Edit post.
// Values use PrimeGram X's column names and defaults.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const DEFAULTS = { visibility: 'public', hide_likes: false, allow_comments: true, allow_download: true, location: null };

/** The fields as HTML, filled with a post's current values. open: show the panel unfolded. */
export function settingsFields(v = DEFAULTS, open = false) {
  const o = { ...DEFAULTS, ...v };
  const tick = on => (on ? ' checked' : '');
  return `<input class="field loc" name="loc" placeholder="Add location (optional)" maxlength="100" autocomplete="off" value="${esc(o.location)}">
    <details class="settings"${open ? ' open' : ''}>
      <summary><span>Post settings</span><span class="muted small set-sum">${esc(summary(o))}</span></summary>
      <fieldset class="who">
        <legend>Who can see this post</legend>
        <label><input type="radio" name="vis" value="public"${tick(o.visibility !== 'followers')}> Everyone</label>
        <label><input type="radio" name="vis" value="followers"${tick(o.visibility === 'followers')}> Only my followers</label>
      </fieldset>
      <label class="switch"><span>Hide like count<small>Only you will see how many people liked it.</small></span><input type="checkbox" name="hide"${tick(o.hide_likes)}></label>
      <label class="switch"><span>Turn off comments</span><input type="checkbox" name="nocom"${tick(!o.allow_comments)}></label>
      <label class="switch"><span>Allow downloads<small>People can save your photos and videos in PrimeGram X.</small></span><input type="checkbox" name="dl"${tick(o.allow_download)}></label>
    </details>`;
}

/** Reads the fields inside root. */
export function readSettings(root) {
  const q = n => root.querySelector(`[name=${n}]`);
  return {
    visibility: root.querySelector('input[name=vis]:checked')?.value === 'followers' ? 'followers' : 'public',
    hide_likes: q('hide').checked,
    allow_comments: !q('nocom').checked,
    allow_download: q('dl').checked,
    location: q('loc').value.trim().replace(/\s+/g, ' ') || null,
  };
}

/** Keeps the one-line summary ("Followers only · no comments") up to date while the person changes things. */
export function watchSettings(root) {
  root.querySelector('.settings').addEventListener('change', () => {
    root.querySelector('.set-sum').textContent = summary(readSettings(root));
  });
}

export function summary(o) {
  return [o.visibility === 'followers' ? 'Followers only' : 'Everyone',
    o.hide_likes && 'likes hidden', !o.allow_comments && 'no comments', !o.allow_download && 'no downloads'].filter(Boolean).join(' · ');
}
