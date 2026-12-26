// Builds a search-friendly page for each app (get/*.html) and sitemap.xml from the listings in store.html.
// After editing a listing, run:  node scripts/app-pages.mjs
// Everything on these pages comes from the listing. No ratings or reviews are written here.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const SITE = 'https://auroraprime.co.ke';
const root = new URL('../', import.meta.url);

// What people see in search results. `id` is the listing's id in store.html.
export const APPS = [
  { id: 'app', slug: 'prime-store', title: 'Prime Store app for Android | Aurora Empire',
    description: 'Install, update and open Aurora Empire apps from your Android phone with the free Prime Store app. Android 7 or newer.' },
  { id: 'studio', slug: 'aurora-studio', title: 'Aurora Studio: video editor for Android',
    description: 'Aurora Studio is a free video editor for Android: trim, split, add captions and music, cut to the beat and export in 1080p for Reels, TikTok and Shorts.' },
  { id: 'elite', slug: 'primegram-elite', title: 'PrimeGram Elite: the light Primegram for low-end phones',
    description: 'Primegram X made small for any phone and slow data: feed, stories, Reels, messages, wallet and Aurora AI with the same account. Free on Android and the web.' },
  { id: 'pixel', slug: 'pixel', title: 'PIXEL: photos, reels, friends and groups for Android',
    description: 'Share photos and videos, watch reels, add friends, join groups and message privately. Choose who sees every post, block and report anyone. Free on Android.' },
  { id: 'pixellite', slug: 'pixel-lite', title: 'PIXEL Lite: PIXEL for low-end phones and small data plans',
    description: 'The light PIXEL: same account, friends and messages, with Data saver, smaller uploads and smooth scrolling on older phones. Free on Android 6+ and the web.' },
  { id: 'xora', slug: 'xora', title: 'XORA: short posts, threads and trends with Primegram',
    description: 'Post, reply in threads, repost and see what is trending, with your Primegram account, stories, messages and Aurora AI. Free on Android 7+ and the web.' },
  { id: 'primepay', slug: 'prime-pay', title: 'Prime Pay: send money by @username, tips and M-Pesa withdrawals',
    description: 'A wallet for Primegram, XORA and the Aurora Empire apps: add money with M-Pesa or card, send by @username, tip creators and withdraw to M-Pesa.' },
  { id: 'auralis', slug: 'auralis', title: 'Auralis: stream music, African artists first, listen together',
    description: 'Free music streaming with Vibe Radio, Listen Together rooms, a live aura player and Prime Pay tips for artists. Afrobeats, amapiano and the world. Web app.' },
  { id: 'veripulse', slug: 'veripulse', title: 'VeriPulse: prove photos are real and spot deepfakes',
    description: 'Take photos and voice notes that come with a signed proof, then share a link anyone can check. Scan any image for edits and AI. Free on Android and web.' },
  { id: 'echovault', slug: 'echovault', title: 'EchoVault: private lecture and meeting notes with AI',
    description: 'Record classes and meetings and get a transcript, summary, action items, definitions and flashcards made on your phone. Nothing is uploaded. Free.' },
  { id: 'codeforge', slug: 'codeforge', title: 'CodeForge Live: code playground for React, JS and Python',
    description: 'Write and run React, HTML, CSS, JavaScript and Python in your browser or on Android, with live preview and console. Publish a link and QR code. Free.' },
  { id: 'snapdoc', slug: 'snapdoc', title: 'SnapDoc Studio: document scanner, OCR and PDF signer',
    description: 'Scan receipts, contracts and letters with your phone, copy their text, spot overcharges and risky clauses, and sign PDFs. Works on the device. Free.' },
  { id: 'launcher', slug: 'aurora-launcher', title: 'Aurora Launcher: Android home screen launcher',
    description: 'A free glass-style home screen launcher for Android 10 and newer, with folders, themes, gestures, widgets, Focus Mode and one search box.' },
  { id: 'dare', slug: 'aurora-dare', title: 'Aurora Dare: truth or dare party game in Sheng and English',
    description: 'Spin the bottle, pick truth or dare, film the dare and let the punishment wheel decide. For ages 16 and over. Free on Android and the web.' },
  { id: 'chase', slug: 'aurora-chase', title: 'Aurora Chase: offline racing game for Android',
    description: 'A free 3D street racing game on Kenyan roads. Beat three rivals, stay ahead of the police and buy faster cars. Plays offline on Android 7+.' },
  { id: 'blocktown', slug: 'blocktown-stories', title: 'BlockTown Stories: make blocky story videos from one idea',
    description: 'Type an idea and get a tall blocky story video with a voiceover and one-word captions, ready to share. 2 free videos a day, on Android and the web.' },
  { id: 'fighters', slug: 'aura-fighters', title: 'AURA FIGHTERS: free 3D fighting game in your browser',
    description: 'Blocky 3D street fights with five fighters, combos, specials and ultimates. Climb the arcade ladder to the Aura Monster. Free on Android and the web.' },
  { id: 'vibe', slug: 'vibe-check', title: 'Vibe Check for Android and web | Aurora Empire',
    description: 'Pick a prompt, share your link and read anonymous replies. Turn any reply into a story image. No sign-up. Free on Android and the web.' },
  { id: 'aura', slug: 'aurora-aura', title: 'Aurora Aura: quiz game in Sheng and English',
    description: 'Check your Aura Score with 10 quick questions in Sheng and English, then roast or hype your friends. Free on Android and the web, no sign-up.' },
  { id: 'crush', slug: 'aurora-crush', title: 'Aurora Crush: anonymous crush notes (18+)',
    description: 'For adults: make your link, post it and read the anonymous notes people send. Every note has Report and Block. For fun only, and be kind.' },
  { id: 'football', slug: 'aurora-football', title: 'Foot Score: live scores, tables and transfers',
    description: 'Live football, basketball and NFL scores that update in real time, plus league tables, news and transfer stories. Free. Android and web.' },
  { id: 'future', slug: 'aurora-future-me', title: 'Aurora Future Me: selfie to future poster',
    description: 'Turn one selfie into posters of your future, then save the poster or a 5-second video. The poster is made on your phone. Made for fun.' },
  { id: 'ai', slug: 'aurora-ai', title: 'Aurora AI: AI assistant in English, Kiswahili and Sheng',
    description: 'Ask Aurora AI in English, Kiswahili or Sheng with five models, from Aether-V1 to Apex-1. Free to try, plans from KSh 500, saved chats and Aura Code.' },
  { id: 'browser', slug: 'aurora-browser', title: 'Neon: liquid-glass web browser with Aurora AI',
    description: 'A glass web browser with tabs, Private mode, Reader and Aurora AI beside every page: summarise, ask across tabs, or talk. Free on Android, Windows and the web.' },
  { id: 'cinema', slug: 'aurora-cinema', title: 'Aurora Cinema: find movies and TV series to watch',
    description: 'Discover trending movies and series, get AI picks for your mood, save a watchlist and watch trailers with friends. Free on Android and the web.' },
  { id: 'vibelab', slug: 'vibe-lab', title: 'VIBE LAB: 5 viral games for the group chat',
    description: 'Toxic Receipt, How Cooked Are You, Group Court, 5.00s Ego Arena and Breaking News. Make share cards and challenge links. Free on Android and web.' },
  { id: 'vibelabx', slug: 'vibe-lab-x', title: 'VIBE LAB X: 5 offline viral modes for Android',
    description: 'Fake chat studio, Imposter Pass party game, Ear Age test, Squad Wrapped and Aura Decoder. Share cards, all offline. Free on Android and web.' },
  { id: 'sentinel', slug: 'aurora-sentinel', title: 'Aurora Sentinel: security audit for Supabase and Vercel apps',
    description: 'Scan code and .env files for leaked keys, check headers and Supabase settings, get a 0 to 100 score and an AI fix prompt. Private, runs on your device.' },
  { id: 'vault', slug: 'aurora-vault', title: 'Aurora Vault: M-Pesa money tracker for small businesses',
    description: 'Paste M-Pesa messages to track cash flow, daily burn and runway, lock savings in Goal jars and export a profit summary. Free, private, works offline.' },
  { id: 'primepass', slug: 'primepass', title: 'PrimePass: checkout links and storefronts for sellers',
    description: 'Turn what you sell into a checkout link or storefront with M-Pesa and card options, milestone payments and receipts. Beta: payments are simulated. Free.' },
  { id: 'drive', slug: 'aurora-drive', title: 'Aurora Drive: GPS speedometer, G-force and 0-100 sprint timer',
    description: 'A K.I.T.T.-style car cockpit for your phone: live GPS speed, G-force reticle, automatic 0-60 and 0-100 timer, voice co-pilot. Free on Android and web.' },
  { id: 'scholar', slug: 'aurora-scholar', title: 'Aurora Scholar: offline KCSE Physics, Maths, Chemistry revision',
    description: 'Offline KCSE revision with marking-scheme steps, spaced repetition, a readiness heatmap, focus timer and formula vault. Free on Android and web.' },
  { id: 'auratunes', slug: 'auratunes', title: 'AuraTunes: stream Afrobeats, Bongo Flava, AI tracks and beats',
    description: 'A liquid-glass music app: Featured Drops, Afrobeats, Bongo Flava, Trap, Drill and AI tracks, a floating player and beat unlocks in KES. Free on Android and web.' },
];

