// Aura Code builder (on the main page): photos and a description go to Aura Code, which writes a real website in HTML, CSS and
// JavaScript and checks every button and link. Changes are asked for in plain words or made by tapping the page. Templates are
// only used when the person asks for one. Drafts and live sites are saved to their Primegram account.
import { TEMPLATES, ACCENTS, renderSite, normalizeSpec, cleanSlug, slugProblem, setPath, setImagePos } from '/lib/bar.js';
import { codeLeaves, imageIds } from '/lib/code.js';
import { guardPreview } from '/bar/preview-guard.js';

const $ = id => document.getElementById(id);
if (!$('studio')) throw new Error('studio missing');
const openStudio = () => { const st = $('studio'); if (st.hidden) st.hidden = false; setTimeout(() => st.scrollIntoView({ behavior: 'smooth' }), 30); };
const DRAFT = 'ae:bar-draft', LAST = 'ae:bar-last', MODE = 'ae:mode', CONTACT = 'ae:contact', TPLKEY = 'ae:tpls';
const SWATCH = { gold: '#fbbf24', emerald: '#19ffb0', violet: '#a78bfa', crimson: '#fb4b5a', cyan: '#22d3ee' };
const CHIPS = ['Make the headline shorter', 'Make it more playful', 'Make it more serious', 'Add a pricing section', 'Add a button to order on WhatsApp', 'Add a frequently asked questions section', 'Use a darker colour scheme', 'Use the first photo on top', 'Write it in Kiswahili'];
const SAMPLE = {
  title: 'Your Brand', tagline: 'A short line about what you do.',
  hero: { eyebrow: 'WELCOME', headline: 'Your big idea, beautifully told', sub: 'Say what you do in one or two clear sentences.', cta: { label: 'Get started', href: '#contact' } },
  sections: [{ kind: 'cards', title: 'What we do', intro: '', items: [{ title: 'Simple', text: 'Easy to understand.' }, { title: 'Fast', text: 'Works on any phone.' }, { title: 'Yours', text: 'Made for you.' }] }, { kind: 'stats', title: 'In numbers', items: [{ title: 'Years', value: '5+' }, { title: 'Clients', value: '300' }, { title: 'Rating', value: '4.9' }] }],
  contact: { title: 'Get in touch', text: 'We would love to hear from you.' },
};

let kind = 'code', spec = null, html = '', template = 'auto', draftId = '', editing = '', busy = false, photos = [], undo = [], saveTimer = 0, editOn = false, burst = 0, tick = 0;
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

