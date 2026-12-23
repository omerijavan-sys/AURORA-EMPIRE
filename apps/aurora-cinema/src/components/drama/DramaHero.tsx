import { AnimatePresence, motion } from 'framer-motion'
import { Check, Info, Play, Plus, Star } from 'lucide-react'
import { useEffect, useState } from 'react'
import { asTitle, COUNTRIES } from '../../lib/drama/catalog'
import { toggleMyList, useDramaStore } from '../../lib/drama/store'
import type { Drama } from '../../lib/drama/types'
import { Artwork } from '../Artwork'
import { Pill } from '../Pill'

interface Props { items: Drama[]; active: boolean; onOpen: (d: Drama) => void; onPlay: (d: Drama, episode: number) => void; onFocus: (d: Drama) => void }

export function DramaHero({ items, active, onOpen, onPlay, onFocus }: Props) {
  const [i, setI] = useState(0)
  const [paused, setPaused] = useState(false)
  const { inMyList, upNext } = useDramaStore()
  const d = items[i % Math.max(items.length, 1)]

  useEffect(() => { if (d && active) onFocus(d) }, [d, active, onFocus])
  useEffect(() => {
    if (paused || !active || items.length < 2) return
    const id = setTimeout(() => setI((x) => (x + 1) % items.length), 8000)
    return () => clearTimeout(id)
  }, [i, paused, active, items.length])

  if (!d) return null
  const saved = inMyList(d.id)
  const next = upNext(d)
  return (
    <section className="relative h-[80svh] min-h-[540px] w-full overflow-hidden" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} aria-roledescription="carousel" aria-label="Trending dramas">
      <AnimatePresence mode="sync">
        <motion.div key={d.id} className="absolute inset-0" initial={{ opacity: 0, scale: 1.04 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1.1, ease: [0.2, 0.8, 0.2, 1] }}>
          <Artwork title={asTitle(d)} kind="backdrop" size="original" eager className="absolute inset-0 h-full w-full" />
        </motion.div>
      </AnimatePresence>
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(5,6,9,0.92)_0%,rgba(5,6,9,0.55)_38%,rgba(5,6,9,0)_65%)]" />
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(0deg,#050609_0%,rgba(5,6,9,0.6)_18%,rgba(5,6,9,0)_45%)]" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-black/60 to-transparent" />

      <div className="absolute inset-x-0 bottom-[10%] px-5 sm:px-10 lg:px-14">
        <AnimatePresence mode="wait">
          <motion.div key={d.id} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ type: 'spring', stiffness: 140, damping: 22 }} className="max-w-2xl">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Pill>#{i % items.length + 1} Trending</Pill>
              <Pill><Star className="h-3 w-3 fill-gold text-gold" />{d.rating.toFixed(1)}</Pill>
              <Pill>{COUNTRIES[d.country].flag} {d.year}</Pill>
              <Pill>{d.totalEpisodes} Episodes</Pill>
              {d.genres.slice(0, 2).map((g) => <Pill key={g}>{g}</Pill>)}
            </div>
            <h1 className="text-balance text-4xl font-bold leading-[0.95] tracking-tight drop-shadow-[0_4px_30px_rgba(0,0,0,0.6)] sm:text-6xl lg:text-7xl">{d.title}</h1>
            <p className="mt-3 line-clamp-3 max-w-xl text-sm leading-relaxed text-white/80 sm:text-base">{d.synopsis}</p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <motion.button whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }} type="button" onClick={() => onPlay(d, next?.episode ?? 1)} className="cta-led flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold">
                <Play className="h-4 w-4 fill-white" /> {next ? `Continue Episode ${next.episode}` : 'Play'}
              </motion.button>
              <motion.button whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }} type="button" onClick={() => toggleMyList(d.id)} aria-pressed={saved} className="glass flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold">
                {saved ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />} {saved ? 'In My List' : 'My List'}
              </motion.button>
              <motion.button whileHover={{ scale: 1.06 }} whileTap={{ scale: 0.94 }} type="button" onClick={() => onOpen(d)} aria-label={`More about ${d.title}`} className="glass grid h-11 w-11 place-items-center rounded-full"><Info className="h-4 w-4" /></motion.button>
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
