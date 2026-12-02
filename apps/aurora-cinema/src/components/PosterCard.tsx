import { motion, useMotionValue, useSpring, useTransform, AnimatePresence } from 'framer-motion'
import { Play, Star } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ytEmbed } from '../hooks/useYouTube'
import { useLibrary } from '../lib/library'
import { getTrailerKey } from '../lib/tmdb'
import type { Title } from '../lib/types'
import { Artwork } from './Artwork'

interface Props {
  title: Title
  variant?: 'poster' | 'landscape' | 'ranked'
  rank?: number
  onOpen: (t: Title) => void
  onFocusTitle?: (t: Title) => void
}

const canHover = typeof window !== 'undefined' && window.matchMedia?.('(hover: hover) and (pointer: fine)').matches

export function PosterCard({ title, variant = 'poster', rank, onOpen, onFocusTitle }: Props) {
  const ref = useRef<HTMLButtonElement>(null)
  const mx = useMotionValue(0.5)
  const my = useMotionValue(0.5)
  const rx = useSpring(useTransform(my, [0, 1], [7, -7]), { stiffness: 260, damping: 20 })
  const ry = useSpring(useTransform(mx, [0, 1], [-9, 9]), { stiffness: 260, damping: 20 })
  const glareX = useTransform(mx, [0, 1], ['0%', '100%'])
  const glareY = useTransform(my, [0, 1], ['0%', '100%'])
  const [hovered, setHovered] = useState(false)
  const [preview, setPreview] = useState<string | null>(null)
  const { progressOf } = useLibrary()
  const prog = progressOf(title)
  const pct = prog && prog.duration ? Math.min(100, (prog.position / prog.duration) * 100) : 0

  useEffect(() => {
    if (!hovered || !canHover) { setPreview(null); return }
    let alive = true
    const t = setTimeout(async () => {
      const key = await getTrailerKey(title)
      if (alive && key) setPreview(key)
    }, 900)
    return () => { alive = false; clearTimeout(t) }
  }, [hovered, title])

  const landscape = variant === 'landscape'
  const w = landscape ? 'w-[17rem] sm:w-[21rem]' : 'w-[9.25rem] sm:w-[11.5rem]'
  const aspect = landscape ? 'aspect-video' : 'aspect-[2/3]'

  return (
    <div className={`relative shrink-0 snap-start ${variant === 'ranked' ? 'pl-10 sm:pl-14' : ''}`} style={{ perspective: 900 }}>
      {variant === 'ranked' && rank !== undefined && (
        <span
          aria-hidden
          className="pointer-events-none absolute -left-1 bottom-0 select-none text-[6.5rem] font-black leading-[0.8] tracking-tighter sm:text-[8.5rem]"
          style={{ WebkitTextStroke: '2px rgba(255,255,255,0.35)', color: 'rgba(5,6,9,0.9)' }}
        >
          {rank}
        </span>
      )}
      <motion.button
        ref={ref}
        type="button"
        onClick={() => onOpen(title)}
        onFocus={() => onFocusTitle?.(title)}
        onMouseEnter={() => { setHovered(true); onFocusTitle?.(title) }}
        onMouseLeave={() => { setHovered(false); mx.set(0.5); my.set(0.5) }}
        onMouseMove={(e) => {
          const r = ref.current!.getBoundingClientRect()
          mx.set((e.clientX - r.left) / r.width)
          my.set((e.clientY - r.top) / r.height)
        }}
        style={{ rotateX: rx, rotateY: ry, transformStyle: 'preserve-3d' }}
        whileHover={{ scale: 1.06, y: -6, zIndex: 10 }}
        whileFocus={{ scale: 1.06, y: -6, zIndex: 10 }}
        whileTap={{ scale: 0.97 }}
        transition={{ type: 'spring', stiffness: 320, damping: 22 }}
        className={`group relative block ${w} ${aspect} overflow-hidden rounded-[18px] bg-[#0d0f15] text-left outline-none ring-1 ring-white/10 shadow-[0_18px_40px_-18px_rgba(0,0,0,0.9)] focus-visible:ring-2 focus-visible:ring-white/80`}
        aria-label={`${title.title}${title.year ? `, ${title.year}` : ''}`}
      >
        <Artwork title={title} kind={landscape ? 'backdrop' : 'poster'} size={landscape ? 'w780' : 'w342'} className="absolute inset-0 h-full w-full" />

        <AnimatePresence>
          {preview && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }} className="absolute inset-0 bg-black">
              <iframe
                title={`${title.title} preview`}
                src={ytEmbed(preview, { start: 8 })}
                allow="autoplay; encrypted-media"
                className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 ${landscape ? 'h-[135%] w-[135%]' : 'h-full w-[360%]'}`}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* glossy edge sheen + pointer glare (sits above art, never blurs it) */}
        <div className="sheen pointer-events-none absolute inset-0" />
        <motion.div
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          style={{ background: useTransform([glareX, glareY], ([x, y]) => `radial-gradient(240px circle at ${x} ${y}, rgba(255,255,255,0.18), transparent 60%)`) }}
        />
        <div className="pointer-events-none absolute inset-0 rounded-[18px] ring-1 ring-inset ring-white/15" />

        <div className="absolute inset-x-0 bottom-0 translate-y-2 bg-gradient-to-t from-black/90 via-black/40 to-transparent p-3 pt-10 opacity-0 transition-all duration-300 group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100">
          <div className="line-clamp-1 text-sm font-semibold">{title.title}</div>
          <div className="mt-1 flex items-center gap-2 text-[11px] text-white/75">
            {title.rating > 0 && (<span className="flex items-center gap-1"><Star className="h-3 w-3 fill-gold text-gold" />{title.rating.toFixed(1)}</span>)}
            {title.year && <span>{title.year}</span>}
            <span className="truncate">{title.genres[0]}</span>
          </div>
        </div>

        {landscape && (
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-3 pt-8 transition-opacity group-hover:opacity-0">
            <div className="text-sm font-semibold">{title.title}</div>
          </div>
        )}

        {hovered && !preview && (
          <div className="glass-thin absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full">
            <Play className="h-3.5 w-3.5 fill-white" />
          </div>
        )}

        {pct > 0 && (
          <div className="absolute inset-x-2.5 bottom-2 h-1 overflow-hidden rounded-full bg-white/20">
            <div className="h-full rounded-full bg-gradient-to-r from-crimson to-gold" style={{ width: `${pct}%` }} />
          </div>
        )}
      </motion.button>
    </div>
  )
}