const api = async body => {
  const account = window.AuroraAccount?.get();
  const response = await fetch('/api/bar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, token: account?.token }) });
  let out = {};
  try { out = await response.json(); } catch { /* not json */ }
  if (out.usage) drawUsage(out.usage);
  if (!response.ok) throw Object.assign(new Error(out.error || 'That did not work. Try again.'), { status: response.status, limit: !!out.limit });
  return out;
};
const say = (el, text, k = '') => { el.textContent = text; el.className = `status ${k}`.trim(); };
const signedIn = () => !!window.AuroraAccount?.get();
// Aura Code is for people already signed in to the site: anyone else goes back to the home page to sign in there.
const toSignIn = () => location.replace('/?skip=1&signin=1');
if (!signedIn()) { toSignIn(); throw new Error('sign-in required'); }
// today's allowance: prompts, new sites and an estimate of tokens used
const nf = new Intl.NumberFormat('en-KE');
function drawUsage(u) {
  const box = $('usage'); if (!box) return;
  const left = Math.max(0, Date.parse(u.resetsAt) - Date.now()), h = Math.floor(left / 3600_000), m = Math.floor(left % 3600_000 / 60_000);
  box.innerHTML = '';
  for (const [label, text] of [['Prompts today', `${u.prompts} of ${u.promptLimit}`], ['New sites today', `${u.sites} of ${u.siteLimit}`], ['Tokens used', nf.format(u.tokens)], ['Resets at midnight', `in ${h}h ${m}m`]]) {
    const d = document.createElement('div'); const b = document.createElement('b'); b.textContent = text; const i = document.createElement('span'); i.textContent = label; d.append(b, i); box.append(d);
  }
  box.classList.toggle('empty', u.promptsLeft === 0);
  box.dataset.left = String(u.promptsLeft); box.dataset.sites = String(u.sitesLeft);
}
const stash = () => { try { sessionStorage.setItem(DRAFT, JSON.stringify({ prompt: $('prompt').value, template, kind, contact: contactNow() })); } catch { /* ignore */ } };
const need = () => { stash(); toSignIn(); };
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const has = () => (kind === 'code' ? !!html : !!spec);

// ---------- contact details (become working buttons on the site) ----------
const contactNow = () => ({ whatsapp: $('c-wa').value.trim(), phone: $('c-phone').value.trim(), email: $('c-email').value.trim() });
try { const c = JSON.parse(localStorage.getItem(CONTACT) || '{}'); $('c-wa').value = c.whatsapp || ''; $('c-phone').value = c.phone || ''; $('c-email').value = c.email || ''; } catch { /* none */ }
for (const id of ['c-wa', 'c-phone', 'c-email']) $(id).addEventListener('change', () => { try { localStorage.setItem(CONTACT, JSON.stringify(contactNow())); } catch { /* ignore */ } });

// ---------- design method: Aura Code (default) or a template ----------
function setKind(k, user) {
  kind = k;
  $('mode-code').classList.toggle('on', k === 'code'); $('mode-tpl').classList.toggle('on', k === 'template');
  $('mode-code').setAttribute('aria-checked', String(k === 'code')); $('mode-tpl').setAttribute('aria-checked', String(k === 'template'));
  $('tpl-wrap').hidden = k === 'code'; $('fine').hidden = k === 'code';
  $('build').textContent = k === 'code' ? 'Build with Aura Code' : 'Build with a template';
  if (user) try { localStorage.setItem(MODE, k); } catch { /* ignore */ }
}
$('mode-code').onclick = () => setKind('code', true);
$('mode-tpl').onclick = () => setKind('template', true);

// ---------- template gallery (only shown when the person wants a template) ----------
const tpls = $('tpls'), tiles = {};
const tile = (key, name, blurb, art) => {
  const b = el('button', { type: 'button', className: 'tpl' });
  b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(key === template));
  const thumb = el('div', { className: 'thumb' }, art);
  b.append(thumb, el('b', { textContent: name }), el('small', { textContent: blurb }));
  b.onclick = () => pick(key);
  tpls.append(b); tiles[key] = b;
  return thumb;
};
tile('auto', 'Auto', 'A different template every time you build.', el('div', { className: 'auto-art', textContent: '✦' }));
for (const [key, t] of Object.entries(TEMPLATES)) {
  const frame = el('iframe', { title: `${t.name} template preview`, tabIndex: -1 });
  frame.setAttribute('sandbox', ''); frame.setAttribute('loading', 'lazy'); frame.setAttribute('aria-hidden', 'true');
  frame.srcdoc = renderSite({ ...SAMPLE, template: key, accent: key === 'forest' ? 'emerald' : key === 'sunset' ? 'crimson' : 'gold' }, '', { still: true });
  const thumb = tile(key, t.name, t.blurb, frame);
  new ResizeObserver(() => { frame.style.transform = `scale(${thumb.clientWidth / 1100})`; }).observe(thumb);
}
function pick(key) {
  template = key;
  for (const [k, b] of Object.entries(tiles)) b.setAttribute('aria-checked', String(k === key));
  if (kind === 'template' && spec && key !== 'auto') { push(); spec = { ...spec, template: key }; log(`Switched to the ${TEMPLATES[key].name} template.`); draw(); autosave(); }
}
const showTpls = on => {
  $('tpls').hidden = !on;
  $('tpl-toggle').textContent = on ? 'Hide templates' : 'Show templates'; $('tpl-toggle').setAttribute('aria-expanded', String(on));
  try { localStorage.setItem(TPLKEY, on ? 'open' : 'closed'); } catch { /* ignore */ }
};
$('tpl-toggle').onclick = () => showTpls($('tpls').hidden);
try { if (localStorage.getItem(TPLKEY) === 'closed') showTpls(false); } catch { /* ignore */ }

