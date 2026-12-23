import { ArrowRight, CloudOff, Film, History, Loader2, Search, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLibrary } from '../../lib/library'
import { useMovieStore } from '../../lib/movies/store'
import { classicTitle, loadClassics, loadRow, MOVIE_GENRES, ROWS, searchMovies, YEARS, type MovieFilter } from '../../lib/movies/tmdbService'
import type { Title } from '../../lib/types'
import { Chip } from '../drama/DramaHome'
import { DramaRow as Row } from '../drama/DramaRow'
import { CardSkeletons, GRID, MovieCard, WatchedCard } from './MovieCard'
import { MovieHero } from './MovieHero'

interface Props { active: boolean; onOpen: (m: Title) => void; onPlay: (m: Title) => void; onPage: (page: 'classics' | 'history') => void; onFocus: (m: Title) => void }

const NO_FILTER: MovieFilter = { text: '', genre: null, years: null }
type Rows = Record<string, { items: Title[]; live: boolean }>
type Results = { items: Title[]; page: number; more: boolean; offline: boolean }

export function MoviesHome({ active, onOpen, onPlay, onPage, onFocus }: Props) {
  const { watchlist, online } = useLibrary()
  const { watching, history } = useMovieStore()
  const [rows, setRows] = useState<Rows>({})
  const [classics, setClassics] = useState<Title[]>([])

  const load = useCallback(() => {
    let alive = true
    for (const r of ROWS) void loadRow(r).then((x) => { if (alive) setRows((s) => ({ ...s, [r.key]: x })) })
    void loadClassics().then((c) => { if (alive) setClassics(c.slice(0, 24).map(classicTitle)) })
    return () => { alive = false }
  }, [])
  useEffect(load, [load, online]) // back online: swap the built-in titles for live ones

  /* ---------- search and filters ---------- */
  const [filter, setFilter] = useState(NO_FILTER)
  const [results, setResults] = useState<Results | null>(null)
  const [adding, setAdding] = useState(false)
  const filtering = !!filter.text.trim() || !!filter.genre || !!filter.years
  const asked = useRef(0)
  useEffect(() => {
    const mine = ++asked.current
    if (!filtering) return
    const id = setTimeout(async () => {
      const r = await searchMovies(filter, 1)
      if (asked.current === mine) { setAdding(false); setResults({ ...r, page: 1 }) }
    }, filter.text ? 300 : 0)
    return () => clearTimeout(id)
  }, [filter, filtering])
  const change = (f: MovieFilter) => { setResults(null); setFilter(f) }
  const more = async () => {
    if (!results) return
    const mine = asked.current
    setAdding(true)
    const r = await searchMovies(filter, results.page + 1)
    if (asked.current !== mine) return
    setAdding(false)
    setResults({ page: results.page + 1, more: r.more, offline: r.offline, items: [...results.items, ...r.items.filter((t) => !results.items.some((x) => x.id === t.id))] })
  }

  const hero = useMemo(() => (rows.trending?.items ?? []).filter((t) => t.backdrop && t.overview).slice(0, 6), [rows.trending])
  const saved = watchlist.filter((w) => w.title.type === 'movie').map((w) => w.title)
  const builtIn = !!rows.trending && !rows.trending.live
  const card = (m: Title) => <MovieCard key={m.id} movie={m} onOpen={onOpen} onFocus={onFocus} />

  return (
    <div>
      <MovieHero items={hero} active={active} onOpen={onOpen} onPlay={onPlay} onFocus={onFocus} />

      <div className="relative z-10 space-y-3 px-5 sm:px-10 lg:px-14">
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="glass flex min-w-0 flex-1 basis-72 items-center gap-3 rounded-full px-5 py-3 sm:max-w-xl">
            <Search className="h-5 w-5 shrink-0 text-white/60" />
            <input value={filter.text} onChange={(e) => change({ ...filter, text: e.target.value })} placeholder="Search movies" aria-label="Search movies" enterKeyHint="search" className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-white/40" />
            {filter.text && <button type="button" onClick={() => change({ ...filter, text: '' })} aria-label="Clear search"><X className="h-4 w-4 text-white/60" /></button>}
          </label>
          <button type="button" onClick={() => onPage('classics')} className="glass flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold"><Film className="h-4 w-4 text-gold" /> Free Classics</button>
          <button type="button" onClick={() => onPage('history')} className="glass flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold"><History className="h-4 w-4" /> History</button>
        </div>
        <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 py-1 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Filter by genre">
          <Chip on={!filter.genre && !filter.years} onClick={() => change({ ...NO_FILTER, text: filter.text })}>All</Chip>
          {MOVIE_GENRES.map((g) => <Chip key={g} on={filter.genre === g} onClick={() => change({ ...filter, genre: filter.genre === g ? null : g })}>{g}</Chip>)}
        </div>
        <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 py-1 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Filter by year">
          {YEARS.map((y) => <Chip key={y.label} on={filter.years?.label === y.label} onClick={() => change({ ...filter, years: filter.years?.label === y.label ? null : y })}>{y.label}</Chip>)}
        </div>
        {(!online || builtIn) && <p className="flex items-center gap-2 text-sm text-white/60" role="status"><CloudOff className="h-4 w-4 shrink-0" /> {online ? 'The live movie list isn’t answering, so these are Auri’s built-in titles.' : 'You’re offline. Titles seen before are shown; movies need a connection to play.'}</p>}
      </div>

      {filtering ? (
        <section aria-label="Results" className="min-h-[50svh] px-5 pt-6 sm:px-10 lg:px-14">
          {!results ? <div className={GRID} role="status" aria-label="Searching"><CardSkeletons count={12} /></div> : results.items.length ? (
            <>
              <div className={GRID}>{results.items.map(card)}</div>
              {results.more && <div className="mt-8 flex justify-center"><button type="button" disabled={adding} onClick={() => void more()} className="glass flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold disabled:opacity-60">{adding && <Loader2 className="h-4 w-4 animate-spin" />} Show more</button></div>}
            </>
          ) : (
            <div className="glass mx-auto flex max-w-md flex-col items-center rounded-[28px] px-6 py-10 text-center">
              <p className="text-sm text-white/70">No movies match{filter.text.trim() ? ` “${filter.text.trim()}”` : ' those filters'}{results.offline ? ' in the built-in titles' : ''}.</p>
              {results.more ? <button type="button" onClick={() => void more()} className="mt-4 rounded-full bg-white px-5 py-2 text-sm font-semibold text-black">Look further</button>
                : <button type="button" onClick={() => change(NO_FILTER)} className="mt-4 rounded-full bg-white px-5 py-2 text-sm font-semibold text-black">Show all movies</button>}
            </div>
          )}
        </section>
      ) : (
        <div className="space-y-3 pt-6 sm:space-y-5">
          <Row title="Continue Watching" count={watching.length}>{watching.map((w) => <WatchedCard key={w.movieId} item={w} onPlay={onPlay} onFocus={onFocus} />)}</Row>
          <Row title="My List" count={saved.length}>{saved.map(card)}</Row>
          {ROWS.slice(0, 3).map((r) => <MovieRow key={r.key} title={r.title} items={rows[r.key]?.items} card={card} />)}
          <div>
            <Row title="Classics / Public Domain" count={classics.length}>
              {classics.map(card)}
              <button type="button" onClick={() => onPage('classics')} className="glass grid aspect-[2/3] w-[9.25rem] shrink-0 snap-start place-items-center self-start rounded-[18px] text-sm font-semibold sm:w-[11.5rem]"><span className="flex flex-col items-center gap-2"><ArrowRight className="h-6 w-6" /> All Free Classics</span></button>
            </Row>
          </div>
          {ROWS.slice(3).map((r) => <MovieRow key={r.key} title={r.title} items={rows[r.key]?.items} card={card} />)}
          {history.length > 0 && <div className="flex justify-center pt-2"><button type="button" onClick={() => onPage('history')} className="glass flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold"><History className="h-4 w-4" /> Watch history</button></div>}
        </div>
      )}
    </div>
  )
}

function MovieRow({ title, items, card }: { title: string; items?: Title[]; card: (m: Title) => React.ReactNode }) {
  if (items) return <Row title={title} count={items.length}>{items.map(card)}</Row>
  return (
    <div role="status" aria-label={`Loading ${title}`} className="px-5 pb-6 sm:px-10 lg:px-14">
      <h2 className="mb-6 text-lg font-semibold tracking-tight text-white/50 sm:text-xl">{title}</h2>
      <div className="flex gap-3 overflow-hidden sm:gap-4"><CardSkeletons /></div>
    </div>
  )
}
