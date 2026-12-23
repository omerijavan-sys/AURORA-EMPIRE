// Finds full drama episodes on YouTube with the official Data API v3, and keeps only uploads from the rights holders' own channels.
// Plain TypeScript with no imports: the drama-search function and the app (src/lib/drama/episodes.ts) both use it.

export interface OfficialVideo {
  id: string
  title: string
  channel: string
  minutes: number
  captions: boolean
  /** ISO country codes where YouTube blocks the video, or the only ones where it plays. */
  blocked?: string[]
  allowed?: string[]
}

export type SearchFailure = 'quota' | 'key' | 'failed'
export class YouTubeError extends Error {
  reason: SearchFailure
  constructor(reason: SearchFailure, message: string) {
    super(message)
    this.reason = reason
  }
}

/**
 * Official channels, by how their name starts once spaces and punctuation are removed ("KBS World TV" -> "kbsworldtv").
 * A look-alike name isn't enough: the channel must also have MIN_SUBSCRIBERS. Add a broadcaster here to trust it.
 */
const OFFICIAL = [
  'kbs', 'sbs', 'mbc', 'jtbc', 'tvn', 'cjenm', 'studiodragon', 'ena', 'channela', 'mbn',
  'viki', 'rakutenviki', 'iqiyi', '爱奇艺', 'wetv', 'tencentvideo', '腾讯视频', 'youku', '优酷', 'mangotv', '芒果', 'croton', 'huace', '华策',
  'gmmtv', 'ch3thailand', 'one31', 'workpoint', 'beoncloud', 'fujitv', 'tbs', 'ntv', 'tvtokyo', 'nhkworld',
]
const MIN_SUBSCRIBERS = 100_000
const MIN_MINUTES = 20

const API = 'https://www.googleapis.com/youtube/v3'
const plain = (s: string) => s.normalize('NFKC').toLowerCase()
const squash = (s: string) => plain(s).replace(/[^\p{L}\p{N}]+/gu, '')

export const isOfficialName = (channel: string) => {
  const name = squash(channel)
  return OFFICIAL.some((o) => name.startsWith(o))
}

const minutesOf = (iso = '') => {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso)
  return m ? Number(m[1] ?? 0) * 1440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) + Number(m[4] ?? 0) / 60 : 0
}

async function call<T>(path: string, params: Record<string, string>, key: string): Promise<T> {
  const res = await fetch(`${API}/${path}?${new URLSearchParams({ ...params, key }).toString()}`)
  if (res.ok) return res.json() as Promise<T>
  const body = await res.json().catch(() => null) as { error?: { message?: string; errors?: { reason?: string }[] } } | null
  const why = body?.error?.errors?.[0]?.reason ?? ''
  const reason: SearchFailure = /quota|rateLimit/i.test(why) || res.status === 429 ? 'quota' : res.status === 400 || res.status === 401 || res.status === 403 ? 'key' : 'failed'
  throw new YouTubeError(reason, body?.error?.message ?? `YouTube ${res.status}`)
}

interface RawVideo {
  id: string
  snippet: { title: string; channelId: string; channelTitle: string; liveBroadcastContent?: string }
  contentDetails: { duration?: string; caption?: string; regionRestriction?: { blocked?: string[]; allowed?: string[] }; contentRating?: { ytRating?: string } }
  status: { embeddable?: boolean; privacyStatus?: string }
}

/** Long, embeddable videos from official channels for one search. Best match first. */
export async function searchOfficial(query: string, key: string): Promise<OfficialVideo[]> {
  const found = await call<{ items?: { id: { videoId?: string }; snippet: { channelTitle: string } }[] }>('search', {
    part: 'snippet', type: 'video', maxResults: '50', videoEmbeddable: 'true', videoSyndicated: 'true', q: query,
  }, key)
  const ids = (found.items ?? []).filter((i) => i.id.videoId && isOfficialName(i.snippet.channelTitle)).map((i) => i.id.videoId!)
  if (!ids.length) return []

  const { items: videos = [] } = await call<{ items?: RawVideo[] }>('videos', { part: 'snippet,contentDetails,status', id: ids.join(',') }, key)
  const usable = videos.filter((v) =>
    v.status.embeddable && v.status.privacyStatus !== 'private' &&
    v.contentDetails.contentRating?.ytRating !== 'ytAgeRestricted' && // YouTube only plays these on its own site
    (v.snippet.liveBroadcastContent ?? 'none') === 'none' &&
    minutesOf(v.contentDetails.duration) >= MIN_MINUTES)
  if (!usable.length) return []

  const channelIds = [...new Set(usable.map((v) => v.snippet.channelId))]
  const { items: channels = [] } = await call<{ items?: { id: string; statistics: { subscriberCount?: string } }[] }>('channels', { part: 'statistics', id: channelIds.join(','), maxResults: '50' }, key)
  const big = new Set(channels.filter((c) => Number(c.statistics.subscriberCount ?? 0) >= MIN_SUBSCRIBERS).map((c) => c.id))

  return usable
    .filter((v) => big.has(v.snippet.channelId))
    .sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
    .map((v) => ({
      id: v.id,
      title: v.snippet.title,
      channel: v.snippet.channelTitle,
      minutes: Math.round(minutesOf(v.contentDetails.duration)),
      captions: v.contentDetails.caption === 'true',
      ...(v.contentDetails.regionRestriction?.blocked ? { blocked: v.contentDetails.regionRestriction.blocked } : {}),
      ...(v.contentDetails.regionRestriction?.allowed ? { allowed: v.contentDetails.regionRestriction.allowed } : {}),
    }))
}