for (const a of ACCENTS) {
  const input = el('input', { type: 'radio', name: 'accent', value: a });
  input.setAttribute('aria-label', a);
  input.onchange = () => { if (!spec) return; push(); spec.accent = a; draw(); autosave(); };
  const dot = el('span'); dot.style.background = SWATCH[a];
  $('swatches').append(el('label', {}, input, dot));
}
for (const text of CHIPS) { const b = el('button', { type: 'button', textContent: text }); b.onclick = () => { $('tweak').value = text; $('tweak-btn').click(); }; $('chips').append(b); }

// ---------- the preview ----------
/** The preview copy of a code site: every text-only element and every photo gets a number so taps can be matched to the stored HTML. */
function codePreview(src) {
  try {
    const doc = new DOMParser().parseFromString(src, 'text/html');
    codeLeaves(doc).forEach((e, i) => e.setAttribute('data-ae', String(i)));
    [...doc.images].forEach((im, i) => im.setAttribute('data-aei', String(i)));
    const s1 = doc.createElement('script'); s1.src = '/bar/edit.js'; s1.defer = true; doc.body.append(s1);
    const l = doc.createElement('link'); l.rel = 'stylesheet'; l.href = '/bar/guide.css'; doc.head.append(l);
    const s2 = doc.createElement('script'); s2.src = '/bar/guide.js'; s2.defer = true; doc.body.append(s2);
    return '<!doctype html>\n' + doc.documentElement.outerHTML;
  } catch { return src; }
}
const serialize = doc => '<!doctype html>\n' + doc.documentElement.outerHTML;
let drawTimer;
const draw = () => {
  clearTimeout(drawTimer);
  drawTimer = setTimeout(() => { $('empty').hidden = has(); if (has()) $('preview').srcdoc = guardPreview(kind === 'code' ? codePreview(html) : renderSite(spec, '', { edit: true })); }, 120);
};
const sendMode = () => $('preview').contentWindow?.postMessage({ t: 'ae-mode', on: editOn }, '*');
$('edit-toggle').onclick = () => {
  editOn = !editOn; $('edit-toggle').setAttribute('aria-pressed', String(editOn));
  $('edit-toggle').innerHTML = editOn ? '&#10003; Done editing' : '&#9998; Tap to edit on the page';
  sendMode();
};
$('preview').addEventListener('load', sendMode);
addEventListener('message', e => {
  if (e.source !== $('preview').contentWindow || !has() || !e.data || typeof e.data !== 'object') return;
  const m = e.data;
  if (m.t === 'ae-ready') { sendMode(); return; }
  // a link or button to a page this one-page site doesn't have: the preview stays put and says so
  if (m.t === 'ae-nav') { if (typeof m.href === 'string') say($('status'), `That button goes to “${m.href.slice(0, 80)}”, which isn't part of this site, so the preview stays here.`); return; }
  let changed = false;
  if (kind === 'template') {
    let next = null;
    if (m.t === 'ae-edit' && typeof m.path === 'string' && typeof m.value === 'string') next = setPath(spec, m.path, m.value.slice(0, 400));
    else if (m.t === 'ae-pos' && typeof m.id === 'string') next = setImagePos(spec, m.id, m.x, m.y);
    if (!next) return;
    if (!burst) push();
    spec = next; fill(); changed = true;
  } else if ((m.t === 'ae-code-edit' || m.t === 'ae-code-pos') && Number.isInteger(m.i) && m.i >= 0 && m.i < 2000) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    if (m.t === 'ae-code-edit' && typeof m.value === 'string') { const t = codeLeaves(doc)[m.i]; if (!t) return; if (!burst) push(); t.textContent = m.value.slice(0, 600); }
    else if (m.t === 'ae-code-pos') { const im = doc.images[m.i]; if (!im) return; if (!burst) push(); im.style.objectPosition = `${Math.round(+m.x || 0)}% ${Math.round(+m.y || 0)}%`; if (m.cover) im.style.objectFit = 'cover'; }
    else return;
    html = serialize(doc); changed = true;
  }
  if (!changed) return;
  clearTimeout(burst); burst = setTimeout(() => { burst = 0; }, 1500);
  autosave();
});

