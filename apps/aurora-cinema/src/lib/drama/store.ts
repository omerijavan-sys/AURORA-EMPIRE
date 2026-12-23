import { useMemo, useSyncExternalStore } from 'react'
import type { Drama, EpisodeProgress } from './types'

/* Drama progress and My List, kept on this device. */
const KEY = 'ac:drama'
const COMPLETE_AT = 0.9

interface Saved { progress: Record<string, EpisodeProgress>; list: string[] }
const empty: Saved = { progress: {}, list: [] }

function read(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Saved> | null
    return { progress: s?.progress ?? {}, list: Array.isArray(s?.list) ? s.list : [] }
  } catch { return empty }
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
const keyOf = (dramaId: string, episode: number) => `${dramaId}:${episode}`

export const progressFor = (dramaId: string, episode: number): EpisodeProgress | undefined => state.progress[keyOf(dramaId, episode)]

export function saveEpisode(dramaId: string, episode: number, timestamp: number, duration: number) {
  if (!(duration > 0) || !(timestamp >= 0)) return
  const k = keyOf(dramaId, episode)
  const completed = !!state.progress[k]?.completed || timestamp / duration >= COMPLETE_AT
  update({ ...state, progress: { ...state.progress, [k]: { dramaId, episode, timestamp, duration, lastWatched: Date.now(), completed } } })
}

export function forgetDrama(dramaId: string) {
  update({ ...state, progress: Object.fromEntries(Object.entries(state.progress).filter(([, p]) => p.dramaId !== dramaId)) })
}

export function toggleMyList(dramaId: string) {
  update({ ...state, list: state.list.includes(dramaId) ? state.list.filter((x) => x !== dramaId) : [dramaId, ...state.list] })
}

/* English voices or the original ones, for every drama. English unless the viewer chose otherwise. */
const VOICE = 'ac:drama:voice'
export type Voice = 'dub' | 'original'
export const savedVoice = (): Voice => { try { return localStorage.getItem(VOICE) === 'original' ? 'original' : 'dub' } catch { return 'dub' } }
export const saveVoice = (v: Voice) => { try { localStorage.setItem(VOICE, v) } catch { /* storage off */ } }

export const percent = (p?: EpisodeProgress) => (p && p.duration ? Math.min(100, (p.timestamp / p.duration) * 100) : 0)
const finished = (p: EpisodeProgress) => p.completed && p.timestamp / p.duration >= COMPLETE_AT

/** Seconds to start an episode from: where it was left, or the beginning when it was finished. */
export function resumePoint(dramaId: string, episode: number) {
  const p = progressFor(dramaId, episode)
  return p && !finished(p) ? p.timestamp : 0
}

export interface UpNext { drama: Drama; episode: number; progress?: EpisodeProgress }
/** The episode to go on with: the last one watched, or the one after it when that was finished. */
function upNext(drama: Drama, progress: Saved['progress']): UpNext | null {
  const last = Object.values(progress).filter((p) => p.dramaId === drama.id).sort((a, b) => b.lastWatched - a.lastWatched)[0]
  if (!last) return null
  if (!finished(last)) return { drama, episode: last.episode, progress: last }
  const episode = last.episode + 1
  return episode <= drama.totalEpisodes ? { drama, episode, progress: progress[keyOf(drama.id, episode)] } : null
}

export function useDramaStore() {
  const s = useSyncExternalStore(subscribe, () => state)
  return useMemo(() => ({
    myList: s.list,
    inMyList: (id: string) => s.list.includes(id),
    episode: (id: string, n: number): EpisodeProgress | undefined => s.progress[keyOf(id, n)],
    upNext: (d: Drama) => upNext(d, s.progress),
    continueWatching: (dramas: Drama[]) => {
      const seen = (d: Drama) => Math.max(...Object.values(s.progress).filter((p) => p.dramaId === d.id).map((p) => p.lastWatched))
      return dramas.map((d) => upNext(d, s.progress)).filter((x): x is UpNext => !!x).sort((a, b) => seen(b.drama) - seen(a.drama))
    },
  }), [s])
}
