import { motion } from 'framer-motion'
import { ArrowUpRight, Star } from 'lucide-react'
import type { Title } from '../lib/types'
import { Artwork } from './Artwork'

interface Props { items: Title[]; onOpen: (t: Title) => void; onFocusTitle?: (t: Title) => void; heading?: string }

export function Bento({ items, onOpen, onFocusTitle, heading = 'Spotlight' }: Props) {
  if (items.length < 3) return null
  const [a, b, c, d] = items
  const Cell = ({ t, className, big }: { t: Title; className: string; big?: boolean }) => (
    <motion.button
      type="button"
      onClick={() => onOpen(t)}
      onMouseEnter={() => onFocusTitle?.(t)}
      onFocus={() => onFocusTitle?.(t)}
      whileHover={{ scale: 1.015 }}
      whileTap={{ scale: 0.985 }}
      transition={{ type: 'spring', stiffness: 300, damping: 24 }}
      className={`group relative overflow-hidden rounded-[28px] text-left ring-1 ring-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${className}`}
    >
      <Artwork title={t} kind="backdrop" size={big ? 'w1280' : 'w780'} className="absolute inset-0 h-full w-full transition-transform duration-[1.2s] group-hover:scale-[1.04]" />
      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent" />
      <div className="sheen pointer-events-none absolute inset-0" />
      <div className="absolute inset-x-3 bottom-3 sm:inset-x-4 sm:bottom-4">
        <div className="glass flex items-center justify-between gap-3 rounded-[20px] px-4 py-3">
          <div className="min-w-0">
            <div className={`truncate font-semibold tracking-tight ${big ? 'text-lg sm:text-2xl' : 'text-sm sm:text-base'}`}>{t.title}</div>
            <div className="mt-0.5 flex items-center gap-2 text-[11px] text-white/70">
              {t.rating > 0 && <span className="flex items-center gap-1"><Star className="h-3 w-3 fill-gold text-gold" />{t.rating.toFixed(1)}</span>}
              <span>{t.type === 'tv' ? 'Series' : 'Film'}</span>
              <span className="truncate">{t.genres.slice(0, 2).join(' · ')}</span>
            </div>
            {big && <p className="mt-2 line-clamp-2 hidden max-w-lg text-xs text-white/75 sm:block">{t.overview}</p>}
          </div>
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/15 transition group-hover:bg-white group-hover:text-black"><ArrowUpRight className="h-4 w-4" /></span>
        </div>
      </div>
    </motion.button>
  )
  return (
    <section className="px-5 sm:px-10 lg:px-14" aria-label={heading}>
      <h2 className="mb-3 text-lg font-semibold tracking-tight sm:text-xl">{heading}</h2>
      <div className="grid auto-rows-[11rem] grid-cols-2 gap-3 sm:auto-rows-[13rem] sm:gap-4 lg:grid-cols-4">
        <Cell t={a} big className="col-span-2 row-span-2" />
        <Cell t={b} className="col-span-2 lg:col-span-2" />
        <Cell t={c} className={d ? 'col-span-1' : 'col-span-2'} />
        {d && <Cell t={d} className="col-span-1" />}
      </div>
    </section>
  )
}
