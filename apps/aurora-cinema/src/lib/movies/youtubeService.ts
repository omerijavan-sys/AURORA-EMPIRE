import { nollywoodFilms, pickFilm, searchOfficial, YouTubeError, type ChannelFilm, type OfficialVideo } from '../../../supabase/functions/_shared/youtube.ts'
import { region } from '../images'
import { onRefresh } from '../refresh'
import { SUPABASE_URL } from '../supabase'
import { cached, HOUR } from './cache.ts'
import { isNollywood, toFilms, type NollywoodFilm } from './nollywood'
import type { Movie, MovieSource, Streaming } from './types'

/* Full films that studios and film archives put on YouTube themselves. In order:
 *  1. Films listed in public/streaming.json, and those pinned by hand in public/free-movies.json. These need no key.
 *  2. A YouTube Data API v3 search. The key is the YOUTUBE_API_KEY secret in Supabase, used by supabase/functions/drama-search,
 *     or VITE_YOUTUBE_API_KEY in .env for local work. A new key allows about 100 searches a day, so a film is only looked up when someone asks for it. */
const BROWSER_KEY = import.meta.env.VITE_YOUTUBE_API_KEY as string | undefined

/** none: looked, and no official channel has it. setup: no key yet. busy: today's searches are used up. */
export type YouTubeStatus = 'found' | 'none' | 'setup' | 'busy' | 'error'
export interface YouTubeResult { status: YouTubeStatus; sources: MovieSource[] }

type Pins = Record<string, { youtube?: string; channel?: string; archive?: string }>
let pins: Promise<Pins> | null = null
export const loadPins = () => (pins ??= fetch(`${import.meta.env.BASE_URL}free-movies.json`).then((r) => { if (!r.ok) throw new Error('pins'); return r.json() as Promise<Pins> }).catch(() => { pins = null; return {} as Pins }))

let streaming: Promise<Streaming[]> | null = null
const voices = new Map<number, string>()
const languageName = new Intl.DisplayNames('en', { type: 'language' })
const voice = (f: Streaming, y: Streaming['youtube'][number]) => y.audio ?? languageName.of(f.language) ?? f.language
export const loadStreaming = () => (streaming ??= fetch(`${import.meta.env.BASE_URL}streaming.json`).then((r) => { if (!r.ok) throw new Error('streaming'); return r.json() as Promise<Streaming[]> })
  .then((all) => { for (const f of all) voices.set(f.id, voice(f, f.youtube[0])); return all }).catch(() => { streaming = null; return [] as Streaming[] }))

/* Nollywood films come straight from their producers' channels, so new ones appear by themselves. */
let nollywood: Promise<NollywoodFilm[]> | null = null
onRefresh(() => { nollywood = null })
async function askNollywood(): Promise<ChannelFilm[]> {
  if (BROWSER_KEY) return nollywoodFilms(BROWSER_KEY)
  if (!SUPABASE_URL) throw new YouTubeError('key', 'no YouTube key')
  const res = await fetch(`${SUPABASE_URL}/functions/v1/drama-search?kind=nollywood`, { signal: AbortSignal.timeout(20_000) })
  if (!res.ok) throw new YouTubeError('failed', `drama-search ${res.status}`)
  return ((await res.json()) as { videos: ChannelFilm[] }).videos
}
export const loadNollywood = () => (nollywood ??= cached('nollywood', 12 * HOUR, askNollywood).then((v) => {
  const films = toFilms(v, region)
  for (const f of films) voices.set(f.id, 'Nollywood')
  return films
}).catch(() => { nollywood = null; return [] as NollywoodFilm[] }))

/** What a listed film's card says about it: "English", "Hindi dub", "Nollywood". Known once the list has loaded. */
export const voiceOf = (id: number) => voices.get(id)

export async function pinnedFilm(id: number): Promise<MovieSource[]> {
  if (isNollywood(id)) return (await loadNollywood()).filter((f) => f.id === id).map(({ source }) => ({ kind: 'youtube', key: `youtube:${source.id}`, videoId: source.id, channel: source.channel }))
  const [pinned, all] = await Promise.all([loadPins(), loadStreaming()])
  const p = pinned[`movie:${id}`]
  const f = all.find((x) => x.id === id)
  return [
    ...(p?.youtube ? [{ kind: 'youtube' as const, key: `youtube:${p.youtube}`, videoId: p.youtube, channel: p.channel }] : []),
    ...(f?.youtube ?? []).filter((y) => y.id !== p?.youtube).map((y) => ({ kind: 'youtube' as const, key: `youtube:${y.id}`, videoId: y.id, channel: y.channel, voice: voice(f!, y) })),
  ]
}

async function ask(q: string): Promise<OfficialVideo[]> {
  if (BROWSER_KEY) return searchOfficial(q, BROWSER_KEY, 'movie')
  if (!SUPABASE_URL) throw new YouTubeError('key', 'no YouTube key')
  const res = await fetch(`${SUPABASE_URL}/functions/v1/drama-search?kind=movie&q=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(20_000) })
  if (res.ok) return ((await res.json()) as { videos: OfficialVideo[] }).videos
  throw new YouTubeError(res.status === 404 || res.status === 503 ? 'key' : res.status === 429 ? 'quota' : 'failed', `drama-search ${res.status}`)
}

export async function findOnYouTube(m: Movie): Promise<YouTubeResult> {
  const own = await pinnedFilm(m.id)
  if (isNollywood(m.id)) return { status: own.length ? 'found' : 'none', sources: own }
  const query = `${m.title} ${m.year ?? ''} full movie official free`.replace(/\s+/g, ' ').slice(0, 140)
  try {
    const videos = await cached(`youtube:${m.id}`, 7 * 24 * HOUR, () => ask(query))
    const found = pickFilm(videos, { names: [m.title, m.originalTitle ?? ''].filter(Boolean), year: m.year, runtime: m.runtime }, region)
    const sources: MovieSource[] = [...own, ...found.map((v) => ({ kind: 'youtube' as const, key: `youtube:${v.id}`, videoId: v.id, channel: v.channel })).filter((s) => !own.some((o) => o.key === s.key))]
    return { status: sources.length ? 'found' : 'none', sources }
  } catch (e) {
    const reason = e instanceof YouTubeError ? e.reason : 'failed'
    if (reason === 'key') console.info('Auri Movies: YouTube search has no key. Set YOUTUBE_API_KEY (see "Movies section" in apps/aurora-cinema/README.md).')
    return { status: own.length ? 'found' : reason === 'key' ? 'setup' : reason === 'quota' ? 'busy' : 'error', sources: own }
  }
}
