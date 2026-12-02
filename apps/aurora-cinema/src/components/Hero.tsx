import { AnimatePresence, motion } from 'framer-motion'
import { Check, Info, Play, Plus, Star, Volume2, VolumeX, Clapperboard } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ytEmbed } from '../hooks/useYouTube'
import { formatRuntime } from '../lib/images'
import { useLibrary } from '../lib/library'
import { getTrailerKey } from '../lib/tmdb'
import type { Title } from '../lib/types'
import { Artwork } from './Artwork'
import { FormatBadge, Pill } from './Pill'

interface Props {
  items: Title[]
  onOpen: (t: Title) => void
  onPlay: (t: Title) => void
  onFocusTitle: (t: Title) => void
}

const PREF = 'ac:hero-autoplay'

export function Hero({ items, onOpen, onPlay, onFocusTitle }: Props) {
  const [i, setI] = useState(0)
  const [autoplay, setAutoplay] = useState(() => {
    try { return localStorage.getItem(PREF) !== 'off' } catch { return true }
  })
  const [trailer, setTrailer] = useState<string | null>(null)
  const [showTrailer, setShowTrailer] = useState(false)
  const [paused, setPaused] = useState(false)
  const { inWatchlist, toggleWatchlist } = useLibrary()
  const t = items[i % Math.max(items.length, 1)]

  useEffect(() => { if (t) onFocusTitle(t) }, [t, onFocusTitle])

  useEffect(() => {
    if (paused || showTrailer || items.length < 2) return
    const id = setTimeout(() => setI((x) => (x + 1) % items.length), 9000)
    return () => clearTimeout(id)
  }, [i, paused, showTrailer, items.length])

  useEffect(() => {
    setShowTrailer(false)
    setTrailer(null)
    if (!t || !autoplay) return
    let alive = true
    getTrailerKey(t).then((k) => alive && setTrailer(k))
    const id = setTimeout(() => alive && setShowTrailer(true), 2600)
    return () => { alive = false; clearTimeout(id) }
  }, [t, autoplay])

  if (!t) return null
  const saved = inWatchlist(t)
  const toggleAuto = () => {
    const next = !autoplay
    setAutoplay(next)
    try { localStorage.setItem(PREF, next ? 'on' : 'off') } catch { /* ignore */ }
  }

  return (
    <section
      className="relative h-[86svh] min-h-[560px] w-full overflow-hidden sm:h-[92svh]"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      aria-roledescription="carousel"
      aria-label="Featured titles"
    >
      <AnimatePresence mode="sync">
        <motion.div key={`${t.type}:${t.id}`} className="absolute inset-0" initial={{ opacity: 0, scale: 1.04 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1.1, ease: [0.2, 0.8, 0.2, 1] }}>
          <Artwork title={t} kind="backdrop" size="original" eager className="absolute inset-0 h-full w-full" />
          <AnimatePresence>
            {showTrailer && trailer && (
              <motion.div className="absolute inset-0 overflow-hidden bg-black" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1.2 }}>
                <iframe
                  title={`${t.title} trailer preview`}
                  src={ytEmbed(trailer, { start: 6 })}
                  allow="autoplay; encrypted-media"
                  className="pointer-events-none absolute left-1/2 top-1/2 h-[56.25vw] min-h-full w-[177.78vh] min-w-full -translate-x-1/2 -translate-y-1/2 scale-[1.18]"
                />
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </AnimatePresence>

      {/* Vignette – gradient only, the art itself stays sharp */}
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(5,6,9,0.92)_0%,rgba(5,6,9,0.55)_38%,rgba(5,6,9,0)_65%)]" />
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(0deg,#050609_0%,rgba(5,6,9,0.6)_18%,rgba(5,6,9,0)_45%)]" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-black/60 to-transparent" />

      <div className="absolute inset-x-0 bottom-[12%] px-5 sm:px-10 lg:px-14">
        <AnimatePresence mode="wait">
          <motion.div key={`${t.type}:${t.id}`} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ type: 'spring', stiffness: 140, damping: 22 }} className="max-w-2xl">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Pill><Clapperboard className="h-3 w-3" />{t.type === 'tv' ? 'Series' : 'Film'}</Pill>
              {t.rating > 0 && <Pill><Star className="h-3 w-3 fill-gold text-gold" />{t.rating.toFixed(1)} TMDB</Pill>}
              {t.year && <Pill>{t.year}</Pill>}
              {t.type === 'movie' && formatRuntime(t.runtime) && <Pill>{formatRuntime(t.runtime)}</Pill>}
              {t.type === 'tv' && t.seasonsCount ? <Pill>{t.seasonsCount} Season{t.seasonsCount > 1 ? 's' : ''}</Pill> : null}
              {t.genres.slice(0, 2).map((g) => <Pill key={g}>{g}</Pill>)}
            </div>
            <h1 className="text-balance text-4xl font-bold leading-[0.95] tracking-tight drop-shadow-[0_4px_30px_rgba(0,0,0,0.6)] sm:text-6xl lg:text-7xl">{t.title}</h1>
            {t.tagline && <p className="mt-3 text-sm font-medium italic text-white/70 sm:text-base">{t.tagline}</p>}
            <p className="mt-3 line-clamp-3 max-w-xl text-sm leading-relaxed text-white/80 sm:text-base">{t.overview}</p>
            {t.badges?.length ? (
              <div className="mt-4 flex gap-1.5">{t.badges.map((b) => <FormatBadge key={b} label={b} />)}</div>
            ) : null}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <motion.button whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }} type="button" onClick={() => onPlay(t)} className="cta-led flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold">
                <Play className="h-4 w-4 fill-white" /> Play Trailer
              </motion.button>
              <motion.button whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }} type="button" onClick={() => toggleWatchlist(t)} className="glass flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold" aria-pressed={saved}>
                {saved ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />} {saved ? 'In Watchlist' : 'Watchlist'}
              </motion.button>
              <motion.button whileHover={{ scale: 1.06 }} whileTap={{ scale: 0.94 }} type="button" onClick={() => onOpen(t)} className="glass grid h-11 w-11 place-items-center rounded-full" aria-label={`More about ${t.title}`}>
                <Info className="h-4 w-4" />
              </motion.button>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="absolute right-5 top-20 flex flex-col items-end gap-3 sm:bottom-[12%] sm:right-10 sm:top-auto lg:right-14">
        <button type="button" onClick={toggleAuto} className="glass flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-medium" aria-pressed={autoplay}>
          {autoplay ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
          Trailer preview {autoplay ? 'on' : 'off'}
        </button>
        <div className="glass flex items-center gap-1.5 rounded-full px-3 py-2">
          {items.map((x, idx) => (
            <button
              key={`${x.type}:${x.id}`}
              type="button"
              aria-label={`Show ${x.title}`}
              aria-current={idx === i}
              onClick={() => setI(idx)}
              className={`h-1.5 rounded-full transition-all duration-500 ${idx === i ? 'w-6 bg-white' : 'w-1.5 bg-white/40 hover:bg-white/70'}`}
            />
          ))}
        </div>
      </div>
    </section>
  )
}
