import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { PUBLIC_URL, supabase } from './supabase'
import type { MediaType, Title } from './types'

export const keyOf = (t: { type: MediaType; id: number }) => `${t.type}:${t.id}`

interface WatchEntry { title: Title; addedAt: number }
interface ProgressEntry { title: Title; position: number; duration: number; updatedAt: number; label?: string }
interface Collection { id: string; name: string; items: Title[]; updatedAt: number }
type Op =
  | { kind: 'watch.add'; e: WatchEntry }
  | { kind: 'watch.remove'; type: MediaType; id: number }
  | { kind: 'progress'; e: ProgressEntry }
  | { kind: 'progress.remove'; type: MediaType; id: number }
  | { kind: 'collection.upsert'; c: Collection }
  | { kind: 'collection.remove'; id: string }

interface State {
  watchlist: Record<string, WatchEntry>
  progress: Record<string, ProgressEntry>
  collections: Collection[]
  queue: Op[]
}

const LS = 'ac:library:v1'
const empty: State = { watchlist: {}, progress: {}, collections: [], queue: [] }
const load = (): State => {
  try {
    const raw = localStorage.getItem(LS)
    return raw ? { ...empty, ...JSON.parse(raw) } : empty
  } catch {
    return empty
  }
}

/** Keep the stored snapshot small: only what cards need to render offline. */
const slim = (t: Title): Title => ({
  id: t.id, type: t.type, title: t.title, overview: t.overview.slice(0, 280), year: t.year, runtime: t.runtime, seasonsCount: t.seasonsCount,
  genres: t.genres, rating: t.rating, poster: t.poster, backdrop: t.backdrop, trailer: t.trailer ?? null, accent: t.accent, badges: t.badges, tags: t.tags,
})

interface LibraryApi {
  session: Session | null
  syncing: boolean
  online: boolean
  watchlist: WatchEntry[]
  continueWatching: ProgressEntry[]
  collections: Collection[]
  inWatchlist: (t: Title) => boolean
  toggleWatchlist: (t: Title) => void
  saveProgress: (t: Title, position: number, duration: number, label?: string) => void
  clearProgress: (t: Title) => void
  progressOf: (t: Title) => ProgressEntry | undefined
  createCollection: (name: string, first?: Title) => void
  toggleInCollection: (collectionId: string, t: Title) => void
  deleteCollection: (id: string) => void
  signIn: (email: string) => Promise<void>
  signInGoogle: () => Promise<void>
  signInPassword: (email: string, password: string, create: boolean) => Promise<'in' | 'confirm'>
  signOut: () => Promise<void>
}

const Ctx = createContext<LibraryApi | null>(null)

async function applyRemote(op: Op, userId: string) {
  if (!supabase) return
  const sb = supabase
  const must = async (p: PromiseLike<{ error: unknown }>) => { const { error } = await p; if (error) throw error }
  switch (op.kind) {
    case 'watch.add':
      return must(sb.from('watchlist').upsert({ user_id: userId, media_type: op.e.title.type, tmdb_id: op.e.title.id, snapshot: op.e.title, added_at: new Date(op.e.addedAt).toISOString() }))
    case 'watch.remove':
      return must(sb.from('watchlist').delete().match({ user_id: userId, media_type: op.type, tmdb_id: op.id }))
    case 'progress':
      return must(sb.from('watch_progress').upsert({ user_id: userId, media_type: op.e.title.type, tmdb_id: op.e.title.id, snapshot: op.e.title, position_seconds: Math.round(op.e.position), duration_seconds: Math.round(op.e.duration), label: op.e.label ?? null, updated_at: new Date(op.e.updatedAt).toISOString() }))
    case 'progress.remove':
      return must(sb.from('watch_progress').delete().match({ user_id: userId, media_type: op.type, tmdb_id: op.id }))
    case 'collection.upsert':
      return must(sb.from('collections').upsert({ id: op.c.id, user_id: userId, name: op.c.name, items: op.c.items, updated_at: new Date(op.c.updatedAt).toISOString() }))
    case 'collection.remove':
      return must(sb.from('collections').delete().match({ id: op.id, user_id: userId }))
  }
}

