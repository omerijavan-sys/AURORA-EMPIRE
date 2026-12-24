import { ArrowRight, Clapperboard, CloudOff, Download, Film, History, Loader2, Search, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLibrary } from '../../lib/library'
import { useMovieStore } from '../../lib/movies/store'
import { filterFull, FULL_ROWS, LANGUAGES, loadFull, loadListed, MOVIE_GENRES, searchMovies, YEARS, type FullMovie, type MovieFilter } from '../../lib/movies/tmdbService'
import { useKept } from '../../lib/refresh'
import type { Title } from '../../lib/types'
import { Chip } from '../drama/DramaHome'
import { DramaRow as Row } from '../drama/DramaRow'
import { CardSkeletons, GRID, MovieCard, WatchedCard } from './MovieCard'
import { MovieHero } from './MovieHero'
import { MovieRow } from './MovieRow'

interface Props { active: boolean; onOpen: (m: Title) => void; onPlay: (m: Title) => void; onPage: (page: 'classics' | 'downloads' | 'history' | 'trailers') => void; onFocus: (m: Title) => void }

const NO_FILTER: MovieFilter = { text: '', genre: null, years: null, language: null }
/** Films that match a search but can't be watched free, from TMDB. */
type Others = { items: Title[]; page: number; more: boolean; offline: boolean }