// ---------- history and undo ----------
const log = text => { $('history').prepend(el('li', {}, el('b', { textContent: 'Done: ' }), document.createTextNode(text))); };
const snap = () => (kind === 'code' ? { kind, html } : { kind, spec: structuredClone(spec) });
const push = () => { if (has()) { undo.push(snap()); if (undo.length > 20) undo.shift(); $('undo').disabled = false; } };
$('undo').onclick = () => {
  const prev = undo.pop(); if (!prev) return;
  kind = prev.kind; if (kind === 'code') html = prev.html; else { spec = prev.spec; fill(); }
  draw(); autosave(); $('history').firstElementChild?.remove(); $('undo').disabled = !undo.length;
};
function fill() {
  if (!spec) return;
  $('f-title').value = spec.title; $('f-head').value = spec.hero.headline; $('f-sub').value = spec.hero.sub;
  const c = document.querySelector(`input[name=accent][value=${spec.accent}]`); if (c) c.checked = true;
}
const fine = (id, apply) => { $(id).oninput = e => { if (!spec) return; apply(e.target.value); draw(); autosave(); }; $(id).onfocus = () => push(); };
fine('f-title', v => { spec.title = v; }); fine('f-head', v => { spec.hero.headline = v; }); fine('f-sub', v => { spec.hero.sub = v; });

const titleOf = () => (kind === 'code' ? (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || '').replace(/<[^>]+>/g, '').trim() : spec?.title) || 'my-site';
function drawCheck(c) {
  const box = $('check');
  if (!c) { box.hidden = true; return; }
  box.hidden = false; box.className = `check ${c.ok && !c.left?.length ? 'good' : 'warn'}`;
  box.replaceChildren(el('b', { textContent: c.left?.length ? `Checked ${c.links} links and ${c.buttons} buttons. A few need attention.` : `Checked ${c.links} links and ${c.buttons} buttons: every one works.` }));
  if (c.fixed?.length || c.left?.length) box.append(el('ul', {}, ...[...(c.fixed || []).map(t => `Fixed: ${t}`), ...(c.left || []).map(t => `Check: ${t}`)].slice(0, 6).map(t => el('li', { textContent: t }))));
}
// A published site stays editable: `editing` is its address, `published` what is live now, so the page can say when changes are waiting.
let published = '';
const liveSnap = () => (kind === 'code' ? html : JSON.stringify(spec));
async function removeSite(slug) {
  if (!slug || !confirm(`Delete auroraprime.co.ke/${slug}? The site goes offline for everyone. This cannot be undone.`)) return;
  try {
    await api({ action: 'remove', slug });
    if (editing === slug) { editing = ''; published = ''; $('slug').value = ''; liveState(); }
    say($('pub-status'), `Deleted auroraprime.co.ke/${slug}. Your copy here is kept as a draft.`, 'good');
    loadMine(); loadLive($('q').value);
  } catch (e) { say($('pub-status'), e.message, 'bad'); }
}
function liveState() {
  const bar = $('live-bar'), pub = $('publish');
  if (!editing || !has()) { bar.hidden = true; pub.textContent = 'Publish'; $('slug').disabled = false; return; }
  const dirty = liveSnap() !== published;
  bar.hidden = false; bar.className = `livebar${dirty ? ' dirty' : ''}`;
  const fresh = el('button', { type: 'button', className: 'linkish', textContent: 'Publish as a new site instead' });
  fresh.onclick = () => { editing = ''; published = ''; $('slug').value = ''; liveState(); $('slug').focus(); };
  const kill = el('button', { type: 'button', className: 'linkish danger', textContent: 'Delete this site' });
  kill.onclick = () => removeSite(editing);
  bar.replaceChildren(el('b', { textContent: dirty ? 'Changes not published yet' : 'Up to date' }), ' · live at ', el('a', { href: `/${editing}`, target: '_blank', rel: 'noopener', textContent: `auroraprime.co.ke/${editing}` }), ' · ', dirty ? 'press Publish changes to update it. ' : 'keep editing and publish again any time. ', fresh, ' · ', kill);
  pub.textContent = 'Publish changes'; $('slug').value = editing; $('slug').disabled = true;
}
function show(out, note) {
  if (out.mode === 'code') {
    kind = 'code'; html = out.html; spec = null;
    const alts = {}; for (const m of html.matchAll(/<img\b[^>]*>/gi)) { const id = /\/api\/media\?id=([a-f0-9]{20})/.exec(m[0])?.[1]; if (id) alts[id] = /alt="([^"]*)"/i.exec(m[0])?.[1] ?? ''; }
    for (const id of imageIds(html)) { const p = photos.find(x => x.id === id); if (!p) photos.push({ id, alt: alts[id] || '', url: `/api/media?id=${id}` }); }
    photos = photos.filter(p => !p.id || imageIds(html).includes(p.id) || p.busy);
  } else {
    kind = 'template'; spec = normalizeSpec(out.spec ?? out, (out.spec ?? out)?.template); html = '';
    photos = spec.images.map(i => ({ id: i.id, alt: i.alt, url: `/api/media?id=${i.id}` }));
    fill();
  }
  setKind(kind);
  paintPhotos();
  $('edit').hidden = false; $('stagebar').hidden = false;
  $('note').hidden = !note; $('note').textContent = note || '';
  drawCheck(out.check);
  if (!$('slug').value) $('slug').value = cleanSlug(titleOf());
  checkSlug(); draw();
}

