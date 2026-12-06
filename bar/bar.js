// Aurora Bar builder: photos, a description and a template go to Aurora; changes are asked for in plain words; drafts and
// live sites are saved to the person's Primegram account. There is no code anywhere in this flow.
import { TEMPLATES, ACCENTS, renderSite, normalizeSpec, cleanSlug, slugProblem, setPath, setImagePos } from '/lib/bar.js';

const $ = id => document.getElementById(id);
const DRAFT = 'ae:bar-draft';
const LAST = 'ae:bar-last';
const SWATCH = { gold: '#fbbf24', emerald: '#19ffb0', violet: '#a78bfa', crimson: '#fb4b5a', cyan: '#22d3ee' };
const CHIPS = ['Make the headline shorter', 'Make it more playful', 'Make it more serious', 'Add a pricing section', 'Add a section about delivery', 'Add a frequently asked questions section', 'Use the first photo on top', 'Write it in Kiswahili'];
const SAMPLE = {
  title: 'Your Brand', tagline: 'A short line about what you do.',
  hero: { eyebrow: 'WELCOME', headline: 'Your big idea, beautifully told', sub: 'Say what you do in one or two clear sentences.', cta: { label: 'Get started', href: '#contact' } },
  sections: [{ kind: 'cards', title: 'What we do', intro: '', items: [{ title: 'Simple', text: 'Easy to understand.' }, { title: 'Fast', text: 'Works on any phone.' }, { title: 'Yours', text: 'Made for you.' }] }, { kind: 'stats', title: 'In numbers', items: [{ title: 'Years', value: '5+' }, { title: 'Clients', value: '300' }, { title: 'Rating', value: '4.9' }] }],
  contact: { title: 'Get in touch', text: 'We would love to hear from you.' },
};

let spec = null, template = 'auto', draftId = '', editing = '', busy = false, photos = [], undo = [], saveTimer = 0;

const api = async body => {
  const account = window.AuroraAccount?.get();
  const response = await fetch('/api/bar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, token: account?.token }) });
  let out = {};
  try { out = await response.json(); } catch { /* not json */ }
  if (!response.ok) throw Object.assign(new Error(out.error || 'That did not work. Try again.'), { status: response.status });
  return out;
};
const say = (el, text, kind = '') => { el.textContent = text; el.className = `status ${kind}`.trim(); };
const signedIn = () => !!window.AuroraAccount?.get();
const need = () => { stash(); window.AuroraAccount.signIn('bar'); };
const stash = () => { try { sessionStorage.setItem(DRAFT, JSON.stringify({ prompt: $('prompt').value, template })); } catch { /* ignore */ } };
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

// ---------- template gallery ----------
const tpls = $('tpls');
const tiles = {};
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
  if (spec && key !== 'auto') { push('Switched look'); spec = { ...spec, template: key }; log(`Switched to the ${TEMPLATES[key].name} template.`); draw(); autosave(); }
}

// ---------- hide or show the templates ----------
const TPLKEY = 'ae:tpls';
const showTpls = on => {
  $('tpls').hidden = !on; $('tpl-hint').hidden = !on;
  $('tpl-toggle').textContent = on ? 'Hide templates' : 'Show templates'; $('tpl-toggle').setAttribute('aria-expanded', String(on));
  try { localStorage.setItem(TPLKEY, on ? 'open' : 'closed'); } catch { /* ignore */ }
};
$('tpl-toggle').onclick = () => showTpls($('tpls').hidden);
try { if (localStorage.getItem(TPLKEY) === 'closed') showTpls(false); } catch { /* ignore */ }

// ---------- colours ----------
for (const a of ACCENTS) {
  const input = el('input', { type: 'radio', name: 'accent', value: a });
  input.setAttribute('aria-label', a);
  input.onchange = () => { if (!spec) return; push('Colour'); spec.accent = a; draw(); autosave(); };
  const dot = el('span'); dot.style.background = SWATCH[a];
  $('swatches').append(el('label', {}, input, dot));
}
for (const text of CHIPS) { const b = el('button', { type: 'button', textContent: text }); b.onclick = () => { $('tweak').value = text; $('tweak-btn').click(); }; $('chips').append(b); }

