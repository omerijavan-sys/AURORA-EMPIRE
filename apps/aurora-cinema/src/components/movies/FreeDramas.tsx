import { ArrowLeft, Download, Loader2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { freeDramas, moreClassics } from '../../lib/movies/tmdbService'
import type { Title } from '../../lib/types'
import { Chip } from '../drama/DramaHome'
import { CardSkeletons, GRID, MovieCard } from './MovieCard'

const PILL = 'glass flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold'
const ALL = 'All'
const MODERN = 'Modern'
const KINDS: { name: string; genres: string[] }[] = [
  { name: 'Romance', genres: ['Romance'] },
  { name: 'Crime & Thriller', genres: ['Crime', 'Thriller', 'Mystery'] },
  { name: 'Adventure', genres: ['Adventure', 'Action', 'Western'] },
  { name: 'History & War', genres: ['History', 'War'] },
  { name: 'Comedy', genres: ['Comedy'] },
]

/** Dramas that can be saved to watch offline: the checked lists first, then more from archive.org's search. */
export function FreeDramas({ onBack, onOpen, onDownloads, onFocus }: { onBack: () => void; onOpen: (m: Title) => void; onDownloads: () => void; onFocus: (m: Title) => void }) {
  const [kind, setKind] = useState(ALL)
  const [listed, setListed] = useState<Awaited<ReturnType<typeof freeDramas>> | null>(null)
  const [extra, setExtra] = useState<{ items: Title[]; page: number; more: boolean }>({ items: [], page: 0, more: true })
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle')
  useEffect(() => { let alive = true; void freeDramas().then((d) => { if (alive) setListed(d) }); return () => { alive = false } }, [])

  const all = useMemo(() => (listed ? [...listed.modern, ...listed.classic] : []), [listed])
  const genres = KINDS.find((k) => k.name === kind)?.genres
  const items = kind === MODERN ? listed?.modern ?? [] : [...all, ...extra.items].filter((t) => !genres || t.genres.some((g) => genres.includes(g)))

  const more = async () => {
    setState('loading')
    let next = extra
    try {
      // Keep going until something new turns up, for up to three pages.
      for (let i = 0; i < 3 && next.more; i++) {
        const r = await moreClassics('Drama', next.page + 1)
        const fresh = r.items.filter((t) => ![...all, ...next.items].some((o) => o.id === t.id))
        next = { items: [...next.items, ...fresh], page: next.page + 1, more: r.more }
        if (fresh.length) break
      }
      setExtra(next)
      setState('idle')
    } catch { setExtra(next); setState('failed') }
  }

  return (
    <div className="min-h-[80svh] px-5 pb-10 pt-28 sm:px-10 sm:pt-32 lg:px-14">
      <div className="flex flex-wrap gap-2.5">
        <button type="button" onClick={onBack} className={PILL}><ArrowLeft className="h-4 w-4" /> Drama</button>
        <button type="button" onClick={onDownloads} className={PILL}><Download className="h-4 w-4 text-gold" /> My downloads</button>
      </div>
      <h1 className="mt-5 text-4xl font-bold tracking-tight sm:text-5xl">Free Dramas</h1>
      <p className="mt-2 max-w-2xl text-sm text-white/60">Open one and press Download to watch it offline. These are drama films in the public domain in the United States, and modern films their makers let everyone share, from the Internet Archive. Copyright rules differ in some other countries.</p>
      <div className="no-scrollbar -mx-5 mt-5 flex gap-2 overflow-x-auto px-5 py-1 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Filter free dramas">
        {[ALL, MODERN, ...KINDS.map((k) => k.name)].map((k) => <Chip key={k} on={kind === k} onClick={() => setKind(k)}>{k}</Chip>)}
      </div>
      <div className={`${GRID} mt-6`}>{!listed ? <CardSkeletons count={12} /> : items.map((m) => <MovieCard key={m.id} movie={m} onOpen={onOpen} onFocus={onFocus} />)}</div>
      {listed && !items.length && <p className="text-sm text-white/60">{all.length ? 'None of this kind yet.' : 'The list couldn’t be loaded. Check your connection and open this page again.'}</p>}
      {kind === ALL && all.length > 0 && (
        <div className="mt-8 flex flex-col items-center gap-3 text-sm text-white/60" aria-live="polite">
          {state === 'failed' && <p>The Internet Archive didn’t answer. Try again in a moment.</p>}
          {extra.more
            ? <button type="button" disabled={state === 'loading'} onClick={() => void more()} className="glass flex items-center gap-2 rounded-full px-6 py-3 font-semibold text-white disabled:opacity-60">{state === 'loading' && <Loader2 className="h-4 w-4 animate-spin" />} {state === 'loading' ? 'Searching the Archive…' : 'Find more on the Internet Archive'}</button>
            : <p>That’s everything found for now.</p>}
        </div>
      )}
    </div>
  )
}
