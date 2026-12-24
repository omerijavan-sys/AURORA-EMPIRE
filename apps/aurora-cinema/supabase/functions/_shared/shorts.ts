// Micro dramas from YouTube, by the official Data API: short upright episodes, and whole dramas in one video of an hour or more.
import { OFFICIAL_CHANNELS } from './dramaCategories.ts'

export interface ShortVideo {
  videoId: string
  title: string
  channel: string
  channelId: string
  thumbnail: string
  /** Seconds. */
  duration: number
  views: number
  category: string
  /** From the title: "Ep 3 Part 2" is episode 3, part 2; "Part 2" alone is episode 2. */
  episode: number | null
  part: number | null
  /** A widescreen video. Some whole dramas are; most are upright like the episodes. */
  wide?: boolean
}
/** 'short' is an episode of up to three minutes, 'long' a whole drama in one video. */
export type Kind = 'short' | 'long'
export type Failure = 'quota' | 'key' | 'failed'
export class ShortsError extends Error {
  reason: Failure
  constructor(reason: Failure, message: string) { super(message); this.reason = reason }
}

const API = 'https://www.googleapis.com/youtube/v3'
export const MAX_SECONDS = 180
/** Anything shorter is a teaser, not a scene. */
const MIN_SECONDS = 10
/** A whole drama. Longer than four hours is several joined together. */
const LONG = [45 * 60, 4 * 3600]
export const kindOf = (seconds: number): Kind | null => (seconds >= MIN_SECONDS && seconds <= MAX_SECONDS ? 'short' : seconds >= LONG[0] && seconds <= LONG[1] ? 'long' : null)
export const isVideoId = (s: string) => /^[\w-]{11}$/.test(s)

// deno-lint-ignore no-explicit-any
type Json = any
async function ask(path: string, params: Record<string, string>, key: string): Promise<Json> {
  const res = await fetch(`${API}/${path}?${new URLSearchParams({ ...params, key })}`, { signal: AbortSignal.timeout(12_000) })
  if (res.ok) return res.json()
  const body = await res.text()
  const reason: Failure = /quotaExceeded|dailyLimitExceeded|rateLimitExceeded|RESOURCE_EXHAUSTED/.test(body) || res.status === 429 ? 'quota'
    : /API_KEY|keyInvalid|accessNotConfigured|API key/i.test(body) ? 'key' : 'failed'
  throw new ShortsError(reason, `${path} ${res.status} ${reason}: ${(/"message":\s*"([^"]{0,220})/.exec(body)?.[1] ?? '').replace(key, '…')}`)
}

