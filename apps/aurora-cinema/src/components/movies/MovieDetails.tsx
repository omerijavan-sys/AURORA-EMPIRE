import { motion } from 'framer-motion'
import { ArrowLeft, Check, Clapperboard, Film, Loader2, Play, Plus, Search, Share2, Star, Tv, Users } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { formatRuntime, IMG, initials, region } from '../../lib/images'
import { useLibrary } from '../../lib/library'
import { checkArchive, checkYouTube, type ArchiveStatus } from '../../lib/movies/sourceFinder'
import { freeEntry } from '../../lib/movies/tmdbService'
import { isNollywood } from '../../lib/movies/nollywood'
import { useMovieStore } from '../../lib/movies/store'
import type { Movie, Shared } from '../../lib/movies/types'
import { pinnedFilm, voiceOf, type YouTubeStatus } from '../../lib/movies/youtubeService'
import { shareLink } from '../../lib/share'
import { PUBLIC_URL } from '../../lib/supabase'
import type { Person, Title } from '../../lib/types'
import { Artwork } from '../Artwork'
import { DramaRow as Row } from '../drama/DramaRow'
import { Pill } from '../Pill'
import { DownloadButton } from './DownloadButton'
import { MovieCard } from './MovieCard'
import { Services } from './Services'

interface Props {
  /** What is already known, shown while the rest loads. */
  title: Title
  movie: Movie | null
  onBack: () => void
  onOpen: (m: Title) => void
  onPlay: (mode: 'watch' | 'trailer') => void
  onMore: (m: Title) => void
  onFocus: (m: Title) => void
}

export function MovieDetails({ title, movie, onBack, onOpen, onPlay, onMore, onFocus }: Props) {
  const t = movie ?? title
  const { inWatchlist, toggleWatchlist } = useLibrary()
  const { of } = useMovieStore()
  const [shared, setShared] = useState('')
  const saved = inWatchlist(t)
  const w = of(t.id)
  const link = `${PUBLIC_URL}#movies/${t.id}`
  const directors = movie?.crew.filter((c) => c.role === 'Director').map((c) => c.name) ?? []

  useEffect(() => { onFocus(title) }, [title, onFocus])
  useEffect(() => {
    if (shared !== 'copied') return
    const id = setTimeout(() => setShared(''), 2000)
    return () => clearTimeout(id)
  }, [shared])

  return (
    <motion.article initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4 }}>
      <div className="relative h-[56svh] min-h-[360px] w-full overflow-hidden">
        <Artwork title={t} kind="backdrop" eager className="absolute inset-0 h-full w-full" />
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(0deg,#050609_0%,rgba(5,6,9,0.55)_35%,rgba(5,6,9,0.1)_70%,rgba(5,6,9,0.55)_100%)]" />
        <button type="button" onClick={onBack} className="glass absolute! left-5 top-[calc(max(0.75rem,env(safe-area-inset-top))+3.75rem)] flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold sm:left-10 lg:left-14"><ArrowLeft className="h-4 w-4" /> Back</button>
      </div>

      <div className="relative z-10 -mt-40 flex flex-col gap-6 px-5 sm:-mt-48 sm:flex-row sm:gap-8 sm:px-10 lg:px-14">
        <div className="aspect-[2/3] w-32 shrink-0 self-start overflow-hidden rounded-[18px] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.9)] ring-1 ring-white/15 sm:w-56">
          <Artwork title={t} kind="poster" size="w500" eager className="h-full w-full" />
        </div>
        <div className="min-w-0 max-w-3xl sm:pt-10">
          <h1 className="text-balance text-3xl font-bold tracking-tight sm:text-5xl">{t.title}</h1>
          <div className="mt-4 flex flex-wrap gap-2">
            {t.rating > 0 && <Pill><Star className="h-3 w-3 fill-gold text-gold" />{t.rating.toFixed(1)}</Pill>}
            {t.year && <Pill>{t.year}</Pill>}
            {formatRuntime(t.runtime) && <Pill>{formatRuntime(t.runtime)}</Pill>}
            {t.certification && <Pill>{t.certification}</Pill>}
            {t.genres.map((g) => <Pill key={g}>{g}</Pill>)}
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <motion.button whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }} type="button" onClick={() => onPlay('watch')} className="cta-led flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold">
              <Play className="h-4 w-4 fill-white" /> {w && !w.completed ? 'Continue Movie' : 'Watch Movie'}
            </motion.button>
            {(!movie || movie.trailer || movie.videos.length > 0) && <button type="button" onClick={() => onPlay('trailer')} className="glass flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold"><Play className="h-4 w-4" /> Trailer</button>}
            <button type="button" onClick={() => toggleWatchlist(t)} aria-pressed={saved} className="glass flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold">
              {saved ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />} {saved ? 'In My List' : 'My List'}
            </button>
            <button type="button" onClick={async () => setShared(await shareLink(t.title, link))} className="glass flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold">
              {shared === 'copied' ? <Check className="h-4 w-4" /> : <Share2 className="h-4 w-4" />} {shared === 'copied' ? 'Link copied' : 'Share'}
            </button>
            <button type="button" onClick={() => onMore(t)} className="glass flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold"><Users className="h-4 w-4" /> Party &amp; collections</button>
            {movie && <DownloadButton movie={movie} />}
          </div>
          {shared === 'manual' && <input readOnly value={link} aria-label="Link to share" onFocus={(e) => e.target.select()} className="mt-3 w-full max-w-md rounded-full bg-white/10 px-4 py-2 text-sm outline-none" />}
          {t.overview && <p className="mt-6 leading-relaxed text-white/80">{t.overview}</p>}
          {directors.length > 0 && <p className="mt-4 text-sm text-white/60"><span className="font-semibold text-white/85">Director </span>{directors.join(', ')}</p>}
          {movie ? <SourceStatus movie={movie} /> : <div className="mt-6 h-36 animate-pulse rounded-[24px] bg-white/[0.06]" role="status" aria-label="Loading details" />}
        </div>
      </div>

      {movie && movie.cast.length > 0 && (
        <section aria-label="Cast" className="mt-10">
          <h2 className="mb-4 px-5 text-lg font-semibold tracking-tight sm:px-10 sm:text-xl lg:px-14">Cast</h2>
          <div className="no-scrollbar flex gap-4 overflow-x-auto px-5 pb-2 sm:px-10 lg:px-14">{movie.cast.map((p) => <CastMember key={`${p.name}:${p.role}`} person={p} />)}</div>
        </section>
      )}

      <div className="mt-10">
        <Row title="Similar Movies" count={movie?.similar.length ?? 0}>{movie?.similar.map((x) => <MovieCard key={x.id} movie={x} onOpen={onOpen} />)}</Row>
      </div>
    </motion.article>
  )
}

