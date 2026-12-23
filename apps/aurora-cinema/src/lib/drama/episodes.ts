import { isEnglishDub, pickEpisode, searchDub, searchOfficial, searchSeries, YouTubeError, type OfficialVideo } from '../../../supabase/functions/_shared/youtube.ts'
import { region } from '../images'
import { SUPABASE_URL } from '../supabase'
import type { Drama, Source } from './types'

/* Finds where an episode plays on YouTube. In order:
 *  1. Videos you pinned in public/dramas.json (episodeVideos, youtubePlaylistId). These need no API key.
 *  2. The official channels' own playlists, which give a whole drama in one lookup, then a YouTube Data API v3 search. Where the key goes:
 *       - recommended: the YOUTUBE_API_KEY secret in Supabase, used by supabase/functions/drama-search. It stays private.
 *       - for local work: VITE_YOUTUBE_API_KEY in .env. It ends up in the page, so restrict it to your sites in Google Cloud.
 * YouTube has no search without a key, so with neither of these the player says so and offers the official trailer. */
const BROWSER_KEY = import.meta.env.VITE_YOUTUBE_API_KEY as string | undefined

/** found: sources may still be empty, meaning no official channel has it. setup: search has no key yet. busy: today's searches are used up. */
export type FindResult = { status: 'found'; sources: Source[] } | { status: 'setup' | 'busy' | 'error'; sources: Source[] }

/* What was found is remembered per drama. `asked` holds when each lookup was made: "series", "dub" or an episode number. */
const CACHE = 'ac:drama:yt2'
const DAY = 86_400_000
const KEEP = 7 * DAY
const MAX_DRAMAS = 20
interface Found { at: number; videos: OfficialVideo[]; asked: Record<string, number> }
const readCache = (): Record<string, Found> => {
  try { return JSON.parse(localStorage.getItem(CACHE) ?? '{}') ?? {} } catch { return {} }
}
const recall = (id: string): Found => {
  const f = readCache()[id]
  return f && Date.now() - f.at < KEEP ? f : { at: Date.now(), videos: [], asked: {} }
}
function remember(id: string, what: string, videos: OfficialVideo[]): Found {
  const f = recall(id)
  const merged = { ...f, videos: [...f.videos, ...videos.filter((v) => !f.videos.some((x) => x.id === v.id))], asked: { ...f.asked, [what]: Date.now() } }
  const all = Object.entries({ ...readCache(), [id]: merged }).sort((a, b) => b[1].at - a[1].at).slice(0, MAX_DRAMAS)
  try { localStorage.setItem(CACHE, JSON.stringify(Object.fromEntries(all))) } catch { /* storage full: look again next time */ }
  return merged
}
try { localStorage.removeItem('ac:drama:yt') } catch { /* storage off */ }

type Lookup = 'series' | 'dub' | number
async function look(d: Drama, what: Lookup): Promise<OfficialVideo[]> {
  const names = namesOf(d)
  const one = d.youtubeSearchQuery.includes('{episode}') ? d.youtubeSearchQuery.replace('{episode}', String(what)) : `${d.youtubeSearchQuery} episode ${what}`
  if (BROWSER_KEY) return what === 'series' ? searchSeries(names, BROWSER_KEY) : what === 'dub' ? searchDub(names, BROWSER_KEY) : searchOfficial(one, BROWSER_KEY)
  if (!SUPABASE_URL) throw new YouTubeError('key', 'no YouTube key')
  const ask = new URLSearchParams(typeof what === 'number' ? { q: one } : { kind: what, q: d.title })
  if (typeof what === 'string') names.slice(1).forEach((n) => ask.append('also', n))
  // No extra headers: a plain request is also readable when the function isn't deployed yet (404).
  const res = await fetch(`${SUPABASE_URL}/functions/v1/drama-search?${ask}`)
  if (res.ok) return ((await res.json()) as { videos: OfficialVideo[] }).videos
  throw new YouTubeError(res.status === 404 || res.status === 503 ? 'key' : res.status === 429 ? 'quota' : 'failed', `drama-search ${res.status}`)
}

const namesOf = (d: Drama) => [d.title, d.originalTitle, ...(d.altTitles ?? [])]
/** Korean episodes run an hour or more; some channels post them cut into 20-minute pieces, which aren't whole episodes. */
const shortest = (d: Drama) => (d.country === 'KR' ? 40 : 20)

const pinned = (d: Drama, episode: number): Source[] => {
  const id = d.episodeVideos?.[episode]
  return [
    ...(id ? [{ key: id, videoId: id }] : []),
    ...(d.youtubePlaylistId ? [{ key: `${d.youtubePlaylistId}:${episode}`, playlist: { id: d.youtubePlaylistId, index: episode - 1 } }] : []),
  ]
}

const running = new Map<string, Promise<FindResult>>()

/** Sources for an episode, best first. `dub` prefers English voices. `more` also searches for this one episode, when the rest is used up. */
export function findEpisode(d: Drama, episode: number, { dub = false, more = false } = {}): Promise<FindResult> {
  const id = `${d.id}:${episode}:${dub}:${more}`
  let job = running.get(id)
  if (!job) {
    job = find(d, episode, dub, more).finally(() => running.delete(id))
    running.set(id, job)
  }
  return job
}

async function find(d: Drama, episode: number, dub: boolean, more: boolean): Promise<FindResult> {
  const own = pinned(d, episode)
  let known = recall(d.id)
  const sources = (): Source[] => [
    ...own,
    ...pickEpisode(known.videos, namesOf(d), episode, region, { dub, shortest: shortest(d) })
      .filter((v) => !own.some((o) => o.key === v.id)).map((v) => ({ key: v.id, videoId: v.id, channel: v.channel, dub: isEnglishDub(v.title) })),
  ]
  const enough = () => { const s = sources(); return !more && s.length > 0 && (own.length > 0 || !!s[0].dub === dub) }
  const steps: Lookup[] = [...(dub ? ['dub' as const] : []), 'series', ...(more ? [episode] : [])]
  for (const what of steps) {
    if (enough() || (what === 'series' && dub && !more && sources().length)) break
    if (Date.now() - (known.asked[what] ?? 0) < DAY) continue
    try {
      known = remember(d.id, String(what), await look(d, what))
    } catch (e) {
      const reason = e instanceof YouTubeError ? e.reason : 'failed'
      if (reason === 'key') console.info('Auri Drama: episode search has no YouTube key. See "Drama section" in apps/aurora-cinema/README.md.')
      return sources().length ? { status: 'found', sources: sources() } : { status: reason === 'key' ? 'setup' : reason === 'quota' ? 'busy' : 'error', sources: [] }
    }
  }
  return { status: 'found', sources: sources() }
}

/** Official sites to watch on when YouTube doesn't have an episode. In the Android app they open inside Auri. */
export const officialSites = (d: Drama) => [
  { name: 'Viki', url: `https://www.viki.com/search?q=${encodeURIComponent(d.title)}` },
  { name: 'iQIYI', url: `https://www.iq.com/search?query=${encodeURIComponent(d.title)}` },
]
