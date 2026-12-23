import { motion } from 'framer-motion'
import { ArrowLeft, Check, Play, Plus, Share2, Star } from 'lucide-react'
import { useEffect, useState } from 'react'
import { asTitle, COUNTRIES, similarDramas } from '../../lib/drama/catalog'
import { toggleMyList, useDramaStore } from '../../lib/drama/store'
import type { Drama } from '../../lib/drama/types'
import { shareLink } from '../../lib/share'
import { PUBLIC_URL } from '../../lib/supabase'
import { Artwork } from '../Artwork'
import { Pill } from '../Pill'
import { DramaCard } from './DramaCard'
import { DramaRow } from './DramaRow'
import { EpisodeGrid } from './EpisodeGrid'

interface Props { drama: Drama; dramas: Drama[]; onBack: () => void; onOpen: (d: Drama) => void; onPlay: (d: Drama, episode: number) => void; onFocus: (d: Drama) => void }

export function DramaDetails({ drama: d, dramas, onBack, onOpen, onPlay, onFocus }: Props) {
  const { inMyList, upNext } = useDramaStore()
  const [shared, setShared] = useState('')
  const saved = inMyList(d.id)
  const next = upNext(d)
  const country = COUNTRIES[d.country]
  const link = `${PUBLIC_URL}#drama/${d.id}`

  useEffect(() => { onFocus(d) }, [d, onFocus])
  useEffect(() => {
    if (shared !== 'copied') return
    const id = setTimeout(() => setShared(''), 2000)
    return () => clearTimeout(id)
  }, [shared])

  return (
    <motion.article initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4 }}>
      <div className="relative h-[56svh] min-h-[360px] w-full overflow-hidden">
        <Artwork title={asTitle(d)} kind="backdrop" eager className="absolute inset-0 h-full w-full" />
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(0deg,#050609_0%,rgba(5,6,9,0.55)_35%,rgba(5,6,9,0.1)_70%,rgba(5,6,9,0.55)_100%)]" />
        <button type="button" onClick={onBack} className="glass absolute! left-5 top-[calc(max(0.75rem,env(safe-area-inset-top))+3.75rem)] flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold sm:left-10 lg:left-14"><ArrowLeft className="h-4 w-4" /> Back</button>
      </div>

      <div className="relative z-10 -mt-40 flex flex-col gap-6 px-5 sm:-mt-48 sm:flex-row sm:gap-8 sm:px-10 lg:px-14">
        <div className="aspect-[2/3] w-32 shrink-0 self-start overflow-hidden rounded-[18px] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.9)] ring-1 ring-white/15 sm:w-56">
          <Artwork title={asTitle(d)} kind="poster" size="w500" eager className="h-full w-full" />
        </div>
        <div className="min-w-0 max-w-3xl sm:pt-10">
          <h1 className="text-balance text-3xl font-bold tracking-tight sm:text-5xl">{d.title}</h1>
          <p className="mt-1 text-sm text-white/60">{d.originalTitle}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Pill><Star className="h-3 w-3 fill-gold text-gold" />{d.rating.toFixed(1)}</Pill>
            <Pill>{d.year}</Pill>
            <Pill>{country.flag} {country.name}</Pill>
            <Pill>{d.totalEpisodes} Episodes</Pill>
            {d.dub && <Pill>English dub</Pill>}
            {d.full && <Pill>Full episodes</Pill>}
            {d.genres.map((g) => <Pill key={g}>{g}</Pill>)}
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <motion.button whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }} type="button" onClick={() => onPlay(d, next?.episode ?? 1)} className="cta-led flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold">
              <Play className="h-4 w-4 fill-white" /> {next ? `Continue Episode ${next.episode}` : 'Watch Episode 1'}
            </motion.button>
            <button type="button" onClick={() => toggleMyList(d.id)} aria-pressed={saved} className="glass flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold">
              {saved ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />} {saved ? 'In My List' : 'My List'}
            </button>
            <button type="button" onClick={async () => setShared(await shareLink(d.title, link))} className="glass flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold">
              {shared === 'copied' ? <Check className="h-4 w-4" /> : <Share2 className="h-4 w-4" />} {shared === 'copied' ? 'Link copied' : 'Share'}
            </button>
          </div>
          {shared === 'manual' && <input readOnly value={link} aria-label="Link to share" onFocus={(e) => e.target.select()} className="mt-3 w-full max-w-md rounded-full bg-white/10 px-4 py-2 text-sm outline-none" />}
          <p className="mt-6 leading-relaxed text-white/80">{d.synopsis}</p>
          {!d.full && <p className="mt-4 rounded-[18px] bg-white/[0.07] px-4 py-3 text-sm text-white/75">Auri hasn’t confirmed free full episodes of this drama. Press Watch to look for them on official channels.</p>}
          <p className="mt-4 text-sm leading-relaxed text-white/60"><span className="font-semibold text-white/85">Cast </span>{d.cast.join(', ')}</p>
        </div>
      </div>

      <section aria-label="Episodes" className="mt-10 px-5 sm:px-10 lg:px-14">
        <h2 className="mb-4 text-lg font-semibold tracking-tight sm:text-xl">Episodes</h2>
        <EpisodeGrid drama={d} onPlay={(n) => onPlay(d, n)} />
      </section>

      <div className="mt-12">
        <DramaRow title="Similar Dramas" count={dramas.length - 1}>
          {similarDramas(d, dramas).map((x) => <DramaCard key={x.id} drama={x} onOpen={onOpen} />)}
        </DramaRow>
      </div>
    </motion.article>
  )
}
