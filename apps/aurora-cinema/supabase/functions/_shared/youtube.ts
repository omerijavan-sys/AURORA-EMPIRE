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

/** One upload from a producer's channel, with what a film card needs. */
export interface ChannelFilm extends OfficialVideo {
  views: number
  /** The day it was uploaded, e.g. "2025-03-07". */
  date: string
  about: string
  /** It has a sharp, wide picture. */
  wide?: true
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
/**
 * Nollywood producers who put their own films on their own channels (Nairametrics, "Largest YouTube channels owned by movie
 * producers in Nigeria", August 2025). Not here: channels that mostly post other people's films. A channel counts only when its handle or id,
 * its name and its size all fit; `min` is about half its subscribers in that ranking, which a look-alike won't have.
 */
export const NOLLYWOOD: { name: string; handles: string[]; id?: string; min: number }[] = [
  { name: 'ruthkadiri', handles: ['RuthKadiri247'], min: 1_600_000 },
  { name: 'uchennambunabo', handles: [], id: 'UCypAoMCRQuNL2RBwy-x4oQg', min: 1_500_000 },
  { name: 'mauricesam', handles: ['MauriceSamTV', 'mauricesam'], min: 900_000 },
  { name: 'omonioboli', handles: ['OmoniOboliTV', 'omonioboli'], min: 650_000 },
  { name: 'bimboademoye', handles: ['BimboAdemoyeTV', 'bimboademoye'], min: 550_000 },
  { name: 'sandraokunzuwa', handles: ['SandraOkunzuwaTV', 'sandraokunzuwa'], min: 440_000 },
  { name: 'soniauche', handles: ['SoniaUcheTV', 'soniauche'], min: 430_000 },
  { name: 'georginaibeh', handles: ['GeorginaIbehTV', 'georginaibeh'], min: 370_000 },
  { name: 'uchemontana', handles: ['UcheMontanaTV', 'uchemontana'], min: 370_000 },
  { name: 'uduakisong', handles: ['UduakIsongTV', 'uduakisong'], min: 350_000 },
  { name: 'chinneylove', handles: ['ChinneyLoveEzeTV', 'ChinneyLoveEze'], min: 310_000 },
]
/** Studios and film archives that put whole films on YouTube themselves. Used for the Movies section. */
const OFFICIAL_MOVIES = [
  'youtubemovies', 'warnerbros', 'mosfilm', 'киноконцернмосфильм', 'paramount', 'sonypictures', 'lionsgate', 'mgm', 'universalpictures',
  'popcornflix', 'filmrise', 'shoutstudios', 'shoutfactory', 'screenmedia', 'gravitas', 'kinolorber', 'cineverse',
  'goldmines', 'shemaroo', 'rajshri', 'penmovies', 'ultramovie', 'yrf', 'erosnow',
  'koreanclassicfilm', '한국고전영화', 'nfb', 'irokotv', ...NOLLYWOOD.map((c) => c.name),
]
export type SearchKind = 'episode' | 'movie'
const RULES: Record<SearchKind, { channels: string[]; minutes: number }> = {
  episode: { channels: OFFICIAL, minutes: 20 },
  movie: { channels: OFFICIAL_MOVIES, minutes: 40 },
}
const MIN_SUBSCRIBERS = 100_000

const API = 'https://www.googleapis.com/youtube/v3'
const plain = (s: string) => s.normalize('NFKC').toLowerCase()
const squash = (s: string) => plain(s).replace(/[^\p{L}\p{N}]+/gu, '')

export const isOfficialName = (channel: string, kind: SearchKind = 'episode') => {
  const name = squash(channel)
  return RULES[kind].channels.some((o) => name.startsWith(o))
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
  snippet: { title: string; channelId: string; channelTitle: string; liveBroadcastContent?: string; publishedAt?: string; description?: string; thumbnails?: Record<string, unknown> }
  contentDetails: { duration?: string; caption?: string; regionRestriction?: { blocked?: string[]; allowed?: string[] }; contentRating?: { ytRating?: string } }
  status: { embeddable?: boolean; privacyStatus?: string }
  statistics?: { viewCount?: string }
}

/** Long, embeddable videos from official channels for one search. Best match first. */
export async function searchOfficial(query: string, key: string, kind: SearchKind = 'episode'): Promise<OfficialVideo[]> {
  const found = await call<{ items?: { id: { videoId?: string }; snippet: { channelTitle: string } }[] }>('search', {
    part: 'snippet', type: 'video', maxResults: '50', videoEmbeddable: 'true', videoSyndicated: 'true', q: query,
  }, key)
  return checked((found.items ?? []).filter((i) => i.id.videoId && isOfficialName(i.snippet.channelTitle, kind)).map((i) => i.id.videoId!), key, kind)
}

const playable = (v: RawVideo, kind: SearchKind) =>
  !!v.status.embeddable && v.status.privacyStatus !== 'private' &&
  v.contentDetails.contentRating?.ytRating !== 'ytAgeRestricted' && // YouTube only plays these on its own site
  (v.snippet.liveBroadcastContent ?? 'none') === 'none' &&
  minutesOf(v.contentDetails.duration) >= RULES[kind].minutes

const toVideo = (v: RawVideo): OfficialVideo => ({
  id: v.id,
  title: v.snippet.title,
  channel: v.snippet.channelTitle,
  minutes: Math.round(minutesOf(v.contentDetails.duration)),
  captions: v.contentDetails.caption === 'true',
  ...(v.contentDetails.regionRestriction?.blocked ? { blocked: v.contentDetails.regionRestriction.blocked } : {}),
  ...(v.contentDetails.regionRestriction?.allowed ? { allowed: v.contentDetails.regionRestriction.allowed } : {}),
})

/** The videos among these ids that are long, embeddable and from a big official channel, in the order given. */
async function checked(ids: string[], key: string, kind: SearchKind): Promise<OfficialVideo[]> {
  if (!ids.length) return []
  const pages = Array.from({ length: Math.ceil(ids.length / 50) }, (_, i) => ids.slice(i * 50, i * 50 + 50))
  const videos = (await Promise.all(pages.map((p) => call<{ items?: RawVideo[] }>('videos', { part: 'snippet,contentDetails,status', id: p.join(',') }, key)))).flatMap((r) => r.items ?? [])
  const usable = videos.filter((v) => isOfficialName(v.snippet.channelTitle, kind) && playable(v, kind))
  if (!usable.length) return []

  const channelIds = [...new Set(usable.map((v) => v.snippet.channelId))]
  const { items: channels = [] } = await call<{ items?: { id: string; statistics: { subscriberCount?: string } }[] }>('channels', { part: 'statistics', id: channelIds.slice(0, 50).join(','), maxResults: '50' }, key)
  const big = new Set(channels.filter((c) => Number(c.statistics.subscriberCount ?? 0) >= MIN_SUBSCRIBERS).map((c) => c.id))

  return usable
    .filter((v) => big.has(v.snippet.channelId))
    .sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))
    .map(toVideo)
}

