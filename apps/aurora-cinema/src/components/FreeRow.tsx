import { AnimatePresence } from 'framer-motion'
import { Play } from 'lucide-react'
import { useEffect, useState } from 'react'
import { freeFilms, type FreeFilm, type FreeSource } from '../lib/free'
import { FreePlayer } from './FreePlayer'

/** "Free to Watch": full films from the Internet Archive that play right here. */
export function FreeRow() {
  const [films, setFilms] = useState<FreeFilm[]>([])
  const [play, setPlay] = useState<{ title: string; source: FreeSource } | null>(null)
  useEffect(() => { let a = true; freeFilms().then((f) => a && setFilms(f)); return () => { a = false } }, [])
  if (!films.length) return null
  return (
    <section aria-label="Free to watch">
      <div className="mb-3 px-5 sm:px-10 lg:px-14">
        <h2 className="text-lg font-semibold tracking-tight sm:text-xl">Free to Watch</h2>
        <p className="text-xs text-white/50 sm:text-sm">Classic full-length films, free and legal, playing right here</p>
      </div>
      <div className="no-scrollbar flex snap-x gap-3 overflow-x-auto px-5 pb-6 pt-2 sm:gap-4 sm:px-10 lg:px-14">
        {films.map((f) => (
          <button key={f.id} type="button" onClick={() => setPlay({ title: f.title, source: { kind: 'archive', id: f.id } })} className="group w-36 shrink-0 snap-start text-left sm:w-44">
            <div className="relative aspect-[2/3] overflow-hidden rounded-[22px] bg-white/5">
              <img src={f.poster} alt="" loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" onError={(e) => { (e.currentTarget as HTMLImageElement).style.visibility = 'hidden' }} />
              <span className="absolute bottom-2 right-2 grid h-9 w-9 place-items-center rounded-full bg-black/60 backdrop-blur"><Play className="h-4 w-4 fill-white" /></span>
            </div>
            <div className="mt-2 line-clamp-2 px-1 text-sm font-medium">{f.title}</div>
            {f.year && <div className="px-1 text-xs text-white/50">{f.year}</div>}
          </button>
        ))}
      </div>
      <AnimatePresence>{play && <FreePlayer title={play.title} source={play.source} onClose={() => setPlay(null)} />}</AnimatePresence>
    </section>
  )
}