const CATEGORIES = {
  Racing: 'GameApplication', 'Party game': 'GameApplication', Quiz: 'GameApplication', Sports: 'GameApplication',
  Social: 'SocialNetworkingApplication', 'Photo and video': 'MultimediaApplication',
  Utilities: 'UtilitiesApplication', Finance: 'FinanceApplication', Business: 'BusinessApplication', Personalisation: 'UtilitiesApplication',
  Entertainment: 'EntertainmentApplication', Music: 'MultimediaApplication',
};

const one = (html, pattern) => html.match(pattern)?.[1] ?? '';
const text = html => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const plain = value => text(value).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const attr = value => value.replace(/&(?!\w+;|#\d+;)/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const json = data => JSON.stringify(data).replace(/</g, '\\u003c');
// Links in the store are relative to the site root; these pages live one folder down.
const rooted = html => html.replace(/\b(src|href)="(?!https?:|mailto:|#|\/)([^"]+)"/g, '$1="/$2"');

export function readListing(store, id) {
  const sheet = one(store, new RegExp(`(<dialog class="sheet" id="${id}" [\\s\\S]*?</dialog>)`));
  if (!sheet) throw new Error(`store.html has no listing "${id}"`);
  const block = name => one(sheet, new RegExp(`<section class="block ${name}"[^>]*>\\s*<h3[^>]*>[\\s\\S]*?</h3>([\\s\\S]*?)</section>`)).trim();
  const info = Object.fromEntries([...block('info').matchAll(/<dt>(.*?)<\/dt><dd>(.*?)<\/dd>/g)].map(([, k, v]) => [k, plain(v)]));
  const facts = Object.fromEntries([...one(sheet, /<dl class="facts">([\s\S]*?)<\/dl>/).matchAll(/<dt>(.*?)<\/dt><dd>(.*?)<\/dd>/g)].map(([, k, v]) => [k, plain(v)]));
  return {
    id,
    name: plain(one(sheet, /<h2 id="[\w-]+">(.*?)<\/h2>/)),
    tagline: one(sheet, /<p class="tagline">(.*?)<\/p>/),
    icon: one(sheet, /<div class="product-head">\s*<img src="([^"]+)"/),
    updated: one(sheet, /data-updated="([^"]+)"/),
    shots: [...one(sheet, /<div class="shots"[^>]*>([\s\S]*?)<\/div>/).matchAll(/<img [^>]*>/g)].map(([tag]) => tag),
    about: block('about'), get: block('get'), news: block('news'), privacy: block('privacy'),
    info, facts,
  };
}

