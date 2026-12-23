import type { ChannelFilm } from '../../../supabase/functions/_shared/youtube.ts'
import type { Title } from '../types'

/* Turns uploads from Nollywood producers' own channels into films. They are rarely on TMDB, so the name, cast and genre come from the upload. */

export interface NollywoodFilm extends Title { source: { id: string; channel: string }; views: number; date: string; stars: string[] }

/** Above every TMDB id, so the two can't meet. The same video always gets the same number. */
const FIRST_ID = 1e12
export const isNollywood = (id: number) => id >= FIRST_ID
const idOf = (video: string) => { let h = 0; for (const c of video) h = (h * 131 + c.charCodeAt(0)) % 8e13; return FIRST_ID + h }

const NOT_ONE_FILM = /\b(?:episodes?|ep\.?\s*\d+|season\s*\d+|s\d+e\d+|trailer|teaser|compilation|marathon|behind the scenes|interview|vlog|podcast|live ?stream|back to back|series|skits?)\b/i
const SELLING = /\b(?:latest|newest|new|full|trending|exclusive|official|hd|4k|20\d\d|19\d\d|nigerian?|naija|nollywood|african?|ghana(?:ian)?|movies?|films?|cinema|romantic|romance|romcom|comedy|drama|love|family|thriller|epic|action|must watch|now showing|out now|watch|free|english|subtitles?)\b/gi
const STARS = /\b(?:starring|stars|starting|featuring|feat\.?|ft\.?|with)\b/i
const FROM_HERE = /\b(?:starring|featuring|feat\.|ft\.|(?:the )?(?:latest|newest|new|full)\s+(?:\w+\s+){0,4}?(?:movies?|films?|nollywood|nigerian|comedy|romcom)|(?:19|20)\d\d\s+(?:latest|new|full|nigerian|nollywood|romantic|romance|romcom|comedy|movie)|nollywood\s+(?:\w+\s+){0,3}(?:movies?|comedy|drama|film)|nigerian\s+(?:\w+\s+){0,3}(?:movies?|film))\b[\s\S]*$/i

const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'into', 'of', 'on', 'or', 'the', 'to', 'vs', 'with'])
/** Uploads shout. "A LADY & HER GENTLE MAN" becomes "A Lady & Her Gentle Man". */
const calm = (s: string) => {
  const letters = s.replace(/[^\p{L}]/gu, '')
  if (letters.replace(/[^\p{Lu}]/gu, '').length < letters.length * 0.7) return s
  return s.toLowerCase().split(' ').map((w, i, all) => (i && i < all.length - 1 && SMALL.has(w) ? w : w.replace(/^\P{L}*?(?<!\d)\p{L}/u, (c) => c.toUpperCase()).replace(/-(\p{L})/gu, (c) => c.toUpperCase()))).join(' ')
}
const tidy = (s: string) => s.replace(/[\p{Extended_Pictographic}\uFE0F]/gu, ' ').replace(/#\S+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s\-–—|:/.,!'‘]+|[\s\-–—|:/.,(]+$/g, '')
/** Nothing left once the selling words are gone: "Latest 2026 Nigerian Movie". */
const empty = (s: string) => !s.replace(SELLING, '').replace(/[^\p{L}]/gu, '')

export function filmName(upload: string): string {
  const pieces = tidy(upload.replace(/\(\s*(?:the|d|full)\s+(?:movie|film)\s*\)/gi, ' - ')).split(/\s+[-–—|/]+\s*|\s*[-–—|]+\s+|\s*[|/]\s*|-(?=[Ww]atch\b)|\.{2,}|\.\s*(?=[A-Z0-9])/).map(tidy).filter(Boolean)
  for (const p of pieces) {
    const name = tidy(p.replace(/\((?:the|full|a)?\s*(?:movie|film|nollywood|\d{4})[^)]*\)?/gi, ' ').replace(FROM_HERE, ' '))
    if (name.length > 1 && !empty(name)) return calm(name)
    if (name.length > 1 && p === pieces[0] && !/\b(?:latest|new|20\d\d|nigerian|nollywood|movie)\b/i.test(name)) return calm(name)
  }
  return calm(pieces[0] ?? upload)
}

