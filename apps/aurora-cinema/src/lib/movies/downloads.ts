import { useSyncExternalStore } from 'react'
import { IMG } from '../images'
import type { Title } from '../types'
import { fileChoices, getItem, loadSubtitles, type FileChoice } from './archiveService.ts'
import { checkArchive } from './sourceFinder'
import type { Movie, MovieSource } from './types'

/* Public-domain and freely shared films saved on this device, to watch without a connection. Only films from the Internet Archive:
 * YouTube's terms don't allow saving its videos.
 *
 * A film is kept in the browser's own database (IndexedDB) in pieces, which works in every browser and in the Android app.
 * The Archive's address for other sites (/cors/) sends a file only as a whole, so a download that breaks off starts again. */
type ArchiveSource = Extract<MovieSource, { kind: 'archive' }>
export type Problem = 'space' | 'network' | 'closed' | 'storage'
export interface Download {
  id: number
  movie: Title
  source: ArchiveSource
  /** In bytes. */
  size: number
  got: number
  status: 'waiting' | 'saving' | 'saved' | 'failed'
  problem?: Problem
  subtitles?: string
  added: number
}

const PIECE = 8 * 1024 * 1024
/** No data for this long means the connection is gone. */
const SILENCE = 45_000
const LOCK = 'auri-downloads'

/* ---------- the database ---------- */
let opening: Promise<IDBDatabase> | null = null
const open = () => (opening ??= new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('auri-downloads', 1)
  r.onupgradeneeded = () => { r.result.createObjectStore('films', { keyPath: 'id' }); r.result.createObjectStore('pieces') }
  r.onsuccess = () => ok(r.result)
  r.onerror = () => no(r.error ?? new Error('no database'))
}).catch((e: unknown) => { opening = null; throw e }))
async function run<T>(store: 'films' | 'pieces', mode: IDBTransactionMode, ask: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return new Promise((ok, no) => {
    const t = db.transaction(store, mode)
    const r = ask(t.objectStore(store))
    t.oncomplete = () => ok(r.result)
    t.onabort = t.onerror = () => no(t.error ?? r.error ?? new Error('database'))
  })
}
const piecesOf = (id: number) => IDBKeyRange.bound([id, 0], [id, Infinity])
const dropPieces = (id: number) => run('pieces', 'readwrite', (s) => s.delete(piecesOf(id)))
const keep = (d: Download) => run('films', 'readwrite', (s) => s.put(d))

/* ---------- what the screens see ---------- */
let state: ReadonlyMap<number, Download> = new Map()
const listeners = new Set<() => void>()
function set(d: Download | null, id = d!.id) {
  const next = new Map(state)
  if (d) next.set(id, d); else next.delete(id)
  state = next
  listeners.forEach((f) => f())
}
const change = (id: number, more: Partial<Download>) => {
  const d = state.get(id)
  if (!d) return
  const next = { ...d, ...more }
  set(next)
  return next
}
/** Reads the list once. Downloads that were running when Auri closed are marked, unless another tab is still on them. */
let ready: Promise<void> | null = null
const load = () => (ready ??= (async () => {
  const all = await run<Download[]>('films', 'readonly', (s) => s.getAll())
  state = new Map(all.map((d) => [d.id, d]))
  listeners.forEach((f) => f())
  const cut = all.filter((d) => d.status === 'saving' || d.status === 'waiting')
  if (!cut.length) return
  const mark = async () => { for (const d of cut) { const next = change(d.id, { status: 'failed', problem: 'closed', got: 0 }); await dropPieces(d.id); if (next) await keep(next) } }
  if (!navigator.locks) return mark()
  await navigator.locks.request(LOCK, { ifAvailable: true }, async (free) => { if (free) await mark() })
})().catch(() => { ready = null }))
export function useDownloads() {
  const map = useSyncExternalStore((f) => { listeners.add(f); void load(); return () => { listeners.delete(f) } }, () => state)
  return map
}

/* ---------- saving ---------- */
/** The copies of a film that can be saved: the best one, and a smaller one if the Archive has it. */
export async function downloadChoices(m: Movie): Promise<{ source: ArchiveSource; files: FileChoice[] } | null> {
  const { sources } = await checkArchive(m)
  for (const source of sources) {
    if (source.kind !== 'archive') continue
    const files = fileChoices(source.itemId, await getItem(source.itemId), { title: m.title, originalTitle: m.originalTitle, year: m.year, runtime: m.runtime })
    if (files.length) return { source, files }
  }
  return null
}

const stops = new Map<number, AbortController>()
let line: Promise<unknown> = Promise.resolve() // one film at a time
const warn = (e: BeforeUnloadEvent) => e.preventDefault()

export async function startDownload(m: Title, source: ArchiveSource, file: FileChoice) {
  await load()
  const now = state.get(m.id)
  if (now && now.status !== 'failed') return
  const movie: Title = { id: m.id, type: 'movie', title: m.title, overview: m.overview.slice(0, 280), year: m.year, runtime: m.runtime, genres: m.genres, rating: m.rating, poster: m.poster, backdrop: m.backdrop, accent: m.accent, badges: [] }
  const d: Download = { id: m.id, movie, source: { ...source, url: file.url }, size: file.size, got: 0, status: 'waiting', added: Date.now() }
  set(d)
  try { await keep(d) } catch { change(d.id, { status: 'failed', problem: 'storage' }); return }
  // Asks the browser not to clear films away when the phone runs low on space.
  void navigator.storage?.persist?.().catch(() => false)
  const stop = new AbortController()
  stops.set(d.id, stop)
  const work = () => (stop.signal.aborted ? undefined : save(d, stop))
  line = line.then(() => (navigator.locks ? navigator.locks.request(LOCK, work) : work())).catch(() => {}).finally(() => { if (stops.get(d.id) === stop) stops.delete(d.id) })
}
export const retryDownload = (d: Download) => startDownload(d.movie, d.source, { url: d.source.url, size: d.size, small: false })

