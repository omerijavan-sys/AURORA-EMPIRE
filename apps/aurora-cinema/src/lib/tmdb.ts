import { CATALOG, MOCK_ROWS, mockDetail } from './catalog'
import { region } from './images'
import { backendReady, invokeFunction } from './supabase'
import type { Episode, HomeFeed, MediaType, Page, Provider, Row, Season, Title, TitleDetail } from './types'

/* ---------- genre normalisation ---------- */
const GENRES: Record<number, string> = {
  28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime', 99: 'Documentary', 18: 'Drama',
  10751: 'Family', 14: 'Fantasy', 36: 'History', 27: 'Horror', 10402: 'Music', 9648: 'Mystery', 10749: 'Romance',
  878: 'Sci-Fi', 10770: 'TV Movie', 53: 'Thriller', 10752: 'War', 37: 'Western', 10759: 'Action', 10762: 'Kids',
  10763: 'News', 10764: 'Reality', 10765: 'Sci-Fi', 10766: 'Soap', 10767: 'Talk', 10768: 'War',
}
const normGenre = (n: string) =>
  ({ 'Science Fiction': 'Sci-Fi', 'Sci-Fi & Fantasy': 'Sci-Fi', 'Action & Adventure': 'Action', 'War & Politics': 'War' } as Record<string, string>)[n] ?? n

export const GENRE_IDS: Record<string, { movie?: number; tv?: number }> = {
  Action: { movie: 28, tv: 10759 }, Adventure: { movie: 12, tv: 10759 }, Animation: { movie: 16, tv: 16 }, Comedy: { movie: 35, tv: 35 },
  Crime: { movie: 80, tv: 80 }, Documentary: { movie: 99, tv: 99 }, Drama: { movie: 18, tv: 18 }, Family: { movie: 10751, tv: 10751 },
  Fantasy: { movie: 14, tv: 10765 }, History: { movie: 36 }, Horror: { movie: 27 }, Music: { movie: 10402 }, Mystery: { movie: 9648, tv: 9648 },
  Romance: { movie: 10749 }, 'Sci-Fi': { movie: 878, tv: 10765 }, Thriller: { movie: 53 }, War: { movie: 10752, tv: 10768 },
}

const hueAccent = (seed: number) => {
  const h = (seed * 137.508) % 360
  return `hsl(${h.toFixed(0)} 55% 45%)`
}

/* ---------- proxy fetch with caching ---------- */
const memo = new Map<string, Promise<unknown>>()
const SS_PREFIX = 'ac:tmdb:'
const TTL = 1000 * 60 * 30

export async function tmdb<T>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  const query: Record<string, string> = { path }
  Object.entries(params).forEach(([k, v]) => v !== undefined && v !== '' && (query[k] = String(v)))
  const key = JSON.stringify(query)
  try {
    const raw = sessionStorage.getItem(SS_PREFIX + key)
    if (raw) {
      const { t, d } = JSON.parse(raw)
      if (Date.now() - t < TTL) return d as T
    }
  } catch { /* storage unavailable */ }
  if (!memo.has(key)) {
    const p = invokeFunction<T>('tmdb', { query }).then((d) => {
      try { sessionStorage.setItem(SS_PREFIX + key, JSON.stringify({ t: Date.now(), d })) } catch { /* quota */ }
      return d
    })
    p.catch(() => memo.delete(key))
    memo.set(key, p)
  }
  return memo.get(key) as Promise<T>
}

/* ---------- mapping ---------- */
interface RawItem {
  id: number; media_type?: string; title?: string; name?: string; overview?: string; release_date?: string; first_air_date?: string
  genre_ids?: number[]; genres?: { id: number; name: string }[]; vote_average?: number; vote_count?: number
  poster_path?: string | null; backdrop_path?: string | null; runtime?: number; episode_run_time?: number[]; number_of_seasons?: number; tagline?: string
}

export const mapItem = (r: RawItem, fallbackType?: MediaType): Title | null => {
  const type = (r.media_type === 'tv' || r.media_type === 'movie' ? r.media_type : fallbackType) as MediaType | undefined
  if (!type) return null
  const date = r.release_date || r.first_air_date
  const year = date ? Number(date.slice(0, 4)) : null
  const genres = r.genres ? r.genres.map((g) => normGenre(g.name)) : (r.genre_ids ?? []).map((g) => GENRES[g]).filter(Boolean)
  return {
    id: r.id,
    type,
    title: r.title || r.name || 'Untitled',
    overview: r.overview || '',
    year,
    runtime: r.runtime ?? r.episode_run_time?.[0] ?? null,
    seasonsCount: r.number_of_seasons ?? null,
    genres: [...new Set(genres)],
    rating: Math.round((r.vote_average ?? 0) * 10) / 10,
    votes: r.vote_count,
    poster: r.poster_path ?? null,
    backdrop: r.backdrop_path ?? null,
    accent: hueAccent(r.id),
    badges: year && year >= 2012 ? ['4K', 'HDR'] : ['HDR'],
    tagline: r.tagline ?? null,
  }
}

