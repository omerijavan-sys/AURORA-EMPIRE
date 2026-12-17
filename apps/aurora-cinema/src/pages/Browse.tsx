import { motion } from 'framer-motion'
import { Play } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Bento } from '../components/Bento'
import { Carousel } from '../components/Carousel'
import { Hero } from '../components/Hero'
import { useLibrary } from '../lib/library'
import { getFeed } from '../lib/tmdb'
import type { HomeFeed, Page, Title } from '../lib/types'
import { PosterCard } from '../components/PosterCard'
import { FreeRow } from '../components/FreeRow'

interface Props {
  page: Extract<Page, 'discover' | 'movies' | 'tv'>
  onOpen: (t: Title) => void
  onPlay: (t: Title) => void
  onFocusTitle: (t: Title) => void
}

export function Browse({ page, onOpen, onPlay, onFocusTitle }: Props) {
  const [feed, setFeed] = useState<HomeFeed | null>(null)
  const { continueWatching } = useLibrary()

  useEffect(() => {
    let alive = true
    setFeed(null)
    getFeed(page).then((f) => alive && setFeed(f))
    return () => { alive = false }
  }, [page])

  if (!feed) return <BrowseSkeleton />

  const cw = page === 'discover' ? continueWatching : continueWatching.filter((c) => c.title.type === (page === 'movies' ? 'movie' : 'tv'))
  const [first, ...rest] = feed.rows

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5 }}>
      <Hero items={feed.hero} onOpen={onOpen} onPlay={onPlay} onFocusTitle={onFocusTitle} />
      <div className="relative z-10 -mt-[8vh] space-y-4 sm:space-y-6">
        {cw.length > 0 && (
          <section aria-label="Continue watching">
            <h2 className="mb-3 px-5 text-lg font-semibold tracking-tight sm:px-10 sm:text-xl lg:px-14">Continue Watching</h2>
            <div className="no-scrollbar flex snap-x gap-3 overflow-x-auto px-5 pb-6 pt-2 sm:gap-4 sm:px-10 lg:px-14">
              {cw.map((c) => (
                <div key={`${c.title.type}:${c.title.id}`} className="relative">
                  <PosterCard title={c.title} variant="landscape" onOpen={onPlay} onFocusTitle={onFocusTitle} />
                  <div className="mt-2 flex items-center gap-2 px-1 text-xs text-white/60"><Play className="h-3 w-3 fill-white/60" />{c.label ?? 'Trailer'} · {Math.max(1, Math.round((c.duration - c.position) / 60))} min left</div>
                </div>
              ))}
            </div>
          </section>
        )}
        {first && <Carousel row={first} onOpen={onOpen} onFocusTitle={onFocusTitle} />}
        <div className="py-4"><Bento items={feed.spotlight} onOpen={onOpen} onFocusTitle={onFocusTitle} heading={page === 'tv' ? 'Series Spotlight' : page === 'movies' ? 'Cinema Spotlight' : 'Spotlight'} /></div>
        {rest.map((r) => <Carousel key={r.key} row={r} onOpen={onOpen} onFocusTitle={onFocusTitle} />)}
        {page !== 'tv' && <FreeRow />}
      </div>
    </motion.div>
  )
}

function BrowseSkeleton() {
  return (
    <div className="animate-pulse">
      <div className="h-[86svh] min-h-[560px] bg-gradient-to-b from-white/[0.04] to-transparent" />
      {[0, 1].map((r) => (
        <div key={r} className="mb-8 px-5 sm:px-10 lg:px-14">
          <div className="mb-3 h-5 w-48 rounded-full bg-white/10" />
          <div className="flex gap-4 overflow-hidden">{Array.from({ length: 8 }).map((_, i) => <div key={i} className="aspect-[2/3] w-[11.5rem] shrink-0 rounded-[18px] bg-white/[0.06]" />)}</div>
        </div>
      ))}
    </div>
  )
}
