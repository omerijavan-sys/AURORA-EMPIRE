// Aurora Bar builder: pick a template, describe the site, let Aurora write it, tweak, publish.
import { TEMPLATES, ACCENTS, renderSite, normalizeSpec, cleanSlug, slugProblem } from '/lib/bar.js';

const $ = id => document.getElementById(id);
const DRAFT = 'ae:bar-draft';
const SWATCH = { gold: '#fbbf24', emerald: '#19ffb0', violet: '#a78bfa', crimson: '#fb4b5a', cyan: '#22d3ee' };
let spec = null, template = 'launch', busy = false, editing = '';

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
const stash = () => { try { sessionStorage.setItem(DRAFT, JSON.stringify({ prompt: $('prompt').value, template })); } catch { /* ignore */ } };

// ---------- templates and colours ----------
const tpls = $('tpls');
for (const [key, t] of Object.entries(TEMPLATES)) {
  const label = document.createElement('label'); label.className = 'tpl';
  const input = Object.assign(document.createElement('input'), { type: 'radio', name: 'tpl', value: key, checked: key === template });
  input.onchange = () => { template = key; };
  const box = document.createElement('span');
  const b = document.createElement('b'); b.textContent = t.name;
  const s = document.createElement('small'); s.textContent = t.blurb;
  box.append(b, s); label.append(input, box); tpls.append(label);
}
const swatches = $('swatches');
for (const a of ACCENTS) {
  const label = document.createElement('label');
  const input = Object.assign(document.createElement('input'), { type: 'radio', name: 'accent', value: a, ariaLabel: a });
  input.setAttribute('aria-label', a);
  input.onchange = () => { spec.accent = a; draw(); };
  const dot = document.createElement('span'); dot.style.background = SWATCH[a];
  label.append(input, dot); swatches.append(label);
}

// ---------- preview ----------
let timer;
const draw = () => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    $('empty').hidden = !!spec;
    if (spec) $('preview').srcdoc = renderSite(spec, '');
  }, 120);
};
const show = (next, note) => {
  spec = normalizeSpec(next, template);
  template = spec.template;
  document.querySelector(`input[name=tpl][value=${template}]`).checked = true;
  $('edit').hidden = false;
  $('note').hidden = !note; $('note').textContent = note || '';
  $('f-title').value = spec.title; $('f-head').value = spec.hero.headline; $('f-sub').value = spec.hero.sub;
  document.querySelector(`input[name=accent][value=${spec.accent}]`).checked = true;
  if (!$('slug').value) $('slug').value = cleanSlug(spec.title);
  checkSlug();
  draw();
};
$('f-title').oninput = e => { spec.title = e.target.value; draw(); };
$('f-head').oninput = e => { spec.hero.headline = e.target.value; draw(); };
$('f-sub').oninput = e => { spec.hero.sub = e.target.value; draw(); };

// ---------- asking Aurora ----------
const ask = async extra => {
  if (busy) return;
  if (!signedIn()) { stash(); window.AuroraAccount.signIn('bar'); return; }
  busy = true; $('build').disabled = $('tweak-btn').disabled = true;
  say($('status'), 'Aurora is writing your site…');
  try {
    const out = await api({ action: 'generate', prompt: $('prompt').value, template, ...extra });
    show(out.spec, out.note);
    say($('status'), out.source === 'aurora' ? 'Done. Edit anything on the left.' : 'Built from a template (Aurora was unavailable).', out.source === 'aurora' ? 'good' : '');
  } catch (e) {
    if (e.status === 401) { say($('status'), 'Please sign in again.', 'bad'); refresh(); } else say($('status'), e.message, 'bad');
  } finally { busy = false; $('build').disabled = $('tweak-btn').disabled = false; }
};
$('build').onclick = () => ask({});
$('tweak-btn').onclick = () => { const instruction = $('tweak').value.trim(); if (instruction && spec) ask({ previous: spec, instruction }).then(() => { $('tweak').value = ''; }); };
$('tweak').onkeydown = e => { if (e.key === 'Enter') $('tweak-btn').click(); };

// ---------- publishing ----------
let checkTimer;
const checkSlug = () => {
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
};
$('slug').oninput = checkSlug;
$('publish').onclick = async () => {
  if (!spec || busy) return;
  const slug = cleanSlug($('slug').value);
  const problem = slugProblem(slug);
  if (problem) { say($('pub-status'), problem, 'bad'); return; }
  if (!signedIn()) { stash(); window.AuroraAccount.signIn('bar'); return; }
  $('publish').disabled = true; say($('pub-status'), 'Publishing…');
  try {
    const out = await api({ action: 'publish', slug, spec });
    editing = slug;
    $('pub-status').className = 'status good';
    $('pub-status').replaceChildren('Live: ', Object.assign(document.createElement('a'), { href: out.url, target: '_blank', rel: 'noopener', textContent: out.url.replace('https://', '') }));
    loadMine();
  } catch (e) { say($('pub-status'), e.message, 'bad'); } finally { $('publish').disabled = false; }
};

// ---------- my sites ----------
async function loadMine() {
  if (!signedIn()) { $('mine').hidden = true; return; }
  try {
    const { sites } = await api({ action: 'mine' });
    const list = $('mine-list'); list.replaceChildren();
    $('mine').hidden = !sites.length;
    for (const s of sites) {
      const li = document.createElement('li');
      const a = Object.assign(document.createElement('a'), { href: `/${s.slug}`, target: '_blank', rel: 'noopener', textContent: `auroraprime.co.ke/${s.slug}` });
      const edit = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Edit' });
      edit.onclick = async () => { try { const out = await api({ action: 'load', slug: s.slug }); editing = s.slug; $('slug').value = s.slug; show(out.spec, ''); window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { say($('status'), e.message, 'bad'); } };
      const del = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Remove' });
      del.onclick = async () => { if (!confirm(`Remove auroraprime.co.ke/${s.slug}? This cannot be undone.`)) return; try { await api({ action: 'remove', slug: s.slug }); loadMine(); } catch (e) { say($('status'), e.message, 'bad'); } };
      li.append(a, edit, del); list.append(li);
    }
  } catch { /* offline or signed out */ }
}

// ---------- start ----------
function refresh() { $('gate').hidden = signedIn(); loadMine(); }
$('gate-btn').onclick = () => { stash(); window.AuroraAccount.signIn('bar'); };
(() => {
  let draft = null;
  try { draft = JSON.parse(sessionStorage.getItem(DRAFT)); sessionStorage.removeItem(DRAFT); } catch { /* none */ }
  const q = new URLSearchParams(location.search).get('q');
  const start = q || draft?.prompt;
  if (draft?.template && Object.hasOwn(TEMPLATES, draft.template)) { template = draft.template; document.querySelector(`input[name=tpl][value=${template}]`).checked = true; }
  if (start) $('prompt').value = start.slice(0, 600);
  if (q) history.replaceState(null, '', location.pathname);
  refresh();
  window.AuroraAccount?.onChange(refresh);
  // coming back from sign-in (or from the home page bar) with a description: go straight to writing
  if (start && signedIn()) ask({});
})();
