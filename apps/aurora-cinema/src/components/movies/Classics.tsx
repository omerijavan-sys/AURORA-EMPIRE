import { ArrowLeft, Loader2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { CLASSIC_GENRES, type ClassicGenre } from '../../lib/movies/archiveService'
import { classicTitle, loadClassics, moreClassics } from '../../lib/movies/tmdbService'
import type { Classic } from '../../lib/movies/types'
import type { Title } from '../../lib/types'
import { Chip } from '../drama/DramaHome'
import { CardSkeletons, GRID, MovieCard } from './MovieCard'

const LABELS: Record<ClassicGenre, string> = { Horror: 'Horror Classics', Action: 'Action', Comedy: 'Comedy', 'Sci-Fi': 'Sci-Fi', Western: 'Western', Animation: 'Animation', Drama: 'Drama' }

/** Free Classics: the checked list first, then more films straight from archive.org's search. */
export function Classics({ onBack, onOpen, onFocus }: { onBack: () => void; onOpen: (m: Title) => void; onFocus: (m: Title) => void }) {
  const [genre, setGenre] = useState<ClassicGenre | null>(null)
  const [listed, setListed] = useState<Classic[] | null>(null)
  const [extra, setExtra] = useState<{ items: Title[]; page: number; more: boolean }>({ items: [], page: 0, more: true })
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle')
  const job = useRef(0)
  useEffect(() => { let alive = true; void loadClassics().then((c) => { if (alive) setListed(c) }); return () => { alive = false } }, [])

  const own = useMemo(() => (listed ?? []).filter((c) => !genre || c.genres.includes(genre) || (genre === 'Action' && c.genres.includes('Adventure'))).map(classicTitle), [listed, genre])
  const items = useMemo(() => [...own, ...extra.items.filter((t) => !own.some((o) => o.id === t.id))], [own, extra])

  const choose = (g: ClassicGenre | null) => { job.current++; setGenre(g); setExtra({ items: [], page: 0, more: true }); setState('idle') }
  const more = async () => {
    const mine = ++job.current
    setState('loading')
    let next = extra
    try {
      // Keep going until something new turns up, for up to three pages.
      for (let i = 0; i < 3 && next.more; i++) {
        const r = await moreClassics(genre, next.page + 1)
        const fresh = r.items.filter((t) => !own.some((o) => o.id === t.id) && !next.items.some((o) => o.id === t.id))
        next = { items: [...next.items, ...fresh], page: next.page + 1, more: r.more }
        if (fresh.length) break
      }
      if (job.current === mine) { setExtra(next); setState('idle') }
    } catch { if (job.current === mine) { setExtra(next); setState('failed') } }
  }

  return (
    <div className="px-5 pb-10 pt-28 sm:px-10 sm:pt-32 lg:px-14">
      <button type="button" onClick={onBack} className="glass flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold"><ArrowLeft className="h-4 w-4" /> Movies</button>
      <h1 className="mt-5 text-4xl font-bold tracking-tight sm:text-5xl">Free Classics</h1>
      <p className="mt-2 max-w-2xl text-sm text-white/60">Full movies in the public domain in the United States, streamed free from the Internet Archive. Copyright rules differ in some other countries. Open one to download it and watch offline.</p>
      <div className="no-scrollbar -mx-5 mt-5 flex gap-2 overflow-x-auto px-5 py-1 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Filter classics">
        <Chip on={!genre} onClick={() => choose(null)}>All</Chip>
        {CLASSIC_GENRES.map((g) => <Chip key={g} on={genre === g} onClick={() => choose(g)}>{LABELS[g]}</Chip>)}
      </div>
      <div className={`${GRID} mt-6`}>{listed ? items.map((m) => <MovieCard key={m.id} movie={m} onOpen={onOpen} onFocus={onFocus} />) : <CardSkeletons count={12} />}</div>
      <div className="mt-8 flex flex-col items-center gap-3 text-sm text-white/60" aria-live="polite">
        {state === 'failed' && <p>The Internet Archive didn’t answer. Try again in a moment.</p>}
        {extra.more
          ? <button type="button" disabled={state === 'loading'} onClick={() => void more()} className="glass flex items-center gap-2 rounded-full px-6 py-3 font-semibold text-white disabled:opacity-60">{state === 'loading' && <Loader2 className="h-4 w-4 animate-spin" />} {state === 'loading' ? 'Searching the Archive…' : 'Find more on the Internet Archive'}</button>
          : <p>That’s everything found for now.</p>}
      </div>
    </div>
  )
}