/* ---------- reading titles ---------- */
const NUMBERED = /(?:\b(ep(?:isode|isodio|i)?s?|part|pt|chapter)\s*[.:#_-]*\s*(\d{1,3})\b)|(?:第\s*(\d{1,3})\s*[集话話])|(?:(\d{1,3})\s*화)/giu
/** Numbers without a word: "[3/4]", "04 The Don's Wife", "The Don's Wife 9 #shorts". Not "Top 10" or "At 18". */
const BARE = [/[[(【]\s*(\d{1,3})\s*\/\s*\d{1,3}\s*[\])】]/u, /^\s*(0\d)\s+\p{L}/u, /\p{L}{3,}\S*(?<!\b(?:top|season|vol|volume|day|days|age|aged|turned|over|under|just|only|the|best|iphone|room|class))\s+(?:reels?\s?)?([1-9]\d?)\s*(?:#.*)?$/iu]
export function episodeIn(title: string): { episode: number | null; part: number | null } {
  let episode: number | null = null
  let part: number | null = null
  const text = title.normalize('NFKC')
  for (const m of text.matchAll(NUMBERED)) {
    const n = Number(m[2] ?? m[3] ?? m[4])
    if (m[1] && /^p/i.test(m[1])) part ??= n
    else episode ??= n
  }
  if (episode === null && part === null) {
    const m = BARE.map((r) => r.exec(text)).find(Boolean)
    if (m) episode = Number(m[1])
  }
  return episode === null ? { episode: part, part: null } : { episode, part }
}
const EMPTY_WORDS = new Set('the a an of to and in on for with my her his is was full eng english sub subs subtitles dub dubbed drama short shorts micro mini series movie film hd new video vertical reelshort dramabox shortdrama minidrama viral trending'.split(' '))
/** The numbers of an upload. A whole drama has none: "EP 1-80" in its title isn't episode 1. */
export const numbersOf = (title: string, duration: number) => (duration > MAX_SECONDS ? { episode: null, part: null } : episodeIn(title))
/** The words that name a series, without episode numbers, hashtags and filler. */
export function seriesWords(title: string): string[] {
  const bare = title.normalize('NFKC').replace(/#\S+/g, ' ').replace(/[[(【]\s*\d{1,3}\s*\/\s*\d{1,3}\s*[\])】]/gu, ' ').replace(NUMBERED, ' ').toLowerCase().replace(/['’]/g, '')
  return [...new Set(bare.match(/[\p{L}\p{N}]+/gu) ?? [])].filter((w) => !EMPTY_WORDS.has(w) && !/^\d+$/.test(w))
}
/** Titles are often "Series: what happens | Part 3 | Actor": the first piece between the marks names the series. */
const MARKS = /[|:–—\]【】]|\s-\s/
const seriesName = (title: string) => (MARKS.test(title) ? title.split(MARKS).map(seriesWords).find((w) => w.length) : undefined)
function alike(x: string[], y: string[]) {
  const least = Math.min(x.length, y.length)
  const shared = x.filter((w) => y.includes(w)).length
  return least > 0 && shared >= Math.min(2, least) && shared / least >= 0.6
}
export function sameSeries(a: string, b: string) {
  const [x, y] = [seriesName(a), seriesName(b)]
  // Compared by name when both have one: actors and channel names are in every title.
  return x && y ? alike(x, y) : alike(seriesWords(a), seriesWords(b))
}
/** Every episode of the series `of` belongs to, in order, one upload each. */
export function episodesOf(of: ShortVideo, all: ShortVideo[]): ShortVideo[] {
  const place = (v: ShortVideo) => (v.episode ?? 0) * 1000 + (v.part ?? 0)
  const found = new Map<number, ShortVideo>()
  if (of.episode !== null) found.set(place(of), of) // the one on screen always wins its number
  for (const v of all) if (v.episode !== null && v.channelId === of.channelId && !found.has(place(v)) && sameSeries(of.title, v.title)) found.set(place(v), v)
  return [...found.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v)
}

/* ---------- keeping only what belongs ---------- */
const SPAM = /\b(?:telegram|whats\s?app|t\.me|wa\.me|casino|betting|bet\s?code|forex|crypto\s?signals?|onlyfans|18\+|xxx|porn\w*|sex\s?video|mod\s?apk|free\s?(?:robux|iphone|money)|giveaway|sub\s?4\s?sub|sub(?:scribe)?\s?for\s?sub(?:scribe)?)\b|t\.me\//i
export const isSpam = (title: string, about: string) =>
  SPAM.test(title) || /t\.me\/|wa\.me\/|\b(?:casino|onlyfans|porn\w*)\b/i.test(about) || (title.match(/#/g)?.length ?? 0) > 15 || !/\p{L}/u.test(title.replace(/#\S+/g, ''))
export function seconds(iso: string): number {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso)
  return m ? Number(m[1] ?? 0) * 86400 + Number(m[2] ?? 0) * 3600 + Number(m[3] ?? 0) * 60 + Number(m[4] ?? 0) : 0
}
/** Uploads only a channel's paying members can play. */
const MEMBERS = /\b(?:for\s+members|members?[\s-]+only)\b/i
/** One item of videos.list as a feed video, or null when it's the wrong length, a short that isn't upright, live, spam or can't be embedded. */
export function toShort(v: Json, category: string, want: Kind | 'any' = 'short'): ShortVideo | null {
  const s = v.snippet
  const length = seconds(v.contentDetails?.duration ?? '')
  const kind = kindOf(length)
  if (!s || !kind || (want !== 'any' && want !== kind)) return null
  if (!v.status?.embeddable || (v.status.privacyStatus && v.status.privacyStatus !== 'public')) return null
  if ((s.liveBroadcastContent && s.liveBroadcastContent !== 'none') || v.contentDetails?.contentRating?.ytRating === 'ytAgeRestricted') return null
  // YouTube gives the embed size in the video's own shape when a height is asked for.
  const { embedWidth, embedHeight } = v.player ?? {}
  const wide = !!embedWidth && !!embedHeight && Number(embedWidth) >= Number(embedHeight)
  if (wide && kind === 'short') return null
  if (isSpam(s.title, OFFICIAL_CHANNELS.has(s.channelId) ? '' : s.description ?? '') || MEMBERS.test(s.title)) return null
  const t = s.thumbnails ?? {}
  return {
    videoId: v.id, title: s.title, channel: s.channelTitle, channelId: s.channelId,
    thumbnail: (t.maxres ?? t.medium ?? t.high ?? t.default)?.url ?? `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`,
    duration: length, views: Number(v.statistics?.viewCount ?? 0), category, ...numbersOf(s.title, length), ...(wide ? { wide } : {}),
  }
}

/* ---------- YouTube calls ---------- */
/** Checks up to 50 videos per call (1 unit each call, not a search). Keeps the order given. */
export async function details(ids: string[], category: string, key: string, want: Kind | 'any' = 'short'): Promise<ShortVideo[]> {
  const unique = [...new Set(ids)]
  const packs = Array.from({ length: Math.ceil(unique.length / 50) }, (_, i) => unique.slice(i * 50, i * 50 + 50))
  const answers = await Promise.all(packs.map((p) => ask('videos', { part: 'snippet,contentDetails,status,statistics,player', id: p.join(','), maxHeight: '720', maxResults: '50' }, key)))
  const by = new Map<string, ShortVideo>()
  for (const a of answers) for (const v of a.items ?? []) { const s = toShort(v, category, want); if (s) by.set(s.videoId, s) }
  return unique.map((id) => by.get(id)).filter((v): v is ShortVideo => !!v)
}
/** One search. It asks for 50 rather than 20 because both cost the same, and many results are too long or not upright. */
export async function search(q: string, order: 'relevance' | 'viewCount', key: string, channelId?: string): Promise<string[]> {
  const a = await ask('search', { part: 'id', type: 'video', videoDuration: 'short', videoEmbeddable: 'true', safeSearch: 'moderate', maxResults: '50', order, q, ...(channelId ? { channelId } : { relevanceLanguage: 'en' }) }, key)
  return (a.items ?? []).map((i: Json) => i.id?.videoId).filter(Boolean)
}
/** A channel's newest uploads, short and long, from its upload list: 1 unit per 50 and no search. */
export async function channelUploads(channelId: string, key: string, pages = 6): Promise<ShortVideo[]> {
  const ids: string[] = []
  let pageToken = ''
  for (let i = 0; i < pages; i++) {
    const a = await ask('playlistItems', { part: 'contentDetails', playlistId: `UU${channelId.slice(2)}`, maxResults: '50', ...(pageToken ? { pageToken } : {}) }, key)
    for (const x of a.items ?? []) if (x.contentDetails?.videoId) ids.push(x.contentDetails.videoId)
    pageToken = a.nextPageToken ?? ''
    if (!pageToken) break
  }
  return details(ids, 'channel', key, 'any')
}
