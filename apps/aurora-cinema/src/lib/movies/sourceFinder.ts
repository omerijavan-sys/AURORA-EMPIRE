import { useEffect, useSyncExternalStore } from 'react'
import { findOnArchive, isExpired } from './archiveService.ts'
import { freeEntry, loadClassics, loadShared } from './tmdbService'
import type { Movie, MovieSource } from './types'
import { findOnYouTube, loadNollywood, loadPins, loadStreaming, pinnedFilm, type YouTubeStatus } from './youtubeService'

/* Finds a full film to play, in this order:
 *  0. Films already listed with their official upload (public/streaming.json) start straight away.
 *  1. Internet Archive, only for films in the public domain (see archiveService).
 *  2. YouTube, only from studios' and film archives' own channels (see youtubeService).
 *  3. Nothing free: the player shows the official trailer and links to official services. */
export type Step = 'archive' | 'youtube' | 'trailer'

/* ---------- films known to have a full copy, for the badges ---------- */
const KEY = 'ac:movies:full'
let full = new Set<number>()
try { full = new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]') as number[]) } catch { /* storage off */ }
let sorted = false
const listeners = new Set<() => void>()
function mark(id: number, has: boolean) {
  if (full.has(id) === has) return
  full = new Set(full)
  if (has) full.add(id); else full.delete(id)
  try { localStorage.setItem(KEY, JSON.stringify([...full])) } catch { /* storage full */ }
  listeners.forEach((f) => f())
}
async function loadKnown() {
  if (sorted) return
  sorted = true
  const [classics, pins, streaming, shared] = await Promise.all([loadClassics(), loadPins(), loadStreaming(), loadShared()])
  if (!classics.length || !streaming.length || !shared.length) sorted = false
  full = new Set([...full, ...classics.map((c) => c.id), ...shared.map((c) => c.id), ...streaming.map((s) => s.id), ...Object.entries(pins).filter(([, p]) => p.youtube).map(([k]) => Number(k.split(':')[1]))])
  listeners.forEach((f) => f())
  const more = await loadNollywood()
  if (!more.length) { sorted = false; return }
  full = new Set([...full, ...more.map((m) => m.id)])
  listeners.forEach((f) => f())
}
/** Ids of films that play in full inside Auri. */
export function useFullMovies() {
  useEffect(() => { void loadKnown() }, [])
  return useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f) } }, () => full)
}

/* ---------- the search ---------- */
export type ArchiveStatus = 'found' | 'none' | 'error'
export async function checkArchive(m: Movie): Promise<{ status: ArchiveStatus; sources: MovieSource[] }> {
  const known = await freeEntry(m.id)
  if (!known && !isExpired(m.year)) return { status: 'none', sources: [] }
  try {
    const sources = await findOnArchive({ id: m.id, title: m.title, originalTitle: m.originalTitle, year: m.year, runtime: m.runtime }, known?.archive)
    if (sources.length) mark(m.id, true)
    return { status: sources.length ? 'found' : 'none', sources }
  } catch { return { status: 'error', sources: [] } }
}
export async function checkYouTube(m: Movie) {
  const r = await findOnYouTube(m)
  if (r.status === 'found') mark(m.id, true)
  return r
}

export interface Hunt {
  /** The next source that hasn't been tried, or null when there are none left. */
  next: () => Promise<MovieSource | null>
  problem: () => 'offline' | 'search' | null
}
/** Works through a film's sources one at a time. YouTube is only searched once the Archive has run out, to save its daily searches. */
export function startHunt(movie: Movie, first: MovieSource | undefined, onStep: (s: Step) => void): Hunt {
  const tried = new Set<string>()
  const queue: MovieSource[] = first ? [first] : []
  const steps: (Step | 'listed')[] = ['listed', 'archive', 'youtube']
  let youtube: YouTubeStatus = 'none'
  let archive: ArchiveStatus = 'none'
  const next = async (): Promise<MovieSource | null> => {
    for (;;) {
      const s = queue.shift()
      if (s && !tried.has(s.key)) { tried.add(s.key); return s }
      if (s) continue
      const step = steps.shift()
      if (!step) return null
      if (step !== 'listed') onStep(step)
      if (step === 'listed') queue.push(...await pinnedFilm(movie.id)); else if (step === 'archive') { const r = await checkArchive(movie); archive = r.status; queue.push(...r.sources) } else { const r = await checkYouTube(movie); youtube = r.status; queue.push(...r.sources) }
    }
  }
  return { next, problem: () => (!navigator.onLine ? 'offline' : archive === 'error' || youtube === 'error' || youtube === 'busy' || youtube === 'setup' ? 'search' : null) }
}

/* ---------- official services ---------- */
/** Movie links carry this mark, so the Android app opens them inside Auri. See MainActivity.java. */
const IN_APP = '#auri-in-app'
export function officialServices(m: { title: string; year: number | null; freeOn?: string[] }) {
  const q = encodeURIComponent(m.title)
  const free = (name: string) => !!m.freeOn?.some((p) => p.toLowerCase().startsWith(name))
  return [
    { name: 'Tubi', label: free('tubi') ? 'Watch Free on Tubi' : 'Search Tubi', free: free('tubi'), url: `https://tubitv.com/search/${q}` },
    { name: 'Pluto TV', label: free('pluto') ? 'Watch Free on Pluto TV' : 'Open Pluto TV', free: free('pluto'), url: 'https://pluto.tv/' },
    { name: 'YouTube Movies', label: 'YouTube Movies', free: false, url: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${m.title} ${m.year ?? ''}`.trim())}&sp=EgIQBA%253D%253D` },
    { name: 'Netflix', label: 'Search Netflix', free: false, url: `https://www.netflix.com/search?q=${q}` },
    { name: 'Prime Video', label: 'Search Prime Video', free: false, url: `https://www.primevideo.com/search/?phrase=${q}` },
  ].map((s) => ({ ...s, url: s.url + IN_APP }))
}
