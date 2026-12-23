import type { TitleDetail } from '../types'

export type Movie = TitleDetail

/** Something Auri can play. `key` is unique per upload. */
export type MovieSource =
  | { kind: 'archive'; key: string; itemId: string; url: string; subtitles?: { url: string; auto: boolean } }
  | { kind: 'youtube'; key: string; videoId: string; channel?: string }

/** One film in public/classics.json: checked to be in the public domain in the US, with Internet Archive uploads that match it. */
export interface Classic {
  id: number
  title: string
  originalTitle?: string
  year: number
  runtime: number | null
  genres: string[]
  rating: number
  poster: string | null
  backdrop: string | null
  overview: string
  archive: string[]
}
