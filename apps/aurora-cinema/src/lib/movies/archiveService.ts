import { cached, HOUR } from './cache.ts'
import type { MovieSource } from './types.ts'

/* Full films from the Internet Archive (archive.org), through its public search and metadata APIs.
 *
 * Being on archive.org doesn't make a film free: people upload, and even label "public domain", films that aren't.
 * So Auri plays one only when the film itself is in the public domain in the US:
 *   - it was released long enough ago that copyright has run out (95 full years), or
 *   - it is in public/classics.json, a list checked by hand (see scripts/build-classics.mjs).
 * The few modern films in public/shared-films.json play too: their makers let anyone share them.
 */
const ARCHIVE = 'https://archive.org'

export const newestExpiredYear = (now = new Date()) => now.getFullYear() - 96
export const isExpired = (year: number | null | undefined, now?: Date) => !!year && year > 1880 && year <= newestExpiredYear(now)

export interface ArchiveDoc { identifier: string; title?: string; year?: string | number }
export interface Wanted { title: string; originalTitle?: string; year: number | null; runtime: number | null }

/* ---------- is this upload the film? ---------- */
const norm = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/&/g, ' and ').replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const bare = (s: string) => norm(s).replace(/^(?:the|a|an) /, '')
// New versions of an old film (restorations, coloured or dubbed copies, commentary) can have a copyright of their own.
const OTHER_VERSION = /criterion|kino lorber|blu.?ray|(?:br|bd|dvd|web).?rip|web.?dl|\bamzn\b|hdtv|restor|remaster|colou?ri[sz]ed|in colou?r\b|upscal|\bai\b|\b4 ?k\b|commentary|riff|mst3k|dubbed|dublaj|español|subtitulad|handjob|trailer|preview|teaser|excerpt|\bclips?\b|\breel \d|\bpart \d|double feature|featurette|making of|review|soundtrack|radio/i
const NOISE = new Set('full movie film feature the video version ipod flash dvd hd sd hq widescreen mpeg mpeg2 mpeg4 mp4 avi divx xvid 480p 720p 1080p english silent public domain classic complete uncut'.split(' '))

export function isSameFilm(doc: ArchiveDoc, film: Wanted): boolean {
  if (!doc.title || OTHER_VERSION.test(`${doc.title} ${doc.identifier.replace(/[_.-]/g, ' ')}`)) return false
  const text = bare(doc.title)
  const names = [film.title, film.originalTitle].filter((n): n is string => !!n).map(bare).filter(Boolean)
  for (const name of names) {
    if (text !== name && !text.startsWith(`${name} `)) continue
    const rest = text.slice(name.length).trim().split(' ').filter(Boolean)
    const year = rest.find((w) => /^(?:18|19|20)\d\d$/.test(w))
    const nearly = (y: number) => !film.year || Math.abs(y - film.year) <= 1
    if (year && !nearly(Number(year))) continue
    // After the name comes the year, or nothing but words like "full movie". Anything else is a different title.
    if (!(rest[0] === year && year) && !rest.every((w) => w === year || NOISE.has(w))) continue
    if (!year && doc.year && !nearly(Number(doc.year))) continue
    return true
  }
  return false
}

/* ---------- which file to stream ---------- */
interface ArchiveFile { name: string; format?: string; length?: string; height?: string; size?: string; private?: string }
export interface ArchiveItem { metadata?: { identifier?: string; title?: string; description?: string | string[] }; files?: ArchiveFile[]; is_dark?: boolean }

const seconds = (s?: string) => (s ? s.split(':').reduce((t, n) => t * 60 + Number(n), 0) || 0 : 0)
const path = (name: string) => name.split('/').map(encodeURIComponent).join('/')

/** Files that hold the whole film, best first. */
function wholeFiles(item: ArchiveItem, film: Wanted): ArchiveFile[] {
  if (item.is_dark || !item.files) return []
  // Silent films run at different speeds, so their lengths vary more.
  const [short, long] = film.year && film.year < 1930 ? [0.6, 1.6] : [0.85, 1.15]
  const whole = (f: ArchiveFile) => {
    const min = seconds(f.length) / 60
    return film.runtime ? min >= film.runtime * short && min <= film.runtime * long : min >= 40
  }
  const score = (f: ArchiveFile) => {
    const h = Number(f.height) || 0
    // The Archive's own h.264 copies start fast and play everywhere; huge originals stall on phones.
    return (/^h\.264/i.test(f.format ?? '') ? 1000 : 0) + (h <= 1080 ? h : 0) - (Number(f.size) > 3e9 ? 2000 : 0)
  }
  return item.files
    .filter((f) => /\.(?:mp4|m4v)$/i.test(f.name) && f.private !== 'true' && !/hevc|h\.?265/i.test(`${f.name} ${f.format}`) && !OTHER_VERSION.test(f.name.replace(/([a-z])(?=[A-Z])/g, '$1 ').replace(/[_.-]/g, ' ')) && whole(f))
    .sort((a, b) => score(b) - score(a))
}
const fileUrl = (id: string, name: string) => `${ARCHIVE}/download/${encodeURIComponent(id)}/${path(name)}`

