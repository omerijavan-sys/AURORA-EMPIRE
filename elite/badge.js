// PrimeGram Elite: the same verification badges as PrimeGram X (blue tick, Prime Gold, Founder Black,
// Prime All Access, Official shield), with PrimeGram X's shapes and fixed colours that do not change with the theme.

/** Profile columns the badge needs. */
export const BADGE_COLS = 'is_verified,is_official,badge';

const svg = (cls, title, paths) =>
  ` <span class="vbadge ${cls}" title="${title}" role="img" aria-label="${title}"><svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg></span>`;
const CHECK = '<path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76"/><path d="m16 9-5.5 5.5L8 12"/>';
const SHIELD = '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>';
const GEM = '<path d="M10.5 3 8 9l4 13 4-13-2.5-6"/><path d="M17 3a2 2 0 0 1 1.6.8l3 4a2 2 0 0 1 .013 2.382l-7.99 10.986a2 2 0 0 1-3.247 0l-7.99-10.986A2 2 0 0 1 2.4 7.8l2.998-3.997A2 2 0 0 1 7 3z"/><path d="M2 9h20"/>';

/** The badge for a profile, as HTML (empty when it has none). Same order of priority as PrimeGram X. */
export function badge(p) {
  if (!p) return '';
  if (p.is_official) return svg('gold glow', 'Official Primegram account', SHIELD);
  if (p.badge === 'gold') return svg('gold glow', 'Prime Gold', CHECK);
  if (p.badge === 'black') return svg('black', 'Founder Black', CHECK);
  if (p.badge === 'all_access') return svg('gold pink', 'Prime All Access', GEM);
  if (p.badge === 'blue' || p.is_verified) return svg('blue', p.badge === 'blue' ? 'Prime Blue' : 'Verified', CHECK);
  return '';
}
