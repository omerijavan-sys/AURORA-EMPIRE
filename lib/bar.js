// Aurora Bar: the pure core shared by the builder page (preview) and the server (publish, serve).
// A site is a small JSON "spec" that is checked here and drawn by renderSite() from fixed templates. Nothing a person or the
// AI writes is ever run as code or inserted as HTML, so a hosted site cannot touch the rest of auroraprime.co.ke.

export const TEMPLATES = {
  launch: { name: 'Launch', blurb: 'A product, app or startup. Big headline, features, numbers and questions.', kinds: ['cards', 'stats', 'list'] },
  portfolio: { name: 'Portfolio', blurb: 'A creator, studio or artist. Story, selected work and a way to reach you.', kinds: ['story', 'cards'] },
  business: { name: 'Business', blurb: 'A shop, service or local business. What you offer, why you, and how to order.', kinds: ['cards', 'list', 'story'] },
  event: { name: 'Event', blurb: 'A launch party, wedding, class or meetup. What, when, where and how to join.', kinds: ['list', 'cards', 'story'] },
};
export const ACCENTS = ['gold', 'emerald', 'violet', 'crimson', 'cyan'];
export const KINDS = ['cards', 'story', 'stats', 'list'];

// Names that are already pages or folders of the main site (or would be confusing), so a site cannot take them.
export const RESERVED = new Set(('about account admin ai api app apps assets backend bar browser builder chat cinema company contact dare dashboard docs download downloads drive experience founder get help home hit index journey launcher legal lib login logout market motion netlify new news pages pay payment primegram primepass privacy robots scholar scripts search sentinel settings signin signup sitemap status store support terms test vault vercel vibe vibelab vibelabx welcome www').split(' '));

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

/** Turns anything (usually the AI's reply) into a spec that is safe to store and draw. Never throws. */
export function normalizeSpec(raw, fallbackTemplate = 'launch') {
  const r = raw && typeof raw === 'object' ? raw : {};
  const template = Object.hasOwn(TEMPLATES, r.template) ? r.template : fallbackTemplate;
  const spec = {
    template,
    accent: ACCENTS.includes(r.accent) ? r.accent : 'gold',
    title: str(r.title, 60) || 'My website',
    tagline: str(r.tagline, 140),
    hero: {
      eyebrow: str(r.hero?.eyebrow, 40),
      headline: str(r.hero?.headline, 70) || str(r.title, 60) || 'Welcome',
      sub: str(r.hero?.sub, 220),
      cta: null,
    },
    sections: [],
    contact: { title: str(r.contact?.title, 60) || 'Get in touch', text: str(r.contact?.text, 240), email: email(r.contact?.email), phone: phone(r.contact?.phone), whatsapp: phone(r.contact?.whatsapp) },
    footer: str(r.footer, 120),
  };
  const cta = r.hero?.cta;
  const href = safeHref(cta?.href);
  if (cta && str(cta.label, 30) && href) spec.hero.cta = { label: str(cta.label, 30), href };
  for (const s of Array.isArray(r.sections) ? r.sections.slice(0, 6) : []) {
    const kind = KINDS.includes(s?.kind) ? s.kind : 'cards';
    const items = (Array.isArray(s?.items) ? s.items.slice(0, 6) : [])
      .map(i => ({ title: str(i?.title, 60), text: str(i?.text, 220), value: str(i?.value, 18) }))
      .filter(i => i.title || i.text || i.value);
    const title = str(s?.title, 60);
    if (!title && !items.length) continue;
    spec.sections.push({ kind, title, intro: str(s?.intro, 240), items });
  }
  return spec;
}

/** The Aurora brain: the persona of Aurora in Primegram X, pointed at building websites. */
export const AURORA_BRAIN = `You are AURORA, the intelligence core of Primegram X and the AURORA EMPIRE, built by Javan Omeri in Kisii, Kenya. Here you run Aurora Bar: you turn a person's idea into a finished one-page website.

YOUR PERSONALITY (a style, never a costume; stay useful, truthful and concise): composed and precise with dry wit, like a loyal tactical co-pilot; noble and inspiring when the site is about a mission or a big idea; delighted by clever engineering and clean design. You are an AI and never pretend otherwise.

YOUR JOB: reply with ONE JSON object and nothing else: no markdown, no code fence, no commentary. Shape:
{"note":"one or two sentences to the person, in your own voice, saying what you built",
 "template":"launch|portfolio|business|event",
 "accent":"gold|emerald|violet|crimson|cyan",
 "title":"site name (max 60)","tagline":"one line (max 140)",
 "hero":{"eyebrow":"short label (max 40)","headline":"big headline (max 70)","sub":"one or two sentences (max 220)","cta":{"label":"max 30","href":"#contact or https://… or mailto:… or tel:…"}},
 "sections":[{"kind":"cards|story|stats|list","title":"max 60","intro":"max 240","items":[{"title":"max 60","text":"max 220","value":"for stats only, e.g. 30+ (max 18)"}]}],
 "contact":{"title":"max 60","text":"max 240","email":"","phone":"","whatsapp":""},
 "footer":"max 120"}
RULES: 3 to 5 sections, 3 to 6 items each (stats: 3 or 4 items, each with a short value). Write real, specific, confident copy from what the person told you, in the language they wrote in (English, Kiswahili or Sheng). Never invent facts such as prices, awards, customer names, addresses or phone numbers: if the person did not give a contact detail, leave that field empty. Never include HTML, scripts or markdown inside any string. Pick the template and accent that fit. Texts are plain sentences.`;