// ---------- photos ----------
const paintPhotos = () => {
  const list = $('photos'); list.replaceChildren();
  for (const p of photos) {
    const alt = el('input', { value: p.alt || '', maxLength: 140, placeholder: 'What does this photo show?' });
    alt.setAttribute('aria-label', 'Describe this photo');
    alt.oninput = () => { p.alt = alt.value; };
    const rm = el('button', { type: 'button', textContent: '×' }); rm.setAttribute('aria-label', 'Remove photo');
    rm.onclick = async () => { photos = photos.filter(x => x !== p); paintPhotos(); if (p.id && !p.keep) { try { await api({ action: 'media-delete', id: p.id }); } catch { /* ignore */ } } };
    const img = el('img', { src: p.preview || p.url || BLANK, alt: '' });
    img.onerror = () => { if (p.url && img.src !== p.preview) { img.src = p.preview || BLANK; } };
    list.append(el('li', { className: p.busy ? 'busy' : '' }, img, alt, rm));
  }
  $('file').disabled = photos.length >= 4;
  const n = photos.filter(p => p.id).length;
  const note = $('hero-photo-note'); if (note) note.textContent = n ? `${n} photo${n === 1 ? '' : 's'} added. Aura Code will use ${n === 1 ? 'it' : 'them'} in your site.` : '';
};
/** Shrinks a photo to a JPEG under about 1.3MB. Falls back to a plain image element when the browser cannot decode it directly. */
async function shrink(file) {
  let src, w, h;
  try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); w = src.width; h = src.height; }
  catch {
    const url = URL.createObjectURL(file);
    try { src = await new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error('decode')); im.src = url; }); w = src.naturalWidth; h = src.naturalHeight; }
    finally { URL.revokeObjectURL(url); }
  }
  const k = Math.min(1, 1400 / Math.max(w, h));
  const c = el('canvas', { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) });
  const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(src, 0, 0, c.width, c.height);
  for (const q of [0.82, 0.7, 0.55, 0.4]) {
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', q));
    if (blob && blob.size < 1_300_000) return { blob, dataUrl: await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); }) };
  }
  throw new Error('That picture is too large.');
}
const needSignIn = () => toSignIn();
$('file').addEventListener('click', e => { if (!signedIn()) { e.preventDefault(); needSignIn('Sign in first, then add your photo.'); } });
async function addFiles(fileList) {
  if ($('studio').hidden) openStudio();
  const files = [...fileList].slice(0, 4 - photos.length);
  for (const file of files) {
    const p = { id: '', alt: '', url: '', busy: true };
    photos.push(p); paintPhotos(); say($('photo-status'), 'Uploading…');
    try {
      const { dataUrl } = await shrink(file);
      p.preview = dataUrl;
      const out = await api({ action: 'upload', data: dataUrl.slice(dataUrl.indexOf(',') + 1) });
      p.id = out.id; p.url = out.url; p.busy = false;
      say($('photo-status'), 'Photo added. Tell Aura Code what it shows, and it goes in your site.', 'good');
    } catch (err) {
      photos = photos.filter(x => x !== p);
      say($('photo-status'), err.status ? err.message : 'That picture could not be read. Try a JPG, PNG or WebP.', 'bad');
    }
    paintPhotos();
  }
}
$('file').onchange = async e => { const list = [...e.target.files]; e.target.value = ''; await addFiles(list); };
const readyPhotos = () => photos.filter(p => p.id && !p.busy).map(p => ({ id: p.id, alt: (p.alt || '').trim() }));