/** Whole films from the Nollywood producers' own channels, most watched first. Reads their upload lists, which costs far less than searching. */
export async function nollywoodFilms(key: string): Promise<ChannelFilm[]> {
  const lists = await Promise.all(NOLLYWOOD.map(async (c) => {
    for (const which of [...(c.id ? [{ id: c.id }] : []), ...c.handles.map((forHandle) => ({ forHandle }))] as Record<string, string>[]) {
      const { items = [] } = await call<{ items?: { snippet: { title: string }; statistics: { subscriberCount?: string }; contentDetails: { relatedPlaylists: { uploads: string } } }[] }>('channels', { part: 'snippet,statistics,contentDetails', ...which }, key)
      const hit = items.find((i) => squash(i.snippet.title).startsWith(c.name) && Number(i.statistics.subscriberCount ?? 0) >= c.min)
      if (hit) return pagesOf<{ contentDetails: { videoId: string } }>('playlistItems', { part: 'contentDetails', playlistId: hit.contentDetails.relatedPlaylists.uploads }, key, 3)
    }
    console.log('nollywood: no channel for', c.name)
    return []
  }))
  const ids = [...new Set(lists.flat().map((i) => i.contentDetails.videoId))]
  const pages = Array.from({ length: Math.ceil(ids.length / 50) }, (_, i) => ids.slice(i * 50, i * 50 + 50))
  const raw = (await Promise.all(pages.map((p) => call<{ items?: RawVideo[] }>('videos', { part: 'snippet,contentDetails,status,statistics', id: p.join(',') }, key)))).flatMap((r) => r.items ?? [])
  return raw.filter((v) => playable(v, 'movie')).map((v) => ({
    ...toVideo(v),
    views: Number(v.statistics?.viewCount ?? 0),
    date: (v.snippet.publishedAt ?? '').slice(0, 10),
    about: (v.snippet.description ?? '').replace(/https?:\S+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 320),
    ...(v.snippet.thumbnails?.maxres ? { wide: true as const } : {}),
  })).sort((a, b) => b.views - a.views)
}

