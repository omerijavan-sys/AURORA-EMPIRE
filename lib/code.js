// Aura Code: real HTML, CSS and JavaScript sites, written by Aurora and checked before they go live.
// Shared by the builder (preview, tap to edit) and the server (clean, check, repair, publish, serve).
// A code site runs inside a sandbox with no access to auroraprime.co.ke (see codeCsp), so the code can be real.
import { understand } from './bar.js';

export const MAX_HTML = 120_000;
export const IMG_URL = /\/api\/media\?id=([a-f0-9]{20})/g;
const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

export const ORIGINS = ['https://auroraprime.co.ke', 'https://www.auroraprime.co.ke', 'https://aurora-empire.vercel.app'];
/** What a published code site may do. No same-origin access, no network, no framing others, no leaving by form. */
export const codeCsp = () => [
  'sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-modals',
  "default-src 'none'",
  `script-src 'unsafe-inline' ${ORIGINS.join(' ')}`,
  `style-src 'unsafe-inline' ${ORIGINS.join(' ')}`,
  `img-src ${ORIGINS.join(' ')} data: blob:`,
  'font-src data:',
  "media-src data:",
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "frame-ancestors 'self'",
].join('; ');

// ------------------------------------------------------------------ the brain
export const AURA_CODE_BRAIN = `You are AURA CODE, the web engineer inside Aurora (the AI from AURORA EMPIRE and Primegram X). You turn a person's idea, and their photos, into ONE finished, real website written in HTML, CSS and JavaScript. The person never sees code; they see a beautiful site that works.

UNDERSTAND FIRST, THEN BUILD. What the person typed is a brief, never copy. Do not put their sentence ("build me a…", "I want a website for…") anywhere on the page. Work out what the business or idea really is, who it is for, what it offers and the feeling it should give, then write the site like a skilled copywriter and designer: a short fitting name (invent one if they gave none), a strong headline, real specific offerings, how it works, honest reassurance. Never invent prices, addresses, phone numbers, awards or customer counts. Only use contact details you are given.

OUTPUT FORMAT (exactly): first one line starting with NOTE: (one or two friendly sentences saying what you built, and one thing they could ask for next), then a line containing only ---HTML---, then the complete document starting with <!doctype html>. Nothing after </html>. No markdown, no code fence.

ENGINEERING RULES (the site is checked automatically; breaking them gets your work repaired or replaced):
- One self-contained file: inline <style> and inline <script>. No external scripts, stylesheets, fonts, CDNs, iframes, forms that submit, fetch/XHR or anything that needs a server. System fonts only (a stack like "Inter", system-ui, -apple-system, "Segoe UI", sans-serif).
- Responsive and mobile first (include <meta name="viewport" content="width=device-width, initial-scale=1">), a real <title>, <meta name="description">, lang="en", semantic landmarks (header, nav, main, section, footer), good contrast, visible focus styles, prefers-reduced-motion respected.
- EVERY button and link must do something real. In-page links (#about) must point to an element that exists (give every section an id). Buttons must have behaviour: scroll to a section, open or close the mobile menu, toggle an FAQ, switch a tab, open a gallery picture larger, copy a phone number, or be a link to https:, mailto:, tel: or a https://wa.me/ number link. Never leave a decorative button that does nothing. Prefer <a> for navigation and <button type="button"> for actions wired in your script by id or data attribute.
- A working mobile menu (hamburger button toggles the nav, closes when a link is tapped), smooth scrolling, an active-section highlight, scroll reveal animations, and at least one genuinely interactive element that suits the business (a menu filter, price/size picker, FAQ accordion, gallery lightbox, before/after, countdown, tabs, order summary that builds a WhatsApp message link, and so on).
- Make it feel custom and premium: a distinct visual idea, a considered colour palette (CSS variables), generous spacing, strong typography, tasteful gradients/glass/shadows, and small delightful motion. Do not make a generic template. Vary layout between sites.
- Use the photos: they are given to you as {{img1}}, {{img2}}… placeholders. Use each photo you were given at least once, e.g. <img src="{{img1}}" alt="…">, as the hero image, in a gallery, or both, with sensible object-fit and aspect ratios. If there are no photos, use CSS art (gradients, shapes, emoji or inline SVG), never remote images.
- Contact: use only the WhatsApp, phone, email and place you are given, as real links (https://wa.me/NUMBER, tel:, mailto:) and a contact section with id="contact". If you were given none, still include the contact section with a friendly line and no fake numbers.
- The page runs in a sandbox: do not use localStorage, sessionStorage, cookies or window.top (wrap anything risky in try/catch). Keep the whole document under 22KB so it can be written in one go: tight CSS, tight JS, no repetition. Clean, readable code with short comments.

When you are asked to CHANGE an existing site, return the complete updated document (same format), keeping everything they did not ask to change, including their photos and any wording they edited.`;

