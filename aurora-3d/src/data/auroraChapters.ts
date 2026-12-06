import type { FormationId } from '../lib/formations';
import { MEDIA } from './auroraMedia';
import type { CardMedia, MediaItem } from './auroraMedia';

export type { CardMedia, MediaItem, MediaMode } from './auroraMedia';

export type Palette = readonly [string, string, string];

/** Everything the 3D scene needs to dress one step of the journey. */
export interface ScenePreset {
  formation: FormationId;
  palette: Palette;
  /** scale of the central iridescent core */
  coreScale: number;
  /** surface displacement amplitude / frequency of the core */
  coreAmp: number;
  coreFreq: number;
  /** 0..1 visibility of the sculptural torus-knot */
  knot: number;
  /** 0..1 visibility of the orbit rings */
  rings: number;
  ringTilt: number;
  /** thin-film hue offset */
  hue: number;
}

export interface Fact {
  k: string;
  v: string;
}

export interface CardLink {
  label: string;
  href: string;
}

export interface Chapter {
  id: string;
  /** "01" … */
  index: string;
  /** section of the site this card belongs to (used to group the selector) */
  group: string;
  title: string;
  tagline: string;
  blurb: string;
  /** small label in the card's top-right corner */
  badge: string;
  facts?: readonly Fact[];
  /** 'grid' = compact 2-column spec sheet, 'list' = label + sentence rows */
  factsLayout?: 'grid' | 'list';
  tags: readonly string[];
  links?: readonly CardLink[];
  /** pictures shown in the card's glass media panel (see auroraMedia.ts) */
  media: CardMedia;
  scene: ScenePreset;
}

const SITE = 'https://auroraprime.co.ke';
const PGX = 'https://primegramx.co.ke';

export const BRAND = {
  name: 'AURORA EMPIRE',
  contactEmail: 'support@primegramx.co.ke',
  topics: [
    'Partnerships',
    'Press',
    'Support',
    'Primegram X',
    'Aurora apps',
    'Something else',
  ] as readonly string[],
} as const;

/* ------------------------------------------------------------------ *
 *  Scene helper: a palette + formation per card, with a little        *
 *  deterministic variation so no two steps feel identical.            *
 * ------------------------------------------------------------------ */

const PALETTES = {
  violet: ['#8b5cf6', '#22d3ee', '#fbbf24'],
  gold: ['#fbbf24', '#f59e0b', '#fff1c2'],
  cyan: ['#7cf3ff', '#a78bfa', '#ffffff'],
  sunset: ['#ff9a6b', '#ff4f9a', '#6b5bff'],
  ember: ['#ff4d4d', '#ff9f1c', '#ffe66d'],
  rose: ['#f472b6', '#c084fc', '#67e8f9'],
  emerald: ['#34d399', '#22d3ee', '#818cf8'],
  ice: ['#93c5fd', '#c4b5fd', '#f0f9ff'],
} as const satisfies Record<string, Palette>;

type PaletteKey = keyof typeof PALETTES;

function look(formation: FormationId, palette: PaletteKey, seed: number, over: Partial<ScenePreset> = {}): ScenePreset {
  const wave = (n: number) => 0.5 + 0.5 * Math.sin(seed * n);
  return {
    formation,
    palette: PALETTES[palette],
    coreScale: 0.6 + wave(1.7) * 0.75,
    coreAmp: 0.16 + wave(2.3) * 0.36,
    coreFreq: 0.9 + wave(3.1) * 1.5,
    knot: 0,
    rings: 0.35 + wave(4.3) * 0.65,
    ringTilt: 0.2 + wave(5.1) * 1.3,
    hue: (seed * 0.137) % 1,
    ...over,
  };
}

export const HERO = {
  kicker: 'THE COMPANY BEHIND PRIMEGRAM X',
  headline: ['AURORA', 'EMPIRE'] as const,
  copy: 'We build social, music and creator technology from Kenya.',
  cta: 'ENTER THE EMPIRE',
  scene: {
    formation: 'galaxy',
    palette: PALETTES.violet,
    coreScale: 1.55,
    coreAmp: 0.34,
    coreFreq: 1.15,
    knot: 0,
    rings: 1,
    ringTilt: 0.35,
    hue: 0.0,
  } satisfies ScenePreset,
} as const;

