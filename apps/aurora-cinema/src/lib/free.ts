import { IMG } from './images'
import { checkArchive } from './movies/sourceFinder'
import { getMovie, loadClassics } from './movies/tmdbService'
import type { Title } from './types'

/* Free, legal full-length films. Two sources:
 *  - The Internet Archive, only for films in the public domain in the US (see movies/archiveService).
 *  - Your own list in public/free-movies.json: a YouTube id (a channel's free full movie) or an Internet Archive id for a title.
 * Nothing here is a pirate source. */
export type FreeSource = { kind: 'archive' | 'youtube'; id: string; title?: string }

const ARCHIVE = 'https://archive.org'
export const archiveThumb = (id: string) => `${ARCHIVE}/services/img/${id}`
export const freeEmbed = (s: FreeSource) =>
  s.kind === 'youtube'
    ? `https://www.youtube-nocookie.com/embed/${s.id}?autoplay=1&rel=0&modestbranding=1`
    : `${ARCHIVE}/embed/${s.id}`

const memo = new Map<string, Promise<unknown>>()
const once = <T>(k: string, f: () => Promise<T>) => (memo.get(k) ?? (memo.set(k, f()), memo.get(k))) as Promise<T>

type Overrides = Record<string, { youtube?: string; archive?: string }>
const overrides = () => once<Overrides>('overrides', () =>
  fetch(`${import.meta.env.BASE_URL}free-movies.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({})))

/** A free full film for this title, if there is one. */
export function findFree(t: Title): Promise<FreeSource | null> {
  return once(`free:${t.type}:${t.id}`, async () => {
    const o = (await overrides())[`${t.type}:${t.id}`]
    if (o?.youtube) return { kind: 'youtube', id: o.youtube } as FreeSource
    if (o?.archive) return { kind: 'archive', id: o.archive } as FreeSource
    if (t.type !== 'movie') return null
    try {
      const [hit] = (await checkArchive(await getMovie(t.id, t))).sources
      return hit?.kind === 'archive' ? ({ kind: 'archive', id: hit.itemId } as FreeSource) : null
    } catch { return null }
  })
}

export interface FreeFilm { id: string; title: string; year: number | null; poster: string }
/** Popular free classics for the "Free to Watch" row. */
export function freeFilms(): Promise<FreeFilm[]> {
  return once('freeFilms', async () => {
    const films = await loadClassics()
    return films.slice(0, 40).map((c) => ({ id: c.archive[0], title: c.title, year: c.year, poster: IMG(c.poster, 'w342') ?? archiveThumb(c.archive[0]) }))
  })
}