function page(app, listing, others) {
  const url = `${SITE}/get/${app.slug}.html`;
  const { name, info, facts } = listing;
  const apk = one(listing.get, /href="(downloads\/[^"]+\.apk)"/);
  // The store's buttons carry details for the Android app; these pages only need the link and a name to count.
  const get = rooted(listing.get.replace(/ data-(?:package|version|sha256|min-sdk|needs)="[^"]*"/g, ''));
  const shots = listing.shots.map(tag => rooted(tag));
  const rows = [['Category', info.Category], ['Version', facts.Version], ['Size', info.Size], ['Works on', info['Works on']],
    ['Language', info.Language], ['Age', info.Age], ['Price', info.Price], ['Updated', info.Updated]].filter(([, v]) => v);
  const data = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SoftwareApplication', name, url, description: app.description,
        applicationCategory: CATEGORIES[info.Category] ?? 'UtilitiesApplication',
        operatingSystem: info['Works on'],
        softwareVersion: facts.Version, fileSize: info.Size, dateModified: listing.updated,
        image: `${SITE}/${listing.icon}`,
        screenshot: listing.shots.map(tag => `${SITE}/${one(tag, /src="([^"]+)"/)}`),
        downloadUrl: apk ? `${SITE}/${apk}` : undefined,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'KES' },
        publisher: { '@type': 'Organization', '@id': `${SITE}/#organization`, name: 'Aurora Empire', url: `${SITE}/` },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [['Aurora Empire', `${SITE}/`], ['Prime Store', `${SITE}/store.html`], [name, url]]
          .map(([label, item], i) => ({ '@type': 'ListItem', position: i + 1, name: label, item })),
      },
    ],
  };
  return `<!doctype html>
<!-- Built by scripts/app-pages.mjs from store.html. Edit the listing there, then run the script. -->
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${attr(app.title)}</title>
<meta name="description" content="${attr(app.description)}">
<meta name="robots" content="max-image-preview:large">
<meta name="theme-color" content="#06070b">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Aurora Empire">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${attr(app.title)}">
<meta property="og:description" content="${attr(app.description)}">
<meta property="og:image" content="${SITE}/assets/social-card.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Aurora Empire: apps made in Kenya">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/assets/favicon.png" type="image/png">
<link rel="apple-touch-icon" href="/${listing.icon}">
<link rel="preload" href="/assets/fonts/space-grotesk.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/styles.css">
<script type="application/ld+json">
${json(data)}
</script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="top wrap">
  <a class="brand" href="/"><img src="/assets/favicon.png" alt="" width="32" height="32">AURORA EMPIRE</a>
  <nav aria-label="Main">
    <a href="/#apps">All apps</a>
    <a href="/store.html">Prime Store</a>
  </nav>
</header>

<main id="main" class="wrap app-page">
  <p class="crumbs"><a href="/">Aurora Empire</a> / <a href="/store.html">Prime Store</a></p>
  <div class="product-head">
    <img src="/${listing.icon}" alt="${attr(name)} icon" width="112" height="112">
    <div>
      <h1>${attr(name)}</h1>
      <p>${listing.tagline}</p>
    </div>
  </div>

  <section class="app-about" aria-labelledby="about">
    <h2 id="about">About ${attr(name)}</h2>
    ${rooted(listing.about)}
  </section>

  <section aria-labelledby="get">
    <h2 id="get">Get ${attr(name)}</h2>
    ${get}
  </section>
${shots.length ? `
  <section aria-labelledby="screens">
    <h2 id="screens">Screenshots</h2>
    <div class="app-shots" tabindex="0" role="group" aria-label="Screenshots of ${attr(name)}">
      ${shots.join('\n      ')}
    </div>
  </section>
