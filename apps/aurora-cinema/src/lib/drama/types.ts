export type Country = 'KR' | 'CN' | 'JP' | 'TH'

/** One entry of public/dramas.json. See "Drama section" in README.md for how to add one. */
export interface Drama {
  id: string
  title: string
  originalTitle: string
  /** Other names the drama is uploaded under. */
  altTitles?: string[]
  /** A TMDB image path ("/abc.jpg") or a full https:// address. */
  poster: string | null
  backdrop: string | null
  synopsis: string
  year: number
  country: Country
  genres: string[]
  rating: number
  totalEpisodes: number
  cast: string[]
  /** {episode} is replaced with the episode number. */
  youtubeSearchQuery: string
  /** TMDB series id, used to find the official trailer. */
  tmdbId?: number
  /** Place in "Trending Now" and the hero, 1 first. Leave out for the rest. */
  trending?: number
  /** Every episode was checked and plays in full from an official channel. */
  full?: boolean
  /** Every episode also has an official English dub. */
  dub?: boolean
  /** Optional: an official playlist with every episode in order. Plays without an API key. */
  youtubePlaylistId?: string
  /** Optional: official video ids by episode number, e.g. { "1": "abcdefghijk" }. Plays without an API key. */
  episodeVideos?: Record<string, string>
  /** Optional: YouTube id of the official trailer. */
  trailer?: string
}

export interface EpisodeProgress {
  dramaId: string
  episode: number
  timestamp: number
  duration: number
  lastWatched: number
  completed: boolean
}

/** Something the player can play: one video, or one entry of a playlist. */
export interface Source {
  key: string
  videoId?: string
  playlist?: { id: string; index: number }
  channel?: string
  /** Spoken in English. */
  dub?: boolean
}