const SIDE_LIST = /trailer|teaser|preview|clip|highlight|behind|making|\bost\b|\bcut|shorts?\b|reaction|interview|预告|花絮|片段|彩蛋|速看|合集/u
const MAX_LISTS = 8

/**
 * A whole drama at once, from the official channels' own playlists. One search costs as much as looking for a single episode,
 * and reading the playlists is nearly free. `names` are the drama's titles; the first one is searched for.
 */
export async function searchSeries(names: string[], key: string): Promise<OfficialVideo[]> {
  const found = await call<{ items?: { id: { playlistId?: string }; snippet: { title: string; channelTitle: string } }[] }>('search', {
    part: 'snippet', type: 'playlist', maxResults: '50', q: `${names[0]} full episodes eng dub eng sub`,
  }, key)
  const wanted = names.map(squash).filter((n) => n.length > 1)
  const lists = (found.items ?? []).filter((i) => {
    const title = squash(i.snippet.title)
    return i.id.playlistId && isOfficialName(i.snippet.channelTitle) && wanted.some((n) => title.includes(n)) && !SIDE_LIST.test(plain(i.snippet.title))
  })
  // English dubs first, then English subtitles, then YouTube's own order.
  const rank = (t: string) => (isEnglishDub(t) ? 0 : OTHER_LANGUAGE.test(plain(t)) ? 3 : ENGLISH.test(plain(t)) ? 1 : 2)
  const chosen = lists.map((l, i) => ({ id: l.id.playlistId!, r: rank(l.snippet.title), i })).sort((a, b) => a.r - b.r || a.i - b.i).slice(0, MAX_LISTS)

  const videos = await readLists(chosen.map((c) => c.id), names, key)
  // No playlist: an ordinary search still finds dramas uploaded without one.
  return videos.length ? videos : searchOfficial(`${names[0]} full episode eng sub official`, key)
}

/**
 * The English-dubbed episodes of a drama. YouTube's playlist search rarely lists dubs, so this finds one dubbed upload
 * and then reads the playlists of the channel it is on.
 */