/* ---------- choosing the right episode ---------- */
const NOT_AN_EPISODE = /\b(?:previews?|teasers?|trailers?|highlights?|recaps?|clips?|behind|making|bts|ost|reactions?|interviews?|compilation|marathon|shorts?)\b|预告|花絮|합본|예고|몰아보기|하이라이트/u
const LATER_SEASON = /\b(?:season\s*0*(?:[2-9]|1\d)|s0*(?:[2-9]|1\d)(?:\s*e(?:p(?:isode)?)?\s*\d+)?|part\s*[2-9])\b|第\s*[二三四五2-5]\s*季/u
const PART_OF_EPISODE = /[[(]\s*\d+\s*\/\s*[2-9]\d*\s*[\])]/u
const EPISODE = /(?:^|[^\p{L}\p{N}])(?:s(?:eason)?\s*0*1\s*)?(?:episodes?|eps?|e)\s*[.:#-]?\s*0*(\d{1,3})(?:\s*(?:-|~|–|to|&)\s*(?:ep?\.?\s*)?0*(\d{1,3})(?![\dkp]))?(?!\d)/u
const EPISODE_CJK = /第?\s*0*(\d{1,3})\s*(?:[集話话回]|화|회)/u

// What may stand right before and right after a drama's name. Anything else means a different, longer title:
// "Eternal Love EP01" is ours, "Eternal Love of Dream EP01" is another drama.
const BEFORE = /(?:^|[^\p{L}\p{N}\p{M}\s]|\d|(?:^|[^\p{L}\p{N}])(?:eng|sub|subs|engsub|full|official|drama|kdrama|cdrama|multisub))\s*$/u
const AFTER = /^\s*(?:$|[^\p{L}\p{N}\p{M}\s]|(?:episodes?|eps?|e|s|season)\s*[.:#-]?\s*\d|full|eng|the series|第|\d{2,3}(?!\d))/u

/** Text after the drama's name in a video title, or null when the video is about something else. */
function afterName(title: string, name: string): string | null {
  const words = plain(name).split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean)
  if (!words.length) return null
  const re = new RegExp(words.join('[^\\p{L}\\p{N}\\p{M}]*'), 'gu')
  for (const m of title.matchAll(re)) {
    const rest = title.slice(m.index! + m[0].length)
    if (BEFORE.test(title.slice(0, m.index)) && AFTER.test(rest)) return rest
  }
  return null
}

export function isEpisode(videoTitle: string, names: string[], episode: number): boolean {
  const title = plain(videoTitle)
  if (NOT_AN_EPISODE.test(title) || LATER_SEASON.test(title) || PART_OF_EPISODE.test(title)) return false
  const rests = names.map((n) => afterName(title, n)).filter((r): r is string => r !== null)
  if (!rests.length) return false
  const m = EPISODE.exec(title) ?? EPISODE_CJK.exec(title) ?? rests.map((r) => /^[^\p{L}\p{N}]*(\d{2,3})(?!\d)/u.exec(r)).find(Boolean)
  return !!m && Number(m[1]) === episode && !(m[2] && Number(m[2]) !== episode)
}

const ENGLISH = /eng(?:lish)?\s*-?\s*sub|sub(?:title)?s?\s*:?\s*eng|multi\s*-?\s*sub|\beng\b/
const OTHER_LANGUAGE = /\bdub(?:bed)?\b|hindi|urdu|español|spanish|portugu|arabic|\b(?:indo|thai|viet|malay|tagalog)\w*\s*sub|sub\s*(?:indo|thai|viet|malay|esp)/

/** The videos that are this episode, best first: English subtitles, playable in the viewer's country, then YouTube's own order. */
export function pickEpisode(videos: OfficialVideo[], names: string[], episode: number, country?: string): OfficialVideo[] {
  const score = (v: OfficialVideo) => {
    const t = plain(v.title)
    const shut = country && (v.blocked?.includes(country) || (v.allowed && !v.allowed.includes(country)))
    return (ENGLISH.test(t) ? 3 : 0) + (v.captions ? 1 : 0) - (OTHER_LANGUAGE.test(t) ? 4 : 0) - (shut ? 10 : 0)
  }
  return videos
    .filter((v) => isEpisode(v.title, names, episode))
    .map((v, i) => ({ v, i, s: score(v) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.v)
}
