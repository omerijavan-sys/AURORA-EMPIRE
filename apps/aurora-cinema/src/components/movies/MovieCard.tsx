import { motion } from 'framer-motion'
import { Check, Play, Plus, Star, X } from 'lucide-react'
import { useLibrary } from '../../lib/library'
import { useFullMovies } from '../../lib/movies/sourceFinder'
import { voiceOf } from '../../lib/movies/youtubeService'
import { hideMovie, percent, type Watched } from '../../lib/movies/store'
import type { Title } from '../../lib/types'
import { Artwork } from '../Artwork'

const lift = {
  whileHover: { scale: 1.05, y: -6 },
  whileTap: { scale: 0.97 },
  transition: { type: 'spring' as const, stiffness: 320, damping: 22 },
}
const FRAME = 'group relative block overflow-hidden rounded-[18px] bg-[#0d0f15] text-left outline-none ring-1 ring-white/10 shadow-[0_18px_40px_-18px_rgba(0,0,0,0.9)] focus-visible:ring-2 focus-visible:ring-white/80'
const CORNER = 'glass absolute! bg-black/55! right-2 top-2 z-10 grid h-9 w-9 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white'

export function MovieCard({ movie, onOpen, onFocus }: { movie: Title; onOpen: (m: Title) => void; onFocus?: (m: Title) => void }) {
  const { inWatchlist, toggleWatchlist } = useLibrary()
  const full = useFullMovies().has(movie.id)
  const saved = inWatchlist(movie)
  return (
    <div className="relative w-[9.25rem] shrink-0 snap-start sm:w-[11.5rem]">
      <motion.button {...lift} type="button" onClick={() => onOpen(movie)} onMouseEnter={() => onFocus?.(movie)} onFocus={() => onFocus?.(movie)} aria-label={`${movie.title}${movie.year ? `, ${movie.year}` : ''}, ${full ? 'full movie' : 'trailer'}`} className={`${FRAME} aspect-[2/3] w-full`}>
        <Artwork title={movie} kind="poster" className="absolute inset-0 h-full w-full" />
        <div className="sheen pointer-events-none absolute inset-0" />
        <div className="pointer-events-none absolute inset-0 rounded-[18px] ring-1 ring-inset ring-white/15" />
        <span className={`absolute bottom-2 left-2 rounded-md px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${full ? 'bg-emerald-500 text-black' : 'bg-neutral-600/90 text-white'}`}>{full ? 'FULL MOVIE' : 'TRAILER'}</span>
      </motion.button>
      <button type="button" onClick={() => toggleWatchlist(movie)} aria-pressed={saved} aria-label={saved ? `Remove ${movie.title} from My List` : `Add ${movie.title} to My List`} className={CORNER}>
        {saved ? <Check className="h-4 w-4 text-gold" /> : <Plus className="h-4 w-4" />}
      </button>
      <div className="mt-2 px-1">
        <div className="truncate text-sm font-semibold">{movie.title}</div>
        <div className="mt-0.5 flex items-center gap-2 text-xs text-white/60">
          {movie.rating > 0 && <span className="flex items-center gap-1"><Star className="h-3 w-3 fill-gold text-gold" />{movie.rating.toFixed(1)}</span>}
          {movie.year && <span>{movie.year}</span>}
          {full && voiceOf(movie.id) && <span className="truncate">{voiceOf(movie.id)}</span>}
        </div>
      </div>
    </div>
  )
}

/** A film being watched. `onRemove` replaces what the corner button does, for the history page. */
export function WatchedCard({ item, onPlay, onFocus, onRemove, note }: { item: Watched; onPlay: (m: Title) => void; onFocus?: (m: Title) => void; onRemove?: () => void; note?: string }) {
  const { movie } = item
  const left = Math.max(1, Math.round((item.duration - item.timestamp) / 60))
  return (
    <div className="relative w-[17rem] shrink-0 snap-start sm:w-[21rem]">
      <motion.button {...lift} type="button" onClick={() => onPlay(movie)} onMouseEnter={() => onFocus?.(movie)} onFocus={() => onFocus?.(movie)} aria-label={`${item.completed ? 'Watch again' : 'Continue'} ${movie.title}`} className={`${FRAME} aspect-video w-full`}>
        <Artwork title={movie} kind="backdrop" size="w780" className="absolute inset-0 h-full w-full" />
        <span className="glass-thin absolute left-1/2 top-1/2 grid h-12 w-12 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-black/40"><Play className="ml-0.5 h-5 w-5 fill-white" /></span>
        <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-3 pb-4 pt-8 text-sm font-semibold">{movie.title}</span>
        <span className="absolute inset-x-3 bottom-2 h-1 overflow-hidden rounded-full bg-white/20">
          <span className="block h-full rounded-full bg-gradient-to-r from-crimson to-gold" style={{ width: `${percent(item)}%` }} />
        </span>
      </motion.button>
      <button type="button" onClick={onRemove ?? (() => hideMovie(item.movieId))} aria-label={`Remove ${movie.title} from ${onRemove ? 'history' : 'Continue Watching'}`} className={CORNER}><X className="h-4 w-4" /></button>
      <div className="mt-2 truncate px-1 text-xs text-white/60">{note ? `${note} · ` : ''}{item.completed ? 'Finished' : `${left} min left`} · {item.source.kind === 'archive' ? 'Internet Archive' : 'YouTube'}</div>
    </div>
  )
}

export const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(9.25rem,1fr))] justify-items-center gap-x-3 gap-y-6 sm:grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))]'
export function CardSkeletons({ count = 8 }: { count?: number }) {
  return <>{Array.from({ length: count }).map((_, i) => <div key={i} className="aspect-[2/3] w-[9.25rem] shrink-0 animate-pulse rounded-[18px] bg-white/[0.06] sm:w-[11.5rem]" />)}</>
}
