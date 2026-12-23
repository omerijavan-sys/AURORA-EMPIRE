import type { Title } from '../types'
import type { Country, Drama } from './types'

export const COUNTRIES: Record<Country, { flag: string; label: string; name: string }> = {
  KR: { flag: '🇰🇷', label: 'Korean', name: 'South Korea' },
  CN: { flag: '🇨🇳', label: 'Chinese', name: 'China' },
  JP: { flag: '🇯🇵', label: 'Japanese', name: 'Japan' },
  TH: { flag: '🇹🇭', label: 'Thai', name: 'Thailand' },
}
export const GENRE_FILTERS = ['Romance', 'Action', 'Comedy', 'Historical'] as const

let loading: Promise<Drama[]> | null = null
/** The catalog in public/dramas.json. To use an API instead, return its dramas here in the same shape. */
export function loadDramas(): Promise<Drama[]> {
  loading ??= fetch(`${import.meta.env.BASE_URL}dramas.json`)
    .then((r) => { if (!r.ok) throw new Error(`dramas.json ${r.status}`); return r.json() as Promise<Drama[]> })
    .catch((e) => { loading = null; throw e })
  return loading
}

const plain = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim()

export interface DramaFilter { text: string; country: Country | null; genre: string | null; watch?: 'full' | 'dub' | null }
export function filterDramas(dramas: Drama[], { text, country, genre, watch }: DramaFilter) {
  const words = plain(text).split(' ').filter(Boolean)
  return dramas.filter((d) => {
    if (watch && !d[watch]) return false
    if (country && d.country !== country) return false
    if (genre && !d.genres.includes(genre)) return false
    if (!words.length) return true
    const c = COUNTRIES[d.country]
    const hay = plain([d.title, d.originalTitle, ...(d.altTitles ?? []), ...d.cast, ...d.genres, c.label, c.name, String(d.year)].join(' '))
    return words.every((w) => hay.includes(w))
  })
}

export const trendingDramas = (dramas: Drama[]) =>
  dramas.filter((d) => d.trending).sort((a, b) => a.trending! - b.trending!)

/** Dramas that play in full, for when one doesn't: dubbed first, then the closest in kind. */
export const playableDramas = (d: Drama, all: Drama[]) => similarDramas(d, all.filter((x) => x.full), 60).sort((a, b) => Number(!!b.dub) - Number(!!a.dub)).slice(0, 8)

export function similarDramas(d: Drama, all: Drama[], max = 12) {
  const score = (x: Drama) => x.genres.filter((g) => d.genres.includes(g)).length * 2 + (x.country === d.country ? 1.5 : 0) + x.rating / 10 + (x.full ? 3 : 0)
  return all.filter((x) => x.id !== d.id).sort((a, b) => score(b) - score(a)).slice(0, max)
}

const hue = (id: string) => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7)

const titles = new WeakMap<Drama, Title>()
/** A drama as one of Auri's titles, so the shared artwork, backlight and trailer lookup work on it. */
export function asTitle(d: Drama): Title {
  let t = titles.get(d)
  if (!t) {
    t = {
      id: d.tmdbId ?? 0, type: 'tv', title: d.title, overview: d.synopsis, year: d.year, runtime: null, genres: d.genres, rating: d.rating,
      poster: d.poster, backdrop: d.backdrop, trailer: d.trailer ?? null, accent: `hsl(${hue(d.id)} 55% 45%)`,
    }
    titles.set(d, t)
  }
  return t
}