/** "Two Masters Part 2 | Latest Movie": the part stays in the name. A long tail after a sequel's number goes. */
const withPart = (name: string, upload: string) => {
  const short = name.split(' ').length > 8 ? name.replace(/^(.{6,}? [2-9])\b.*$/, '$1') : name
  const part = /\bpart\s*([2-9])\b/i.exec(upload)?.[1]
  if (/\bconcluding part\b/i.test(upload) && !/concluding/i.test(short)) return `${short} (Concluding Part)`
  return part && !short.includes(part) ? `${short} Part ${part}` : short
}

/** The actors a video title names. */
export function starsIn(upload: string, name: string): string[] {
  const rest = tidy(upload).replace(new RegExp(`^.*?${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i'), '')
  return rest.split(/[,/|&]|\s[-–—]\s|\.\s*(?=\p{L})|\band\b/iu).map((s) => tidy(s.replace(/\bfrom\b[\s\S]*$/i, '').replace(new RegExp(STARS, 'gi'), ' ').replace(/\b(?:latest|newest|new|full|20\d\d|nigerian)\b[\s\S]*$/i, ' ')))
    .filter((s) => /^\p{L}[\p{L}.'’ ()-]{4,34}$/u.test(s) && s.includes(' ') && !/\b(?:movie|film|nollywood|story|others|comedy|romance|love|many)\b/i.test(s)).map((s) => calm(s).replace(/(^|\s)\p{Ll}/gu, (c) => c.toUpperCase())).slice(0, 5)
}

const GENRES: [string, RegExp][] = [
  ['Comedy', /comed|romcom|hilarious|funny|laugh/i],
  ['Romance', /romanc|romantic|romcom|\blove\b|love story|marriage|wedding|bride|husband/i],
  ['Thriller', /thriller|suspense|murder|crime|killer|kidnap/i],
  ['Family', /family (?:drama|movie|film|story)/i],
  ['Action', /\baction\b/i],
]

export function toFilms(uploads: ChannelFilm[], country: string): NollywoodFilm[] {
  const seen = new Set<string>()
  return uploads.flatMap((v) => {
    if (NOT_ONE_FILM.test(v.title) || v.blocked?.includes(country) || (v.allowed && !v.allowed.includes(country))) return []
    const title = withPart(filmName(v.title), v.title)
    if (/^watch\b/i.test(title) || (title.split(' ').length > 8 && /\bin this\b/i.test(title))) return [] // a sentence, not a name
    const key = `${v.channel}:${title.toLowerCase()}`
    if (seen.has(key)) return []
    seen.add(key)
    const id = idOf(v.id)
    const stars = starsIn(v.title, title)
    const about = tidy(v.about.replace(/\s*#[\s\S]*$/, ' ').replace(/\b(?:now showing on|starring|cast|subscribe|please subscribe|follow)\b[\s\S]*$/i, ' ')
      .replace(/[^.!?]*\b(?:best movie you will see|will see (?:on the internet )?today|must.watch|make your day)\b[^.!?]*[.!?]*/gi, ' '))
    const sentence = about.length >= 200 ? about.replace(/([.!?])[^.!?]*$/, '$1') : about
    const text = `${v.title} ${v.about.replace(/#[\s\S]*$/, '')}`
    const genres = GENRES.filter(([, re]) => re.test(text)).map(([g]) => g).slice(0, 2)
    return [{
      id, type: 'movie' as const, title, year: Number(v.date.slice(0, 4)) || null, runtime: v.minutes, rating: 0, genres: genres.length ? genres : ['Drama'],
      overview: sentence.length > 40 ? sentence.replace(/([^.!?…])$/, '$1.') : `A Nollywood film from ${v.channel}${stars.length ? `, starring ${stars.join(', ')}` : ''}.`,
      poster: `https://i.ytimg.com/vi/${v.id}/${v.wide ? 'maxresdefault' : 'hqdefault'}.jpg`, backdrop: v.wide ? `https://i.ytimg.com/vi/${v.id}/maxresdefault.jpg` : null,
      accent: `hsl(${id % 360} 55% 45%)`, badges: [], trailer: null, source: { id: v.id, channel: v.channel }, views: v.views, date: v.date, stars,
    }]
  })
}