export function LibraryProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(load)
  const [session, setSession] = useState<Session | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)
  const stateRef = useRef(state)
  stateRef.current = state

  useEffect(() => {
    try { localStorage.setItem(LS, JSON.stringify(state)) } catch { /* quota */ }
  }, [state])

  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    addEventListener('online', on)
    addEventListener('offline', off)
    return () => { removeEventListener('online', on); removeEventListener('offline', off) }
  }, [])

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const flush = useCallback(async () => {
    const uid = session?.user.id
    if (!uid || !navigator.onLine) return
    const ops = [...stateRef.current.queue]
    if (!ops.length) return
    const done: Op[] = []
    for (const op of ops) {
      try { await applyRemote(op, uid); done.push(op) } catch { break }
    }
    if (done.length) setState((s) => ({ ...s, queue: s.queue.filter((o) => !done.includes(o)) }))
  }, [session])

  // Pull + merge when a session appears.
  useEffect(() => {
    const uid = session?.user.id
    if (!supabase || !uid) return
    let cancelled = false
    ;(async () => {
      setSyncing(true)
      try {
        const [w, p, c] = await Promise.all([
          supabase.from('watchlist').select('*'),
          supabase.from('watch_progress').select('*'),
          supabase.from('collections').select('*'),
        ])
        if (cancelled) return
        setState((s) => {
          const watchlist = { ...s.watchlist }
          const queue = [...s.queue]
          const remoteW = new Set<string>()
          for (const r of w.data ?? []) {
            const k = `${r.media_type}:${r.tmdb_id}`
            remoteW.add(k)
            if (!watchlist[k]) watchlist[k] = { title: r.snapshot as Title, addedAt: Date.parse(r.added_at) }
          }
          Object.entries(s.watchlist).forEach(([k, e]) => !remoteW.has(k) && queue.push({ kind: 'watch.add', e }))
          const progress = { ...s.progress }
          for (const r of p.data ?? []) {
            const k = `${r.media_type}:${r.tmdb_id}`
            const at = Date.parse(r.updated_at)
            if (!progress[k] || progress[k].updatedAt < at)
              progress[k] = { title: r.snapshot as Title, position: r.position_seconds, duration: r.duration_seconds, updatedAt: at, label: r.label ?? undefined }
            else if (progress[k].updatedAt > at) queue.push({ kind: 'progress', e: progress[k] })
          }
          Object.entries(s.progress).forEach(([k, e]) => !(p.data ?? []).some((r) => `${r.media_type}:${r.tmdb_id}` === k) && queue.push({ kind: 'progress', e }))
          const collections = [...s.collections]
          for (const r of c.data ?? []) {
            const i = collections.findIndex((x) => x.id === r.id)
            const remote: Collection = { id: r.id, name: r.name, items: r.items as Title[], updatedAt: Date.parse(r.updated_at) }
            if (i < 0) collections.push(remote)
            else if (collections[i].updatedAt < remote.updatedAt) collections[i] = remote
          }
          collections.forEach((col) => !(c.data ?? []).some((r) => r.id === col.id) && queue.push({ kind: 'collection.upsert', c: col }))
          return { watchlist, progress, collections, queue }
        })
      } finally {
        if (!cancelled) setSyncing(false)
      }
    })()
    return () => { cancelled = true }
  }, [session])

  useEffect(() => { if (online && state.queue.length) void flush() }, [online, state.queue.length, flush])

  const commit = useCallback((mut: (s: State) => State, op: Op) => {
    setState((s) => {
      const next = mut(s)
      return supabase && session ? { ...next, queue: [...next.queue, op] } : next
    })
  }, [session])

  const api = useMemo<LibraryApi>(() => ({
    session,
    syncing,
    online,
    watchlist: Object.values(state.watchlist).sort((a, b) => b.addedAt - a.addedAt),
    continueWatching: Object.values(state.progress)
      .filter((p) => p.duration > 0 && p.position / p.duration < 0.95 && p.position > 3)
      .sort((a, b) => b.updatedAt - a.updatedAt),
    collections: state.collections,
    inWatchlist: (t) => !!state.watchlist[keyOf(t)],
    toggleWatchlist: (t) => {
      const k = keyOf(t)
      if (state.watchlist[k]) {
        commit((s) => { const w = { ...s.watchlist }; delete w[k]; return { ...s, watchlist: w } }, { kind: 'watch.remove', type: t.type, id: t.id })
      } else {
        const e = { title: slim(t), addedAt: Date.now() }
        commit((s) => ({ ...s, watchlist: { ...s.watchlist, [k]: e } }), { kind: 'watch.add', e })
      }
    },
    saveProgress: (t, position, duration, label) => {
      const e: ProgressEntry = { title: slim(t), position, duration, updatedAt: Date.now(), label }
      commit((s) => ({ ...s, progress: { ...s.progress, [keyOf(t)]: e } }), { kind: 'progress', e })
    },
    clearProgress: (t) => commit((s) => { const p = { ...s.progress }; delete p[keyOf(t)]; return { ...s, progress: p } }, { kind: 'progress.remove', type: t.type, id: t.id }),
    progressOf: (t) => state.progress[keyOf(t)],
    createCollection: (name, first) => {
      const c: Collection = { id: crypto.randomUUID(), name: name.trim() || 'New Collection', items: first ? [slim(first)] : [], updatedAt: Date.now() }
      commit((s) => ({ ...s, collections: [...s.collections, c] }), { kind: 'collection.upsert', c })
    },
    toggleInCollection: (id, t) => {
      const col = state.collections.find((c) => c.id === id)
      if (!col) return
      const has = col.items.some((x) => keyOf(x) === keyOf(t))
      const c: Collection = { ...col, items: has ? col.items.filter((x) => keyOf(x) !== keyOf(t)) : [...col.items, slim(t)], updatedAt: Date.now() }
      commit((s) => ({ ...s, collections: s.collections.map((x) => (x.id === id ? c : x)) }), { kind: 'collection.upsert', c })
    },
    deleteCollection: (id) => commit((s) => ({ ...s, collections: s.collections.filter((c) => c.id !== id) }), { kind: 'collection.remove', id }),
    signIn: async (email) => {
      if (!supabase) throw new Error('Accounts need Supabase to be connected.')
      const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: PUBLIC_URL } })
      if (error) throw error
    },
    signInGoogle: async () => {
      if (!supabase) throw new Error('Accounts need Supabase to be connected.')
      const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: PUBLIC_URL } })
      if (error) throw error
    },
    signInPassword: async (email, password, create) => {
      if (!supabase) throw new Error('Accounts need Supabase to be connected.')
      if (create) {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: PUBLIC_URL } })
        if (error) throw error
        return data.session ? 'in' : 'confirm'
      }
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) throw error
      return 'in'
    },
    signOut: async () => { await supabase?.auth.signOut() },
  }), [state, session, syncing, online, commit])

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}

export const useLibrary = () => {
  const c = useContext(Ctx)
  if (!c) throw new Error('LibraryProvider missing')
  return c
}