// ---------- preview, history, undo ----------
let drawTimer;
const draw = () => {
  clearTimeout(drawTimer);
  drawTimer = setTimeout(() => { $('empty').hidden = !!spec; if (spec) $('preview').srcdoc = renderSite(spec, '', { edit: true }); }, 120);
};
// ---------- tap to edit on the page ----------
let editOn = false, burst = 0;
const sendMode = () => $('preview').contentWindow?.postMessage({ t: 'ae-mode', on: editOn }, '*');
$('edit-toggle').onclick = () => {
  editOn = !editOn; $('edit-toggle').setAttribute('aria-pressed', String(editOn));
  $('edit-toggle').innerHTML = editOn ? '&#10003; Done editing' : '&#9998; Tap to edit on the page';
  sendMode();
};
$('preview').addEventListener('load', sendMode);
addEventListener('message', e => {
  if (e.source !== $('preview').contentWindow || !spec || !e.data || typeof e.data !== 'object') return;
  const m = e.data;
  if (m.t === 'ae-ready') { sendMode(); return; }
  let next = null;
  if (m.t === 'ae-edit' && typeof m.path === 'string' && typeof m.value === 'string') next = setPath(spec, m.path, m.value.slice(0, 400));
  else if (m.t === 'ae-pos' && typeof m.id === 'string') next = setImagePos(spec, m.id, m.x, m.y);
  if (!next) return;
  if (!burst) push();            // one undo step per burst of typing or dragging
  clearTimeout(burst); burst = setTimeout(() => { burst = 0; }, 1500);
  spec = next; fill(); autosave();
});

const log = text => { $('history').prepend(el('li', {}, el('b', { textContent: 'Done: ' }), document.createTextNode(text))); };
const push = () => { if (spec) { undo.push(structuredClone(spec)); if (undo.length > 20) undo.shift(); $('undo').disabled = false; } };
$('undo').onclick = () => {
  const prev = undo.pop(); if (!prev) return;
  spec = prev; fill(); draw(); autosave(); $('history').firstElementChild?.remove(); $('undo').disabled = !undo.length;
};
function fill() {
  $('f-title').value = spec.title; $('f-head').value = spec.hero.headline; $('f-sub').value = spec.hero.sub;
  const c = document.querySelector(`input[name=accent][value=${spec.accent}]`); if (c) c.checked = true;
}
function show(next, note) {
  spec = normalizeSpec(next, next?.template);
  photos = spec.images.map(i => ({ id: i.id, alt: i.alt, url: `/api/media?id=${i.id}` }));
  paintPhotos();
  $('edit').hidden = false; $('stagebar').hidden = false;
  $('note').hidden = !note; $('note').textContent = note || '';
  fill();
  if (!$('slug').value) $('slug').value = cleanSlug(spec.title);
  checkSlug(); draw();
}
const fine = (id, apply) => { $(id).oninput = e => { if (!spec) return; apply(e.target.value); draw(); autosave(); }; $(id).onfocus = () => push(); };
fine('f-title', v => { spec.title = v; }); fine('f-head', v => { spec.hero.headline = v; }); fine('f-sub', v => { spec.hero.sub = v; });