const list = (raw: { results?: RawItem[] }, type?: MediaType) =>
  (raw.results ?? []).map((r) => mapItem(r, type)).filter((t): t is Title => !!t && !!t.poster)

/* ---------- feeds ---------- */
const mockFeed = (page: Page): HomeFeed => {
  const R = MOCK_ROWS
  const movies = CATALOG.filter((t) => t.type === 'movie' && !t.tags?.includes('live'))
  const tv = CATALOG.filter((t) => t.type === 'tv')
  if (page === 'movies') {
    return {
      live: false,
      hero: [693134, 872585, 27205, 603692].map((id) => movies.find((m) => m.id === id)!).filter(Boolean),
      spotlight: R.topRated.slice(0, 4),
      rows: [
        { key: 'top', title: 'Top Rated Cinema', items: R.topRated, variant: 'ranked' },
        { key: 'action', title: 'Action & Sci-Fi Blockbusters', items: R.actionScifi },
        { key: 'mind', title: 'Mind-Bending Picks', items: R.mindBending.filter((t) => t.type === 'movie') },
        { key: 'drama', title: 'Prestige Drama', items: movies.filter((t) => t.genres.includes('Drama')) },
        { key: 'live', title: 'Live & Concert Experiences', items: R.live },
      ],
    }
  }
  if (page === 'tv') {
    return {
      live: false,
      hero: [1396, 95396, 100088, 66732].map((id) => tv.find((m) => m.id === id)!).filter(Boolean),
      spotlight: R.binge.slice(0, 4),
      rows: [
        { key: 'binge', title: 'Binge-Worthy Series', items: R.binge, variant: 'ranked' },
        { key: 'mind', title: 'Puzzle-Box Series', items: tv.filter((t) => t.tags?.includes('mind-bending') || t.genres.includes('Mystery')) },
        { key: 'epic', title: 'Epic Worlds', items: tv.filter((t) => t.tags?.includes('epic') || t.genres.includes('Fantasy')) },
        { key: 'short', title: 'Quick Episodes', items: tv.filter((t) => (t.runtime ?? 60) <= 50) },
      ],
    }
  }
  return {
    live: false,
    hero: [693134, 95396, 872585, 100088, 569094].map((id) => CATALOG.find((m) => m.id === id)!).filter(Boolean),
    spotlight: [R.trending[0], R.binge[0], R.topRated[1], R.live[0]].filter(Boolean),
    rows: [
      { key: 'trending', title: 'Trending Today', items: R.trending, variant: 'ranked' },
      { key: 'top', title: 'Top Rated Cinema', items: R.topRated },
      { key: 'binge', title: 'Binge-Worthy Series', items: R.binge, variant: 'landscape' },
      { key: 'action', title: 'Action & Sci-Fi Blockbusters', items: R.actionScifi },
      { key: 'regional', title: 'Regional Favorites', subtitle: 'African & global hits loved near you', items: R.regional },
      { key: 'live', title: 'Live & Concert Experiences', items: R.live },
    ],
  }
}

