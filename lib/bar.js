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
export const RESERVED = new Set(('about account admin ai api app apps assets backend bar browser builder chat cinema company contact dare dashboard docs download downloads drive experience founder get help home hit index journey launcher legal lib login logout market hypecraft motion netlify new news pages search pay payment primegram primepass privacy robots scholar scripts search sentinel settings signin signup sitemap status store support terms test vault vercel vibe vibelab vibelabx welcome www').split(' '));

export const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,28})[a-z0-9]$/;
export const cleanSlug = v => String(v ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/g, '');
export const slugProblem = slug => {
  if (!SLUG.test(slug)) return 'Use 3 to 30 letters, numbers or dashes.';
  if (slug.includes('--')) return 'Use single dashes only.';
  if (RESERVED.has(slug)) return 'That name is used by the main site. Pick another.';
  return '';
};

const pos1 = v => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 50; };
const normPos = p => (p && typeof p === 'object' && (p.x != null || p.y != null) ? { x: pos1(p.x ?? 50), y: pos1(p.y ?? 50) } : null);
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

/** The words on a site a visitor of the builder can tap and edit on the page. Returns a new spec, or null for any other path. */
export const EDIT_PATH = /^(title|footer|hero\.(eyebrow|headline|sub)|contact\.(title|text)|sections\.[0-5]\.(title|intro)|sections\.[0-5]\.items\.[0-5]\.(title|text|value))$/;
export function setPath(spec, path, value) {
  if (!EDIT_PATH.test(String(path))) return null;
  const next = structuredClone(spec), keys = path.split('.');
  let o = next;
  for (const k of keys.slice(0, -1)) { o = o?.[k]; if (o == null || typeof o !== 'object') return null; }
  o[keys.at(-1)] = String(value ?? '');
  return next;
}
/** A photo's focal point (percent), as a drag on the page sets it. Returns a new spec, or null when the photo is not in it. */
export function setImagePos(spec, id, x, y) {
  if (!spec?.images?.some(i => i.id === id)) return null;
  const next = structuredClone(spec);
  next.images.find(i => i.id === id).pos = { x: pos1(x), y: pos1(y) };
  return next;
}