// ---------- asking Aura Code ----------
function working(text) {
  clearInterval(tick); const t0 = Date.now();
  const paint = () => say($('status'), `${text} ${Math.round((Date.now() - t0) / 1000)}s`);
  paint(); tick = setInterval(paint, 1000);
}
async function ask(extra) {
  if (busy) return false;
  if (!signedIn()) { need(); return false; }
  if (photos.some(p => p.busy)) { say($('status'), 'Wait for the photo to finish uploading.'); return false; }
  const tweaking = !!extra.instruction;
  busy = true; $('build').disabled = $('tweak-btn').disabled = true;
  working(tweaking ? 'Aura Code is making the change… ' : (kind === 'code' ? 'Aura Code is writing your website… ' : 'Aura Code is writing your site… '));
  let last = ''; try { last = localStorage.getItem(LAST) || ''; } catch { /* ignore */ }
  try {
    if (tweaking) push();
    const body = kind === 'code'
      ? { action: 'generate', mode: 'code', prompt: $('prompt').value, images: readyPhotos(), contact: contactNow(), ...(tweaking ? { html, instruction: extra.instruction } : {}) }
      : { action: 'generate', mode: 'template', prompt: $('prompt').value, template: tweaking ? spec.template : template, avoid: last ? [last] : [], images: readyPhotos(), ...extra };
    const out = await api(body);
    if (!tweaking) { undo = []; $('undo').disabled = true; $('history').replaceChildren(); draftId = ''; editing = ''; }
    show(out, out.note); liveState();
    if (tweaking) log($('tweak').value.trim() || 'Updated'); else if (out.spec) try { localStorage.setItem(LAST, out.spec.template); } catch { /* ignore */ }
    const ok = out.source === 'aurora';
    say($('status'), ok ? (kind === 'code' ? 'Done. Aura Code wrote your site and checked every button.' : `Done, with the ${TEMPLATES[out.spec.template].name} template.`) : tweaking ? 'Aura Code could not make that change just now.' : out.why === 'quota' ? 'Built with the built-in designer (your Aurora AI questions for today are used up).' : 'Built with the built-in designer (the AI engine did not answer).', ok ? 'good' : '');
    autosave();
    return true;
  } catch (e) {
    if (tweaking) { undo.pop(); $('undo').disabled = !undo.length; }
    if (e.status === 401) { toSignIn(); } else say($('status'), e.message, 'bad');
    return false;
  } finally { clearInterval(tick); busy = false; $('build').disabled = $('tweak-btn').disabled = false; }
}
$('build').onclick = () => ask({});
$('tweak-btn').onclick = async () => {
  const instruction = $('tweak').value.trim();
  if (!instruction || !has()) return;
  if (await ask({ instruction, ...(kind === 'template' ? { previous: spec } : {}) })) $('tweak').value = '';
};
$('tweak').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('tweak-btn').click(); } };

// ---------- the main page box ----------
const hero = $('hero-form');
if (hero) {
  $('hero-photo').onclick = () => { if (!signedIn()) { openStudio(); needSignIn('Sign in first, then add your photo.'); return; } $('file').click(); };
  hero.addEventListener('submit', e => {
    e.preventDefault();
    const q = $('bar-q').value.trim();
    if (q) $('prompt').value = q.slice(0, 600);
    openStudio();
    if (!signedIn()) { stash(); needSignIn('Sign in with Primegram to build. Your description is saved.'); return; }
    ask({});
  });
}

// ---------- drafts ----------
function autosave() {
  clearTimeout(saveTimer); liveState();
  if (!signedIn() || !has()) return;
  say($('save-status'), 'Unsaved changes…');
  saveTimer = setTimeout(() => save(false), 1600);
}
async function save(manual) {
  clearTimeout(saveTimer);
  if (!has()) return;
  if (!signedIn()) { need(); return; }
  try {
    const out = await api(kind === 'code'
      ? { action: 'draft-save', mode: 'code', id: draftId, html, contact: contactNow(), prompt: $('prompt').value, slug: $('slug').value }
      : { action: 'draft-save', id: draftId, spec, prompt: $('prompt').value, slug: $('slug').value });
    draftId = out.id; say($('save-status'), 'Draft saved.', 'good'); loadMine();
  } catch (e) { say($('save-status'), manual ? e.message : 'Could not save the draft.', 'bad'); }
}
$('save').onclick = () => save(true);

