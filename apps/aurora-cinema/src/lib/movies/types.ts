import type { TitleDetail } from '../types'

export type Movie = TitleDetail

/** Something Auri can play. `key` is unique per upload. `local` is a copy saved on this device. */
export type MovieSource =
  | { kind: 'archive'; key: string; itemId: string; url: string; subtitles?: { url: string; auto: boolean }; local?: { file: string; subtitles?: string } }
  | { kind: 'youtube'; key: string; videoId: string; channel?: string; voice?: string }

/** One film in public/streaming.json: whole, on its owner's own YouTube channel, matched to TMDB by scripts/build-streaming.mjs. */
export interface Streaming extends Omit<Classic, 'archive'> {
  /** The film's own language, e.g. "hi". */
  language: string
  votes: number
  youtube: { id: string; channel: string; audio?: string; captions?: boolean }[]
}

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

/** One film in public/shared-films.json: its makers let anyone share it, as long as they are named. See scripts/build-shared.mjs. */
export interface Shared extends Classic {
  language: string
  votes: number
  by: string
  licence: { name: string; url: string }
}
