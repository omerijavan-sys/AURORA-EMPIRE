import type { Title } from './types'

/* Free, legal full-length films. Two sources:
 *  - Internet Archive's "feature_films" collection (public-domain and freely shared films), searched live.
 *  - Your own list in public/free-movies.json: a YouTube id (a channel's free full movie) or an Internet Archive id for a title.
 * Nothing here is a pirate source. */
export type FreeSource = { kind: 'archive' | 'youtube'; id: string; title?: string }

const ARCHIVE = 'https://archive.org'
export const archiveThumb = (id: string) => `${ARCHIVE}/services/img/${id}`
export const freeEmbed = (s: FreeSource) =>
  s.kind === 'youtube'
    ? `https://www.youtube-nocookie.com/embed/${s.id}?autoplay=1&rel=0&modestbranding=1`
    : `${ARCHIVE}/embed/${s.id}`

const norm = (s: string) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim()
const memo = new Map<string, Promise<unknown>>()
const once = <T>(k: string, f: () => Promise<T>) => (memo.get(k) ?? (memo.set(k, f()), memo.get(k))) as Promise<T>

type Overrides = Record<string, { youtube?: string; archive?: string }>
const overrides = () => once<Overrides>('overrides', () =>
  fetch(`${import.meta.env.BASE_URL}free-movies.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({})))

interface Doc { identifier: string; title?: string; year?: string | number }
async function search(q: string, rows: number, sort = 'downloads desc'): Promise<Doc[]> {
  const p = new URLSearchParams({ q, rows: String(rows), output: 'json', sort })
  ;['identifier', 'title', 'year'].forEach((f) => p.append('fl[]', f))
  const r = await fetch(`${ARCHIVE}/advancedsearch.php?${p.toString()}`)
  if (!r.ok) throw new Error('archive')
  return ((await r.json()).response?.docs ?? []) as Doc[]
}
const FILMS = 'collection:feature_films AND mediatype:movies'

/** A free full film for this title, if there is one. */
export function findFree(t: Title): Promise<FreeSource | null> {
  return once(`free:${t.type}:${t.id}`, async () => {
    const o = (await overrides())[`${t.type}:${t.id}`]
    if (o?.youtube) return { kind: 'youtube', id: o.youtube } as FreeSource
    if (o?.archive) return { kind: 'archive', id: o.archive } as FreeSource
    if (t.type !== 'movie') return null
    try {
      const want = norm(t.title)
      const safe = t.title.replace(/["\\]/g, ' ')
      const docs = await search(`${FILMS} AND title:("${safe}")`, 12)
      const hit = docs.find((d) => {
        if (!d.title || norm(d.title) !== want) return false
        const y = Number(d.year)
        return !t.year || !y || Math.abs(y - t.year) <= 1
      })
      return hit ? ({ kind: 'archive', id: hit.identifier } as FreeSource) : null
    } catch { return null }
  })
}

export interface FreeFilm { id: string; title: string; year: number | null; poster: string }
/** Popular free classics for the "Free to Watch" row. */
export function freeFilms(): Promise<FreeFilm[]> {
  return once('freeFilms', async () => {
    try {
      const docs = await search(`${FILMS} AND -subject:(adult OR erotic OR xxx)`, 40)
      return docs.filter((d) => d.title).map((d) => ({ id: d.identifier, title: d.title!, year: Number(d.year) || null, poster: archiveThumb(d.identifier) }))
    } catch { return [] }
  })
}