/** Turns anything (usually the AI's reply). Photos are listed in raw.images by id and used by id. into a spec that is safe to store and draw. Never throws. */
export function normalizeSpec(raw, fallbackTemplate = 'launch') {
  const r = raw && typeof raw === 'object' ? raw : {};
  const template = templateKey(r.template) || templateKey(fallbackTemplate) || 'aurora';
  const images = (Array.isArray(r.images) ? r.images : []).filter(i => IMAGE_ID.test(String(i?.id ?? ''))).slice(0, 6).map(i => ({ id: i.id, alt: str(i.alt, 140), ...(normPos(i.pos) ? { pos: normPos(i.pos) } : {}) }));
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

UNDERSTAND FIRST, THEN BUILD. What the person types is a brief, never copy. Never put their sentence, or any part of it ("build me a…", "I want a website for…"), on the page. Work out what the business or idea really is, who it is for, what it sells or does, where, and the feeling it should give; then write the site the way a skilled copywriter and designer would, using your own words. If they gave no name, invent a short, fitting one. Invent believable specifics (offerings, how it works, a reassuring promise) but never fake facts such as prices, addresses, phone numbers, awards or customer counts: leave contact fields empty unless they were given, and write stats as qualities ("Fresh daily", "Same-day") when you have no real numbers. Think about the visitor: what do they want in the first five seconds, and what makes them reach out?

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
  if (!(previous && instruction)) { const u = understand(prompt); lines.push(`A first, rough reading of the request (improve on it freely): it looks like a ${u.kind} business or idea about "${u.subject}"; a possible name is "${u.name}". Do not repeat the request wording on the page.`); }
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
  const list = images.filter(i => IMAGE_ID.test(String(i?.id ?? ''))).slice(0, 6).map(i => ({ id: i.id, alt: str(i.alt, 140), ...(normPos(i.pos) ? { pos: normPos(i.pos) } : {}) }));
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

// ---- Reading a request the way a person would: what is it, what is it about, what is it called? ----
const KINDS_OF = [
  ['food', /\b(samosas?|mandazi|chapati|bakery|baker|cakes?|cafe|café|coffee|restaurant|food|pizza|burgers?|chips|nyama|juice|tea|catering|caterer|snacks?|meals?|kitchen|grill|bbq|eatery|mutura|smokies|ice ?cream|sweets?|pastr(?:y|ies)|bread)\b/i],
  ['beauty', /\b(salon|barber(?:shop)?|braids?|nails?|makeup|spa|beauty|hair|lashes|massage|skincare)\b/i],
  ['fashion', /\b(clothes|clothing|fashion|shoes|sneakers|boutique|tailor|tailoring|dress(?:es)?|thrift|jewell?ery|bags?|wear|kitenge)\b/i],
  ['tech', /\b(software|app|apps|developer|startup|saas|computers?|laptops?|phones?|it support|web ?design|digital|cyber|data|ai)\b/i],
  ['farm', /\b(farm|farmers?|produce|vegetables?|fruits?|milk|eggs|avocados?|livestock|agri\w*|honey|maize|poultry|garden|nursery)\b/i],
  ['fitness', /\b(gym|fitness|trainer|yoga|workout|crossfit|sports?|football|coaching)\b/i],
  ['school', /\b(school|tuition|tutor\w*|academy|course|courses|training|college|classes|lessons|learn\w*|kindergarten)\b/i],
  ['events', /\b(events?|wedding|weddings|decor|dj|photograph\w*|party|parties|tent|mc|hire|venue)\b/i],
  ['auto', /\b(garage|cars?|mechanic|motorbike|boda|tyres?|car ?wash|auto|spare ?parts|driving)\b/i],
  ['health', /\b(clinic|pharmacy|dental|dentist|doctor|hospital|health|medical|wellness|therapy)\b/i],
  ['creative', /\b(music|artist|band|studio|film|art|artwork|designer|portfolio|writer|poet|podcast|crafts?)\b/i],
];
// What each kind of business needs to say. {S} = the subject, {Sp} = its plural form, {N} = the name.
const VOICE = {
  food: { eyebrow: 'FRESH · LOCAL · HOT', head: 'Fresh {Sp}, made today.', sub: 'Made with care and served warm. Order for yourself, the office or the whole family.', cta: 'Order now', accent: 'gold', suffix: ['Corner', 'Kitchen', 'House'],
    about: '{N} makes {Sp} the honest way: good ingredients, small batches and nothing left over from yesterday.', offer: ['The classic', 'Our signature {S}, made fresh every day.', 'Fresh every day', 'Cooked in small batches so every order arrives hot.', 'Orders and delivery', 'Collect it, or have it brought to your door.'],
    steps: ['Choose', 'Pick what you want from today\'s fresh batch.', 'Order', 'Message us on WhatsApp or call with your order.', 'Enjoy', 'Collect it, or we bring it to you hot.'], stats: ['Fresh daily', 'Small batches', 'Quick delivery'] },
  beauty: { eyebrow: 'LOOK · FEEL · SHINE', head: 'You, at your very best.', sub: 'Friendly, careful {S} services in a calm space. Book a time that suits you.', cta: 'Book a visit', accent: 'violet', suffix: ['Studio', 'Lounge', 'Touch'],
    about: '{N} is a calm place for {S}, run by people who love what they do and listen before they start.', offer: ['Signature styles', 'The looks our clients ask for most.', 'Careful hands', 'Clean tools, gentle work and no rushing.', 'Easy booking', 'Pick a time by message and we will be ready.'],
    steps: ['Message us', 'Tell us the style or service you want.', 'Pick a time', 'We confirm a slot that suits you.', 'Relax', 'Arrive, sit down and enjoy the result.'], stats: ['Clean space', 'Walk-ins welcome', 'Booked by message'] },
  fashion: { eyebrow: 'NEW IN · MADE TO WEAR', head: 'Wear something that is yours.', sub: '{S} chosen with care, for people who like to stand out and be comfortable.', cta: 'See what is new', accent: 'crimson', suffix: ['Studio', 'Collective', 'Wear'],
    about: '{N} brings you {S} with style and good fit, picked or made with real people in mind.', offer: ['New arrivals', 'Fresh pieces added every week.', 'Made to fit', 'Sizing help so you get it right the first time.', 'Easy ordering', 'Choose by message, pay simply, get it delivered.'],
    steps: ['Browse', 'See what is new and pick your favourites.', 'Message us', 'Tell us your size and the pieces you want.', 'Get it', 'Collect, or have it delivered to you.'], stats: ['New weekly', 'Sizes for all', 'Delivered'] },
  tech: { eyebrow: 'BUILT TO WORK', head: 'Technology that just works.', sub: 'Clear, dependable {S} for people who would rather get on with their day.', cta: 'Talk to us', accent: 'cyan', suffix: ['Labs', 'Works', 'Tech'],
    about: '{N} solves real problems with {S}: simple to use, honest about what it does and supported by people who answer.', offer: ['Does the job', 'Built around what you actually need.', 'Easy to start', 'No long setup, no jargon, no surprises.', 'Real support', 'A person answers when you need help.'],
    steps: ['Tell us', 'Describe what you need in your own words.', 'We build', 'We set it up and show you how it works.', 'You grow', 'We stay close as your needs change.'], stats: ['Fast setup', 'Plain language', 'Support included'] },
  farm: { eyebrow: 'FROM THE LAND', head: 'Grown with care, close to home.', sub: 'Fresh {S} from our farm to your table, picked at its best.', cta: 'Order fresh', accent: 'emerald', suffix: ['Farm', 'Fields', 'Harvest'],
    about: '{N} grows {S} the patient way, so what reaches you tastes the way it should.', offer: ['Picked fresh', 'Harvested close to the time you receive it.', 'Grown with care', 'Good soil, honest methods, no shortcuts.', 'Direct to you', 'Order straight from the farm, with delivery.'],
    steps: ['Choose', 'Tell us what you would like this week.', 'We harvest', 'Picked and packed fresh for your order.', 'Delivered', 'On your table the same or next day.'], stats: ['Farm fresh', 'Seasonal', 'Direct delivery'] },
  fitness: { eyebrow: 'MOVE · GROW · REPEAT', head: 'Stronger starts here.', sub: 'Friendly, practical {S} that fits your week and your goals.', cta: 'Join us', accent: 'crimson', suffix: ['Fit', 'Club', 'Strong'],
    about: '{N} helps people get stronger with {S}, at their own pace, with someone beside them.', offer: ['Clear plans', 'A simple routine you can actually keep.', 'Real coaching', 'Someone checks your form and cheers you on.', 'All levels', 'Beginners and regulars train side by side.'],
    steps: ['Say hello', 'Tell us your goal and your schedule.', 'Get a plan', 'We shape a routine that suits you.', 'Show up', 'Train, track progress and keep going.'], stats: ['All levels', 'Flexible times', 'Friendly coaches'] },
  school: { eyebrow: 'LEARN · GROW · LEAD', head: 'Learning that sticks.', sub: 'Clear, patient {S} that helps every learner move forward with confidence.', cta: 'Enrol now', accent: 'cyan', suffix: ['Academy', 'Learning', 'Campus'],
    about: '{N} teaches {S} with patience and clear goals, so learners leave knowing more than they came with.', offer: ['Clear lessons', 'Step by step, explained in plain words.', 'Caring teachers', 'We notice who needs more time and give it.', 'Flexible places', 'Join a class that fits your week.'],
    steps: ['Ask', 'Tell us what you or your child want to learn.', 'Enrol', 'We match you to the right class.', 'Progress', 'Regular updates show how far you have come.'], stats: ['Small classes', 'Caring teachers', 'Flexible times'] },
  events: { eyebrow: 'MOMENTS WORTH KEEPING', head: 'Your day, done beautifully.', sub: 'Thoughtful {S} that turns your plans into an event people remember.', cta: 'Plan your event', accent: 'violet', suffix: ['Events', 'Moments', 'Co.'],
    about: '{N} looks after the details of {S} so you can enjoy the day with your people.', offer: ['Planned with you', 'We listen first, then shape the day around you.', 'Every detail', 'From the first setup to the last goodbye.', 'Calm on the day', 'A friendly team that keeps things running smoothly.'],
    steps: ['Tell us', 'Share the date, the place and your ideas.', 'We plan', 'You get a clear plan and a fair quote.', 'Celebrate', 'We handle the work while you enjoy it.'], stats: ['Personal planning', 'On time', 'Stress free'] },
  auto: { eyebrow: 'FIXED RIGHT · BACK ON THE ROAD', head: 'Honest work. Back on the road.', sub: 'Reliable {S} from people who explain the problem before they touch it.', cta: 'Book a check', accent: 'gold', suffix: ['Garage', 'Motors', 'Auto'],
    about: '{N} looks after your vehicle with honest advice, fair prices and work that lasts.', offer: ['Clear diagnosis', 'We tell you what is wrong before we fix it.', 'Fair and open', 'You see the price first, with no surprises.', 'Quick turnaround', 'We respect your time and keep you moving.'],
    steps: ['Bring it in', 'Tell us what is happening.', 'We check', 'You get a clear answer and a price.', 'Drive away', 'Fixed, tested and ready to go.'], stats: ['Fair prices', 'Honest advice', 'Quick turnaround'] },
  health: { eyebrow: 'CARE YOU CAN TRUST', head: 'Care that listens.', sub: 'Calm, careful {S} with time for your questions.', cta: 'Book an appointment', accent: 'emerald', suffix: ['Care', 'Clinic', 'Health'],
    about: '{N} offers {S} with respect, privacy and enough time to explain things properly.', offer: ['Caring team', 'People who listen before they advise.', 'Clear answers', 'Plain explanations, no rushing.', 'Easy appointments', 'Book by message at a time that suits you.'],
    steps: ['Contact us', 'Tell us what you need.', 'Pick a time', 'We confirm an appointment.', 'Get care', 'Be seen, heard and looked after.'], stats: ['Private', 'Caring team', 'Easy booking'] },
  creative: { eyebrow: 'MADE WITH FEELING', head: 'Work that moves people.', sub: 'A closer look at {S}, and the person behind it.', cta: 'Get in touch', accent: 'violet', suffix: ['Studio', 'Works', 'Collective'],
    about: '{N} makes {S} with a clear voice and plenty of care, for people who notice the details.', offer: ['Original work', 'Made from scratch, never copied.', 'Made with you', 'Your ideas shape what we make together.', 'Ready to share', 'Delivered finished, in the format you need.'],
    steps: ['Share the idea', 'Tell us what you have in mind.', 'We create', 'You see work in progress and steer it.', 'Launch', 'The finished piece, ready for the world.'], stats: ['Original', 'Collaborative', 'On time'] },
  general: { eyebrow: 'WELCOME', head: 'Made for people like you.', sub: 'Simple, reliable {S} from people who care how it turns out.', cta: 'Get in touch', accent: 'gold', suffix: ['Co.', 'Hub', 'Studio'],
    about: '{N} offers {S} with care for the details and respect for your time.', offer: ['Simple', 'Easy to understand and easy to use.', 'Reliable', 'Done properly, so you can count on it.', 'Personal', 'You deal with a real person who answers.'],
    steps: ['Reach out', 'Tell us what you need.', 'We get to work', 'You see progress and can ask for changes.', 'All done', 'You get exactly what you asked for.'], stats: ['Simple', 'Reliable', 'Personal'] },
};
const cap = w => w.replace(/(^|[\s-])([a-z])/g, (_, a, b) => a + b.toUpperCase());
const plural = w => (/(s|x|z|ch|sh)$/i.test(w) ? w : /[^aeiou]y$/i.test(w) ? w.slice(0, -1) + 'ies' : w + 's');
const FILLER = /\b(please|can you|could you|i want|i need|i would like|i'd like|build|create|make|design|generate|set up|setup|me|us|a|an|the|my|our|new|good|nice|beautiful|best|simple|modern|professional|website|web site|webpage|web page|site|page|online|shop|store|business|company|for|to|of|that|which|who|and|with|in|at|called|named)\b/gi;
/** Works out what a request is about, without repeating it back. */
export function understand(prompt) {
  const p0 = str(prompt, 600);
  const named = /\b(?:called|named|name is|business is|brand is)\s+["“']?([A-Z0-9][\w&'’.-]*(?:\s+[A-Z0-9][\w&'’.-]*){0,3})/.exec(p0);
  const p = named ? p0.replace(named[0], ' ') : p0;
  const kind = (KINDS_OF.find(([, re]) => re.test(p)) || ['general'])[0];
  let subject = '';
  const m = /\b(?:sell(?:s|ing)?|offer(?:s|ing)?|serv(?:e|es|ing)|provid(?:e|es|ing)|specialis(?:e|es|ing) in|that makes?|making|doing|about|for)\s+(?:the best |good |fresh |quality |affordable |cheap )?([a-z][a-z' -]{2,40}?)(?=\s+(?:website|web ?site|site|page|business|shop|store|online|in|at|for|with|to|and)\b|[.,!?]|$)/i.exec(p);
  if (m) subject = m[1];
  if (!subject) subject = p.split(/\b(?:in|at|near|around)\b/i)[0].replace(FILLER, ' ').replace(/[^\w\s'-]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 3).join(' ');
  subject = subject.replace(FILLER, ' ').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 36);
  const hit = KINDS_OF.find(([k, re]) => k === kind && re.exec(subject || p));
  const NOUNS = { gym: 'fitness training', salon: 'hair and beauty care', barbershop: 'haircuts and grooming', barber: 'haircuts and grooming', garage: 'car repair', clinic: 'medical care', school: 'quality teaching', farm: 'farm produce', restaurant: 'good food', cafe: 'coffee and light bites', bakery: 'fresh baking', spa: 'relaxing treatments', boutique: 'stylish clothing', studio: 'creative work', pharmacy: 'trusted medicine and advice', hotel: 'a comfortable stay', shop: 'good products', store: 'good products' };
  if (!subject) subject = hit ? (re => re.exec(p)?.[0].toLowerCase() || '')(hit[1]) : '';
  const raw = subject;
  if (NOUNS[subject]) subject = NOUNS[subject];
  if (!subject) subject = 'what we do';
  const voice = VOICE[kind];
  const word = cap(subject.split(' ')[0]);
  const name = named ? str(named[1], 40) : subject === 'what we do' ? 'Your Brand' : `${cap(raw || subject).slice(0, 24)} ${voice.suffix[(subject.length + p.length) % voice.suffix.length]}`;
  return { kind, subject, name, word };
}

/** Used when the AI cannot be reached: a clean site built from what the request means (not what it says). */
export function fallbackSpec(prompt, template = 'aurora', images = []) {
  const key = templateKey(template) || 'aurora';
  const u = understand(prompt), v = VOICE[u.kind];
  const sub = u.subject, subPl = u.kind === 'food' || u.kind === 'farm' ? plural(sub.split(' ').length === 1 ? sub : sub) : sub;
  const fill = t => t.replace(/\{Sp\}/g, subPl).replace(/\{S\}/g, sub).replace(/\{N\}/g, u.name);
  const up = t => { const x = fill(t); return x.charAt(0).toUpperCase() + x.slice(1); };
  const trio = a => [0, 2, 4].map(i => ({ title: up(a[i]), text: up(a[i + 1]) }));
  const base = {
    template: key, accent: v.accent, title: u.name, tagline: up(v.head),
    hero: { eyebrow: v.eyebrow, headline: up(v.head), sub: up(v.sub), cta: { label: v.cta, href: '#contact' } },
    footer: '',
    contact: { title: v.cta, text: 'Message us and we will get back to you as soon as we can.', email: '', phone: '', whatsapp: '' },
    sections: [
      { kind: 'story', title: 'About us', intro: up(v.about), items: [] },
      { kind: 'cards', title: 'What you get', intro: '', items: trio(v.offer) },
      { kind: 'list', title: 'How it works', intro: '', items: trio(v.steps) },
      { kind: 'stats', title: 'Why people choose us', intro: '', items: v.stats.map((t, i) => ({ title: t, value: ['✓', '★', '→'][i] })) },
    ],
    code: { fx: FX_BY_TEMPLATE[key] || [], css: '' },
  };
  base.sections[3].items = v.stats.map(t => ({ title: '', text: '', value: t }));
  return normalizeSpec(bindImages(base, images), key);
}

const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
export const SUPPORT = { email: 'support@auroraprime.co.ke', whatsapp: '254731957736', whatsappShown: '+254 731 957 736' };

/** Draws a spec as a complete HTML page. Only plain files from /bar/ are used (no inline script or style). */
export function renderSite(spec, slug = '', { still = false, edit = false } = {}) {
  const s = normalizeSpec(spec, spec?.template);
  const alt = id => s.images.find(i => i.id === id)?.alt || '';
  const e = path => (edit ? ` data-e="${path}"` : '');
  const img = (id, cls = '') => `<img class="${[cls, 'p-' + id].filter(Boolean).join(' ')}"${edit ? ` data-img="${id}"` : ''} src="/api/media?id=${id}" alt="${esc(alt(id))}" loading="lazy" decoding="async">`;
  const link = (label, href, cls = 'btn') => `<a class="${cls}" href="${esc(href)}"${href.startsWith('https://') ? ' rel="noopener noreferrer"' : ''}>${esc(label)}</a>`;
  const sections = s.sections.map((sec, i) => {
    const items = sec.items;
    let body = '';
    if (sec.kind === 'story') body = `<div class="story">${[sec.intro, ...items.map(x => [x.title, x.text].filter(Boolean).join('. '))].filter(Boolean).map((t, n) => `<p${n === 0 && sec.intro ? e(`sections.${i}.intro`) : ''}>${esc(t)}</p>`).join('')}</div>`;
    else if (sec.kind === 'stats') body = `<ul class="stats">${items.map((x, j) => `<li><strong${e(`sections.${i}.items.${j}.${x.value ? 'value' : 'title'}`)}>${esc(x.value || x.title)}</strong><span${e(`sections.${i}.items.${j}.${x.value ? 'title' : 'text'}`)}>${esc(x.value ? x.title : x.text)}</span></li>`).join('')}</ul>`;
    else if (sec.kind === 'list') body = `<ol class="steps">${items.map((x, n) => `<li><b>${String(n + 1).padStart(2, '0')}</b><div><h3${e(`sections.${i}.items.${n}.title`)}>${esc(x.title)}</h3><p${e(`sections.${i}.items.${n}.text`)}>${esc(x.text)}</p></div></li>`).join('')}</ol>`;
    else if (sec.kind === 'gallery') body = `<ul class="gallery">${items.map((x, j) => `<li><figure>${img(x.image)}${x.title ? `<figcaption${e(`sections.${i}.items.${j}.title`)}>${esc(x.title)}</figcaption>` : ''}</figure></li>`).join('')}</ul>`;
    else body = `<ul class="cards">${items.map((x, j) => `<li><h3${e(`sections.${i}.items.${j}.title`)}>${esc(x.title)}</h3><p${e(`sections.${i}.items.${j}.text`)}>${esc(x.text)}</p></li>`).join('')}</ul>`;
    const intro = sec.kind !== 'story' && sec.intro ? `<p class="intro"${e(`sections.${i}.intro`)}>${esc(sec.intro)}</p>` : '';
    return `<section class="sec reveal" id="s${i + 1}"><p class="no">${String(i + 1).padStart(2, '0')}</p><h2${e(`sections.${i}.title`)}>${esc(sec.title)}</h2>${intro}${body}</section>`;
  }).join('');
  const c = s.contact;
  const ways = [
    c.email && link(c.email, `mailto:${c.email}`, 'btn quiet'),
    c.whatsapp && link('WhatsApp', `https://wa.me/${c.whatsapp.replace('+', '')}`, 'btn quiet'),
    c.phone && link(c.phone, `tel:${c.phone}`, 'btn quiet'),
  ].filter(Boolean).join('');
  const desc = esc(s.tagline || s.hero.sub);
  const posCss = s.images.filter(i => i.pos).map(i => `.p-${i.id}{object-position:${i.pos.x}% ${i.pos.y}%}`).join('\n');
  const styleBlock = [posCss, s.code.css].filter(Boolean).join('\n');
  const canonical = slug ? `<link rel="canonical" href="https://auroraprime.co.ke/${esc(slug)}">` : '';
  const shot = s.hero.image ? `<figure class="shot">${img(s.hero.image, 'hero-img').replace('loading="lazy"', 'loading="eager"')}</figure>` : '';
  return `<!doctype html>
<html lang="en" data-accent="${s.accent}" data-t="${s.template}"${s.code.fx.length ? ` data-fx="${s.code.fx.join(' ')}"` : ''}${still ? ' data-still' : ''}${edit ? ' data-edit' : ''}>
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
${still ? '' : '<link rel="stylesheet" href="/bar/guide.css">'}
${styleBlock ? `<style data-aurora-code>${styleBlock}</style>` : ''}
${still ? '' : '<script src="/bar/site.js" defer></script><script src="/bar/guide.js" defer></script>'}
${edit ? '<script src="/bar/edit.js" defer></script>' : ''}
</head>
<body>
<canvas id="sky" aria-hidden="true"></canvas>
<header class="top"><a class="name" href="#top"${e('title')}>${esc(s.title)}</a><button class="play" id="play" type="button" aria-pressed="false">&#9654; Auto play</button></header>
<main id="top">
<section class="hero${shot ? ' has-shot' : ''}">
<div class="hero-copy">
${s.hero.eyebrow ? `<p class="eyebrow"${e('hero.eyebrow')}>${esc(s.hero.eyebrow)}</p>` : ''}
<h1${e('hero.headline')}>${esc(s.hero.headline)}</h1>
${s.hero.sub ? `<p class="sub"${e('hero.sub')}>${esc(s.hero.sub)}</p>` : ''}
${s.hero.cta ? `<p>${link(s.hero.cta.label, s.hero.cta.href)}</p>` : ''}
</div>
${shot}
</section>
${sections}
<section class="sec reveal contact" id="contact"><p class="no">&#9670;</p><h2${e('contact.title')}>${esc(c.title)}</h2>${c.text ? `<p class="intro"${e('contact.text')}>${esc(c.text)}</p>` : ''}${ways ? `<p class="ways">${ways}</p>` : ''}</section>
</main>
<footer><p${e('footer')}>${esc(s.footer || `© ${s.title}`)}</p><p>Built with <a href="https://auroraprime.co.ke/bar/">Aurora Bar</a> by AURORA EMPIRE &middot; <a href="mailto:${SUPPORT.email}">Support</a> &middot; <a href="https://wa.me/${SUPPORT.whatsapp}" rel="noopener noreferrer">WhatsApp</a></p></footer>
</body>
</html>`;
}