` : ''}
  <section aria-labelledby="details">
    <h2 id="details">Details</h2>
    <dl class="app-facts">
      ${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${attr(v)}</dd></div>`).join('\n      ')}
    </dl>
  </section>

  <section class="app-privacy" aria-labelledby="privacy">
    <h2 id="privacy">Privacy</h2>
    ${listing.privacy.replace(/<(\/?)h4>/g, '<$1h3>')}
  </section>

  <section class="app-news" aria-labelledby="news">
    <h2 id="news">What’s new</h2>
    ${listing.news}
  </section>

  <p class="actions">
    <a class="btn quiet" href="/store.html#${listing.id}">Ratings and reviews in Prime Store</a>
    <a class="btn quiet" href="mailto:support@primegramx.co.ke?subject=${encodeURIComponent(`Prime Store: problem with ${name}`)}">Report a problem</a>
  </p>

  <nav class="more-apps" aria-labelledby="more">
    <h2 id="more">More from Aurora Empire</h2>
    <ul>
      <li><a href="https://primegramx.co.ke/">Primegram X</a></li>
      ${others.map(([slug, label]) => `<li><a href="/get/${slug}.html">${attr(label)}</a></li>`).join('\n      ')}
      <li><a href="/motion.html">Aurora Motion</a></li>
    </ul>
  </nav>
</main>

<footer class="wrap">
  <p>© 2026 AURORA EMPIRE. Kenya.</p>
  <p><a href="../terms.html">Terms</a><a href="../privacy.html">Privacy</a><a href="../cookies.html">Cookies</a><a href="../acceptable-use.html">Acceptable use</a><a href="../payments.html">Payments and refunds</a><a href="../legal.html">Legal center</a></p>
</footer>
<script src="/hit.js" data-app="empire" defer></script>
<script>
addEventListener('click', event => {
  if (event.target.closest('a[download]')) window.auroraHit?.('${listing.id === 'app' ? 'store' : listing.id}', 'download');
});
</script>
</body>
</html>
`;
}

/** Every file this script owns, as { path: contents }. */
export function build() {
  const store = readFileSync(new URL('store.html', root), 'utf8');
  const listings = APPS.map(app => [app, readListing(store, app.id)]);
  const files = {};
  for (const [app, listing] of listings) {
    const others = listings.filter(([other]) => other !== app).map(([other, l]) => [other.slug, l.name]);
    files[`get/${app.slug}.html`] = page(app, listing, others);
  }
  const newest = listings.map(([, l]) => l.updated).sort().at(-1);
  const urls = [['/', newest], ['/experience/', '2026-12-06'], ['/store.html', newest],
    ...listings.map(([app, l]) => [`/get/${app.slug}.html`, l.updated]),
    ['/motion.html', readListing(store, 'motion').updated], ['/vibe/', readListing(store, 'vibe').updated], ['/dare/', readListing(store, 'dare').updated], ['/browser/', readListing(store, 'browser').updated],
    ...['legal', 'terms', 'privacy', 'cookies', 'acceptable-use', 'payments'].map((page) => [`/${page}.html`, '2026-12-09'])];
  files['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(([path, date]) => `  <url><loc>${SITE}${path}</loc><lastmod>${date}</lastmod></url>`).join('\n')}
</urlset>
`;
  return files;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  mkdirSync(new URL('get/', root), { recursive: true });
  for (const [path, contents] of Object.entries(build())) {
    writeFileSync(new URL(path, root), contents);
    console.log('wrote', path);
  }
}
