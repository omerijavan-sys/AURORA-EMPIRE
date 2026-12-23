import { CATALOG } from '../catalog'
import { region } from '../images'
import { GENRE_IDS, getDetail, list, tmdb, tmdbReady, type RawItem } from '../tmdb'
import type { Title } from '../types'
import { classicsQuery, isExpired, plainName, searchArchive, type ClassicGenre } from './archiveService.ts'
import { cached, HOUR } from './cache.ts'
import type { Classic, Movie } from './types'

/* ---------- Free Classics list ---------- */
let classics: Promise<Classic[]> | null = null
let classicsNow: Classic[] = []
export const loadClassics = () => (classics ??= fetch(`${import.meta.env.BASE_URL}classics.json`).then((r) => { if (!r.ok) throw new Error('classics'); return r.json() as Promise<Classic[]> })
  .then((c) => (classicsNow = c)).catch(() => { classics = null; return classicsNow }))

const hue = (n: number) => `hsl(${((n * 137.508) % 360).toFixed(0)} 55% 45%)`
export const classicTitle = (c: Classic): Title => ({ ...c, type: 'movie', accent: hue(c.id), badges: [], trailer: null })
const slim = (t: Title): Title => ({ ...t, overview: t.overview.slice(0, 320) })

/* ---------- rows ---------- */
export interface RowSpec { key: string; title: string; path: string; params?: Record<string, string>; seed: (t: Title) => boolean }
const by = (genre: string): Omit<RowSpec, 'key' | 'title'> => ({
  path: '/discover/movie', params: { with_genres: String(GENRE_IDS[genre].movie), sort_by: 'popularity.desc', include_adult: 'false' }, seed: (t) => t.genres.includes(genre),
})
const any = () => true
export const ROWS: RowSpec[] = [
  { key: 'trending', title: 'Trending Now', path: '/trending/movie/week', seed: (t) => (t.year ?? 0) >= 2010 },
  { key: 'popular', title: 'Popular', path: '/movie/popular', params: { region }, seed: any },
  { key: 'top', title: 'Top Rated', path: '/movie/top_rated', seed: (t) => t.rating >= 8 },
  { key: 'cinemas', title: 'In Cinemas Now', path: '/movie/now_playing', params: { region }, seed: () => false },
  { key: 'action', title: 'Action', ...by('Action') },
  { key: 'comedy', title: 'Comedy', ...by('Comedy') },
  { key: 'horror', title: 'Horror', ...by('Horror') },
  { key: 'romance', title: 'Romance', ...by('Romance') },
  { key: 'scifi', title: 'Sci-Fi', ...by('Sci-Fi') },
  { key: 'animation', title: 'Animation', ...by('Animation') },
  { key: 'thriller', title: 'Edge-of-Seat Thrillers', ...by('Thriller') },
  { key: 'soon', title: 'Coming Soon', path: '/movie/upcoming', params: { region }, seed: () => false },
  { key: 'live', title: 'Live & Concert Experiences', ...by('Music') },
]

/** Titles that ship with the app: used until TMDB answers for the first time, or when it can't. */
async function seeds(): Promise<Title[]> {
  const own = CATALOG.filter((t) => t.type === 'movie')
  return [...own, ...(await loadClassics()).filter((c) => !own.some((o) => o.id === c.id)).map(classicTitle)]
}
export async function loadRow(r: RowSpec): Promise<{ items: Title[]; live: boolean }> {
  try {
    if (!tmdbReady) throw new Error('no key')
    return { items: await cached(`row:${r.key}`, 6 * HOUR, async () => {
      const items = list(await tmdb<{ results: RawItem[] }>(r.path, r.params), 'movie').map(slim)
      if (!items.length) throw new Error('empty')
      return items
    }), live: true }
  } catch {
    return { items: (await seeds()).filter(r.seed).slice(0, 20), live: false }
  }
}

