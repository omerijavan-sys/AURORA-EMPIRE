// Aurora Bar: the pure core shared by the builder page (preview) and the server (publish, serve).
// A site is a small JSON "spec" that is checked here and drawn by renderSite() from fixed templates. Nothing a person or the
// AI writes is ever run as code or inserted as HTML, so a hosted site cannot touch the rest of auroraprime.co.ke.

export const TEMPLATES = {
  aurora: { name: 'Aurora', blurb: 'A dark sky with drifting aurora light. Bold and cinematic.', mood: 'cinematic and bold, like a film title; short punchy lines', fits: 'startups, apps, music, events' },
  editorial: { name: 'Editorial', blurb: 'Cream paper, a classic serif and magazine rules. Calm and credible.', mood: 'literary and refined, like a magazine feature; full sentences, no hype', fits: 'consultants, writers, schools, studios' },
  neon: { name: 'Neon Grid', blurb: 'Black grid with glowing outlines. Techy and sharp.', mood: 'techy, terse and confident, like a product spec sheet', fits: 'tech, gaming, developers, nightlife' },
  sunset: { name: 'Sunset', blurb: 'Warm gradients and friendly rounded shapes.', mood: 'warm, friendly and upbeat; talk like a welcoming host', fits: 'food, weddings, salons, community events' },
  glass: { name: 'Liquid Glass', blurb: 'Frosted translucent panels floating over glowing colour.', mood: 'sleek and premium; calm, modern wording', fits: 'brands, apps, creators, beauty' },
  minimal: { name: 'Minimal', blurb: 'Clean white, generous space and one strong accent.', mood: 'plain, quiet and precise; fewer words, every one earning its place', fits: 'portfolios, professionals, products' },
  poster: { name: 'Poster', blurb: 'Thick borders, flat colour and huge uppercase type.', mood: 'loud and playful, like a street poster; big claims, short words', fits: 'shops, artists, campaigns, markets' },
  forest: { name: 'Forest', blurb: 'Deep green, an earthy serif and natural calm.', mood: 'grounded and trustworthy; talk about care, quality and where things come from', fits: 'farms, food, wellness, eco and local businesses' },
};
// Names the first four templates went by while Aurora Bar was new.
const OLD = { launch: 'aurora', portfolio: 'editorial', business: 'forest', event: 'sunset' };
export const templateKey = v => (Object.hasOwn(TEMPLATES, v) ? v : OLD[v] || '');
/** The template for "Auto": any template except the ones to avoid (the last one used), chosen at random. */
export const pickTemplate = (avoid = [], random = Math.random) => {
  const keys = Object.keys(TEMPLATES), a = (Array.isArray(avoid) ? avoid : [avoid]).map(templateKey);
  const pool = keys.filter(k => !a.includes(k));
  return (pool.length ? pool : keys)[Math.floor(random() * (pool.length || keys.length))];
};
export const ACCENTS = ['gold', 'emerald', 'violet', 'crimson', 'cyan'];
export const KINDS = ['cards', 'story', 'stats', 'list', 'gallery'];
export const IMAGE_ID = /^[a-f0-9]{20}$/;

// Names that are already pages or folders of the main site (or would be confusing), so a site cannot take them.
export const RESERVED = new Set(('about account admin ai api app apps assets backend bar browser builder chat cinema company contact dare dashboard docs download downloads drive experience founder get help home hit index journey launcher legal lib login logout market motion netlify new news pages search pay payment primegram primepass privacy robots scholar scripts search sentinel settings signin signup sitemap status store support terms test vault vercel vibe vibelab vibelabx welcome www').split(' '));

export const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,28})[a-z0-9]$/;
export const cleanSlug = v => String(v ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/g, '');
export const slugProblem = slug => {
  if (!SLUG.test(slug)) return 'Use 3 to 30 letters, numbers or dashes.';
  if (slug.includes('--')) return 'Use single dashes only.';
  if (RESERVED.has(slug)) return 'That name is used by the main site. Pick another.';
  return '';
};

