import { AnimatePresence, motion } from 'framer-motion'
import { Check, Info, Play, Plus, Star } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLibrary } from '../../lib/library'
import { voiceOf } from '../../lib/movies/youtubeService'
import { useMovieStore } from '../../lib/movies/store'
import type { Title } from '../../lib/types'
import { Artwork } from '../Artwork'
import { Pill } from '../Pill'

interface Props { items: Title[]; active: boolean; onOpen: (m: Title) => void; onPlay: (m: Title) => void; onFocus: (m: Title) => void }

export function MovieHero({ items, active, onOpen, onPlay, onFocus }: Props) {
  const [i, setI] = useState(0)
  const [paused, setPaused] = useState(false)
  const { inWatchlist, toggleWatchlist } = useLibrary()
  const { of } = useMovieStore()
  const m = items[i % Math.max(items.length, 1)]

  useEffect(() => { if (m && active) onFocus(m) }, [m, active, onFocus])
  useEffect(() => {
    if (paused || !active || items.length < 2) return
    const id = setTimeout(() => setI((x) => (x + 1) % items.length), 8000)
    return () => clearTimeout(id)
  }, [i, paused, active, items.length])

  if (!m) return <div className="h-[80svh] min-h-[540px] animate-pulse bg-gradient-to-b from-white/[0.04] to-transparent" role="status" aria-label="Loading movies" />
  const saved = inWatchlist(m)
  const w = of(m.id)
  return (
    <section className="relative h-[80svh] min-h-[540px] w-full overflow-hidden" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} aria-roledescription="carousel" aria-label="Featured movies">
      <AnimatePresence mode="sync">
        <motion.div key={m.id} className="absolute inset-0" initial={{ opacity: 0, scale: 1.04 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1.1, ease: [0.2, 0.8, 0.2, 1] }}>
          <Artwork title={m} kind="backdrop" eager className="absolute inset-0 h-full w-full" />
        </motion.div>
      </AnimatePresence>
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(5,6,9,0.92)_0%,rgba(5,6,9,0.55)_38%,rgba(5,6,9,0)_65%)]" />
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(0deg,#050609_0%,rgba(5,6,9,0.6)_18%,rgba(5,6,9,0)_45%)]" />
      {/* On a phone the text sits on the middle of the picture, which can be white. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-4/5 bg-[linear-gradient(0deg,rgba(5,6,9,0.8)_0%,rgba(5,6,9,0.7)_60%,rgba(5,6,9,0)_100%)] sm:hidden" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-black/60 to-transparent" />

      <div className="absolute inset-x-0 bottom-[10%] px-5 sm:px-10 lg:px-14">
        <AnimatePresence mode="wait">
          <motion.div key={m.id} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ type: 'spring', stiffness: 140, damping: 22 }} className="max-w-2xl">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Pill>Full movie{voiceOf(m.id) ? ` · ${voiceOf(m.id)}` : ''}</Pill>
              {m.rating > 0 && <Pill><Star className="h-3 w-3 fill-gold text-gold" />{m.rating.toFixed(1)}</Pill>}
              {m.year && <Pill>{m.year}</Pill>}
              {m.genres.slice(0, 2).map((g) => <Pill key={g}>{g}</Pill>)}
            </div>
            <h1 className="text-balance text-4xl font-bold leading-[0.95] tracking-tight drop-shadow-[0_4px_30px_rgba(0,0,0,0.6)] sm:text-6xl lg:text-7xl">{m.title}</h1>
            <p className="mt-3 line-clamp-3 max-w-xl text-sm leading-relaxed text-white/80 sm:text-base">{m.overview}</p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <motion.button whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }} type="button" onClick={() => onPlay(m)} className="cta-led flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold">
                <Play className="h-4 w-4 fill-white" /> {w && !w.completed ? 'Continue' : 'Watch'}
              </motion.button>
              <motion.button whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }} type="button" onClick={() => toggleWatchlist(m)} aria-pressed={saved} className="glass flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold">
                {saved ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />} {saved ? 'In My List' : 'My List'}
              </motion.button>
              <motion.button whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }} type="button" onClick={() => onOpen(m)} className="glass flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold"><Info className="h-4 w-4" /> More Info</motion.button>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="glass absolute! right-5 top-20 flex items-center gap-1.5 rounded-full px-3 py-2 sm:bottom-[10%] sm:right-10 sm:top-auto lg:right-14">
        {items.map((x, n) => (
          <button key={x.id} type="button" aria-label={`Show ${x.title}`} aria-current={n === i} onClick={() => setI(n)} className={`h-1.5 rounded-full transition-all duration-500 ${n === i ? 'w-6 bg-white' : 'w-1.5 bg-white/40 hover:bg-white/70'}`} />
        ))}
      </div>
    </section>
  )
}