export const codePrompt = ({ prompt, images = [], contact = {}, previous = '', instruction = '' }) => {
  const lines = [];
  if (previous && instruction) {
    lines.push('Their current site (complete HTML; its photos are already in it as /api/media?id=… addresses, keep them exactly):', clip2(previous, 90_000), '', `Change it exactly as they ask, keeping everything else: ${clip(instruction, 400)}`);
  } else {
    const u = understand(prompt);
    lines.push(`What the person wants (a brief, never copy it onto the page): ${clip(prompt, 600) || '(they gave no description: make a tasteful, believable placeholder business site)'}`);
    lines.push(`A first rough reading (improve on it freely): it looks like a ${u.kind} business about "${u.subject}"; a possible name is "${u.name}".`);
  }
  if (images.length) lines.push(`Photos you may use (placeholders): ${images.map((m, i) => `{{img${i + 1}}} = "${clip(m.alt, 140) || 'no description'}"`).join('; ')}. The first photo is also attached for you to look at.`);
  const c = ['whatsapp', 'phone', 'email', 'place'].filter(k => contact[k]).map(k => `${k}: ${clip(contact[k], 80)}`);
  lines.push(c.length ? `Contact details to use (real, use them exactly): ${c.join('; ')}.` : 'No contact details were given: do not invent any.');
  return lines.join('\n');
};
const clip2 = (v, n) => String(v ?? '').slice(0, n);

/** Splits the reply into a short note and the document. Null when there is no HTML in it. */
export function parseCodeReply(text) {
  let s = String(text ?? '').replace(/\r/g, '');
  s = s.replace(/```(?:html)?\n?/gi, '').replace(/```/g, '');
  const at = s.search(/<!doctype html|<html[\s>]/i);
  if (at < 0) return null;
  const head = s.slice(0, at), end = s.search(/<\/html\s*>/i);
  const html = s.slice(at, end >= 0 ? end + 7 : undefined).trim();
  const note = /NOTE:\s*([\s\S]*?)(?:\n-{3}HTML-{3}|$)/i.exec(head)?.[1] ?? '';
  return html.length > 200 ? { note: clip(note, 300), html } : null;
}