async function liveFeed(page: Page): Promise<HomeFeed> {
  const R = region
  const rowsSpec: { key: string; title: string; subtitle?: string; path: string; params?: Record<string, string>; type?: MediaType; variant?: Row['variant'] }[] =
    page === 'movies'
      ? [
          { key: 'now', title: 'In Cinemas Now', path: '/movie/now_playing', params: { region: R }, type: 'movie', variant: 'ranked' },
          { key: 'top', title: 'Top Rated Cinema', path: '/movie/top_rated', type: 'movie' },
          { key: 'action', title: 'Action & Sci-Fi Blockbusters', path: '/discover/movie', params: { with_genres: '28|878', sort_by: 'popularity.desc' }, type: 'movie' },
          { key: 'upcoming', title: 'Coming Soon', path: '/movie/upcoming', params: { region: R }, type: 'movie', variant: 'landscape' },
          { key: 'thriller', title: 'Edge-of-Seat Thrillers', path: '/discover/movie', params: { with_genres: '53', sort_by: 'popularity.desc', 'vote_count.gte': '300' }, type: 'movie' },
          { key: 'live', title: 'Live & Concert Experiences', path: '/discover/movie', params: { with_genres: '10402', sort_by: 'popularity.desc' }, type: 'movie' },
        ]
      : page === 'tv'
        ? [
            { key: 'air', title: 'On the Air', path: '/tv/on_the_air', type: 'tv', variant: 'ranked' },
            { key: 'binge', title: 'Binge-Worthy Series', path: '/tv/top_rated', type: 'tv' },
            { key: 'popular', title: 'Popular Right Now', path: '/tv/popular', type: 'tv', variant: 'landscape' },
            { key: 'scifi', title: 'Sci-Fi & Fantasy Worlds', path: '/discover/tv', params: { with_genres: '10765', sort_by: 'popularity.desc' }, type: 'tv' },
            { key: 'crime', title: 'Crime & Mystery', path: '/discover/tv', params: { with_genres: '80|9648', sort_by: 'popularity.desc' }, type: 'tv' },
          ]
        : [
            { key: 'trending', title: 'Trending Today', path: '/trending/all/day', variant: 'ranked' },
            { key: 'top', title: 'Top Rated Cinema', path: '/movie/top_rated', type: 'movie' },
            { key: 'binge', title: 'Binge-Worthy Series', path: '/tv/top_rated', type: 'tv', variant: 'landscape' },
            { key: 'action', title: 'Action & Sci-Fi Blockbusters', path: '/discover/movie', params: { with_genres: '28|878', sort_by: 'popularity.desc' }, type: 'movie' },
            { key: 'regional', title: 'Regional Favorites', subtitle: 'African & global hits loved near you', path: '/discover/movie', params: { with_origin_country: 'KE|NG|ZA|GH', sort_by: 'popularity.desc' }, type: 'movie' },
            { key: 'live', title: 'Live & Concert Experiences', path: '/discover/movie', params: { with_genres: '10402', sort_by: 'popularity.desc' }, type: 'movie' },
          ]
  const results = await Promise.all(rowsSpec.map((r) => tmdb<{ results: RawItem[] }>(r.path, r.params).then((d) => list(d, r.type)).catch(() => [] as Title[])))
  const rows: Row[] = rowsSpec.map((r, i) => ({ key: r.key, title: r.title, subtitle: r.subtitle, items: results[i], variant: r.variant })).filter((r) => r.items.length > 0)
  if (!rows.length) throw new Error('empty')
  const hero = rows[0].items.filter((t) => t.backdrop).slice(0, 6)
  const spotlight = [rows[1]?.items[0], rows[2]?.items[0], rows[3]?.items[0], rows[4]?.items[0]].filter((t): t is Title => !!t && !!t.backdrop)
  return { live: true, hero, rows, spotlight }
}

export async function getFeed(page: Page): Promise<HomeFeed> {
  if (!backendReady) return mockFeed(page)
  try {
    return await liveFeed(page)
  } catch {
    return mockFeed(page)
  }
}

/* ---------- detail ---------- */
interface RawDetail extends RawItem {
  credits?: { cast: { id: number; name: string; character: string; profile_path: string | null }[]; crew: { id: number; name: string; job: string; profile_path: string | null }[] }
  aggregate_credits?: { cast: { id: number; name: string; roles: { character: string }[]; profile_path: string | null }[] }
  videos?: { results: { key: string; name: string; type: string; site: string; official?: boolean }[] }
  similar?: { results: RawItem[] }
  recommendations?: { results: RawItem[] }
  'watch/providers'?: { results: Record<string, { link?: string; flatrate?: P[]; rent?: P[]; buy?: P[] }> }
  seasons?: { season_number: number; name: string; episode_count: number; poster_path: string | null }[]
  created_by?: { id: number; name: string; profile_path: string | null }[]
  release_dates?: { results: { iso_3166_1: string; release_dates: { certification: string }[] }[] }
  content_ratings?: { results: { iso_3166_1: string; rating: string }[] }
}
interface P { provider_name: string; logo_path: string | null }