function CastMember({ person: p }: { person: Person }) {
  const [failed, setFailed] = useState(false)
  const src = IMG(p.profile, 'w185')
  return (
    <div className="w-20 shrink-0 text-center sm:w-24">
      {src && !failed
        ? <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} className="mx-auto h-16 w-16 rounded-full object-cover ring-1 ring-white/20 sm:h-20 sm:w-20" />
        : <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-gradient-to-br from-white/20 to-white/5 text-sm font-semibold ring-1 ring-white/20 sm:h-20 sm:w-20">{initials(p.name)}</span>}
      <div className="mt-2 line-clamp-2 text-xs font-medium leading-tight">{p.name}</div>
      <div className="line-clamp-1 text-[11px] text-white/50">{p.role}</div>
    </div>
  )
}

/* ---------- what Auri found ---------- */
const YT_TEXT: Record<YouTubeStatus, string> = {
  found: 'Full Movie on YouTube', none: 'No official full movie on YouTube', busy: 'YouTube search is used up for today', setup: 'YouTube can’t be searched right now', error: 'YouTube search didn’t answer',
}

function SourceStatus({ movie }: { movie: Movie }) {
  const [archive, setArchive] = useState<ArchiveStatus | null>(null)
  const [youtube, setYoutube] = useState<YouTubeStatus | 'unasked' | 'asking'>('unasked')
  useEffect(() => {
    let alive = true
    void checkArchive(movie).then((r) => { if (alive) setArchive(r.status) })
    void pinnedFilm(movie.id).then((s) => { if (alive && s.length) setYoutube('found') })
    return () => { alive = false }
  }, [movie])
  const [maker, setMaker] = useState<Shared | null>(null)
  useEffect(() => { let alive = true; void freeEntry(movie.id).then((f) => { if (alive) setMaker(f && 'licence' in f ? f : null) }); return () => { alive = false } }, [movie.id])
  const askYouTube = async () => { setYoutube('asking'); setYoutube((await checkYouTube(movie)).status) }
  const free = movie.freeOn?.filter((p) => /^(?:tubi|pluto)/i.test(p)) ?? []
  const nothing = archive === 'none' && !free.length && youtube !== 'found' && youtube !== 'unasked' && youtube !== 'asking'

  return (
    <section aria-label="Where it plays" className="glass mt-6 space-y-3 rounded-[24px] p-5">
      <h2 className="text-sm font-semibold">Where it plays</h2>
      <ul className="space-y-2.5 text-sm" aria-live="polite">
        <Line on={archive === 'found'} busy={archive === null} icon={<Film className="h-4 w-4" />}>
          {archive === null ? 'Checking Internet Archive…' : archive === 'found' ? 'Full Movie on Internet Archive' : archive === 'error' ? 'Internet Archive didn’t answer' : 'Not in the public domain, or no full copy on Internet Archive'}
        </Line>
        <Line on={youtube === 'found'} busy={youtube === 'asking'} icon={<Play className="h-4 w-4" />}>
          {youtube === 'asking' ? 'Checking YouTube…' : youtube === 'unasked' ? (
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">YouTube is checked when you press Watch <button type="button" onClick={() => void askYouTube()} className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white hover:bg-white/20"><Search className="h-3 w-3" /> Check now</button></span>
          ) : youtube === 'found' && voiceOf(movie.id) && !isNollywood(movie.id) ? `${YT_TEXT.found}, in ${voiceOf(movie.id)}` : YT_TEXT[youtube]}
        </Line>
        {free.length > 0 && <Line on icon={<Tv className="h-4 w-4" />}>Free on {free.map((f) => f.replace(/^Tubi TV$/, 'Tubi')).join(' and ')} in your region ({region})</Line>}
        {nothing && <Line icon={<Clapperboard className="h-4 w-4" />}>{movie.trailer ? 'Trailer only' : 'No free copy or trailer found'}</Line>}
      </ul>
      {maker && <p className="text-xs text-white/60">“{maker.title}” by {maker.by}, shared under <a href={maker.licence.url} target="_blank" rel="noreferrer" className="font-semibold text-white underline underline-offset-4">{maker.licence.name}</a>.</p>}
      {free.length > 0 && <><Services movie={movie} only="free" /><p className="text-xs text-white/45">Free service listings from JustWatch.</p></>}
    </section>
  )
}

function Line({ on, busy, icon, children }: { on?: boolean; busy?: boolean; icon: ReactNode; children: ReactNode }) {
  return <li className={`flex items-center gap-3 ${on ? 'font-medium text-emerald-300' : 'text-white/60'}`}><span className="shrink-0">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : on ? <Check className="h-4 w-4" /> : icon}</span><span className="min-w-0">{children}</span></li>
}