export async function searchDub(names: string[], key: string): Promise<OfficialVideo[]> {
  const isDub = (title: string) => isEnglishDub(title) && names.some((n) => afterName(plain(title), n) !== null)
  const found = await call<{ items?: { id: { videoId?: string }; snippet: { title: string; channelId: string; channelTitle: string } }[] }>('search', {
    part: 'snippet', type: 'video', maxResults: '50', videoEmbeddable: 'true', videoSyndicated: 'true', q: `${names[0]} eng dub`,
  }, key)
  const hits = (found.items ?? []).filter((i) => i.id.videoId && isOfficialName(i.snippet.channelTitle) && isEnglishDub(i.snippet.title))
  const wanted = names.map(squash).filter((n) => n.length > 1)
  const lists = (await Promise.all([...new Set(hits.map((h) => h.snippet.channelId))].slice(0, 3).map((channelId) =>
    pagesOf<{ id: string; snippet: { title: string } }>('playlists', { part: 'snippet', channelId }, key, 12)))).flat()
    .filter((l) => wanted.some((n) => squash(l.snippet.title).includes(n)) && !SIDE_LIST.test(plain(l.snippet.title)))
  const [listed, single] = await Promise.all([
    readLists(lists.slice(0, MAX_LISTS).map((l) => l.id), names, key),
    checked(hits.map((h) => h.id.videoId!), key, 'episode'),
  ])
  return [...listed, ...single.filter((v) => !listed.some((x) => x.id === v.id))].filter((v) => isDub(v.title))
}

/** Reads a YouTube list page by page. A list that is gone counts as empty; a used-up quota is reported. */
async function pagesOf<T>(path: string, params: Record<string, string>, key: string, max: number): Promise<T[]> {
  const items: T[] = []
  try {
    for (let page = 0, pageToken = ''; page < max; page++) {
      const r = await call<{ items?: T[]; nextPageToken?: string }>(path, { ...params, maxResults: '50', ...(pageToken ? { pageToken } : {}) }, key)
      items.push(...(r.items ?? []))
      if (!r.nextPageToken) break
      pageToken = r.nextPageToken
    }
  } catch (e) { if (e instanceof YouTubeError && e.reason !== 'failed') throw e }
  return items
}

