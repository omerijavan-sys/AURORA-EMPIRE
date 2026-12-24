export type MediaType = 'movie' | 'tv'

export interface Person {
  id?: number
  name: string
  role: string
  profile?: string | null
}

export interface Episode {
  number: number
  name: string
  overview?: string
  runtime?: number | null
  still?: string | null
  airDate?: string | null
}

export interface Season {
  number: number
  name: string
  episodeCount: number
  episodes?: Episode[]
  poster?: string | null
}

export interface Video {
  key: string
  name: string
  type: string
}

export interface Provider {
  name: string
  logo?: string | null
  kind: 'stream' | 'rent' | 'buy'
}

export type Badge = '4K' | 'HDR' | 'Dolby Vision' | 'Dolby Atmos'

export interface Title {
  id: number
  type: MediaType
  title: string
  overview: string
  year: number | null
  runtime: number | null
  seasonsCount?: number | null
  genres: string[]
  rating: number
  votes?: number
  poster: string | null
  backdrop: string | null
  trailer?: string | null
  accent: string
  badges?: Badge[]
  tags?: string[]
  certification?: string | null
  tagline?: string | null
}

export interface TitleDetail extends Title {
  cast: Person[]
  crew: Person[]
  videos: Video[]
  similar: Title[]
  providers: Provider[]
  providersLink?: string | null
  originalTitle?: string
  /** Services that show it free, with or without ads, in the viewer's country. */
  freeOn?: string[]
  seasons?: Season[]
}

export interface Row {
  key: string
  title: string
  subtitle?: string
  items: Title[]
  variant?: 'poster' | 'landscape' | 'ranked'
}

export interface HomeFeed {
  hero: Title[]
  rows: Row[]
  spotlight: Title[]
  live: boolean
}

export type Page = 'discover' | 'movies' | 'tv' | 'drama' | 'live' | 'ai' | 'watchlist'

export interface Recommendation {
  title: Title
  reasons: string[]
  score: number
}