type Draft = Omit<Chapter, 'index' | 'media'>;

const DRAFTS: readonly Draft[] = [
  /* ============================ COMPANY ============================ */
  {
    id: 'aurora-empire',
    group: 'COMPANY',
    title: 'AURORA EMPIRE',
    tagline: 'One parent company, built in East Africa',
    blurb:
      'AURORA EMPIRE is the parent company of Primegram X. It is a technology, digital media and creative studio founded by Javan Omeri. Our aim is to show that consumer software made in East Africa can stand beside the best in the world, and to give local creators and musicians a place that is built with them in mind.',
    badge: 'PARENT COMPANY',
    tags: ['TECHNOLOGY', 'DIGITAL MEDIA', 'CREATIVE STUDIO'],
    links: [{ label: 'Visit the site', href: `${SITE}/` }],
    scene: look('galaxy', 'violet', 1, { coreScale: 1.1, rings: 1, knot: 0 }),
  },
  {
    id: 'what-we-do',
    group: 'COMPANY',
    title: 'WHAT WE DO',
    tagline: 'Four areas of work',
    blurb: 'Social software, a design language of our own, music, and ways for creators to earn.',
    badge: 'WORK',
    factsLayout: 'list',
    facts: [
      { k: 'Social platforms', v: 'Mobile-first apps for posts, short video, messaging and live community spaces.' },
      { k: 'Liquid glass design', v: 'Our own visual language: deep black surfaces, translucent glass and brushed gold.' },
      { k: 'Music and media', v: 'Independent music production, visual direction and support for emerging artists.' },
      { k: 'Creator earnings', v: 'Work on tips and subscriptions that suit how people pay here, including M-Pesa and Paystack.' },
    ],
    tags: ['SOCIAL', 'DESIGN', 'MUSIC', 'CREATORS'],
    scene: look('ribbons', 'cyan', 2),
  },

  /* ============================ PRODUCTS ============================ */
  {
    id: 'primegram-x',
    group: 'PRODUCTS',
    title: 'PRIMEGRAM X',
    tagline: 'Our flagship social app. Connect, stream and build your Aura.',
    blurb:
      'Posts, Reels, messages and music in one social app. Share posts and Reels, send messages, go live and listen to music.',
    badge: 'FLAGSHIP',
    facts: [
      { k: 'Category', v: 'Social' },
      { k: 'Version', v: '2.0.1' },
      { k: 'Android', v: '34 MB' },
      { k: 'Age', v: '18+' },
      { k: 'Platforms', v: 'Android, Windows, iPhone and iPad, Web' },
    ],
    tags: ['POSTS', 'REELS', 'MESSAGES', 'MUSIC', 'LIVE'],
    links: [
      { label: 'Open Primegram X', href: `${PGX}/` },
      { label: 'Download for Android', href: `${PGX}/primegram.apk` },
    ],
    scene: look('shell', 'gold', 3, { coreScale: 1.2, coreAmp: 0.18, coreFreq: 2, rings: 1, ringTilt: 0.2 }),
  },
  {
    id: 'inside-primegram-x',
    group: 'PRODUCTS',
    title: 'INSIDE PRIMEGRAM X',
    tagline: 'Everything in one app',
    blurb: 'Six things you can do the moment you open it.',
    badge: 'FEATURES',
    factsLayout: 'list',
    facts: [
      { k: 'Posts and Reels', v: 'Share photos and short videos.' },
      { k: 'Messages', v: 'Talk with friends directly.' },
      { k: 'Music', v: 'Discover tracks and artists.' },
      { k: 'Creators and communities', v: 'Find profiles and people to follow.' },
      { k: 'Sports and entertainment', v: 'Browse sports, movies and more.' },
      { k: 'Live', v: 'Join live social experiences.' },
    ],
    tags: ['SOCIAL', 'CREATORS'],
    links: [
      { label: 'Open Primegram X', href: `${PGX}/` },
      { label: 'Download for Windows', href: `${PGX}/Primegram-Setup.exe` },
    ],
    scene: look('helix', 'sunset', 4),
  },
  {
    id: 'prime-store',
    group: 'PRODUCTS',
    title: 'PRIME STORE',
    tagline: 'Every AURORA EMPIRE app in one place.',
    blurb:
      'Install, update and open AURORA EMPIRE apps from your phone. Read ratings, save apps for later and collect them in your Aurora Passport. Includes search, your library and Ask Aurora.',
    badge: 'APP STORE',
    facts: [
      { k: 'Category', v: 'Utilities' },
      { k: 'Version', v: '1.0' },
      { k: 'Size', v: '77 KB' },
      { k: 'Works on', v: 'Android 7 and newer, or any web browser' },
      { k: 'Price', v: 'Free' },
    ],
    tags: ['RATINGS', 'LIBRARY', 'AURORA PASSPORT', 'ASK AURORA'],
    links: [
      { label: 'Open Prime Store', href: `${SITE}/store.html` },
      { label: 'Download Prime Store', href: `${SITE}/downloads/prime-store.apk` },
    ],
    scene: look('terrain', 'gold', 5, { coreScale: 0.9, knot: 0.25 }),
  },

  /* ============================== APPS ============================== */
  {
    id: 'aurora-studio',
    group: 'APPS',
    title: 'AURORA STUDIO',
    tagline: 'Cut videos for Reels, TikTok and Shorts on your phone.',
    blurb:
      'Trim, split, reorder and change speed, add titles, captions and a song, then cut your clips to the beat. Export in 1080p or 720p and share the finished video. Early version: effects and keyframes are still being built.',
    badge: 'BETA',
    facts: [
      { k: 'Category', v: 'Photo and video' },
      { k: 'Version', v: '0.4.0' },
      { k: 'Size', v: '4.2 MB' },
      { k: 'Works on', v: 'Android 10 and newer' },
      { k: 'Price', v: 'Free' },
    ],
    tags: ['TRIM', 'CAPTIONS', 'MUSIC', 'CUT TO THE BEAT', '1080P'],
    links: [
      { label: 'Get Aurora Studio', href: `${SITE}/get/aurora-studio.html` },
      { label: 'Download', href: `${SITE}/downloads/aurora-studio.apk` },
    ],
    scene: look('torus', 'rose', 6, { knot: 0.3 }),
  },
  {
    id: 'aurora-launcher',
    group: 'APPS',
    title: 'AURORA LAUNCHER',
    tagline: 'A glass home screen for Android.',
    blurb:
      'The aurora wallpaper follows the time of day, and one search box finds apps, contacts, files and settings. Includes folders, hidden apps with a PIN, themes, gestures, widgets, Focus Mode and screen time limits.',
    badge: 'ANDROID',
    facts: [
      { k: 'Category', v: 'Personalisation' },
      { k: 'Version', v: '2.0.1' },
      { k: 'Size', v: '3.0 MB' },
      { k: 'Works on', v: 'Android 10 and newer' },
      { k: 'Price', v: 'Free' },
    ],
    tags: ['FOLDERS', 'THEMES', 'GESTURES', 'WIDGETS', 'FOCUS MODE'],
    links: [
      { label: 'Get Aurora Launcher', href: `${SITE}/get/aurora-launcher.html` },
      { label: 'Download', href: `${SITE}/downloads/aurora-launcher.apk` },
    ],
    scene: look('knot', 'emerald', 7, { knot: 0.9, coreScale: 0.55 }),
  },
  {
    id: 'aurora-chase',
    group: 'APPS',
    title: 'AURORA CHASE',
    tagline: 'An original 3D street race on Kenyan roads.',
    blurb: 'Beat three rivals, stay ahead of the police and buy faster cars. Plays offline.',
    badge: 'GAME',
    facts: [
      { k: 'Category', v: 'Racing' },
      { k: 'Version', v: '1.2' },
      { k: 'Size', v: '202 KB' },
      { k: 'Works on', v: 'Android 7 and newer' },
      { k: 'Price', v: 'Free' },
    ],
    tags: ['3D RACING', 'OFFLINE', 'KENYAN ROADS'],
    links: [
      { label: 'Get Aurora Chase', href: `${SITE}/get/aurora-chase.html` },
      { label: 'Download APK', href: `${SITE}/downloads/aurora-chase.apk` },
    ],
    scene: look('ribbons', 'ember', 8, { coreScale: 0.7, coreAmp: 0.5, rings: 0.5 }),
  },
  {
    id: 'aurora-football',
    group: 'APPS',
    title: 'AURORA FOOTBALL',
    tagline: 'Predict every score and beat your squad.',
    blurb:
      'Starting with Kenya vs Tanzania. Create a private league, climb the leaderboard and talk your talk on the banter wall. Exact score 10 points, right result 5. For fun only: coins are virtual, no real money, no betting. The fixtures are a demo tournament for now.',
    badge: 'GAME',
    facts: [
      { k: 'Category', v: 'Sports' },
      { k: 'Version', v: '1.0' },
      { k: 'Size', v: '29 KB' },
      { k: 'Works on', v: 'Android 7 and newer, or any modern browser' },
      { k: 'Language', v: 'English and Sheng' },
    ],
    tags: ['PREDICT', 'PRIVATE LEAGUES', 'BANTER WALL'],
    links: [
      { label: 'Open Aurora Football', href: 'https://aurora-football.vercel.app/' },
      { label: 'Get the app', href: `${SITE}/get/aurora-football.html` },
    ],
    scene: look('terrain', 'emerald', 9),
  },
  {
    id: 'aurora-aura',
    group: 'APPS',
    title: 'AURORA AURA',
    tagline: 'Check your Aura Score and challenge your friends.',
    blurb:
      'Answer 10 quick questions in Sheng and English, from Negative Aura to GOAT Aura. Roast or hype your friends, find your Kenyan celebrity twin and share your card to Status. No sign-up.',
    badge: 'QUIZ',
    facts: [
      { k: 'Category', v: 'Quiz' },
      { k: 'Version', v: '1.0' },
      { k: 'Size', v: '45 KB' },
      { k: 'Works on', v: 'Android 7 and newer, or any modern browser' },
      { k: 'Language', v: 'English and Sheng' },
    ],
    tags: ['AURA SCORE', 'NO SIGN-UP', 'SHARE TO STATUS'],
    links: [
      { label: 'Open Aurora Aura', href: 'https://aurora-aura.vercel.app/' },
      { label: 'Get the app', href: `${SITE}/get/aurora-aura.html` },
    ],
    scene: look('shell', 'violet', 10, { coreScale: 1.1 }),
  },
  {
    id: 'vibe-check',
    group: 'APPS',
    title: 'VIBE CHECK',
    tagline: 'Share your link and read anonymous replies.',
    blurb: 'Pick a prompt, share your link and read what people say. Turn any reply into a story image. No sign-up.',
    badge: 'SOCIAL',
    facts: [
      { k: 'Category', v: 'Social' },
      { k: 'Version', v: '1.2' },
      { k: 'Size', v: '120 KB' },
      { k: 'Works on', v: 'Android 7 and newer, or any modern browser' },
      { k: 'Price', v: 'Free' },
    ],
    tags: ['ANONYMOUS REPLIES', 'STORY IMAGES', 'NO SIGN-UP'],
    links: [
      { label: 'Open Vibe Check', href: `${SITE}/vibe/` },
      { label: 'Get the app', href: `${SITE}/get/vibe-check.html` },
    ],
    scene: look('helix', 'cyan', 11),
  },
  {
    id: 'aurora-future-me',
    group: 'APPS',
    title: 'AURORA FUTURE ME',
    tagline: 'Turn one selfie into posters of your future.',
    blurb:
      'See yourself as a billionaire in Dubai, a Harambee Stars legend, a music superstar, President and more. Drag the before and after slider, then save the poster or a 5-second video for TikTok. A new style drops every day at 6pm. Made for fun: these are illustrations, not predictions.',
    badge: 'PHOTO',
    facts: [
      { k: 'Category', v: 'Photo and video' },
      { k: 'Version', v: '1.0' },
      { k: 'Size', v: '45 KB' },
      { k: 'Works on', v: 'Android 7 and newer, or any modern browser' },
      { k: 'Price', v: 'Free' },
    ],
    tags: ['POSTERS', 'BEFORE / AFTER', 'DAILY STYLES'],
    links: [
      { label: 'Open Future Me', href: 'https://aurora-future-me.vercel.app/' },
      { label: 'Get the app', href: `${SITE}/get/aurora-future-me.html` },
    ],
    scene: look('torus', 'sunset', 12, { knot: 0.4 }),
  },
  {
    id: 'aurora-ai',
    group: 'APPS',
    title: 'AURORA AI',
    tagline: 'Ask anything, in English, Kiswahili or Sheng.',
    blurb:
      'An AI assistant for homework, CVs and cover letters, business ideas, code, translations and everyday questions. Send a photo and ask about it. Answers appear as they are written. Your chats are kept on your phone, with four liquid glass wallpapers. AI can make mistakes, so check anything important.',
    badge: 'AI',
    facts: [
      { k: 'Category', v: 'Productivity' },
      { k: 'Version', v: '1.0' },
      { k: 'Size', v: '40 KB' },
      { k: 'Works on', v: 'Android 7 and newer, or any modern browser' },
      { k: 'Language', v: 'English, Kiswahili, Sheng' },
    ],
    tags: ['HOMEWORK', 'CVS', 'CODE', 'TRANSLATION'],
    links: [
      { label: 'Open Aurora AI', href: 'https://aurora-ai-ke.vercel.app/' },
      { label: 'Get the app', href: `${SITE}/get/aurora-ai.html` },
    ],
    scene: look('knot', 'ice', 13, { knot: 1, coreScale: 0.5 }),
  },
  {
    id: 'aurora-crush',
    group: 'APPS',
    title: 'AURORA CRUSH',
    tagline: 'Who has a crush on you? For adults.',
    blurb:
      'Make your link, post it and read the notes people send. A note is anonymous to you unless the sender adds a name or hints. For fun only, and be kind. A filter checks notes, and every note has Report and Block.',
    badge: '18+',
    facts: [
      { k: 'Works on', v: 'Any modern browser' },
      { k: 'Age', v: '18+' },
      { k: 'Language', v: 'English, with Swahili posts' },
      { k: 'Price', v: 'Free' },
    ],
    tags: ['ANONYMOUS NOTES', 'REPORT AND BLOCK', 'FOR ADULTS'],
    links: [
      { label: 'Open Aurora Crush', href: 'https://aurora-crush.netlify.app/' },
      { label: 'About the app', href: `${SITE}/get/aurora-crush.html` },
    ],
    scene: look('shell', 'rose', 14, { coreScale: 1 }),
  },
  {
    id: 'aurora-motion',
    group: 'APPS',
    title: 'AURORA MOTION',
    tagline: 'Turn a written description into a short AI video.',
    blurb:
      'Describe a scene and get a short AI video of 4 to 8 seconds, landscape or portrait. Descriptions are sent to Google’s Veo 3.1 Lite model through Vercel AI Gateway. Videos are not stored on this site, so download the ones you want to keep.',
    badge: 'PRIVATE BETA',
    tags: ['TEXT TO VIDEO', '4 TO 8 SECONDS', 'LANDSCAPE OR PORTRAIT'],
    links: [
      { label: 'Open Aurora Motion', href: `${SITE}/motion.html` },
      { label: 'Get Primegram X', href: `${PGX}/` },
    ],
    scene: look('ribbons', 'ember', 15, { knot: 0.35, coreAmp: 0.45 }),
  },

  /* ============================== FOUNDER ============================== */
  {
    id: 'javan-omeri',
    group: 'FOUNDER',
    title: 'JAVAN OMERI',
    tagline: 'Founder of AURORA EMPIRE | Founder & CEO of Primegram X',
    blurb:
      'Javan Omeri is a 17-year-old Kenyan software architect, entrepreneur, and independent music producer redefining what a solo builder can ship before graduating high school. Operating under his creative identities MR. AURA, JP7 Ultra, and JAVA PRIME ULTRA, Javan began building software independently—turning late-night code sessions into AURORA EMPIRE, a multi-product technology powerhouse.',
    badge: 'FOUNDER',
    tags: ['MR. AURA', 'JP7 Ultra', 'JAVA PRIME ULTRA'],
    scene: look('galaxy', 'gold', 16, { coreScale: 1.15, rings: 1 }),
  },
  {
    id: 'the-build',
    group: 'FOUNDER',
    title: 'THE BUILD',
    tagline: 'From prototypes to a unified suite',
    blurb:
      'What started with early experimental prototypes rapidly evolved into full-scale production platforms. Instead of stopping at a single product, Javan architected an entire unified suite of 30 applications connected under one ecosystem—headlined by Primegram X, his flagship Gen-Z social platform, alongside Aurora AI, Aurora Vault, PrimePass, Aurora Sentinel, Aurora Drive, and Aurora Scholar. Balancing high school academics with real-world software engineering, he designed systems integrating real-time communication, AI automation, and East African digital payments (M-Pesa and Paystack) from the ground up.',
    badge: 'STORY',
    tags: ['30 APPS', 'AI AUTOMATION', 'M-PESA', 'PAYSTACK'],
    scene: look('helix', 'violet', 17),
  },
  {
    id: 'the-stance',
    group: 'FOUNDER',
    title: 'THE STANCE',
    tagline: 'Global-standard software, built here',
    blurb:
      'Today, as Founder of AURORA EMPIRE and Founder & CEO of Primegram X, Javan stands among a new wave of young Kenyan tech founders building global-standard software, custom AI tools, and digital experiences designed to compete on the world stage.',
    badge: 'VISION',
    tags: ['KENYAN TECH', 'CUSTOM AI TOOLS', 'WORLD STAGE'],
    scene: look('terrain', 'sunset', 18),
  },
  {
    id: 'by-the-numbers',
    group: 'FOUNDER',
    title: 'BY THE NUMBERS',
    tagline: 'The empire at a glance',
    blurb: 'A solo-built ecosystem, shipped before graduating high school.',
    badge: 'STATS',
    factsLayout: 'list',
    facts: [
      { k: '30+', v: 'Connected live apps' },
      { k: '17', v: 'Age founded' },
      { k: '2', v: 'Flagship brands (AURORA EMPIRE & Primegram X)' },
    ],
    tags: ['AURORA EMPIRE', 'PRIMEGRAM X'],
    scene: look('shell', 'gold', 19, { coreScale: 1.3, coreAmp: 0.14 }),
  },

  /* ============================== MORE ============================== */
  {
    id: 'one-ecosystem',
    group: 'MORE',
    title: 'ONE ECOSYSTEM',
    tagline: 'Connected under one roof',
    blurb:
      'Primegram X is the headline of a suite that also includes Aurora AI, Aurora Vault, PrimePass, Aurora Sentinel, Aurora Drive and Aurora Scholar, joined by real-time communication, AI automation and East African digital payments through M-Pesa and Paystack.',
    badge: 'ECOSYSTEM',
    tags: ['PRIMEGRAM X', 'AURORA AI', 'AURORA VAULT', 'PRIMEPASS', 'AURORA SENTINEL', 'AURORA DRIVE', 'AURORA SCHOLAR'],
    scene: look('torus', 'cyan', 20, { knot: 0.5 }),
  },
  {
    id: 'install-support',
    group: 'MORE',
    title: 'INSTALL & SUPPORT',
    tagline: 'Get the apps on Android',
    blurb:
      'Install, update and open AURORA EMPIRE apps from your phone with Prime Store. The first time you install an app, Android asks you to let Prime Store install apps. Having trouble installing? Email support@primegramx.co.ke.',
    badge: 'HELP',
    facts: [
      { k: 'Works on', v: 'Android 7 and newer, or any web browser' },
      { k: 'Price', v: 'Free' },
      { k: 'Language', v: 'English' },
    ],
    tags: ['PRIME STORE', 'ANDROID 7+'],
    links: [
      { label: 'Open Prime Store', href: `${SITE}/store.html` },
      { label: 'Email support', href: `mailto:${BRAND.contactEmail}` },
    ],
    scene: look('ribbons', 'emerald', 21),
  },
  {
    id: 'privacy-first',
    group: 'MORE',
    title: 'PRIVACY FIRST',
    tagline: 'Built to keep your data on your phone',
    blurb:
      'Aurora Studio has no internet permission, so it cannot upload your videos. Aurora AI keeps your chats on your phone. Aurora Future Me makes the poster on your phone. Prime Store counts visits with a random code kept on your device, not your name or number.',
    badge: 'PRIVACY',
    tags: ['NO UPLOADS', 'ON-DEVICE', 'NO NAME OR NUMBER'],
    links: [
      { label: 'Privacy policy', href: `${PGX}/privacy` },
      { label: 'Terms', href: `${PGX}/terms` },
    ],
    scene: look('shell', 'ice', 22, { coreScale: 1, coreAmp: 0.15 }),
  },

  /* ============================== CONTACT ============================== */
  {
    id: 'talk-to-us',
    group: 'CONTACT',
    title: 'TALK TO US',
    tagline: 'Partnerships, press and support',
    blurb: 'For partnerships, press and support, email the company.',
    badge: 'CONTACT',
    facts: [{ k: 'Email', v: BRAND.contactEmail }],
    tags: ['© 2026 AURORA EMPIRE'],
    links: [
      { label: 'Email the company', href: `mailto:${BRAND.contactEmail}` },
      { label: 'Privacy', href: `${PGX}/privacy` },
      { label: 'Terms', href: `${PGX}/terms` },
    ],
    scene: look('galaxy', 'violet', 23, { coreScale: 1.2, rings: 1 }),
  },
];

