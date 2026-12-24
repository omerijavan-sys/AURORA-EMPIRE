// The builder's preview is a srcdoc frame on this page (auroraprime.co.ke/bar/), and a srcdoc page resolves every address
// against this page. So a site's "Get started" link to "#contact", a "#" or "/" link, a form or code that sets location
// loaded the builder (or the AURORA EMPIRE home page) inside the preview instead of moving within the site.
//
// guardPreview(html) returns the preview copy with:
// - every photo, stylesheet and script address made absolute (/api/media?id=…, /bar/edit.js), so they still load;
// - <base href="about:blank">, so nothing left relative (a link, a form, location = "…") can resolve to this site at all;
// - a small script that makes links, # links, forms and location changes behave as they will on the published site:
//   "#contact" (or "/#contact", "index.html#contact") scrolls to that section, "#" and "/" go to the top, other sites open
//   in a new tab, and anything else (a page this one-page site doesn't have) stays put and tells the builder (ae-nav).
// Only the preview copy changes; the stored and published HTML stay exactly as Aura Code wrote them.

const NAV_RE = /(^|[^\w$.])((?:window|self|top|parent|document|globalThis)\s*\.\s*)?location\s*(?:\.\s*href\s*=(?!=)|\.\s*(assign|replace)\s*\(|=(?!=))/g;
/** `location.href = "x"`, `location.assign(x)`, `window.location = x` in the page's own code go through the guard instead. */
export const routeNav = code => code.replace(NAV_RE, (all, pre, _owner, method, at, src) =>
  /\b(?:var|let|const)\s*$/.test(src.slice(Math.max(0, at - 12), at + pre.length)) ? all : `${pre}__auroraLoc.${method ? `${method}(` : 'href='}`);

const GUARD = `(function(){
function jump(h){var id='';try{id=decodeURIComponent(h.replace(/^[^#]*#/,''))}catch(_){id=h.replace(/^[^#]*#/,'')}
var el=id&&(document.getElementById(id)||document.getElementsByName(id)[0]);
if(el){el.scrollIntoView({behavior:'smooth',block:'start'});return true}
if(!id||id==='top'){window.scrollTo({top:0,behavior:'smooth'});return true}return false}
function other(h){return /^(?:https?:)?\\/\\//i.test(h)&&!/^(?:https?:)?\\/\\/(?:www\\.)?auroraprime\\.co\\.ke(?:[\\/?#:]|$)/i.test(h)}
function go(h){h=h==null?'':String(h).trim();
if(/^(?:mailto|tel|sms):/i.test(h)){try{window.open(h,'_blank')}catch(_){}return}
if(/^(?:javascript|data|blob):/i.test(h))return;
if(other(h)){try{window.open(/^\\/\\//.test(h)?'https:'+h:h,'_blank','noopener')}catch(_){}return}
var local=h.replace(/^(?:https?:)?\\/\\/(?:www\\.)?auroraprime\\.co\\.ke/i,'');
if(local===''||local.charAt(0)==='#'){jump(local||'#');return}
var m=local.match(/^(?:\\.?\\/)?(?:index\\.html?)?(?:\\?[^#]*)?(#.*)?$/i);
if(m){jump(m[1]||'#');return}
try{parent.postMessage({t:'ae-nav',href:h.slice(0,200)},'*')}catch(_){}}
window.__auroraLoc={set href(v){go(v)},get href(){return location.href},assign:go,replace:go,reload:function(){location.reload()},toString:function(){return location.href}};
document.addEventListener('click',function(e){if(e.defaultPrevented||e.button)return;
var a=e.target&&e.target.closest?e.target.closest('a[href]'):null;if(!a)return;
var h=a.getAttribute('href')||'';if(/^(?:mailto|tel|sms|javascript):/i.test(h))return;
e.preventDefault();go(h)});
window.addEventListener('submit',function(e){if(e.defaultPrevented)return;var f=e.target,a=(f&&f.getAttribute('action'))||'';
if(other(a))return;e.preventDefault();if(a&&a.charAt(0)!=='#')go(a)});
var sub=HTMLFormElement.prototype.submit;HTMLFormElement.prototype.submit=function(){var a=this.getAttribute('action')||'';if(other(a))return sub.call(this);if(a&&a.charAt(0)!=='#')go(a)};
})();`;

const abs = (u, base) => { if (u == null) return u; const t = u.trim(); if (!t || /^(?:data|blob|about|javascript|mailto|tel|sms):/i.test(t) || t.startsWith('#')) return u; try { return new URL(t, base).href; } catch { return u; } };
const absCss = (css, base) => css.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (all, q, u) => `url(${q}${abs(u, base)}${q})`);

/** The preview copy of a site's HTML (see above). `base` is the address relative paths mean (this page's). */
export function guardPreview(src, base = location.href) {
  const doc = new DOMParser().parseFromString(src, 'text/html');
  for (const e of doc.querySelectorAll('[src]')) e.setAttribute('src', abs(e.getAttribute('src'), base));
  for (const e of doc.querySelectorAll('[poster]')) e.setAttribute('poster', abs(e.getAttribute('poster'), base));
  for (const e of doc.querySelectorAll('link[href]')) e.setAttribute('href', abs(e.getAttribute('href'), base));
  for (const e of doc.querySelectorAll('[srcset]')) e.setAttribute('srcset', e.getAttribute('srcset').split(',').map(part => { const [u, ...rest] = part.trim().split(/\s+/); return [abs(u, base), ...rest].join(' '); }).join(', '));
  for (const e of doc.querySelectorAll('style')) e.textContent = absCss(e.textContent, base);
  for (const e of doc.querySelectorAll('[style]')) e.setAttribute('style', absCss(e.getAttribute('style'), base));
  for (const e of doc.querySelectorAll('script:not([src])')) { const t = (e.getAttribute('type') || '').toLowerCase(); if (!t || t === 'module' || /javascript/.test(t)) e.textContent = routeNav(e.textContent); }
  for (const e of doc.querySelectorAll('*')) for (const a of [...e.attributes]) if (/^on[a-z]+$/i.test(a.name)) e.setAttribute(a.name, routeNav(a.value));
  for (const e of doc.querySelectorAll('base')) e.remove();
  const b = doc.createElement('base'); b.setAttribute('href', 'about:blank');
  const s = doc.createElement('script'); s.textContent = GUARD;
  doc.head.prepend(b, s);
  return '<!doctype html>\n' + doc.documentElement.outerHTML;
}