// ---------- photos ----------
const paintPhotos = () => {
  const list = $('photos'); list.replaceChildren();
  for (const p of photos) {
    const alt = el('input', { value: p.alt || '', maxLength: 140, placeholder: 'What does this photo show?' });
    alt.setAttribute('aria-label', 'Describe this photo');
    alt.oninput = () => { p.alt = alt.value; };
    const rm = el('button', { type: 'button', textContent: '×' }); rm.setAttribute('aria-label', 'Remove photo');
    rm.onclick = async () => { photos = photos.filter(x => x !== p); paintPhotos(); if (p.id && !p.keep) { try { await api({ action: 'media-delete', id: p.id }); } catch { /* ignore */ } } };
    const li = el('li', { className: p.busy ? 'busy' : '' }, el('img', { src: p.url || p.preview || '', alt: '' }), alt, rm);
    list.append(li);
  }
  $('file').disabled = photos.length >= 4;
};
async function shrink(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
  const c = el('canvas', { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  for (const q of [0.82, 0.7, 0.55]) {
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', q));
    if (blob && blob.size < 1_300_000) return { blob, dataUrl: await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); }) };
  }
  throw new Error('That picture is too large.');
}
$('file').addEventListener('click', e => { if (!signedIn()) { e.preventDefault(); need(); } });
$('file').onchange = async e => {
  const files = [...e.target.files].slice(0, 4 - photos.length); e.target.value = '';
  for (const file of files) {
    const p = { id: '', alt: '', url: '', busy: true };
    photos.push(p); paintPhotos(); say($('photo-status'), 'Uploading…');
    try {
      const { dataUrl } = await shrink(file);
      p.preview = dataUrl;
      const out = await api({ action: 'upload', data: dataUrl.slice(dataUrl.indexOf(',') + 1) });
      p.id = out.id; p.url = out.url; p.busy = false;
      say($('photo-status'), 'Photo added. Tell Aurora what it shows.', 'good');
    } catch (err) {
      photos = photos.filter(x => x !== p);
      say($('photo-status'), err.status ? err.message : 'That picture could not be read. Try a JPG, PNG or WebP.', 'bad');
    }
    paintPhotos();
  }
};
const readyPhotos = () => photos.filter(p => p.id && !p.busy).map(p => ({ id: p.id, alt: (p.alt || '').trim() }));

// ---------- asking Aurora ----------
async function ask(extra) {
  if (busy) return false;
  if (!signedIn()) { need(); return false; }
  if (photos.some(p => p.busy)) { say($('status'), 'Wait for the photo to finish uploading.'); return false; }
  const tweaking = !!extra.instruction;
  busy = true; $('build').disabled = $('tweak-btn').disabled = true;
  say($('status'), tweaking ? 'Aurora is making the change…' : 'Aurora is writing your site…');
  let last = ''; try { last = localStorage.getItem(LAST) || ''; } catch { /* ignore */ }
  try {
    if (tweaking) push();
    const out = await api({ action: 'generate', prompt: $('prompt').value, template: tweaking ? spec.template : template, avoid: last ? [last] : [], images: readyPhotos(), ...extra });
    if (!tweaking) { undo = []; $('undo').disabled = true; $('history').replaceChildren(); draftId = ''; }
    show(out.spec, out.note);
    if (tweaking) log($('tweak').value.trim() || 'Updated'); else try { localStorage.setItem(LAST, out.spec.template); } catch { /* ignore */ }
    say($('status'), out.source === 'aurora' ? `Done, with the ${TEMPLATES[out.spec.template].name} template.` : tweaking ? 'Aurora could not make that change just now.' : 'Drafted by Aurora\'s built-in designer (the AI engine did not answer).', out.source === 'aurora' ? 'good' : '');
    autosave();
    return true;
  } catch (e) {
    if (tweaking) { undo.pop(); $('undo').disabled = !undo.length; }
    if (e.status === 401) { say($('status'), 'Please sign in again.', 'bad'); refresh(); } else say($('status'), e.message, 'bad');
    return false;
  } finally { busy = false; $('build').disabled = $('tweak-btn').disabled = false; }
}
$('build').onclick = () => ask({});
$('tweak-btn').onclick = async () => {
  const instruction = $('tweak').value.trim();
  if (!instruction || !spec) return;
  if (await ask({ previous: spec, instruction })) $('tweak').value = '';
};
$('tweak').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('tweak-btn').click(); } };