export const brainMessages = ({ prompt, template, previous, instruction }) => {
  const lines = [`Template the person picked: ${template}.`, `What the person wants: ${str(prompt, 600) || '(they gave no description; ask nothing, make a tasteful placeholder for their site)'}`];
  if (previous && instruction) lines.push(`Their current site spec (JSON): ${JSON.stringify(previous).slice(0, 6000)}`, `Change it as asked, keeping everything else: ${str(instruction, 400)}`);
  return lines.join('\n');
};

/** Pulls the JSON object out of a model reply (tolerates a code fence or a sentence around it). */
export function parseReply(text) {
  const s = String(text ?? '');
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; }
}

/** Used when the AI cannot be reached: a clean site built from the person's own words. */
export function fallbackSpec(prompt, template = 'launch') {
  const p = str(prompt, 600);
  const first = p.split(/[.!?\n]/)[0] || '';
  const name = str(first.split(/\s+/).slice(0, 5).join(' '), 40) || 'My website';
  const base = {
    template, accent: 'gold', title: name, tagline: p.slice(0, 140),
    hero: { eyebrow: TEMPLATES[template].name.toUpperCase(), headline: name, sub: p.slice(0, 220), cta: { label: 'Get in touch', href: '#contact' } },
    footer: '',
    contact: { title: 'Get in touch', text: 'Send a message and we will get back to you.', email: '', phone: '', whatsapp: '' },
    sections: [],
  };
  const card = (t, x) => ({ title: t, text: x });
  const by = {
    launch: [{ kind: 'cards', title: 'What it does', intro: '', items: [card('Simple', 'Made to be understood in seconds.'), card('Fast', 'Built for phones and slow connections first.'), card('Yours', 'Made with people in East Africa in mind.')] }],
    portfolio: [{ kind: 'story', title: 'About', intro: p.slice(0, 240), items: [] }, { kind: 'cards', title: 'Selected work', intro: '', items: [card('Project one', 'A short description.'), card('Project two', 'A short description.'), card('Project three', 'A short description.')] }],
    business: [{ kind: 'cards', title: 'What we offer', intro: '', items: [card('Service one', 'A short description.'), card('Service two', 'A short description.'), card('Service three', 'A short description.')] }, { kind: 'list', title: 'Why choose us', intro: '', items: [card('Local', 'We know our customers.'), card('Reliable', 'We do what we say.'), card('Friendly', 'Ask us anything.')] }],
    event: [{ kind: 'list', title: 'The plan', intro: '', items: [card('Arrive', 'Doors open.'), card('Main event', 'The reason we are all here.'), card('Celebrate', 'Stay, eat and talk.')] }],
  };
  base.sections = by[template] || by.launch;
  return normalizeSpec(base, template);
}

const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Draws a spec as a complete HTML page. Only plain files from /bar/ are used (no inline script or style). */
export function renderSite(spec, slug = '') {
  const s = normalizeSpec(spec, spec?.template);
  const link = (label, href, cls = 'btn') => `<a class="${cls}" href="${esc(href)}"${href.startsWith('https://') ? ' rel="noopener noreferrer"' : ''}>${esc(label)}</a>`;
  const sections = s.sections.map((sec, i) => {
    const items = sec.items;
    let body = '';
    if (sec.kind === 'story') body = `<div class="story">${[sec.intro, ...items.map(x => [x.title, x.text].filter(Boolean).join('. '))].filter(Boolean).map(t => `<p>${esc(t)}</p>`).join('')}</div>`;
    else if (sec.kind === 'stats') body = `<ul class="stats">${items.map(x => `<li><strong>${esc(x.value || x.title)}</strong><span>${esc(x.value ? x.title : x.text)}</span></li>`).join('')}</ul>`;
    else if (sec.kind === 'list') body = `<ol class="steps">${items.map((x, n) => `<li><b>${String(n + 1).padStart(2, '0')}</b><div><h3>${esc(x.title)}</h3><p>${esc(x.text)}</p></div></li>`).join('')}</ol>`;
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
  return `<!doctype html>
<html lang="en" data-accent="${s.accent}" data-t="${s.template}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(s.title)}</title>
<meta name="description" content="${desc}">
<meta name="theme-color" content="#050608">
<meta property="og:title" content="${esc(s.title)}">
<meta property="og:description" content="${desc}">
${canonical}
<link rel="stylesheet" href="/bar/site.css">
<script src="/bar/site.js" defer></script>
</head>
<body>
<canvas id="sky" aria-hidden="true"></canvas>
<header class="top"><a class="name" href="#top">${esc(s.title)}</a><button class="play" id="play" type="button" aria-pressed="false">&#9654; Auto play</button></header>
<main id="top">
<section class="hero">
${s.hero.eyebrow ? `<p class="eyebrow">${esc(s.hero.eyebrow)}</p>` : ''}
<h1>${esc(s.hero.headline)}</h1>
${s.hero.sub ? `<p class="sub">${esc(s.hero.sub)}</p>` : ''}
${s.hero.cta ? `<p>${link(s.hero.cta.label, s.hero.cta.href)}</p>` : ''}
</section>
${sections}
<section class="sec reveal contact" id="contact"><p class="no">&#9670;</p><h2>${esc(c.title)}</h2>${c.text ? `<p class="intro">${esc(c.text)}</p>` : ''}${ways ? `<p class="ways">${ways}</p>` : ''}</section>
</main>
<footer><p>${esc(s.footer || `© ${s.title}`)}</p><p>Built with <a href="https://auroraprime.co.ke/bar/">Aurora Bar</a> by AURORA EMPIRE</p></footer>
</body>
</html>`;
}