export interface FileChoice { url: string; size: number; small: boolean }
/** What can be saved: the file Auri streams, and a clearly smaller one if there is one. */
export function fileChoices(id: string, item: ArchiveItem, film: Wanted): FileChoice[] {
  const files = wholeFiles(item, film).filter((f) => Number(f.size) > 0)
  if (!files.length) return []
  // A postage-stamp copy is only offered when there is nothing better that is small.
  const clear = files.filter((f) => !(Number(f.height) < 240))
  const least = (clear.length ? clear : files).reduce((a, b) => (Number(b.size) < Number(a.size) ? b : a))
  return [files[0], ...(Number(least.size) < Number(files[0].size) * 0.7 ? [least] : [])].map((f, i) => ({ url: fileUrl(id, f.name), size: Number(f.size), small: i === 1 }))
}

export function pickFile(id: string, item: ArchiveItem, film: Wanted): MovieSource | null {
  const file = wholeFiles(item, film)[0]
  if (!file || !item.files) return null
  const subs = item.files.filter((f) => /\.(?:srt|vtt)$/i.test(f.name) && f.private !== 'true')
  const written = subs.find((f) => !/\.asr\./i.test(f.name) && !/[._-](?:es|spa|fr|fre|de|ger|pt|por|it|ita|ru|rus|ar|ara)\.\w+$/i.test(f.name))
  const sub = written ?? (film.year && film.year < 1930 ? undefined : subs.find((f) => /\.asr\./i.test(f.name)))
  return {
    kind: 'archive', key: `archive:${id}`, itemId: id,
    url: fileUrl(id, file.name),
    // /cors/ is the Archive's address for reading a file from another site.
    ...(sub ? { subtitles: { url: `${ARCHIVE}/cors/${encodeURIComponent(id)}/${path(sub.name)}`, auto: !written } } : {}),
  }
}

/* ---------- asking archive.org ---------- */
async function get<T>(url: string, tries = 2): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) })
  if (res.ok) return res.json() as Promise<T>
  if ((res.status === 429 || res.status >= 500) && tries > 1) {
    await new Promise((r) => setTimeout(r, 1500))
    return get(url, tries - 1)
  }
  throw new Error(`archive ${res.status}`)
}

export async function searchArchive(q: string, rows: number, page = 1): Promise<ArchiveDoc[]> {
  const p = new URLSearchParams({ q, rows: String(rows), page: String(page), output: 'json' })
  p.append('sort[]', 'downloads desc')
  for (const f of ['identifier', 'title', 'year']) p.append('fl[]', f)
  return (await get<{ response?: { docs?: ArchiveDoc[] } }>(`${ARCHIVE}/advancedsearch.php?${p.toString()}`)).response?.docs ?? []
}
export const getItem = (id: string) => get<ArchiveItem>(`${ARCHIVE}/metadata/${encodeURIComponent(id)}`)

/** The film's uploads, best known first. `known` are ids from public/classics.json. Call it only for public-domain films. */
export function findOnArchive(film: Wanted & { id: number }, known: string[] = []): Promise<MovieSource[]> {
  return cached(`archive:${film.id}`, 7 * 24 * HOUR, async () => {
    const check = async (id: string) => {
      const item = await getItem(id)
      const about = [item.metadata?.description ?? ''].flat().join(' ')
      return /criterion|colou?ri[sz]ed/i.test(about) ? null : pickFile(id, item, film)
    }
    const good = async (ids: string[]) => {
      const answers = await Promise.allSettled(ids.map(check))
      if (ids.length && answers.every((a) => a.status === 'rejected')) throw new Error('archive unreachable')
      return answers.flatMap((a) => (a.status === 'fulfilled' && a.value ? [a.value] : []))
    }
    const first = await good(known.slice(0, 3))
    if (first.length) return first
    const name = film.title.replace(/["\\]/g, ' ')
    const docs = await searchArchive(`mediatype:movies AND title:("${name}")`, 40)
    return good(docs.filter((d) => !known.includes(d.identifier) && isSameFilm(d, film)).slice(0, 5).map((d) => d.identifier))
  })
}

/** Subtitles as WebVTT text, which is what browsers read. */
export async function loadSubtitles(url: string): Promise<string> {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) })
  if (!res.ok) throw new Error(`subtitles ${res.status}`)
  return toVtt(await res.text())
}
export const toVtt = (text: string) => {
  const t = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  if (t.startsWith('WEBVTT')) return t
  return `WEBVTT\n\n${t.replace(/(\d+:\d\d:\d\d)[,.](\d{1,3})/g, (_, a: string, ms: string) => `${a.padStart(8, '0')}.${ms.padEnd(3, '0')}`)}`
}

/* ---------- Free Classics ---------- */
export const CLASSIC_GENRES = ['Horror', 'Action', 'Comedy', 'Sci-Fi', 'Western', 'Animation', 'Drama'] as const
export type ClassicGenre = (typeof CLASSIC_GENRES)[number]
const SUBJECTS: Record<ClassicGenre, string> = {
  Horror: 'horror', Action: 'action OR adventure', Comedy: 'comedy', 'Sci-Fi': '"sci-fi" OR "science fiction"', Western: 'western OR westerns', Animation: 'animation OR animated OR cartoon', Drama: 'drama OR melodrama OR romance',
}
export const classicsQuery = (genre: ClassicGenre | null) =>
  `mediatype:movies AND (collection:feature_films OR collection:silent_films) AND year:[1900 TO ${newestExpiredYear()}]${genre ? ` AND subject:(${SUBJECTS[genre]})` : ''}`
/** A film's name without what uploaders add to it: "Metropolis (1927) HD" becomes "Metropolis". */
export const plainName = (title: string) => title.replace(/[([].*$/, '').replace(/\b(?:18|19)\d\d\b.*$/, '').replace(/\s[-–|:]\s.*$/, '').replace(/[\s,-]+$/, '').trim()
