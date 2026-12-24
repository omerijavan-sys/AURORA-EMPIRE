import { ArrowRight, Download, Search, Smartphone, X } from 'lucide-react'
import { useDeferredValue, useEffect, useMemo, useState, Fragment, type ReactNode } from 'react'
import { COUNTRIES, filterDramas, GENRE_FILTERS, trendingDramas, type DramaFilter } from '../../lib/drama/catalog'
import { useDramaStore } from '../../lib/drama/store'
import { useKept } from '../../lib/refresh'
import type { Country, Drama } from '../../lib/drama/types'
import { ContinueCard, DramaCard } from './DramaCard'
import { DramaHero } from './DramaHero'
import { DramaRow } from './DramaRow'
import { MovieCard } from '../movies/MovieCard'
import { freeDramas } from '../../lib/movies/tmdbService'
import type { Title } from '../../lib/types'

interface Props { dramas: Drama[]; active: boolean; onOpen: (d: Drama) => void; onPlay: (d: Drama, episode: number) => void; onFocus: (d: Drama) => void; onMicro: () => void; onMovies: (path: string) => void }

const NO_FILTER: DramaFilter = { text: '', country: null, genre: null, watch: null }

export function DramaHome({ dramas, active, onOpen, onPlay, onFocus, onMicro, onMovies }: Props) {
  const [filter, setFilter] = useKept('dramas', NO_FILTER)
  const { myList, continueWatching } = useDramaStore()
  const applied = useDeferredValue(filter)
  const filtering = !!applied.text.trim() || !!applied.country || !!applied.genre || !!applied.watch
  const results = useMemo(() => filterDramas(dramas, applied), [dramas, applied])
  const rows = useMemo(() => {
    const from = (c: Country) => dramas.filter((d) => d.country === c)
    const about = (g: string) => dramas.filter((d) => d.genres.includes(g)).sort((a, b) => Number(!!b.full) - Number(!!a.full) || b.rating - a.rating)
    return [
      { title: 'Trending Now', items: trendingDramas(dramas) },
      { title: 'English Dubbed', items: dramas.filter((d) => d.dub) },
      { title: 'Full Episodes, English Subtitles', items: dramas.filter((d) => d.full && !d.dub) },
      { title: 'K-Drama', items: from('KR') },
      { title: 'C-Drama', items: from('CN') },
      { title: 'Romance', items: about('Romance') },
      { title: 'Action', items: about('Action') },
      { title: 'Comedy', items: about('Comedy') },
      { title: 'J-Drama', items: from('JP') },
      { title: 'Thai Drama', items: from('TH') },
    ]
  }, [dramas])
  const [free, setFree] = useState<Title[]>([])
  useEffect(() => { let alive = true; void freeDramas().then((f) => { if (alive) setFree([...f.modern, ...f.classic].slice(0, 20)) }); return () => { alive = false } }, [])
  const watching = continueWatching(dramas)
  const saved = myList.map((id) => dramas.find((d) => d.id === id)).filter((d): d is Drama => !!d)
  const card = (d: Drama) => <DramaCard key={d.id} drama={d} onOpen={onOpen} onFocus={onFocus} />

  return (
    <div className="relative">
      <div className="absolute left-5 top-20 z-10 flex gap-2 sm:left-10 sm:top-24 lg:left-14">
        <button type="button" onClick={onMicro} className="glass flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold"><Smartphone className="h-4 w-4 text-gold" /> Micro Drama</button>
        <button type="button" onClick={() => onMovies('dramas')} className="glass flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold"><Download className="h-4 w-4 text-gold" /> Free downloads</button>
      </div>
      <DramaHero items={rows[0].items.slice(0, 6)} active={active} onOpen={onOpen} onPlay={onPlay} onFocus={onFocus} />

      <div className="relative z-10 space-y-3 px-5 sm:px-10 lg:px-14">
        <label className="glass flex max-w-xl items-center gap-3 rounded-full px-5 py-3">
          <Search className="h-5 w-5 shrink-0 text-white/60" />
          <input value={filter.text} onChange={(e) => setFilter({ ...filter, text: e.target.value })} placeholder="Search dramas or actors" aria-label="Search dramas" enterKeyHint="search" className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-white/40" />
          {filter.text && <button type="button" onClick={() => setFilter({ ...filter, text: '' })} aria-label="Clear search"><X className="h-4 w-4 text-white/60" /></button>}
        </label>
        <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 py-1 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Filter dramas">
          <Chip on={!filter.country && !filter.genre && !filter.watch} onClick={() => setFilter({ ...NO_FILTER, text: filter.text })}>All</Chip>
          <Chip on={filter.watch === 'dub'} onClick={() => setFilter({ ...filter, watch: filter.watch === 'dub' ? null : 'dub' })}>English Dubbed</Chip>
          <Chip on={filter.watch === 'full'} onClick={() => setFilter({ ...filter, watch: filter.watch === 'full' ? null : 'full' })}>Full Episodes</Chip>
          {(Object.keys(COUNTRIES) as Country[]).map((c) => (
            <Chip key={c} on={filter.country === c} onClick={() => setFilter({ ...filter, country: filter.country === c ? null : c })}>{COUNTRIES[c].flag} {COUNTRIES[c].label}</Chip>
          ))}
          {GENRE_FILTERS.map((g) => (
            <Chip key={g} on={filter.genre === g} onClick={() => setFilter({ ...filter, genre: filter.genre === g ? null : g })}>{g}</Chip>
          ))}
        </div>
      </div>

      {filtering ? (
        <section aria-label="Results" className="min-h-[50svh] px-5 pt-6 sm:px-10 lg:px-14">
          <p className="mb-4 text-sm text-white/60" aria-live="polite">{results.length} {results.length === 1 ? 'drama' : 'dramas'}</p>
          {results.length ? (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(9.25rem,1fr))] justify-items-center gap-x-3 gap-y-6 sm:grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))]">{results.map(card)}</div>
          ) : (
            <div className="glass mx-auto flex max-w-md flex-col items-center rounded-[28px] px-6 py-10 text-center">
              <p className="text-sm text-white/70">No dramas match{filter.text.trim() ? ` “${filter.text.trim()}”` : ' those filters'}.</p>
              <button type="button" onClick={() => setFilter(NO_FILTER)} className="mt-4 rounded-full bg-white px-5 py-2 text-sm font-semibold text-black">Show all dramas</button>
            </div>
          )}
        </section>
      ) : (
        <div className="space-y-3 pt-6 sm:space-y-5">
          <DramaRow title="Continue Watching" count={watching.length}>{watching.map((w) => <ContinueCard key={w.drama.id} item={w} onPlay={onPlay} onFocus={onFocus} />)}</DramaRow>
          <DramaRow title="My List" count={saved.length}>{saved.map(card)}</DramaRow>
          {rows.map((r, i) => (
            <Fragment key={r.title}>
              <DramaRow title={r.title} count={r.items.length}>{r.items.map(card)}</DramaRow>
              {i === 2 && (
                <DramaRow title="Free Dramas to Download" count={free.length}>
                  {free.map((m) => <MovieCard key={m.id} movie={m} onOpen={() => onMovies(String(m.id))} />)}
                  <button type="button" onClick={() => onMovies('dramas')} className="glass grid aspect-[2/3] w-[9.25rem] shrink-0 snap-start place-items-center self-start rounded-[18px] text-sm font-semibold sm:w-[11.5rem]"><span className="flex flex-col items-center gap-2"><ArrowRight className="h-6 w-6" /> All Free Dramas</span></button>
                </DramaRow>
              )}
            </Fragment>
          ))}
        </div>
      )}
    </div>
  )
}

export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} className={`shrink-0 rounded-full px-4 py-2 text-sm font-medium outline-none transition focus-visible:ring-2 focus-visible:ring-white ${on ? 'bg-white text-black' : 'glass-thin text-white/85 hover:bg-white/15'}`}>{children}</button>
  )
}

export function DramaHomeSkeleton() {
  return (
    <div className="animate-pulse" aria-label="Loading dramas" role="status">
      <div className="h-[80svh] min-h-[540px] bg-gradient-to-b from-white/[0.04] to-transparent" />
      {[0, 1].map((r) => (
        <div key={r} className="mb-8 px-5 sm:px-10 lg:px-14">
          <div className="mb-3 h-5 w-48 rounded-full bg-white/10" />
          <div className="flex gap-4 overflow-hidden">{Array.from({ length: 8 }).map((_, i) => <div key={i} className="aspect-[2/3] w-[9.25rem] shrink-0 rounded-[18px] bg-white/[0.06] sm:w-[11.5rem]" />)}</div>
        </div>
      ))}
    </div>
  )
}