// ---------- publishing ----------
let checkTimer;
function checkSlug() {
  clearTimeout(checkTimer);
  const slug = cleanSlug($('slug').value);
  const problem = slug ? slugProblem(slug) : '';
  if (!slug) { say($('slug-note'), ''); return; }
  if (problem) { say($('slug-note'), problem, 'bad'); return; }
  checkTimer = setTimeout(async () => {
    try {
      const out = await api({ action: 'check', slug });
      const mine = editing === slug;
      say($('slug-note'), out.ok || mine ? `auroraprime.co.ke/${slug} is yours to use.` : out.reason, out.ok || mine ? 'good' : 'bad');
    } catch { say($('slug-note'), ''); }
  }, 350);
}
$('slug').oninput = checkSlug;
$('publish').onclick = async () => {
  if (!has() || busy) return;
  const slug = cleanSlug($('slug').value);
  const problem = slugProblem(slug);
  if (problem) { say($('pub-status'), problem, 'bad'); return; }
  if (!signedIn()) { need(); return; }
  $('publish').disabled = true; say($('pub-status'), 'Checking every button, then publishing…');
  try {
    const out = await api(kind === 'code' ? { action: 'publish', mode: 'code', slug, html, listed: $('listed').checked } : { action: 'publish', slug, spec, listed: $('listed').checked });
    editing = slug; published = liveSnap(); liveState();
    $('pub-status').className = 'status good';
    $('pub-status').replaceChildren('Live: ', el('a', { href: out.url, target: '_blank', rel: 'noopener', textContent: out.url.replace('https://', '') }));
    if (out.check) drawCheck(out.check);
    await save(false); loadMine(); loadLive($('q').value);
  } catch (e) { say($('pub-status'), e.message, 'bad'); } finally { $('publish').disabled = false; }
};

// ---------- my work ----------
const when = iso => { const d = new Date(iso); return Number.isNaN(+d) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }); };
const openOut = (out, extra = {}) => {
  undo = []; $('undo').disabled = true; $('history').replaceChildren(); photos = [];
  if (out.contact) { $('c-wa').value = out.contact.whatsapp || ''; $('c-phone').value = out.contact.phone || ''; $('c-email').value = out.contact.email || ''; }
  Object.assign(window, {}); // keep linters quiet
  $('studio').hidden = false; show(out, ''); liveState(); window.scrollTo({ top: $('studio').offsetTop, behavior: 'smooth' });
};
async function loadMine() {
  if (!signedIn()) { $('mine').hidden = true; return; }
  try {
    const [{ sites }, { drafts }] = await Promise.all([api({ action: 'mine' }), api({ action: 'drafts' })]);
    $('mine').hidden = !sites.length && !drafts.length;
    const dl = $('drafts-list'); dl.replaceChildren();
    if (!drafts.length) dl.append(el('li', {}, el('span', { className: 't', textContent: 'No drafts yet. They save by themselves.' })));
    for (const d of drafts) {
      const open = el('button', { type: 'button', textContent: 'Open' });
      open.onclick = async () => { try { const out = await api({ action: 'draft-load', id: d.id }); draftId = d.id; editing = ''; $('prompt').value = out.prompt || ''; $('slug').value = out.slug || ''; openOut(out); } catch (e) { say($('status'), e.message, 'bad'); } };
      const del = el('button', { type: 'button', textContent: 'Delete' });
      del.onclick = async () => { if (!confirm(`Delete the draft "${d.name}"?`)) return; try { await api({ action: 'draft-delete', id: d.id }); if (draftId === d.id) draftId = ''; loadMine(); } catch (e) { say($('status'), e.message, 'bad'); } };
      dl.append(el('li', {}, el('span', { className: 't' }, d.name || 'Untitled', el('small', { textContent: `${d.template === 'code' ? 'Aura Code' : TEMPLATES[d.template]?.name ?? ''} · ${when(d.updated)}` })), open, del));
    }
    const list = $('mine-list'); list.replaceChildren();
    if (!sites.length) list.append(el('li', {}, el('span', { className: 't', textContent: 'Nothing published yet.' })));
    for (const s of sites) {
      const a = el('a', { className: 't', href: `/${s.slug}`, target: '_blank', rel: 'noopener', textContent: `auroraprime.co.ke/${s.slug}` });
      const edit = el('button', { type: 'button', textContent: 'Edit' });
      edit.onclick = async () => { try { const out = await api({ action: 'load', slug: s.slug }); editing = s.slug; draftId = ''; $('slug').value = s.slug; $('listed').checked = out.listed; openOut(out); published = liveSnap(); liveState(); say($('status'), `Editing auroraprime.co.ke/${s.slug}. Change anything, then press Publish changes.`, 'good'); } catch (e) { say($('status'), e.message, 'bad'); } };
      const del = el('button', { type: 'button', textContent: 'Delete' });
      del.onclick = () => removeSite(s.slug);
      list.append(el('li', {}, a, edit, del));
    }
  } catch { /* offline or signed out */ }
}

