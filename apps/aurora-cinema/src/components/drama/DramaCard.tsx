import { motion } from 'framer-motion'
import { Check, Play, Plus, Star, X } from 'lucide-react'
import { asTitle, COUNTRIES } from '../../lib/drama/catalog'
import { forgetDrama, percent, toggleMyList, useDramaStore, type UpNext } from '../../lib/drama/store'
import type { Drama } from '../../lib/drama/types'
import { Artwork } from '../Artwork'

const lift = {
  whileHover: { scale: 1.05, y: -6 },
  whileTap: { scale: 0.97 },
  transition: { type: 'spring' as const, stiffness: 320, damping: 22 },
}
const FRAME = 'group relative block overflow-hidden rounded-[18px] bg-[#0d0f15] text-left outline-none ring-1 ring-white/10 shadow-[0_18px_40px_-18px_rgba(0,0,0,0.9)] focus-visible:ring-2 focus-visible:ring-white/80'
const CORNER = 'glass absolute! right-2 top-2 z-10 grid h-9 w-9 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white'

export function DramaCard({ drama, onOpen, onFocus }: { drama: Drama; onOpen: (d: Drama) => void; onFocus?: (d: Drama) => void }) {
  const { inMyList } = useDramaStore()
  const saved = inMyList(drama.id)
  const country = COUNTRIES[drama.country]
  return (
    <div className="relative w-[9.25rem] shrink-0 snap-start sm:w-[11.5rem]">
      <motion.button {...lift} type="button" onClick={() => onOpen(drama)} onMouseEnter={() => onFocus?.(drama)} onFocus={() => onFocus?.(drama)} aria-label={`${drama.title}, ${drama.year}${drama.dub ? ', English dubbed' : drama.full ? ', full episodes' : ''}`} className={`${FRAME} aspect-[2/3] w-full`}>
        <Artwork title={asTitle(drama)} kind="poster" className="absolute inset-0 h-full w-full" />
        <div className="sheen pointer-events-none absolute inset-0" />
        <div className="pointer-events-none absolute inset-0 rounded-[18px] ring-1 ring-inset ring-white/15" />
        <span className="glass-thin absolute left-2 top-3 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-medium">{drama.totalEpisodes} eps</span>
        <span className={`absolute bottom-2 left-2 rounded-md px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${drama.dub ? 'bg-gold text-black' : drama.full ? 'bg-emerald-500 text-black' : 'bg-neutral-600/90 text-white'}`}>{drama.dub ? 'ENG DUB' : drama.full ? 'FULL EPISODES' : 'TRAILER'}</span>
      </motion.button>
      <button type="button" onClick={() => toggleMyList(drama.id)} aria-pressed={saved} aria-label={saved ? `Remove ${drama.title} from My List` : `Add ${drama.title} to My List`} className={CORNER}>
        {saved ? <Check className="h-4 w-4 text-gold" /> : <Plus className="h-4 w-4" />}
      </button>
      <div className="mt-2 px-1">
        <div className="truncate text-sm font-semibold">{drama.title}</div>
        <div className="mt-0.5 flex items-center gap-2 text-xs text-white/60">
          <span className="flex items-center gap-1"><Star className="h-3 w-3 fill-gold text-gold" />{drama.rating.toFixed(1)}</span>
          <span>{drama.year}</span>
          <span role="img" aria-label={country.name} title={country.name}>{country.flag}</span>
        </div>
      </div>
    </div>
  )
}

export function ContinueCard({ item, onPlay, onFocus }: { item: UpNext; onPlay: (d: Drama, episode: number) => void; onFocus?: (d: Drama) => void }) {
  const { drama, episode, progress } = item
  const left = progress ? Math.max(1, Math.round((progress.duration - progress.timestamp) / 60)) : null
  return (
    <div className="relative w-[17rem] shrink-0 snap-start sm:w-[21rem]">
      <motion.button {...lift} type="button" onClick={() => onPlay(drama, episode)} onMouseEnter={() => onFocus?.(drama)} onFocus={() => onFocus?.(drama)} aria-label={`Continue ${drama.title}, episode ${episode}`} className={`${FRAME} aspect-video w-full`}>
        <Artwork title={asTitle(drama)} kind="backdrop" size="w780" className="absolute inset-0 h-full w-full" />
        <span className="glass-thin absolute left-1/2 top-1/2 grid h-12 w-12 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-black/40"><Play className="ml-0.5 h-5 w-5 fill-white" /></span>
        <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-3 pb-4 pt-8 text-sm font-semibold">{drama.title}</span>
        <span className="absolute inset-x-3 bottom-2 h-1 overflow-hidden rounded-full bg-white/20">
          <span className="block h-full rounded-full bg-gradient-to-r from-crimson to-gold" style={{ width: `${percent(progress)}%` }} />
        </span>
      </motion.button>
      <button type="button" onClick={() => forgetDrama(drama.id)} aria-label={`Remove ${drama.title} from Continue Watching`} className={CORNER}><X className="h-4 w-4" /></button>
      <div className="mt-2 px-1 text-xs text-white/60">Episode {episode} · {left ? `${left} min left` : 'Up next'}</div>
    </div>
  )
}
