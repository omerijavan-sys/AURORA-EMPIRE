import { useMemo, useSyncExternalStore } from 'react'
import type { Title } from '../types'
import type { MovieSource } from './types'

/* What was watched in Movies, kept on this device. My List is the app's own watchlist (lib/library), so it is the same list everywhere. */
const KEY = 'ac:movies'
const COMPLETE_AT = 0.95
const MAX = 200

export interface Watched {
  movieId: number
  source: MovieSource
  timestamp: number
  duration: number
  lastWatched: number
  completed: boolean
  /** Taken off Continue Watching by hand, but still in the history. */
  hidden?: boolean
  movie: Title
}
type Saved = Record<string, Watched>

function read(): Saved {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Saved | null
    return Object.fromEntries(Object.entries(all ?? {}).filter(([, w]) => w?.movie && w.source && w.duration > 0))
  } catch { return {} }
}
let state = read()
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((f) => f())
function update(next: Saved) {
  state = next
  try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* storage full or off: kept until the app closes */ }
  emit()
}
addEventListener('storage', (e) => { if (e.key === KEY) { state = read(); emit() } })
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }

export function saveMovie(m: Title, source: MovieSource, timestamp: number, duration: number) {
  if (!(duration > 0) || !(timestamp >= 0)) return
  if (source.kind === 'archive' && source.local) source = { ...source, local: undefined } // the address only works until the app closes
  const movie: Title = { id: m.id, type: 'movie', title: m.title, overview: m.overview.slice(0, 280), year: m.year, runtime: m.runtime, genres: m.genres, rating: m.rating, poster: m.poster, backdrop: m.backdrop, accent: m.accent, badges: m.badges }
  const rest = Object.entries(state).filter(([k]) => k !== String(m.id)).sort(([, a], [, b]) => b.lastWatched - a.lastWatched).slice(0, MAX - 1)
  update({ ...Object.fromEntries(rest), [m.id]: { movieId: m.id, source, timestamp, duration, lastWatched: Date.now(), completed: timestamp / duration >= COMPLETE_AT, movie } })
}
export const watchedMovie = (id: number): Watched | undefined => state[id]
export const hideMovie = (id: number) => { if (state[id]) update({ ...state, [id]: { ...state[id], hidden: true } }) }
export const removeMovie = (id: number) => update(Object.fromEntries(Object.entries(state).filter(([k]) => k !== String(id))))
export const clearHistory = () => update({})
export const percent = (w?: Watched) => (w ? Math.min(100, (w.timestamp / w.duration) * 100) : 0)

export function useMovieStore() {
  const s = useSyncExternalStore(subscribe, () => state)
  return useMemo(() => {
    const history = Object.values(s).sort((a, b) => b.lastWatched - a.lastWatched)
    return { history, watching: history.filter((w) => !w.completed && !w.hidden), of: (id: number): Watched | undefined => s[id] }
  }, [s])
}