// ---------- drafts ----------
function autosave() {
  clearTimeout(saveTimer);
  if (!signedIn() || !spec) return;
  say($('save-status'), 'Unsaved changes…');
  saveTimer = setTimeout(() => save(false), 1600);
}
async function save(manual) {
  clearTimeout(saveTimer);
  if (!spec) return;
  if (!signedIn()) { need(); return; }
  try {
    const out = await api({ action: 'draft-save', id: draftId, spec, prompt: $('prompt').value, slug: $('slug').value });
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
  if (!spec || busy) return;
  const slug = cleanSlug($('slug').value);
  const problem = slugProblem(slug);
  if (problem) { say($('pub-status'), problem, 'bad'); return; }
  if (!signedIn()) { need(); return; }
  $('publish').disabled = true; say($('pub-status'), 'Publishing…');
  try {
    const out = await api({ action: 'publish', slug, spec, listed: $('listed').checked });
    editing = slug;
    $('pub-status').className = 'status good';
    $('pub-status').replaceChildren('Live: ', el('a', { href: out.url, target: '_blank', rel: 'noopener', textContent: out.url.replace('https://', '') }));
    await save(false); loadMine(); loadLive($('q').value);
  } catch (e) { say($('pub-status'), e.message, 'bad'); } finally { $('publish').disabled = false; }
};

// ---------- my work ----------
const when = iso => { const d = new Date(iso); return Number.isNaN(+d) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }); };
async function loadMine() {
  if (!signedIn()) { $('mine').hidden = true; return; }
  try {
    const [{ sites }, { drafts }] = await Promise.all([api({ action: 'mine' }), api({ action: 'drafts' })]);
    $('mine').hidden = !sites.length && !drafts.length;
    const dl = $('drafts-list'); dl.replaceChildren();
    if (!drafts.length) dl.append(el('li', {}, el('span', { className: 't', textContent: 'No drafts yet. They save by themselves.' })));
    for (const d of drafts) {
      const open = el('button', { type: 'button', textContent: 'Open' });
      open.onclick = async () => { try { const out = await api({ action: 'draft-load', id: d.id }); draftId = d.id; editing = ''; undo = []; $('undo').disabled = true; $('history').replaceChildren(); $('prompt').value = out.prompt || ''; $('slug').value = out.slug || ''; show(out.spec, ''); window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { say($('status'), e.message, 'bad'); } };
      const del = el('button', { type: 'button', textContent: 'Delete' });
      del.onclick = async () => { if (!confirm(`Delete the draft "${d.name}"?`)) return; try { await api({ action: 'draft-delete', id: d.id }); if (draftId === d.id) draftId = ''; loadMine(); } catch (e) { say($('status'), e.message, 'bad'); } };
      dl.append(el('li', {}, el('span', { className: 't' }, d.name || 'Untitled', el('small', { textContent: `${TEMPLATES[d.template]?.name ?? ''} · ${when(d.updated)}` })), open, del));
    }
    const list = $('mine-list'); list.replaceChildren();
    if (!sites.length) list.append(el('li', {}, el('span', { className: 't', textContent: 'Nothing published yet.' })));
    for (const s of sites) {
      const a = el('a', { className: 't', href: `/${s.slug}`, target: '_blank', rel: 'noopener', textContent: `auroraprime.co.ke/${s.slug}` });
      const edit = el('button', { type: 'button', textContent: 'Edit' });
      edit.onclick = async () => { try { const out = await api({ action: 'load', slug: s.slug }); editing = s.slug; draftId = ''; undo = []; $('undo').disabled = true; $('history').replaceChildren(); $('slug').value = s.slug; $('listed').checked = out.listed; show(out.spec, ''); window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { say($('status'), e.message, 'bad'); } };
      const del = el('button', { type: 'button', textContent: 'Remove' });
      del.onclick = async () => { if (!confirm(`Remove auroraprime.co.ke/${s.slug}? This cannot be undone.`)) return; try { await api({ action: 'remove', slug: s.slug }); loadMine(); loadLive($('q').value); } catch (e) { say($('status'), e.message, 'bad'); } };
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
// Nobody builds without signing in: until then every building step is locked (and the server refuses the request too).
function refresh() {
  const on = signedIn();
  $('gate').hidden = on;
  for (const el of document.querySelectorAll('.panel > .step:not(#mine), .panel > .row')) { el.inert = !on; el.classList.toggle('locked', !on); }
  loadMine();
}
$('gate-btn').onclick = need;
(() => {
  let draft = null;
  try { draft = JSON.parse(sessionStorage.getItem(DRAFT)); sessionStorage.removeItem(DRAFT); } catch { /* none */ }
  const q = new URLSearchParams(location.search).get('q');
  const start = q || draft?.prompt;
  if (draft?.template && (draft.template === 'auto' || Object.hasOwn(TEMPLATES, draft.template))) pick(draft.template);
  if (start) $('prompt').value = start.slice(0, 600);
  if (q) history.replaceState(null, '', location.pathname);
  refresh(); loadLive('');
  window.AuroraAccount?.onChange(refresh);
  if (start && signedIn()) ask({});
})();