export function MoviesHome({ active, onOpen, onPlay, onPage, onFocus }: Props) {
  const { watchlist, online } = useLibrary()
  const { watching, history } = useMovieStore()
  const [all, setAll] = useState<FullMovie[] | null>(null)
  const [complete, setComplete] = useState(false)
  useEffect(() => {
    let alive = true
    void loadListed().then((m) => { if (alive) setAll((now) => now ?? m) })
    void loadFull().then((m) => { if (alive) { setAll(m); setComplete(true) } })
    return () => { alive = false }
  }, [online])

  /* ---------- search and filters ---------- */
  const [filter, setFilter] = useKept('movies', NO_FILTER)
  const [others, setOthers] = useState<Others | null>(null)
  const [adding, setAdding] = useState(false)
  const filtering = !!filter.text.trim() || !!filter.genre || !!filter.years || !!filter.language
  const named = !!filter.text.trim()
  const found = useMemo(() => (all && filtering ? filterFull(all, filter) : []), [all, filter, filtering])
  const [shown, setShown] = useState(60)
  const asked = useRef(0)
  useEffect(() => {
    const mine = ++asked.current
    if (!named) return
    const id = setTimeout(async () => {
      const r = await searchMovies(filter, 1)
      if (asked.current === mine) { setAdding(false); setOthers({ ...r, page: 1 }) }
    }, 300)
    return () => clearTimeout(id)
  }, [filter, named])
  const change = (f: MovieFilter) => { setOthers(null); setShown(60); setFilter(f) }
  const more = async () => {
    if (!others) return
    const mine = asked.current
    setAdding(true)
    const r = await searchMovies(filter, others.page + 1)
    if (asked.current !== mine) return
    setAdding(false)
    setOthers({ page: others.page + 1, more: r.more, offline: r.offline, items: [...others.items, ...r.items.filter((t) => !others.items.some((x) => x.id === t.id))] })
  }

  const hero = useMemo(() => {
    const good = (all ?? []).filter((t) => t.language && t.backdrop && (t.year ?? 0) >= 1995 && (t.rating >= 6 || t.language === 'nollywood'))
    const [english, naija, indian] = [good.filter((t) => t.language === 'en'), good.filter((t) => t.language === 'nollywood'), good.filter((t) => t.language !== 'en' && t.language !== 'nollywood')]
    return [0, 1].flatMap((i) => [indian[i], naija[i], english[i]]).filter(Boolean)
  }, [all])
  const rows = useMemo(() => FULL_ROWS.map((r) => ({ title: r.title, items: r.live && !complete ? undefined : all?.filter(r.pick).sort((a, b) => (r.newest ? b.date!.localeCompare(a.date!) : 0)).slice(0, 30) })), [all, complete])
  const classics = useMemo(() => (all ?? []).filter((m) => !m.language).slice(0, 24), [all])
  const trailers = named ? (others?.items ?? []).filter((t) => !all?.some((m) => m.id === t.id)) : []
  const saved = watchlist.filter((w) => w.title.type === 'movie').map((w) => w.title)
  const card = (m: Title) => <MovieCard key={m.id} movie={m} onOpen={onOpen} onFocus={onFocus} />

  return (
    <div>
      <MovieHero items={hero} active={active} onOpen={onOpen} onPlay={onPlay} onFocus={onFocus} />

      <div className="relative z-10 space-y-3 px-5 sm:px-10 lg:px-14">
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="glass flex min-w-0 flex-1 basis-72 items-center gap-3 rounded-full px-5 py-3 sm:max-w-xl">
            <Search className="h-5 w-5 shrink-0 text-white/60" />
            <input value={filter.text} onChange={(e) => change({ ...filter, text: e.target.value })} placeholder={all ? `Search ${all.length} full movies` : 'Search movies'} aria-label="Search movies" enterKeyHint="search" className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-white/40" />
            {filter.text && <button type="button" onClick={() => change({ ...filter, text: '' })} aria-label="Clear search"><X className="h-4 w-4 text-white/60" /></button>}
          </label>
          <button type="button" onClick={() => onPage('classics')} className="glass flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold"><Film className="h-4 w-4 text-gold" /> Free Classics</button>
          <button type="button" onClick={() => onPage('trailers')} className="glass flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold"><Clapperboard className="h-4 w-4" /> New Trailers</button>
          <button type="button" onClick={() => onPage('downloads')} className="glass flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold"><Download className="h-4 w-4" /> Downloads & my videos</button>
          <button type="button" onClick={() => onPage('history')} className="glass flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold"><History className="h-4 w-4" /> History</button>
        </div>
        <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 py-1 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Filter by language and genre">
          <Chip on={!filter.genre && !filter.years && !filter.language} onClick={() => change({ ...NO_FILTER, text: filter.text })}>All</Chip>
          {LANGUAGES.map((l) => <Chip key={l} on={filter.language === l} onClick={() => change({ ...filter, language: filter.language === l ? null : l })}>{l}</Chip>)}
          {MOVIE_GENRES.map((g) => <Chip key={g} on={filter.genre === g} onClick={() => change({ ...filter, genre: filter.genre === g ? null : g })}>{g}</Chip>)}
        </div>
        <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 py-1 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Filter by year">
          {YEARS.map((y) => <Chip key={y.label} on={filter.years?.label === y.label} onClick={() => change({ ...filter, years: filter.years?.label === y.label ? null : y })}>{y.label}</Chip>)}
        </div>
        {!online && <p className="flex items-center gap-2 text-sm text-white/60" role="status"><CloudOff className="h-4 w-4 shrink-0" /> <span>You’re offline. Only <button type="button" onClick={() => onPage('downloads')} className="font-semibold text-white underline underline-offset-4">your downloads</button> play without a connection.</span></p>}
      </div>

      {filtering ? (
        <div className="min-h-[50svh] space-y-10 px-5 pt-6 sm:px-10 lg:px-14">
          <section aria-label="Full movies">
            <h2 className="mb-4 text-lg font-semibold tracking-tight sm:text-xl" aria-live="polite">{!all ? 'Searching…' : found.length ? `${found.length} full ${found.length === 1 ? 'movie' : 'movies'}` : `No full movie matches${named ? ` “${filter.text.trim()}”` : ' those filters'}`}</h2>
            <div className={GRID}>{all ? found.slice(0, shown).map(card) : <CardSkeletons count={12} />}</div>
            {found.length > shown && <div className="mt-8 flex justify-center"><button type="button" onClick={() => setShown(shown + 60)} className="glass rounded-full px-6 py-3 text-sm font-semibold">Show more</button></div>}
            {all && !found.length && <button type="button" onClick={() => change(NO_FILTER)} className="rounded-full bg-white px-5 py-2 text-sm font-semibold text-black">Show all full movies</button>}
          </section>
          {trailers.length > 0 && (
            <section aria-label="Trailers only">
              <h2 className="text-lg font-semibold tracking-tight sm:text-xl">Trailers only</h2>
              <p className="mb-4 mt-1 text-sm text-white/60">Not on Auri’s full list. Press Watch and Auri still looks for a free, legal copy.</p>
              <div className={GRID}>{trailers.map(card)}</div>
              {others?.more && <div className="mt-8 flex justify-center"><button type="button" disabled={adding} onClick={() => void more()} className="glass flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold disabled:opacity-60">{adding && <Loader2 className="h-4 w-4 animate-spin" />} Show more</button></div>}
            </section>
          )}
        </div>
      ) : (
        <div className="space-y-3 pt-6 sm:space-y-5">
          <Row title="Continue Watching" count={watching.length}>{watching.map((w) => <WatchedCard key={w.movieId} item={w} onPlay={onPlay} onFocus={onFocus} />)}</Row>
          <Row title="My List" count={saved.length}>{saved.map(card)}</Row>
          {rows.slice(0, 4).map((r) => <MovieRow key={r.title} title={r.title} items={r.items} card={card} />)}
          <div>
            <Row title="Classics / Public Domain" count={classics.length}>
              {classics.map(card)}
              <button type="button" onClick={() => onPage('classics')} className="glass grid aspect-[2/3] w-[9.25rem] shrink-0 snap-start place-items-center self-start rounded-[18px] text-sm font-semibold sm:w-[11.5rem]"><span className="flex flex-col items-center gap-2"><ArrowRight className="h-6 w-6" /> All Free Classics</span></button>
            </Row>
          </div>
          {rows.slice(4).map((r) => <MovieRow key={r.title} title={r.title} items={r.items} card={card} />)}
          {history.length > 0 && <div className="flex justify-center pt-2"><button type="button" onClick={() => onPage('history')} className="glass flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold"><History className="h-4 w-4" /> Watch history</button></div>}
        </div>
      )}
    </div>
  )
}