export async function getDetail(type: MediaType, id: number, seed?: Title): Promise<TitleDetail> {
  const fallback = () => {
    const m = mockDetail(type, id)
    if (m) return m
    if (!seed) throw new Error('not-found')
    return { ...seed, cast: [], crew: [], videos: [], similar: [], providers: [], seasons: undefined }
  }
  if (!backendReady) return fallback()
  try {
    const append = type === 'movie' ? 'credits,videos,similar,recommendations,watch/providers,release_dates' : 'aggregate_credits,credits,videos,similar,recommendations,watch/providers,content_ratings'
    const d = await tmdb<RawDetail>(`/${type}/${id}`, { append_to_response: append })
    const base = mapItem({ ...d, media_type: type })!
    const videos = (d.videos?.results ?? [])
      .filter((v) => v.site === 'YouTube')
      .sort((a, b) => Number(b.type === 'Trailer') - Number(a.type === 'Trailer') || Number(!!b.official) - Number(!!a.official))
      .map((v) => ({ key: v.key, name: v.name, type: v.type }))
    const prov = d['watch/providers']?.results?.[region] ?? d['watch/providers']?.results?.US
    const providers: Provider[] = [
      ...(prov?.flatrate ?? []).map((p) => ({ name: p.provider_name, logo: p.logo_path, kind: 'stream' as const })),
      ...(prov?.rent ?? []).map((p) => ({ name: p.provider_name, logo: p.logo_path, kind: 'rent' as const })),
      ...(prov?.buy ?? []).map((p) => ({ name: p.provider_name, logo: p.logo_path, kind: 'buy' as const })),
    ].filter((p, i, a) => a.findIndex((x) => x.name === p.name) === i).slice(0, 8)
    const cast = type === 'tv' && d.aggregate_credits?.cast?.length
      ? d.aggregate_credits.cast.slice(0, 16).map((c) => ({ id: c.id, name: c.name, role: c.roles?.[0]?.character ?? '', profile: c.profile_path }))
      : (d.credits?.cast ?? []).slice(0, 16).map((c) => ({ id: c.id, name: c.name, role: c.character, profile: c.profile_path }))
    const keyJobs = ['Director', 'Screenplay', 'Writer', 'Original Music Composer', 'Director of Photography', 'Producer', 'Executive Producer']
    const crew = [
      ...(d.created_by ?? []).map((c) => ({ id: c.id, name: c.name, role: 'Creator', profile: c.profile_path })),
      ...(d.credits?.crew ?? []).filter((c) => keyJobs.includes(c.job)).map((c) => ({ id: c.id, name: c.name, role: c.job, profile: c.profile_path })),
    ].filter((p, i, a) => a.findIndex((x) => x.name === p.name) === i).slice(0, 10)
    const cert = type === 'movie'
      ? (d.release_dates?.results.find((r) => r.iso_3166_1 === region) ?? d.release_dates?.results.find((r) => r.iso_3166_1 === 'US'))?.release_dates.find((x) => x.certification)?.certification
      : (d.content_ratings?.results.find((r) => r.iso_3166_1 === region) ?? d.content_ratings?.results.find((r) => r.iso_3166_1 === 'US'))?.rating
    const similarRaw = (d.recommendations?.results?.length ? d.recommendations.results : d.similar?.results) ?? []
    return {
      ...base,
      accent: seed?.accent ?? base.accent,
      trailer: videos[0]?.key ?? null,
      certification: cert || null,
      cast,
      crew,
      videos,
      providers,
      providersLink: prov?.link ?? null,
      similar: similarRaw.map((r) => mapItem(r, type)).filter((t): t is Title => !!t && !!t.poster).slice(0, 12),
      seasons: d.seasons?.filter((s) => s.season_number > 0).map((s) => ({ number: s.season_number, name: s.name, episodeCount: s.episode_count, poster: s.poster_path })),
    }
  } catch {
    return fallback()
  }
}

export async function getSeason(tvId: number, n: number, fallback?: Season): Promise<Season> {
  if (!backendReady) return fallback ?? { number: n, name: `Season ${n}`, episodeCount: 0 }
  try {
    const d = await tmdb<{ name: string; poster_path: string | null; episodes: { episode_number: number; name: string; overview: string; runtime: number | null; still_path: string | null; air_date: string | null }[] }>(`/tv/${tvId}/season/${n}`)
    const episodes: Episode[] = d.episodes.map((e) => ({ number: e.episode_number, name: e.name, overview: e.overview, runtime: e.runtime, still: e.still_path, airDate: e.air_date }))
    return { number: n, name: d.name, episodeCount: episodes.length, episodes, poster: d.poster_path }
  } catch {
    return fallback ?? { number: n, name: `Season ${n}`, episodeCount: 0 }
  }
}

export async function getTrailerKey(t: Title): Promise<string | null> {
  if (t.trailer) return t.trailer
  try {
    const d = await getDetail(t.type, t.id, t)
    return d.trailer ?? d.videos[0]?.key ?? null
  } catch {
    return null
  }
}

/* ---------- search ---------- */
export async function searchTitles(q: string): Promise<Title[]> {
  const query = q.trim().toLowerCase()
  if (!query) return []
  const local = () =>
    CATALOG.filter((t) => t.title.toLowerCase().includes(query) || t.genres.some((g) => g.toLowerCase().includes(query)) || t.tags?.some((x) => x.includes(query)))
  if (!backendReady) return local()
  try {
    const d = await tmdb<{ results: RawItem[] }>('/search/multi', { query: q, include_adult: 'false' })
    const r = list(d)
    return r.length ? r : local()
  } catch {
    return local()
  }
}

export async function discover(type: MediaType, params: Record<string, string>): Promise<Title[]> {
  const d = await tmdb<{ results: RawItem[] }>(`/discover/${type}`, params)
  return list(d, type)
}