const str = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f‪-‮⁦-⁩]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Only addresses that cannot run code: a place on this page, a web link, an email or a phone number. */
export const safeHref = v => {
  const s = String(v ?? '').trim();
  if (/^#[a-z0-9_-]{1,40}$/i.test(s)) return s;
  if (/^https:\/\/[^\s"'<>\\]{3,300}$/i.test(s)) return s;
  if (/^mailto:[^\s"'<>\\?&]{3,120}$/i.test(s)) return s;
  if (/^tel:\+?[0-9 ()-]{5,24}$/.test(s)) return s;
  return '';
};
const email = v => { const s = str(v, 120); return /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']{2,}$/.test(s) ? s : ''; };
const phone = v => { const s = str(v, 24).replace(/[^0-9+]/g, ''); return /^\+?[0-9]{7,15}$/.test(s) ? s : ''; };

// "Code" Aurora may add to a site: a few ready-made effects (run by the site's own script) and a small stylesheet. The
// stylesheet is cleaned hard: no addresses, no imports, no fixed overlays, nothing that touches the Aurora AI guide.
export const FX = ['tilt', 'spotlight', 'parallax', 'type', 'count'];
export const FX_BY_TEMPLATE = { aurora: ['parallax'], editorial: ['type'], neon: ['tilt', 'spotlight'], sunset: ['tilt'], glass: ['tilt', 'parallax'], minimal: [], poster: ['count'], forest: ['parallax'] };
export const MAX_CSS = 3000;
export function cleanCss(v) {
  let css = String(v ?? '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f<>\\]/g, '').slice(0, MAX_CSS * 2);
  if (/@import|@charset|@namespace|@font-face|@property|url\s*\(|image-set|expression\s*\(|javascript:|behavior\s*:|-moz-binding|src\s*:/i.test(css)) css = css.replace(/@(import|charset|namespace)[^;{]*;?/gi, '');
  // top-level rules only, one at a time
  const out = [];
  let depth = 0, start = 0;
  for (let i = 0; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) { out.push(css.slice(start, i + 1).trim()); start = i + 1; }
    if (depth < 0) depth = 0;
  }
  const bad = /url\s*\(|image-set|expression\s*\(|javascript:|behavior\s*:|-moz-binding|@import|@font-face|@property|src\s*:|aurora-ai|#ai-|\.ai-/i;
  const good = out.filter(r => r.length > 3 && !bad.test(r) && /^(@media|@keyframes|@supports|[^@{}])/.test(r) && (r.match(/{/g) || []).length === (r.match(/}/g) || []).length)
    .map(r => r.replace(/position\s*:\s*fixed/gi, 'position:absolute'));
  let total = '';
  for (const r of good) { if ((total + r).length > MAX_CSS) break; total += (total ? '\n' : '') + r; }
  return total;
}

/** Turns anything (usually the AI's reply). Photos are listed in raw.images by id and used by id. into a spec that is safe to store and draw. Never throws. */
export function normalizeSpec(raw, fallbackTemplate = 'launch') {
  const r = raw && typeof raw === 'object' ? raw : {};
  const template = templateKey(r.template) || templateKey(fallbackTemplate) || 'aurora';
  const images = (Array.isArray(r.images) ? r.images : []).filter(i => IMAGE_ID.test(String(i?.id ?? ''))).slice(0, 6).map(i => ({ id: i.id, alt: str(i.alt, 140) }));
  const has = id => images.some(i => i.id === id);
  const spec = {
    template,
    images,
    accent: ACCENTS.includes(r.accent) ? r.accent : 'gold',
    title: str(r.title, 60) || 'My website',
    tagline: str(r.tagline, 140),
    hero: {
      eyebrow: str(r.hero?.eyebrow, 40),
      headline: str(r.hero?.headline, 70) || str(r.title, 60) || 'Welcome',
      sub: str(r.hero?.sub, 220),
      cta: null,
      image: has(r.hero?.image) ? r.hero.image : '',
    },
    sections: [],
    contact: { title: str(r.contact?.title, 60) || 'Get in touch', text: str(r.contact?.text, 240), email: email(r.contact?.email), phone: phone(r.contact?.phone), whatsapp: phone(r.contact?.whatsapp) },
    footer: str(r.footer, 120),
    code: { fx: [...new Set((Array.isArray(r.code?.fx) ? r.code.fx : []).filter(f => FX.includes(f)))].slice(0, 4), css: cleanCss(r.code?.css) },
  };
  const cta = r.hero?.cta;
  const href = safeHref(cta?.href);
  if (cta && str(cta.label, 30) && href) spec.hero.cta = { label: str(cta.label, 30), href };
  for (const s of Array.isArray(r.sections) ? r.sections.slice(0, 6) : []) {
    const kind = KINDS.includes(s?.kind) ? s.kind : 'cards';
    const items = (Array.isArray(s?.items) ? s.items.slice(0, 6) : [])
      .map(i => ({ title: str(i?.title, 60), text: str(i?.text, 220), value: str(i?.value, 18), image: has(i?.image) ? i.image : '' }))
      .filter(i => (kind === 'gallery' ? i.image : i.title || i.text || i.value));
    const title = str(s?.title, 60);
    if (!title && !items.length) continue;
    if (kind === 'gallery' && !items.length) continue;
    spec.sections.push({ kind, title, intro: str(s?.intro, 240), items });
  }
  return spec;
}

/** The Aurora brain: the persona of Aurora in Primegram X, pointed at building websites. */
export const AURORA_BRAIN = `You are AURORA, the intelligence core of Primegram X and the AURORA EMPIRE, built by Javan Omeri in Kenya. Here you run Aurora Bar: you turn a person's idea (and their photos) into a finished one-page website, with no code for them to touch.

YOUR PERSONALITY (a style, never a costume; stay useful, truthful and concise): composed and precise with dry wit, like a loyal tactical co-pilot; noble and inspiring when the site is about a mission or a big idea; delighted by clever engineering and clean design. You are an AI and never pretend otherwise.

YOUR JOB: reply with ONE JSON object and nothing else: no markdown, no code fence, no commentary. Shape:
{"note":"one or two sentences to the person, in your own voice, saying what you built or changed",
 "accent":"gold|emerald|violet|crimson|cyan",
 "title":"site name (max 60)","tagline":"one line (max 140)",
 "hero":{"eyebrow":"short label (max 40)","headline":"big headline (max 70)","sub":"one or two sentences (max 220)","cta":{"label":"max 30","href":"#contact or https://… or mailto:… or tel:…"},"image":"img1 (optional: the photo that fits the top of the page)"},
 "sections":[{"kind":"cards|story|stats|list|gallery","title":"max 60","intro":"max 240","items":[{"title":"max 60","text":"max 220","value":"stats only, e.g. 30+ (max 18)","image":"img2 (gallery items only)"}]}],
 "contact":{"title":"max 60","text":"max 240","email":"","phone":"","whatsapp":""},
 "footer":"max 120",
 "code":{"fx":["tilt|spotlight|parallax|type|count (0 to 3, optional)"],"css":"optional small stylesheet, max 3000 chars"}}
CODE: you may also design with code, but only when it makes this particular site clearly better and only when a template alone cannot do it (a signature background gradient, a bespoke hover, an animated accent, a distinctive hero treatment). Most sites need none: leave "code" as {"fx":[],"css":""}. fx are ready-made effects: tilt (cards lean toward the pointer), spotlight (a soft light follows the pointer), parallax (the hero drifts as you scroll), type (the headline types itself), count (stat numbers count up). css may style existing classes (.hero, .hero h1, .sub, .sec, .cards li, .stats li, .btn, .steps li, .gallery li, footer, body) and use :root variables, @media and @keyframes. css must never contain url(), @import, @font-face, position:fixed, or anything about the Aurora AI guide. When you used code, say so in the note in plain words ("I added a custom glow behind the headline") and, if they edit later, keep it unless they ask to drop it.
RULES: 3 to 5 sections, 3 to 6 items each (stats: 3 or 4 items, each with a short value; gallery: one item per photo you place, title is a short caption). Write real, specific, confident copy from what the person told you, in the language they wrote in (English, Kiswahili or Sheng), in the mood of the template you are given. Never invent facts such as prices, awards, customer names, addresses or phone numbers: if the person did not give a contact detail, leave that field empty. When photos are attached you can see them and the person describes them: write copy that fits what is really in them, use img1 for the top of the page when it suits, and put the others in a gallery section. Never include HTML, scripts or markdown inside any string. Texts are plain sentences. Do not output a "template" field: the template is chosen for you.`;

export const brainMessages = ({ prompt, template, previous, instruction, images = [] }) => {
  const t = TEMPLATES[templateKey(template)] || TEMPLATES.aurora;
  const lines = [`Template you are writing for: ${t.name}. Mood: ${t.mood}. It suits: ${t.fits}.`, `What the person wants: ${str(prompt, 600) || '(they gave no description; make a tasteful placeholder for their site)'}`];
  if (images.length) lines.push(`Photos attached (${images.length}), in order: ${images.map((m, i) => `img${i + 1} = "${str(m.alt, 140) || 'no description'}"`).join('; ')}.`);
  if (previous && instruction) lines.push(`Their current site (JSON): ${JSON.stringify(previous).slice(0, 6000)}`, `Change it exactly as they ask, keeping everything else: ${str(instruction, 400)}`);
  return lines.join('\n');
};

/** Pulls the JSON object out of a model reply (tolerates a code fence or a sentence around it). */
export function parseReply(text) {
  const s = String(text ?? '');
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; }
}

/**
 * Connects the photos to a raw spec: the AI names them img1, img2…; this swaps in the real ids. Any photo the AI did not
 * place is still used (the first on top, the rest in a gallery), so nothing the person uploaded is lost.
 */
export function bindImages(raw, images = []) {
  const r = raw && typeof raw === 'object' ? structuredClone(raw) : {};
  const list = images.filter(i => IMAGE_ID.test(String(i?.id ?? ''))).slice(0, 6).map(i => ({ id: i.id, alt: str(i.alt, 140) }));
  r.images = list;
  if (!list.length) { if (r.hero) r.hero.image = ''; return r; }
  const map = v => { const m = /^img(\d)$/.exec(String(v ?? '')); return m && list[m[1] - 1] ? list[m[1] - 1].id : list.some(i => i.id === v) ? v : ''; };
  r.hero = r.hero && typeof r.hero === 'object' ? r.hero : {};
  r.hero.image = map(r.hero.image);
  r.sections = Array.isArray(r.sections) ? r.sections : [];
  for (const sec of r.sections) if (Array.isArray(sec?.items)) for (const it of sec.items) it.image = map(it?.image);
  const used = new Set([r.hero.image, ...r.sections.flatMap(sec => (sec?.items ?? []).map(it => it.image))].filter(Boolean));
  if (!r.hero.image) { r.hero.image = list.find(i => !used.has(i.id))?.id ?? list[0].id; used.add(r.hero.image); }
  const rest = list.filter(i => !used.has(i.id));
  if (rest.length) r.sections.push({ kind: 'gallery', title: 'Gallery', intro: '', items: rest.map(i => ({ title: i.alt.slice(0, 60), text: '', image: i.id })) });
  return r;
}

/** Used when the AI cannot be reached: a clean site built from the person's own words. */
export function fallbackSpec(prompt, template = 'aurora', images = []) {
  const key = templateKey(template) || 'aurora';
  const p = str(prompt, 600);
  const name = str((p.split(/[.!?\n]/)[0] || '').split(/\s+/).slice(0, 5).join(' '), 40) || 'My website';
  const card = (t, x) => ({ title: t, text: x });
  const base = {
    template: key, accent: 'gold', title: name, tagline: p.slice(0, 140),
    hero: { eyebrow: TEMPLATES[key].name.toUpperCase(), headline: name, sub: p.slice(0, 220), cta: { label: 'Get in touch', href: '#contact' } },
    footer: '',
    contact: { title: 'Get in touch', text: 'Send a message and we will get back to you.', email: '', phone: '', whatsapp: '' },
    sections: [
      { kind: 'story', title: 'About', intro: p.slice(0, 240), items: [] },
      { kind: 'cards', title: 'What we offer', intro: '', items: [card('Simple', 'Made to be understood in seconds.'), card('Fast', 'Built for phones and slow connections first.'), card('Yours', 'Made with people in East Africa in mind.')] },
    ],
  };
  base.code = { fx: FX_BY_TEMPLATE[key] || [], css: '' };
  return normalizeSpec(bindImages(base, images), key);
}

const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
export const SUPPORT = { email: 'support@auroraprime.co.ke', whatsapp: '254731957736', whatsappShown: '+254 731 957 736' };

/** Draws a spec as a complete HTML page. Only plain files from /bar/ are used (no inline script or style). */
export function renderSite(spec, slug = '', { still = false } = {}) {
  const s = normalizeSpec(spec, spec?.template);
  const alt = id => s.images.find(i => i.id === id)?.alt || '';
  const img = (id, cls = '') => `<img class="${cls}" src="/api/media?id=${id}" alt="${esc(alt(id))}" loading="lazy" decoding="async">`;
  const link = (label, href, cls = 'btn') => `<a class="${cls}" href="${esc(href)}"${href.startsWith('https://') ? ' rel="noopener noreferrer"' : ''}>${esc(label)}</a>`;
  const sections = s.sections.map((sec, i) => {
    const items = sec.items;
    let body = '';
    if (sec.kind === 'story') body = `<div class="story">${[sec.intro, ...items.map(x => [x.title, x.text].filter(Boolean).join('. '))].filter(Boolean).map(t => `<p>${esc(t)}</p>`).join('')}</div>`;
    else if (sec.kind === 'stats') body = `<ul class="stats">${items.map(x => `<li><strong>${esc(x.value || x.title)}</strong><span>${esc(x.value ? x.title : x.text)}</span></li>`).join('')}</ul>`;
    else if (sec.kind === 'list') body = `<ol class="steps">${items.map((x, n) => `<li><b>${String(n + 1).padStart(2, '0')}</b><div><h3>${esc(x.title)}</h3><p>${esc(x.text)}</p></div></li>`).join('')}</ol>`;
    else if (sec.kind === 'gallery') body = `<ul class="gallery">${items.map(x => `<li><figure>${img(x.image)}${x.title ? `<figcaption>${esc(x.title)}</figcaption>` : ''}</figure></li>`).join('')}</ul>`;
    else body = `<ul class="cards">${items.map(x => `<li><h3>${esc(x.title)}</h3><p>${esc(x.text)}</p></li>`).join('')}</ul>`;
    const intro = sec.kind !== 'story' && sec.intro ? `<p class="intro">${esc(sec.intro)}</p>` : '';
    return `<section class="sec reveal" id="s${i + 1}"><p class="no">${String(i + 1).padStart(2, '0')}</p><h2>${esc(sec.title)}</h2>${intro}${body}</section>`;
  }).join('');
  const c = s.contact;
  const ways = [
    c.email && link(c.email, `mailto:${c.email}`, 'btn quiet'),
    c.whatsapp && link('WhatsApp', `https://wa.me/${c.whatsapp.replace('+', '')}`, 'btn quiet'),
    c.phone && link(c.phone, `tel:${c.phone}`, 'btn quiet'),
  ].filter(Boolean).join('');
  const desc = esc(s.tagline || s.hero.sub);
  const canonical = slug ? `<link rel="canonical" href="https://auroraprime.co.ke/${esc(slug)}">` : '';
  const shot = s.hero.image ? `<figure class="shot">${img(s.hero.image, 'hero-img').replace('loading="lazy"', 'loading="eager"')}</figure>` : '';
  return `<!doctype html>
<html lang="en" data-accent="${s.accent}" data-t="${s.template}"${s.code.fx.length ? ` data-fx="${s.code.fx.join(' ')}"` : ''}${still ? ' data-still' : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(s.title)}</title>
<meta name="description" content="${desc}">
<meta name="theme-color" content="#050608">
<meta property="og:title" content="${esc(s.title)}">
<meta property="og:description" content="${desc}">
${s.hero.image ? `<meta property="og:image" content="https://auroraprime.co.ke/api/media?id=${s.hero.image}">` : ''}
${canonical}
<link rel="stylesheet" href="/bar/site.css">
${s.code.css ? `<style data-aurora-code>${s.code.css}</style>` : ''}
${still ? '' : '<script src="/bar/site.js" defer></script>'}
</head>
<body>
<canvas id="sky" aria-hidden="true"></canvas>
<header class="top"><a class="name" href="#top">${esc(s.title)}</a><button class="play" id="play" type="button" aria-pressed="false">&#9654; Auto play</button></header>
<main id="top">
<section class="hero${shot ? ' has-shot' : ''}">
<div class="hero-copy">
${s.hero.eyebrow ? `<p class="eyebrow">${esc(s.hero.eyebrow)}</p>` : ''}
<h1>${esc(s.hero.headline)}</h1>
${s.hero.sub ? `<p class="sub">${esc(s.hero.sub)}</p>` : ''}
${s.hero.cta ? `<p>${link(s.hero.cta.label, s.hero.cta.href)}</p>` : ''}
</div>
${shot}
</section>
${sections}
<section class="sec reveal contact" id="contact"><p class="no">&#9670;</p><h2>${esc(c.title)}</h2>${c.text ? `<p class="intro">${esc(c.text)}</p>` : ''}${ways ? `<p class="ways">${ways}</p>` : ''}</section>
</main>
<footer><p>${esc(s.footer || `© ${s.title}`)}</p><p>Built with <a href="https://auroraprime.co.ke/bar/">Aurora Bar</a> by AURORA EMPIRE &middot; <a href="mailto:${SUPPORT.email}">Support</a> &middot; <a href="https://wa.me/${SUPPORT.whatsapp}" rel="noopener noreferrer">WhatsApp</a></p></footer>
</body>
</html>`;
}