// ------------------------------------------------------------------ cleaning
/** Takes out anything the sandbox would only block anyway, so the stored site is exactly what will run. */
export function cleanHtml(raw) {
  let h = String(raw ?? '').replace(/\u0000/g, '').slice(0, MAX_HTML * 2);
  h = h.replace(/<(iframe|object|applet|frameset)\b[\s\S]*?<\/\1\s*>/gi, '').replace(/<\/?(?:base|object|embed|iframe|frame|frameset|applet)\b[^>]*>/gi, '');
  h = h.replace(/<meta\b[^>]*http-equiv\s*=\s*["']?(?:refresh|set-cookie|content-security-policy)[^>]*>/gi, '');
  h = h.replace(/<script\b[^>]*\bsrc\s*=[^>]*>[\s\S]*?<\/script>/gi, '');
  h = h.replace(/<link\b[^>]*\brel\s*=\s*["']?(?:stylesheet|preload|prefetch|modulepreload|import)[^>]*>/gi, m => (/href\s*=\s*["']?\s*(?:https?:)?\/\//i.test(m) ? '' : m));
  h = h.replace(/<form\b([^>]*)>/gi, (m, a) => `<form${a.replace(/\s(?:action|method|target|enctype)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')} onsubmit="return false">`);
  h = h.replace(/\s(href|src)\s*=\s*(["'])\s*(?:javascript|vbscript|data:text)[^"']*\2/gi, ' $1="#"');
  h = h.replace(/@import[^;]+;/gi, '');
  if (!/^\s*<!doctype html/i.test(h)) h = '<!doctype html>\n' + h.replace(/^\s*<!doctype[^>]*>/i, '');
  if (!/<meta[^>]+viewport/i.test(h)) h = h.replace(/<head[^>]*>/i, m => `${m}\n<meta name="viewport" content="width=device-width, initial-scale=1">`);
  if (!/<meta[^>]+charset/i.test(h)) h = h.replace(/<head[^>]*>/i, m => `${m}\n<meta charset="utf-8">`);
  if (!/<title[\s>]/i.test(h)) h = h.replace(/<\/head>/i, '<title>My website</title>\n</head>');
  return h.length > MAX_HTML ? h.slice(0, MAX_HTML) : h;
}

export function htmlMeta(html) {
  const title = clip(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.replace(/<[^>]+>/g, '') ?? '', 60) || 'My website';
  const m = /<meta\b[^>]*name\s*=\s*["']description["'][^>]*>/i.exec(html)?.[0] ?? '';
  const desc = clip(/content\s*=\s*"([^"]*)"|content\s*=\s*'([^']*)'/i.exec(m)?.slice(1).find(Boolean) ?? '', 140);
  return { title, tagline: desc || clip(/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1]?.replace(/<[^>]+>/g, '') ?? '', 140) };
}

// ------------------------------------------------------------------ photos
/** Swaps {{img1}} etc. for the real photo addresses. Photos the code never used are added as a gallery so none is lost. */
export function fillImages(html, images = [], { addMissing = true } = {}) {
  let h = String(html);
  images.forEach((im, i) => { h = h.split(`{{img${i + 1}}}`).join(`/api/media?id=${im.id}`); });
  h = h.replace(/\{\{img\d+\}\}/g, 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==');
  const used = new Set([...h.matchAll(IMG_URL)].map(m => m[1]));
  const unused = addMissing ? images.filter(im => !used.has(im.id)) : [];
  if (unused.length) {
    const fig = unused.map(im => `<figure style="margin:0"><img src="/api/media?id=${im.id}" alt="${esc(im.alt || '')}" loading="lazy" style="width:100%;height:100%;aspect-ratio:4/3;object-fit:cover;border-radius:14px;display:block"></figure>`).join('');
    const block = `\n<section id="gallery" style="padding:64px 20px;max-width:1100px;margin:0 auto"><h2 style="margin:0 0 20px">Gallery</h2><div style="display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr))">${fig}</div></section>\n`;
    h = /<\/main>/i.test(h) ? h.replace(/<\/main>/i, block + '</main>') : /<footer[\s>]/i.test(h) ? h.replace(/<footer[\s>]/i, m => block + m) : h.replace(/<\/body>/i, block + '</body>');
  }
  return h;
}
export const imageIds = html => [...new Set([...String(html).matchAll(IMG_URL)].map(m => m[1]))];

// ------------------------------------------------------------------ checking every button and link
const tagRe = /<(a|button|input|select|textarea|form|summary|details)\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi;
const attr = (a, n) => { const m = new RegExp(`(?:^|\\s)${n}\\s*(?:=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+)))?`, 'i').exec(a); return m ? (m[1] ?? m[2] ?? m[3] ?? '') : null; };
const ids = h => new Set([...h.matchAll(/\sid\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi)].map(m => m[1] ?? m[2] ?? m[3]));
const scripts = h => [...h.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]).join('\n');

/**
 * Looks at every link and button and says which ones would do nothing.
 * Returns { links, buttons, problems:[{type, label, ref}] }.
 */
export function lintCode(html) {
  const h = String(html);
  const have = ids(h), js = scripts(h);
  const out = { links: 0, buttons: 0, problems: [] };
  const text = (from, tag) => clip(h.slice(from, from + 400).replace(new RegExp(`<\\/${tag}>[\\s\\S]*`, 'i'), '').replace(/<[^>]+>/g, ''), 40) || tag;
  for (const m of h.matchAll(tagRe)) {
    const tag = m[1].toLowerCase(), a = m[2], at = m.index + m[0].length;
    if (tag === 'a') {
      out.links++;
      const href = (attr(a, 'href') ?? '').trim();
      const label = text(at, 'a');
      if (attr(a, 'onclick') != null || attr(a, 'data-action') != null) continue;
      if (href === '' || href === '#') { out.problems.push({ type: 'dead-link', label, ref: href, at: m.index, len: m[0].length }); continue; }
      if (href.startsWith('#')) { if (!have.has(href.slice(1))) out.problems.push({ type: 'missing-target', label, ref: href, at: m.index, len: m[0].length }); continue; }
      if (!/^(https:\/\/|mailto:|tel:|sms:)/i.test(href) && !/^(\/api\/media\?)/.test(href)) out.problems.push({ type: 'bad-link', label, ref: href, at: m.index, len: m[0].length });
    } else if (tag === 'button' || (tag === 'input' && /^(button|submit)$/i.test(attr(a, 'type') ?? ''))) {
      out.buttons++;
      const label = tag === 'button' ? text(at, 'button') : clip(attr(a, 'value') ?? 'button', 40);
      if (attr(a, 'onclick') != null || attr(a, 'data-action') != null || attr(a, 'aria-controls') != null || attr(a, 'data-target') != null || attr(a, 'data-toggle') != null || attr(a, 'form')) continue;
      const id = attr(a, 'id');
      const cls = (attr(a, 'class') ?? '').split(/\s+/).filter(Boolean);
      const wired = (id && js.includes(id)) || cls.some(c => js.includes(c)) || /querySelectorAll?\(\s*['"][^'"]*\bbutton\b/.test(js) || /document\.addEventListener\(\s*['"]click/.test(js) || /\.closest\(\s*['"][^'"]*button/.test(js);
      if (!wired) out.problems.push({ type: 'dead-button', label, ref: id ? `#${id}` : '', at: m.index, len: m[0].length });
    }
  }
  return out;
}

/** Fixes what can be fixed without asking again: bad targets, dead links and dead buttons. Returns the new HTML and what was done. */
export function repairCode(html, problems = lintCode(html).problems) {
  let h = String(html);
  const fixes = [];
  const have = ids(h);
  const sectionIds = [...h.matchAll(/<(?:section|main|footer|div)\b[^>]*\sid\s*=\s*"([^"]+)"/gi)].map(m => m[1]);
  const guess = ref => {
    const want = String(ref).replace('#', '').toLowerCase();
    return sectionIds.find(s => s.toLowerCase() === want) || sectionIds.find(s => want && (s.toLowerCase().includes(want) || want.includes(s.toLowerCase()))) || (have.has('contact') ? 'contact' : sectionIds[0] || '');
  };
  // from the end of the page to the start, so earlier positions stay valid
  for (const p of [...problems].filter(x => Number.isInteger(x.at)).sort((a, b) => b.at - a.at)) {
    const tag = h.slice(p.at, p.at + p.len);
    let fixed = tag;
    if (p.type === 'dead-button') {
      const target = have.has('contact') ? 'contact' : 'top';
      fixed = tag.replace(/\s*\/?>$/, m => ` onclick="document.getElementById('${target}')&&document.getElementById('${target}').scrollIntoView({behavior:'smooth'})"${m.trim()}`);
      fixes.push(`“${p.label}” button now scrolls to ${target === 'top' ? 'the top' : 'Contact'}.`);
    } else {
      const to = p.type === 'bad-link' ? '#top' : p.type === 'dead-link' ? (have.has('contact') ? '#contact' : '#top') : (guess(p.ref) ? `#${guess(p.ref)}` : '#top');
      fixed = /href\s*=/i.test(tag) ? tag.replace(/href\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/i, `href="${to}"`) : tag.replace(/<a\b/i, `<a href="${to}"`);
      fixes.push(p.type === 'bad-link' ? `A link to “${p.label}” was not safe, so it now goes to ${to}.` : `“${p.label}” now goes to ${to}.`);
    }
    h = h.slice(0, p.at) + fixed + h.slice(p.at + p.len);
  }
  return { html: h, fixes: fixes.reverse() };
}

/** A short, honest report for the builder. */
export function checkReport(html) {
  const first = lintCode(html);
  let h = html, fixes = [];
  if (first.problems.length) ({ html: h, fixes } = repairCode(html, first.problems));
  const after = lintCode(h);
  return { html: h, links: after.links, buttons: after.buttons, fixed: fixes, left: after.problems.map(p => `${p.type.replace('-', ' ')}: ${p.label}`), ok: after.problems.length === 0 };
}

// ------------------------------------------------------------------ leaf text (tap to edit) shared by the builder
export const LEAF_SELECTOR = 'h1,h2,h3,h4,h5,h6,p,li,a,button,span,figcaption,label,td,th,blockquote,summary,dt,dd,small,strong,em,b,i';
/** Elements whose only content is text. The builder numbers them in this order, in the preview and in the stored HTML alike. */
export function codeLeaves(doc) {
  return [...doc.body.querySelectorAll(LEAF_SELECTOR)].filter(el => {
    if (el.closest('script,style,noscript,svg,textarea,select')) return false;
    if (![...el.childNodes].every(n => n.nodeType === 3 || (n.nodeType === 1 && n.tagName === 'BR'))) return false;
    return el.textContent.trim().length > 0;
  });
}

// ------------------------------------------------------------------ the safety net
/** A complete, working site, built from what the request means. Used when Aurora's AI cannot answer. */
export function fallbackCode(prompt, images = [], contact = {}) {
  const u = understand(prompt);
  const ACC = { food: ['#f59e0b', '#7c2d12'], beauty: ['#c084fc', '#4c1d95'], fashion: ['#fb7185', '#881337'], tech: ['#22d3ee', '#0c4a6e'], farm: ['#34d399', '#064e3b'], fitness: ['#f87171', '#7f1d1d'], school: ['#60a5fa', '#1e3a8a'], events: ['#e879f9', '#581c87'], auto: ['#fbbf24', '#1f2937'], health: ['#2dd4bf', '#134e4a'], creative: ['#a78bfa', '#312e81'], general: ['#fbbf24', '#1f2937'] };
  const [a, a2] = ACC[u.kind] || ACC.general;
  const sub = u.subject, name = u.name;
  const CP = { food: ['Fresh {S}, made today.', 'Made with care and served warm. Order for yourself, the office or the whole family.', ['Our signature', 'Made the honest way, fresh every day.', 'Small batches', 'Cooked in small batches so every order arrives hot.', 'Orders and delivery', 'Collect it, or have it brought to your door.'], ['Choose', 'Pick what you want from today\'s fresh batch.', 'Message', 'Send your order by WhatsApp or call.', 'Enjoy', 'Collect it, or we bring it to you hot.']],
    general: ['Made for people like you.', 'Simple, reliable {S} from people who care how it turns out.', ['Simple', 'Easy to understand and easy to use.', 'Reliable', 'Done properly, so you can count on it.', 'Personal', 'You deal with a real person who answers.'], ['Reach out', 'Tell us what you need.', 'We get to work', 'You see progress and can ask for changes.', 'All done', 'You get exactly what you asked for.']] };
  const c = CP[u.kind] || CP.general;
  const cap = t => { const x = t.replace(/\{S\}/g, u.kind === 'food' && !/s$/.test(sub) ? sub + 's' : sub); return x[0].toUpperCase() + x.slice(1); };
  const wa = String(contact.whatsapp || '').replace(/[^0-9]/g, ''), tel = String(contact.phone || '').replace(/[^0-9+]/g, ''), mail = String(contact.email || '').trim();
  const ways = [wa && `<a class="btn" href="https://wa.me/${wa}" rel="noopener">WhatsApp us</a>`, tel && `<a class="btn ghost" href="tel:${esc(tel)}">Call ${esc(tel)}</a>`, mail && `<a class="btn ghost" href="mailto:${esc(mail)}">Email us</a>`].filter(Boolean).join('');
  const hero = images[0] ? `<img class="shot" src="{{img1}}" alt="${esc(images[0].alt || name)}">` : `<div class="art" aria-hidden="true"><i></i><i></i><i></i></div>`;
  const gal = images.slice(1).map((im, i) => `<figure><img src="{{img${i + 2}}}" alt="${esc(im.alt || '')}" loading="lazy"></figure>`).join('');
  const cards = [0, 2, 4].map(i => `<article class="card"><h3>${esc(cap(c[2][i]))}</h3><p>${esc(cap(c[2][i + 1]))}</p></article>`).join('');
  const steps = [0, 2, 4].map((n, i) => `<li><b>${i + 1}</b><div><h3>${esc(cap(c[3][n]))}</h3><p>${esc(cap(c[3][n + 1]))}</p></div></li>`).join('');
  const faq = [['How do I order?', ways ? 'Tap a button in the Contact section and send us a message.' : 'Use the Contact section below.'], ['How fast is it?', 'We reply quickly and keep you updated.'], ['Can I ask for something special?', 'Yes. Tell us what you have in mind and we will do our best.']].map(([q, an]) => `<details><summary>${esc(q)}</summary><p>${esc(an)}</p></details>`).join('');
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(name)}</title><meta name="description" content="${esc(cap(c[1]))}">
<style>
:root{--a:${a};--d:${a2};--bg:#0b0d12;--ink:#f6f7fb;--soft:#c8ccd8;--card:rgba(255,255,255,.06);--line:rgba(255,255,255,.14)}
*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:radial-gradient(1200px 600px at 80% -10%,color-mix(in srgb,var(--a) 22%,transparent),transparent),var(--bg);color:var(--ink);font:400 1.05rem/1.65 "Inter",system-ui,-apple-system,"Segoe UI",sans-serif}
a{color:inherit}h1,h2,h3{line-height:1.08;margin:0}h1{font-size:clamp(2.6rem,8vw,5.6rem);letter-spacing:-.04em}h2{font-size:clamp(1.8rem,4.5vw,3rem);letter-spacing:-.03em;margin-bottom:22px}
header{position:sticky;top:0;z-index:20;display:flex;align-items:center;justify-content:space-between;padding:14px clamp(16px,5vw,56px);background:rgba(11,13,18,.72);backdrop-filter:blur(14px);border-bottom:1px solid var(--line)}
.logo{font-weight:800;letter-spacing:.04em;text-decoration:none}nav{display:flex;gap:22px;align-items:center}nav a{text-decoration:none;color:var(--soft);font-size:.95rem}nav a:hover,nav a.on{color:var(--a)}
#menu{display:none;background:none;border:1px solid var(--line);color:var(--ink);border-radius:10px;padding:8px 12px;font-size:1rem}
.btn{display:inline-block;padding:13px 24px;border-radius:999px;background:var(--a);color:#0b0d12;font-weight:700;text-decoration:none;border:1px solid transparent;margin:0 10px 10px 0;cursor:pointer}.btn.ghost{background:transparent;color:var(--ink);border-color:var(--line)}.btn:hover{filter:brightness(1.1)}
section{padding:clamp(56px,9vw,110px) clamp(16px,5vw,56px);max-width:1180px;margin:0 auto}
.hero{display:grid;grid-template-columns:1.1fr .9fr;gap:40px;align-items:center;min-height:80vh}.eyebrow{letter-spacing:.28em;font-size:.75rem;color:var(--a);font-weight:700}.lead{color:var(--soft);font-size:1.2rem;max-width:46ch;margin:18px 0 26px}
.shot{width:100%;aspect-ratio:4/5;object-fit:cover;border-radius:28px;border:1px solid var(--line);box-shadow:0 30px 80px -30px rgba(0,0,0,.7)}.art{position:relative;aspect-ratio:4/5;border-radius:28px;border:1px solid var(--line);overflow:hidden;background:linear-gradient(160deg,var(--d),#0b0d12)}.art i{position:absolute;border-radius:50%;filter:blur(30px);background:var(--a);opacity:.55;animation:f 8s ease-in-out infinite}.art i:nth-child(1){width:55%;height:40%;left:8%;top:10%}.art i:nth-child(2){width:40%;height:30%;right:6%;top:45%;background:#fff;opacity:.2;animation-delay:-3s}.art i:nth-child(3){width:50%;height:32%;left:20%;bottom:6%;animation-delay:-5s}
@keyframes f{50%{transform:translate(18px,-22px) scale(1.12)}}
.grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(250px,1fr))}.card{padding:26px;border-radius:22px;background:var(--card);border:1px solid var(--line);transition:transform .25s,border-color .25s}.card:hover{transform:translateY(-6px);border-color:var(--a)}.card h3{margin-bottom:8px}.card p{margin:0;color:var(--soft)}
.steps{list-style:none;margin:0;padding:0;display:grid;gap:14px}.steps li{display:grid;grid-template-columns:auto 1fr;gap:18px;padding:20px;border-radius:18px;background:var(--card);border:1px solid var(--line)}.steps b{display:grid;place-items:center;width:42px;height:42px;border-radius:50%;background:var(--a);color:#0b0d12}.steps p{margin:6px 0 0;color:var(--soft)}
.gal{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr))}.gal img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:16px;display:block;cursor:zoom-in}.gal figure{margin:0}
details{border:1px solid var(--line);border-radius:14px;padding:14px 18px;margin-bottom:10px;background:var(--card)}summary{cursor:pointer;font-weight:600}details p{color:var(--soft);margin:10px 0 0}
#lb{position:fixed;inset:0;display:none;place-items:center;background:rgba(0,0,0,.85);z-index:50;padding:20px}#lb.open{display:grid}#lb img{max-width:100%;max-height:86vh;border-radius:14px}#lb button{position:absolute;top:16px;right:16px;border:1px solid var(--line);background:rgba(255,255,255,.1);color:#fff;border-radius:999px;padding:10px 16px}
footer{text-align:center;color:var(--soft);padding:34px 16px 60px;border-top:1px solid var(--line);font-size:.9rem}.reveal{opacity:0;transform:translateY(26px);transition:opacity .8s,transform .8s}.reveal.in{opacity:1;transform:none}
@media(max-width:820px){.hero{grid-template-columns:1fr;min-height:auto}#menu{display:block}nav{position:absolute;left:0;right:0;top:100%;flex-direction:column;align-items:stretch;gap:0;background:rgba(11,13,18,.96);border-bottom:1px solid var(--line);display:none}nav.open{display:flex}nav a{padding:14px 20px;border-top:1px solid var(--line)}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}html{scroll-behavior:auto}.reveal{opacity:1;transform:none}}
:focus-visible{outline:2px solid var(--a);outline-offset:3px}
</style></head>
<body id="top">
<header><a class="logo" href="#top">${esc(name)}</a><button id="menu" type="button" aria-controls="nav" aria-expanded="false" aria-label="Menu">&#9776;</button>
<nav id="nav"><a href="#about">About</a><a href="#offer">What you get</a><a href="#how">How it works</a>${images.length > 1 ? '<a href="#gallery">Gallery</a>' : ''}<a href="#faq">Questions</a><a href="#contact">Contact</a></nav></header>
<main>
<section class="hero" id="home"><div><p class="eyebrow">${esc(u.kind === 'general' ? 'WELCOME' : u.kind.toUpperCase())}</p><h1>${esc(cap(c[0]))}</h1><p class="lead">${esc(cap(c[1]))}</p><a class="btn" href="#contact">Get in touch</a><a class="btn ghost" href="#offer">See what you get</a></div>${hero}</section>
<section id="about" class="reveal"><h2>About ${esc(name)}</h2><p class="lead">${esc(name)} offers ${esc(sub)} with care for the details and respect for your time. You deal with real people who listen first and do the work properly.</p></section>
<section id="offer" class="reveal"><h2>What you get</h2><div class="grid">${cards}</div></section>
<section id="how" class="reveal"><h2>How it works</h2><ol class="steps">${steps}</ol></section>
${gal ? `<section id="gallery" class="reveal"><h2>Gallery</h2><div class="gal">${gal}</div></section>` : ''}
<section id="faq" class="reveal"><h2>Questions</h2>${faq}</section>
<section id="contact" class="reveal"><h2>Contact</h2><p class="lead">${ways ? 'Message us and we will get back to you as soon as we can.' : 'Contact details will be added here soon.'}</p>${ways}</section>
</main>
<footer>&copy; ${esc(name)}</footer>
<div id="lb" role="dialog" aria-label="Picture"><button id="lbx" type="button">Close</button><img alt=""></div>
<script>
(function(){
var nav=document.getElementById('nav'),menu=document.getElementById('menu');
menu.addEventListener('click',function(){var o=nav.classList.toggle('open');menu.setAttribute('aria-expanded',String(o));});
nav.addEventListener('click',function(e){if(e.target.closest('a')){nav.classList.remove('open');menu.setAttribute('aria-expanded','false');}});
var links=[].slice.call(nav.querySelectorAll('a')),secs=links.map(function(a){return document.querySelector(a.getAttribute('href'));});
function spy(){var y=scrollY+120,k=-1;secs.forEach(function(s,i){if(s&&s.offsetTop<=y)k=i;});links.forEach(function(a,i){a.classList.toggle('on',i===k);});}
addEventListener('scroll',spy,{passive:true});spy();
if('IntersectionObserver' in window){var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target);}});},{threshold:.12});[].forEach.call(document.querySelectorAll('.reveal'),function(r){io.observe(r);});}else{[].forEach.call(document.querySelectorAll('.reveal'),function(r){r.classList.add('in');});}
var lb=document.getElementById('lb'),lbi=lb.querySelector('img');
[].forEach.call(document.querySelectorAll('.gal img'),function(im){im.addEventListener('click',function(){lbi.src=im.src;lbi.alt=im.alt;lb.classList.add('open');});});
function close(){lb.classList.remove('open');}document.getElementById('lbx').addEventListener('click',close);lb.addEventListener('click',function(e){if(e.target===lb)close();});addEventListener('keydown',function(e){if(e.key==='Escape')close();});
})();
</script>
</body></html>`;
  return html;
}
