import { pickEpisode, searchOfficial, YouTubeError, type OfficialVideo } from '../../../supabase/functions/_shared/youtube.ts'
import { region } from '../images'
import { SUPABASE_URL } from '../supabase'
import type { Drama, Source } from './types'

/* Finds where an episode plays on YouTube. In order:
 *  1. Videos you pinned in public/dramas.json (episodeVideos, youtubePlaylistId). These need no API key.
 *  2. A YouTube Data API v3 search, official channels only. Where the key goes:
 *       - recommended: the YOUTUBE_API_KEY secret in Supabase, used by supabase/functions/drama-search. It stays private.
 *       - for local work: VITE_YOUTUBE_API_KEY in .env. It ends up in the page, so restrict it to your sites in Google Cloud.
 * YouTube has no search without a key, so with neither of these the player shows the official trailer. */
const BROWSER_KEY = import.meta.env.VITE_YOUTUBE_API_KEY as string | undefined

/** found: sources may still be empty, meaning no official channel has it. setup: search has no key yet. busy: today's searches are used up. */
export type FindResult = { status: 'found'; sources: Source[] } | { status: 'setup' | 'busy' | 'error'; sources: Source[] }

/* One search returns up to 50 videos, often many episodes at once, so everything found is remembered per drama. */
const CACHE = 'ac:drama:yt'
const DAY = 86_400_000
const KEEP = 7 * DAY
interface Found { at: number; videos: OfficialVideo[]; asked: Record<string, number> }
const readCache = (): Record<string, Found> => {
  try { return JSON.parse(localStorage.getItem(CACHE) ?? '{}') ?? {} } catch { return {} }
}
const recall = (id: string): Found => {
  const f = readCache()[id]
  return f && Date.now() - f.at < KEEP ? f : { at: Date.now(), videos: [], asked: {} }
}
function remember(id: string, episode: number, videos: OfficialVideo[]) {
  const f = recall(id)
  const merged = { ...f, videos: [...f.videos, ...videos.filter((v) => !f.videos.some((x) => x.id === v.id))], asked: { ...f.asked, [episode]: Date.now() } }
  try { localStorage.setItem(CACHE, JSON.stringify({ ...readCache(), [id]: merged })) } catch { /* storage full: search again next time */ }
  return merged.videos
}

async function search(q: string): Promise<OfficialVideo[]> {
  if (BROWSER_KEY) return searchOfficial(q, BROWSER_KEY)
  if (!SUPABASE_URL) throw new YouTubeError('key', 'no YouTube key')
  // No extra headers: a plain request is also readable when the function isn't deployed yet (404).
  const res = await fetch(`${SUPABASE_URL}/functions/v1/drama-search?q=${encodeURIComponent(q)}`)
  if (res.ok) return ((await res.json()) as { videos: OfficialVideo[] }).videos
  throw new YouTubeError(res.status === 404 || res.status === 503 ? 'key' : res.status === 429 ? 'quota' : 'failed', `drama-search ${res.status}`)
}

const pinned = (d: Drama, episode: number): Source[] => {
  const id = d.episodeVideos?.[episode]
  return [
    ...(id ? [{ key: id, videoId: id }] : []),
    ...(d.youtubePlaylistId ? [{ key: `${d.youtubePlaylistId}:${episode}`, playlist: { id: d.youtubePlaylistId, index: episode - 1 } }] : []),
  ]
}

const running = new Map<string, Promise<FindResult>>()

/** Sources for an episode, best first. `more` searches again even when some are already known. */
export function findEpisode(d: Drama, episode: number, more = false): Promise<FindResult> {
  const id = `${d.id}:${episode}:${more}`
  let job = running.get(id)
  if (!job) {
    job = find(d, episode, more).finally(() => running.delete(id))
    running.set(id, job)
  }
  return job
}

async function find(d: Drama, episode: number, more: boolean): Promise<FindResult> {
  const names = [d.title, d.originalTitle, ...(d.altTitles ?? [])]
  const own = pinned(d, episode)
  const sources = (videos: OfficialVideo[]): Source[] => [
    ...own,
    ...pickEpisode(videos, names, episode, region).filter((v) => !own.some((o) => o.key === v.id)).map((v) => ({ key: v.id, videoId: v.id, channel: v.channel })),
  ]
  const known = recall(d.id)
  const have = sources(known.videos)
  const askedToday = Date.now() - (known.asked[episode] ?? 0) < DAY
  if (askedToday || (have.length && !more)) return { status: 'found', sources: have }
  try {
    const query = d.youtubeSearchQuery.includes('{episode}') ? d.youtubeSearchQuery.replace('{episode}', String(episode)) : `${d.youtubeSearchQuery} episode ${episode}`
    return { status: 'found', sources: sources(remember(d.id, episode, await search(query))) }
  } catch (e) {
    const reason = e instanceof YouTubeError ? e.reason : 'failed'
    if (reason === 'key') console.info('Auri Drama: episode search has no YouTube key. See "Drama section" in apps/aurora-cinema/README.md.')
    return { status: reason === 'key' ? 'setup' : reason === 'quota' ? 'busy' : 'error', sources: have }
  }
}

/** Official sites to watch on when YouTube doesn't have an episode. In the Android app they open inside Auri. */
export const officialSites = (d: Drama) => [
  { name: 'Viki', url: `https://www.viki.com/search?q=${encodeURIComponent(d.title)}` },
  { name: 'iQIYI', url: `https://www.iq.com/search?query=${encodeURIComponent(d.title)}` },
]