export const CHAPTERS: readonly Chapter[] = DRAFTS.map((d, i) => {
  const media = MEDIA[d.id];
  if (!media) throw new Error(`Missing media for card "${d.id}" in auroraMedia.ts`);
  return { ...d, media, index: String(i + 1).padStart(2, '0') };
});

/* ------------------------------------------------------------------ *
 *  Flat list of every picture, for the full-view lightbox             *
 * ------------------------------------------------------------------ */

export interface GalleryEntry extends MediaItem {
  /** step of the card the picture belongs to */
  step: number;
  title: string;
}

function buildGallery(): { list: GalleryEntry[]; index: Record<string, number> } {
  const list: GalleryEntry[] = [];
  const index: Record<string, number> = {};
  CHAPTERS.forEach((c, i) => {
    [...c.media.items, ...(c.media.icon ? [c.media.icon] : [])].forEach((m) => {
      if (index[m.src] !== undefined) return;
      index[m.src] = list.length;
      list.push({ ...m, step: i + 1, title: c.title });
    });
  });
  return { list, index };
}

const built = buildGallery();
export const GALLERY: readonly GalleryEntry[] = built.list;
/** src → position in GALLERY */
export const GALLERY_INDEX: Readonly<Record<string, number>> = built.index;

/** Step 0 is the hero; steps 1..N are the cards. */
export const LAST_STEP = CHAPTERS.length;

export function sceneForStep(step: number): ScenePreset {
  if (step <= 0) return HERO.scene;
  return CHAPTERS[Math.min(step, CHAPTERS.length) - 1].scene;
}