/* ---------- search and filters ---------- */
export const MOVIE_GENRES = ['Action', 'Comedy', 'Horror', 'Romance', 'Sci-Fi', 'Animation', 'Thriller', 'Drama', 'Family', 'Crime', 'Fantasy', 'Documentary']
export interface Years { label: string; from: number; to: number }
export const YEARS: Years[] = (() => {
  const now = new Date().getFullYear()
  const decade = Math.floor(now / 10) * 10
  return [
    ...[now, now - 1].map((y) => ({ label: String(y), from: y, to: y })),
    ...[decade, decade - 10, decade - 20, decade - 30, decade - 40].map((d) => ({ label: `${d}s`, from: d, to: d + 9 })),
    { label: 'Older', from: 1880, to: decade - 41 },
  ]
})()
export interface MovieFilter { text: string; genre: string | null; years: Years | null }

export interface Found { items: Title[]; more: boolean; offline: boolean }
export async function searchMovies(f: MovieFilter, page: number): Promise<Found> {
  const text = f.text.trim()
  const fits = (t: Title) => (!f.genre || t.genres.includes(f.genre)) && (!f.years || (!!t.year && t.year >= f.years.from && t.year <= f.years.to))
  try {
    if (!tmdbReady) throw new Error('no key')
    const raw = text
      ? await tmdb<{ results: RawItem[]; total_pages: number }>('/search/movie', { query: text, page, include_adult: 'false', ...(f.years?.from === f.years?.to ? { primary_release_year: f.years?.from } : {}) })
      : await tmdb<{ results: RawItem[]; total_pages: number }>('/discover/movie', {
        page, include_adult: 'false', sort_by: 'popularity.desc', with_genres: f.genre ? GENRE_IDS[f.genre].movie : undefined,
        'primary_release_date.gte': f.years ? `${f.years.from}-01-01` : undefined, 'primary_release_date.lte': f.years ? `${f.years.to}-12-31` : undefined,
      })
    return { items: list(raw, 'movie').filter(text ? fits : any), more: page < Math.min(raw.total_pages, 20), offline: false }
  } catch {
    const q = text.toLowerCase()
    return { items: page > 1 ? [] : (await seeds()).filter((t) => t.title.toLowerCase().includes(q) && fits(t)).slice(0, 60), more: false, offline: true }
  }
}

/* ---------- one film ---------- */
export async function getMovie(id: number, known?: Title): Promise<Movie> {
  const all = await loadClassics()
  const c = all.find((x) => x.id === id)
  const seed = known ?? (c ? classicTitle(c) : undefined)
  const m: Movie = await getDetail('movie', id, seed)
  const similar = m.similar.length ? m.similar : all.filter((x) => x.id !== id && x.genres.some((g) => m.genres.includes(g))).slice(0, 12).map(classicTitle)
  return { ...m, originalTitle: m.originalTitle ?? c?.originalTitle, runtime: m.runtime || c?.runtime || null, similar }
}

/* ---------- Free Classics page ---------- */
const PAGE = 40
/** Our checked list, then more films straight from archive.org's search. Each one is matched on TMDB, which confirms its name and its age. */
export async function moreClassics(genre: ClassicGenre | null, page: number): Promise<{ items: Title[]; more: boolean }> {
  return cached(`classics:${genre ?? 'all'}:${page}`, 24 * HOUR, async () => {
    const docs = await searchArchive(classicsQuery(genre), PAGE, page)
    const wanted = new Map(docs.map((d) => [plainName([d.title ?? ''].flat()[0]), Number(d.year)] as const).filter(([t]) => t.length > 1))
    const found = await Promise.allSettled([...wanted].map(async ([title, year]) => {
      const key = title.toLowerCase()
      const hits = list(await tmdb<{ results: RawItem[] }>('/search/movie', { query: title, include_adult: 'false' }), 'movie')
      return hits.find((h) => h.title.toLowerCase() === key && isExpired(h.year) && Math.abs(h.year! - year) <= 1)
    }))
    if (docs.length && found.every((f) => f.status === 'rejected')) throw new Error('tmdb')
    const items = found.flatMap((f) => (f.status === 'fulfilled' && f.value ? [slim(f.value)] : []))
    return { items: items.filter((t, i) => items.findIndex((x) => x.id === t.id) === i), more: docs.length === PAGE && page < 10 }
  })
}