class Trouble extends Error { problem: Problem; constructor(p: Problem) { super(p); this.problem = p } }

async function save(d: Download, stop: AbortController) {
  /** False once it was cancelled, even if the same film was asked for again. */
  const current = () => state.get(d.id)?.added === d.added
  addEventListener('beforeunload', warn)
  const awake = await navigator.wakeLock?.request('screen').catch(() => null) // a sleeping phone cuts the download off
  let silent = 0
  const heard = () => { clearTimeout(silent); silent = window.setTimeout(() => stop.abort(new Trouble('network')), SILENCE) }
  try {
    change(d.id, { status: 'saving' })
    const room = await navigator.storage?.estimate?.().catch(() => null)
    if (room?.quota && room.quota - (room.usage ?? 0) < d.size * 1.02) throw new Trouble('space')
    await dropPieces(d.id)
    const [subtitles, poster, backdrop] = await Promise.all([
      d.source.subtitles ? loadSubtitles(d.source.subtitles.url).catch(() => undefined) : undefined,
      picture(IMG(d.movie.poster, 'w342')), picture(IMG(d.movie.backdrop, 'w780')),
    ])
    heard()
    const res = await fetch(d.source.url.replace('/download/', '/cors/'), { signal: stop.signal }).catch(() => { throw new Trouble('network') })
    if (!res.ok || !res.body) throw new Trouble('network')
    const reader = res.body.getReader()
    let got = 0
    let n = 0
    let parts: Uint8Array<ArrayBuffer>[] = []
    let held = 0
    let told = 0
    const put = async () => {
      if (!held) return
      const piece = new Blob(parts)
      parts = []
      held = 0
      await run('pieces', 'readwrite', (s) => s.put(piece, [d.id, n++])).catch((e: unknown) => { throw new Trouble((e as DOMException)?.name === 'QuotaExceededError' ? 'space' : 'storage') })
    }
    for (;;) {
      const { done, value } = await reader.read().catch(() => { throw new Trouble('network') })
      if (done) break
      heard()
      parts.push(value)
      held += value.length
      got += value.length
      if (held >= PIECE) await put()
      if (Date.now() - told > 400) { told = Date.now(); if (current()) change(d.id, { got }) }
    }
    await put()
    if (!got || (d.size && got !== d.size)) throw new Trouble('network') // cut short
    if (!current()) return
    const movie = { ...d.movie, poster: poster ?? d.movie.poster, backdrop: backdrop ?? d.movie.backdrop }
    const saved: Download = { ...d, movie, subtitles, size: got, got, status: 'saved', problem: undefined }
    await keep(saved)
    set(saved)
  } catch (e) {
    stop.abort()
    await dropPieces(d.id).catch(() => {})
    if (!current()) return // cancelled
    const failed = change(d.id, { status: 'failed', got: 0, problem: e instanceof Trouble ? e.problem : 'storage' })
    if (failed) await keep(failed).catch(() => {})
  } finally {
    clearTimeout(silent)
    removeEventListener('beforeunload', warn)
    void awake?.release().catch(() => {})
  }
}

/** A picture as text, so it shows offline too. */
async function picture(url: string | null) {
  if (!url?.startsWith('https:')) return null
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000) })
    if (!res.ok) return null
    const blob = await res.blob()
    return await new Promise<string | null>((ok) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => ok(null); r.readAsDataURL(blob) })
  } catch { return null }
}

/** Cancels a running download, or deletes a saved film. */
export async function removeDownload(id: number) {
  set(null, id)
  stops.get(id)?.abort()
  stops.delete(id)
  await run('films', 'readwrite', (s) => s.delete(id)).catch(() => {})
  await dropPieces(id).catch(() => {})
}

/* ---------- playing ---------- */
/** The saved film, ready for Auri's own player. Call `free` when it's no longer on screen. */
export async function savedFilm(id: number): Promise<{ source: ArchiveSource; free: () => void } | null> {
  await load()
  const d = state.get(id)
  if (d?.status !== 'saved') return null
  try {
    const pieces = await run<Blob[]>('pieces', 'readonly', (s) => s.getAll(piecesOf(id)))
    const film = new Blob(pieces, { type: 'video/mp4' })
    if (film.size !== d.size) throw new Error('incomplete')
    const file = URL.createObjectURL(film)
    return { source: { ...d.source, local: { file, subtitles: d.subtitles } }, free: () => URL.revokeObjectURL(file) }
  } catch { // the browser cleared part of it
    const failed = change(id, { status: 'failed', problem: 'storage', got: 0 })
    if (failed) void keep(failed).catch(() => {})
    return null
  }
}

export const inMB = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`)
export const PROBLEMS: Record<Problem, string> = {
  space: 'Not enough free space on this device.',
  network: 'The connection dropped. The Internet Archive can’t resume, so it starts again.',
  closed: 'Auri was closed before it finished. It has to start again.',
  storage: 'This browser didn’t let Auri save the movie. Private windows often don’t.',
}