async function readLists(playlistIds: string[], names: string[], key: string) {
  const items = (await Promise.all(playlistIds.map((playlistId) => pagesOf<{ contentDetails: { videoId: string } }>('playlistItems', { part: 'contentDetails', playlistId }, key, 2)))).flat()
  return (await checked([...new Set(items.map((i) => i.contentDetails.videoId))], key, 'episode')).filter((v) => names.some((n) => afterName(plain(v.title), n) !== null))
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

const ASIAN = '[\\p{Script=Han}\\p{Script=Hangul}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Thai}]'
const ASIAN_START = new RegExp(`^\\s*${ASIAN}`, 'u')
const ASIAN_END = new RegExp(`${ASIAN}\\s*$`, 'u')

/** Text after the drama's name in a video title, or null when the video is about something else. */
function afterName(title: string, name: string): string | null {
  const words = plain(name).split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean)
  if (!words.length) return null
  const re = new RegExp(words.join('[^\\p{L}\\p{N}\\p{M}]*'), 'gu')
  for (const m of title.matchAll(re)) {
    const lead = title.slice(0, m.index)
    const rest = title.slice(m.index! + m[0].length)
    // "Put Your Head On My Shoulder致我们暖暖的小时光": the Asian title may touch the English one.
    const before = BEFORE.test(lead) || (/^[a-z\d]/.test(m[0]) && ASIAN_END.test(lead))
    const after = AFTER.test(rest) || (/[a-z\d]$/.test(m[0]) && ASIAN_START.test(rest))
    if (before && after) return rest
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
const OTHER_LANGUAGE = /\bdub(?:bed|bing)?\b|doblad|dublad|cantonese|hindi|urdu|español|\besp\b|spanish|portugu|arabic|\b(?:indo|thai|viet|malay|tagalog)\w*\s*sub|sub\s*(?:indo|thai|viet|malay|esp)/

/** An upload spoken in English: "ENG DUB", "English Dubbing", "【AI English Dub】". */
export const isEnglishDub = (title: string) => /\b(?:eng|english|en)\s*-?\s*dub(?:bed|bing)?\b|\bdub(?:bed)?\s*(?:in\s*)?eng(?:lish)?\b/u.test(plain(title).replace(/[.[\]()【】|]+/gu, ' '))

/**
 * The videos that are this episode, best first: the wanted language, playable in the viewer's country, then YouTube's own order.
 * `shortest` leaves out cut-down episodes, such as a 70-minute one uploaded in 20-minute pieces.
 */
export function pickEpisode(videos: OfficialVideo[], names: string[], episode: number, country?: string, { dub = false, shortest = 0 } = {}): OfficialVideo[] {
  const score = (v: OfficialVideo) => {
    const t = plain(v.title)
    const shut = country && (v.blocked?.includes(country) || (v.allowed && !v.allowed.includes(country)))
    const spoken = isEnglishDub(v.title)
    return (spoken ? (dub ? 6 : -1) : ENGLISH.test(t) ? 3 : 0) + (v.captions ? 1 : 0) - (!spoken && OTHER_LANGUAGE.test(t) ? 4 : 0) - (shut ? 10 : 0)
  }
  return videos
    .filter((v) => v.minutes >= shortest && isEpisode(v.title, names, episode))
    .map((v, i) => ({ v, i, s: score(v) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.v)
}

/* ---------- choosing a full film ---------- */
const NOT_A_FILM = /\b(?:scenes?|explained|facts?|knowledge|reviews?|ending|part\s*\d|episodes?|ep\s*\d+|first \d+ minutes|commentary|sneak|tribute|soundtrack|playlist|documentary about)\b/u
// What may stand after a film's name. "Alien: Covenant" is not "Alien", so a colon or dash only counts before a word like "full".
const AFTER_FILM = /^\s*(?:$|[|｜•([,]|[-–—:]?\s*(?:(?:18|19|20)\d\d\b|full|free|official|hd\b|4k\b|1080p|movie|english|eng\b|hindi|with english))/u
const BEFORE_FILM = /(?:^|[|｜•)\]:–—-]|\b(?:movie|film))\s*$/u

export interface FilmFacts { names: string[]; year: number | null; runtime: number | null }

/** Is this video the whole film? The name, any year in the title and the length all have to fit. */
export function isFullFilm(v: OfficialVideo, { names, year, runtime }: FilmFacts): boolean {
  const title = plain(v.title)
  if (v.minutes < RULES.movie.minutes || NOT_AN_EPISODE.test(title) || NOT_A_FILM.test(title)) return false
  const named = names.some((name) => {
    const words = plain(name).split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean)
    if (!words.length) return false
    for (const m of title.matchAll(new RegExp(words.join('[^\\p{L}\\p{N}\\p{M}]*'), 'gu')))
      if (BEFORE_FILM.test(title.slice(0, m.index)) && AFTER_FILM.test(title.slice(m.index! + m[0].length))) return true
    return false
  })
  if (!named) return false
  const inName = names.join(' ')
  const years = (title.match(/\b(?:18|19|20)\d\d\b/g) ?? []).filter((y) => !inName.includes(y)).map(Number)
  const rightYear = !!year && years.some((y) => Math.abs(y - year) <= 1)
  if (years.length && year && !rightYear) return false
  return runtime ? Math.abs(v.minutes - runtime) <= Math.max(8, runtime * 0.12) : rightYear
}

export function pickFilm(videos: OfficialVideo[], film: FilmFacts, country?: string): OfficialVideo[] {
  const score = (v: OfficialVideo) => {
    const t = plain(v.title)
    const shut = country && (v.blocked?.includes(country) || (v.allowed && !v.allowed.includes(country)))
    return (ENGLISH.test(t) || v.captions ? 1 : 0) - (OTHER_LANGUAGE.test(t) ? 4 : 0) - (shut ? 10 : 0)
  }
  return videos.filter((v) => isFullFilm(v, film)).map((v, i) => ({ v, i, s: score(v) })).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.v)
}