// ---------- live businesses ----------
let liveTimer, liveSeq = 0;
async function loadLive(q = '') {
  const seq = ++liveSeq;
  try {
    const out = await api({ action: 'directory', q });
    if (seq !== liveSeq) return;
    const list = $('live-list'); list.replaceChildren();
    say($('live-count'), out.total ? `${out.total} live ${out.total === 1 ? 'business' : 'businesses'}${q ? ` matching “${q}”` : ''}` : q ? `No businesses match “${q}” yet.` : 'No businesses are live yet. Be the first.');
    for (const s of out.sites) {
      const pic = el('div', { className: 'pic' });
      if (/^[a-f0-9]{20}$/.test(s.thumb)) pic.append(el('img', { src: `/api/media?id=${s.thumb}`, alt: '', loading: 'lazy' })); else pic.textContent = (s.title || '?')[0].toUpperCase();
      list.append(el('li', {}, el('a', { href: `/${s.slug}` }, pic, el('div', { className: 'meta' }, el('strong', { textContent: s.title }), el('span', { textContent: s.tagline || '' }), el('em', { textContent: `auroraprime.co.ke/${s.slug}` })))));
    }
  } catch { say($('live-count'), 'Could not load businesses right now.'); }
}
$('q').oninput = e => { clearTimeout(liveTimer); liveTimer = setTimeout(() => loadLive(e.target.value.trim()), 250); };

// ---------- start ----------
// Nobody builds without signing in: until then the gate shows, building is refused here and on the server, and tapping a locked step points to the sign-in.
function refresh() {
  const on = signedIn();
  for (const n of document.querySelectorAll('#studio .panel > .step:not(#mine):not(#look), #studio .panel > .row')) n.classList.toggle('locked', !on);
  loadMine();
}
for (const id of ['mode-code', 'mode-tpl', 'build']) $(id).addEventListener('click', e => { if (!signedIn() && id === 'build') { e.stopImmediatePropagation(); need(); } }, true);
(() => {
  let draft = null;
  try { draft = JSON.parse(sessionStorage.getItem(DRAFT)); sessionStorage.removeItem(DRAFT); } catch { /* none */ }
  try { setKind(localStorage.getItem(MODE) === 'template' ? 'template' : 'code'); } catch { setKind('code'); }
  if (draft?.kind) setKind(draft.kind === 'template' ? 'template' : 'code');
  if (draft?.template && (draft.template === 'auto' || Object.hasOwn(TEMPLATES, draft.template))) pick(draft.template);
  if (draft?.contact) { $('c-wa').value ||= draft.contact.whatsapp || ''; $('c-phone').value ||= draft.contact.phone || ''; $('c-email').value ||= draft.contact.email || ''; }
  const start = draft?.prompt;
  if (start) $('prompt').value = start.slice(0, 2000);
  const q = new URLSearchParams(location.search);
  if (q.get('studio') || start) { history.replaceState(null, '', location.pathname + location.hash); setTimeout(openStudio, 400); }
  refresh(); loadLive('');
  api({ action: 'usage' }).catch(e => { if (e.status === 401) toSignIn(); });
  window.AuroraAccount?.onChange(refresh);
  if (start && signedIn()) ask({});
})();
