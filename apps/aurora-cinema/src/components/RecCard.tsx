import { motion } from 'framer-motion'
import { Check, Plus, Sparkles, Star } from 'lucide-react'
import { formatRuntime } from '../lib/images'
import { useLibrary } from '../lib/library'
import type { Recommendation, Title } from '../lib/types'
import { Artwork } from './Artwork'

export function RecCard({ rec, index, onOpen }: { rec: Recommendation; index: number; onOpen: (t: Title) => void }) {
  const t = rec.title
  const { inWatchlist, toggleWatchlist } = useLibrary()
  const saved = inWatchlist(t)
  return (
    <motion.article
      initial={{ opacity: 0, y: 18, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ delay: index * 0.06, type: 'spring', stiffness: 220, damping: 24 }}
      className="glass group flex gap-4 rounded-[26px] p-3"
    >
      <button type="button" onClick={() => onOpen(t)} className="relative aspect-[2/3] w-24 shrink-0 overflow-hidden rounded-[16px] ring-1 ring-white/10 sm:w-28" aria-label={`Open ${t.title}`}>
        <Artwork title={t} kind="poster" size="w185" className="h-full w-full" />
        <div className="sheen pointer-events-none absolute inset-0" />
      </button>
      <div className="flex min-w-0 flex-1 flex-col py-1">
        <button type="button" onClick={() => onOpen(t)} className="text-left">
          <h3 className="line-clamp-1 font-semibold tracking-tight">{t.title}</h3>
        </button>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-white/60">
          {t.rating > 0 && <span className="flex items-center gap-1"><Star className="h-3 w-3 fill-gold text-gold" />{t.rating.toFixed(1)}</span>}
          {t.year && <span>{t.year}</span>}
          <span>{t.type === 'tv' ? 'Series' : formatRuntime(t.runtime) ?? 'Film'}</span>
          <span className="truncate">{t.genres.slice(0, 2).join(' · ')}</span>
        </div>
        <div className="mt-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-gold/90">Why you'll love it</div>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {rec.reasons.map((r) => (
            <span key={r} className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-crimson/25 to-gold/20 px-2.5 py-1 text-[11px] font-medium text-white/90 ring-1 ring-inset ring-white/10">
              <Sparkles className="h-3 w-3 text-gold" />{r}
            </span>
          ))}
        </div>
        <p className="mt-2 line-clamp-2 text-xs text-white/60">{t.overview}</p>
        <div className="mt-auto flex gap-2 pt-2">
          <button type="button" onClick={() => onOpen(t)} className="rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-black">Details</button>
          <button type="button" onClick={() => toggleWatchlist(t)} aria-pressed={saved} className="glass-thin flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold">
            {saved ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}{saved ? 'Saved' : 'Watchlist'}
          </button>
        </div>
      </div>
    </motion.article>
  )
}
