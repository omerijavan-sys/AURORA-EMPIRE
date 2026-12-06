/**
 * Image catalogue for the experience.
 *
 * Every `src` is the ORIGINAL root-relative path the live site already serves
 * (https://auroraprime.co.ke/assets/…): nothing is copied, renamed or replaced.
 * Captions reuse the alt text from the site's own pages.
 */

export interface MediaItem {
  src: string;
  alt: string;
  /** intrinsic size, used to reserve space and keep aspect ratios */
  w: number;
  h: number;
}

/**
 * shards: one hero image split into offset glass shards (fractured parallax)
 * phones: portrait screenshots layered in depth (centre + two behind)
 * wide:   landscape screenshots layered in depth
 * icon:   app icon with depth echoes (for apps with no screenshots yet)
 */
export type MediaMode = 'shards' | 'phones' | 'wide' | 'icon';

export interface CardMedia {
  mode: MediaMode;
  items: readonly MediaItem[];
  icon?: MediaItem;
  /** CSS object-position for the hero crop */
  position?: string;
}

const A = '/assets';
const img = (file: string, alt: string, w: number, h: number): MediaItem => ({ src: `${A}/${file}`, alt, w, h });
const phone = (name: string, alt: string) => img(`shots/${name}.webp`, alt, 480, 1000);
const wide = (name: string, alt: string) => img(`shots/${name}.webp`, alt, 960, 444);

/* ---------- brand imagery (from the homepage) ---------- */
const ORB = img('aurora-orb.webp', 'AURORA EMPIRE emblem: a glass orb with gold and crimson light inside a gold ring', 960, 960);
const FOUNDER = img('founder.webp', 'Javan Omeri, founder of AURORA EMPIRE, holding a phone on a balcony at night', 960, 900);
const PGX_ART = img(
  'primegram-artwork.webp',
  'Artwork of three glass phone screens showing a profile, a music player and a live stream',
  1376,
  768,
);
const PGX_LOGO = img('primegram-logo.webp', 'Primegram X logo', 256, 256);
const SOCIAL = img('social-card.png', 'AURORA EMPIRE: apps and Primegram X', 1200, 630);

/* ---------- app icons ---------- */
const ICON = {
  store: img('store-icon.png', 'Prime Store icon', 192, 192),
  studio: img('studio-icon.png', 'Aurora Studio icon', 192, 192),
  launcher: img('icon-180.png', 'Aurora Launcher icon', 180, 180),
  chase: img('chase-icon.png', 'Aurora Chase icon', 512, 512),
  football: img('football-icon.png', 'Aurora Football icon', 192, 192),
  aura: img('aura-icon.png', 'Aurora Aura icon', 192, 192),
  vibe: img('vibe-icon.png', 'Vibe Check icon', 192, 192),
  future: img('future-icon.png', 'Aurora Future Me icon', 192, 192),
  ai: img('ai-icon.png', 'Aurora AI icon', 192, 192),
  crush: img('crush-icon.png', 'Aurora Crush icon', 192, 192),
  motion: img('motion-icon.png', 'Aurora Motion icon', 512, 512),
} as const;

/** Media per card id (see auroraChapters.ts). */
export const MEDIA: Record<string, CardMedia> = {
  'aurora-empire': { mode: 'shards', items: [ORB], position: 'center' },
  'what-we-do': { mode: 'wide', items: [SOCIAL], icon: ORB },
  'primegram-x': { mode: 'shards', items: [PGX_ART], icon: PGX_LOGO, position: 'center' },
  'inside-primegram-x': {
    mode: 'phones',
    items: [phone('primegram-1', 'Primegram X: The welcome page')],
    icon: PGX_LOGO,
  },
  'prime-store': {
    mode: 'phones',
    items: [phone('store-1', 'Prime Store: The Today page'), phone('store-2', 'Prime Store: An app’s page')],
    icon: ICON.store,
  },
  'aurora-studio': {
    mode: 'phones',
    items: [
      phone('studio-2', 'Aurora Studio: Captions on a video'),
      phone('studio-1', 'Aurora Studio: Projects and templates'),
      phone('studio-3', 'Aurora Studio: Cutting to the beat'),
      phone('studio-4', 'Aurora Studio: Adding text'),
    ],
    icon: ICON.studio,
  },
  'aurora-launcher': {
    mode: 'phones',
    items: [
      phone('launcher-1', 'Aurora Launcher: Home screen with the weather widget'),
      phone('launcher-2', 'Aurora Launcher: All apps and folders'),
      phone('launcher-3', 'Aurora Launcher: Settings and themes'),
    ],
    icon: ICON.launcher,
  },
  'aurora-chase': {
    mode: 'wide',
    items: [
      wide('chase-1', 'Aurora Chase: Racing at night with the police behind'),
      wide('chase-2', 'Aurora Chase: The start of a race'),
      wide('chase-3', 'Aurora Chase: Choosing a track and car'),
    ],
    icon: ICON.chase,
  },
  'aurora-football': {
    mode: 'phones',
    items: [
      phone('football-1', 'Aurora Football: The next match'),
      phone('football-2', 'Aurora Football: The live centre'),
      phone('football-3', 'Aurora Football: Private leagues'),
    ],
    icon: ICON.football,
  },
  'aurora-aura': {
    mode: 'phones',
    items: [
      phone('aura-3', 'Aurora Aura: Your score card'),
      phone('aura-1', 'Aurora Aura: Start your aura check'),
      phone('aura-2', 'Aurora Aura: One of the questions'),
    ],
    icon: ICON.aura,
  },
  'vibe-check': { mode: 'phones', items: [phone('vibe-1', 'Vibe Check: Making your link')], icon: ICON.vibe },
  'aurora-future-me': { mode: 'icon', items: [ICON.future] },
  'aurora-ai': { mode: 'icon', items: [ICON.ai] },
  'aurora-crush': {
    mode: 'phones',
    items: [
      phone('crush-2', 'Aurora Crush: The confessions wall'),
      phone('crush-1', 'Aurora Crush: Making your crush link'),
    ],
    icon: ICON.crush,
  },
  'aurora-motion': {
    mode: 'phones',
    items: [phone('motion-1', 'Aurora Motion: Describing a video')],
    icon: ICON.motion,
  },
  'javan-omeri': { mode: 'shards', items: [FOUNDER], position: 'center 30%' },
  'the-build': { mode: 'shards', items: [ORB], position: 'center' },
  'the-stance': { mode: 'shards', items: [FOUNDER], position: 'center 70%' },
  'by-the-numbers': { mode: 'icon', items: [PGX_LOGO] },
  'one-ecosystem': { mode: 'shards', items: [PGX_ART], position: 'left center' },
  'install-support': {
    mode: 'phones',
    items: [phone('store-2', 'Prime Store: An app’s page'), phone('store-1', 'Prime Store: The Today page')],
    icon: ICON.store,
  },
  'privacy-first': { mode: 'icon', items: [ICON.launcher] },
  'talk-to-us': { mode: 'wide', items: [SOCIAL], icon: ORB },
};
