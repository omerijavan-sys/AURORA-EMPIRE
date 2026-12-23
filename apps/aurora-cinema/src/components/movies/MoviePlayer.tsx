import { motion } from 'framer-motion'
import { ArrowLeft, Check, ChevronUp, Loader2, Play, RefreshCw, RotateCcw, Shuffle, WifiOff } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useLook } from '../../lib/movies/looks'
import { youtubeMedia, type Media } from '../../lib/movies/media'
import { startHunt, type Hunt, type Step } from '../../lib/movies/sourceFinder'
import { savedFilm } from '../../lib/movies/downloads'
import { saveMovie, watchedMovie } from '../../lib/movies/store'
import type { Movie, MovieSource } from '../../lib/movies/types'
import type { Title } from '../../lib/types'
import { useBars } from '../../hooks/useBars'
import { useFullScreen } from '../../hooks/useFullScreen'
import { Artwork } from '../Artwork'
import { YouTubeFrame, type FrameError, type FrameState } from '../drama/YouTubeFrame'
import { ArchiveVideo } from './ArchiveVideo'
import { DownloadButton } from './DownloadButton'
import { DubCaption, DubMenu } from './DubMenu'
import { LookMenu } from './LookMenu'
import { MovieControls } from './MovieControls'
import { Services } from './Services'

interface Props {
  /** Enough to show while the film's details load. */
  title: Title | null
  movie: Movie | null
  /** The details couldn't be loaded. */
  failed: boolean
  onReload: () => void
  mode: 'watch' | 'trailer'
  onClose: () => void
}

type View =
  | { kind: 'finding'; step: Step }
  | { kind: 'playing'; source: MovieSource; trailer: boolean; startAt: number; n: number }
  | { kind: 'ended'; trailer: boolean }
  | { kind: 'stopped'; offline: boolean }

const STEPS: Record<Step, string> = { archive: 'Internet Archive', youtube: 'YouTube', trailer: 'Official trailer' }
const PILL = 'glass flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50'

export function MoviePlayer({ title, movie, failed, onReload, mode, onClose }: Props) {
  const shell = useRef<HTMLDivElement>(null)
  const hunt = useRef<Hunt | null>(null)
  const trailers = useRef<string[]>([])
  const job = useRef(0)
  const count = useRef(0)
  const saved = useRef<(() => void) | null>(null)
  useEffect(() => () => { saved.current?.(); saved.current = null }, [])
  const saveNow = useRef<(() => void) | null>(null)
  const [view, setView] = useState<View>({ kind: 'finding', step: 'archive' })
  /** Set once every source has been tried without a full film. */
  const [noFull, setNoFull] = useState<null | { unsure: boolean }>(null)
  const [media, setMedia] = useState<Media | null>(null)
  const [state, setState] = useState<FrameState>('waiting')
  const [note, setNote] = useState('')
  const [looking, setLooking] = useState(false)
  const [online, setOnline] = useState(navigator.onLine)
  const { full, toggleFull, leave } = useFullScreen(shell)
  // The trailer plays small when there is no full film, so the places to watch it are in view.
  useEffect(() => { if (noFull) leave() }, [noFull, leave])
  const [caption, setCaption] = useState('')
  const [look, setLook] = useLook()
  const t = movie ?? title

  /* ---------- finding something to play ---------- */
  const show = useCallback((v: View) => { setMedia(null); setState('waiting'); setView(v) }, [])
  const play = useCallback((source: MovieSource, trailer: boolean, startAt: number) => show({ kind: 'playing', source, trailer, startAt, n: ++count.current }), [show])

  const playTrailer = useCallback(() => {
    const key = trailers.current.shift()
    if (key) play({ kind: 'youtube', key: `trailer:${key}`, videoId: key }, true, 0)
    else show({ kind: 'stopped', offline: !navigator.onLine })
  }, [play, show])

  const resume = useCallback(() => {
    const w = movie && watchedMovie(movie.id)
    return w && !w.completed ? w.timestamp : 0
  }, [movie])

  const start = useCallback(async () => {
    if (!movie) return
    const mine = ++job.current
    setNote('')
    setNoFull(null)
    trailers.current = [...new Set([movie.trailer, ...movie.videos.filter((v) => v.type === 'Trailer' || v.type === 'Teaser').map((v) => v.key)])].filter((k): k is string => !!k).slice(0, 4)
    const own = mode === 'watch' ? await savedFilm(movie.id) : null
    if (job.current !== mine) return own?.free()
    if (!own && !navigator.onLine) return show({ kind: 'stopped', offline: true })
    if (mode === 'trailer') return playTrailer()
    if (!own) show({ kind: 'finding', step: 'archive' })
    const seen = watchedMovie(movie.id)
    hunt.current = startHunt(movie, seen && !seen.completed ? seen.source : undefined, (step) => { if (job.current === mine) setView((v) => (v.kind === 'finding' ? { kind: 'finding', step } : v)) })
    if (own) {
      saved.current?.()
      saved.current = own.free
      return play(own.source, false, resume())
    }
    // An answer seen before comes at once; the search screen stays long enough not to flicker.
    const [s] = await Promise.all([hunt.current.next(), new Promise((r) => setTimeout(r, 700))])
    if (job.current !== mine) return
    if (s) return play(s, false, resume())
    setView({ kind: 'finding', step: 'trailer' })
    setNoFull({ unsure: hunt.current.problem() === 'search' })
    playTrailer()
  }, [movie, mode, show, play, playTrailer, resume])

  /** Moves to the next source. When the current one can't play (`broken`), running out ends with the trailer. */
  const tryNext = useCallback(async (broken: boolean) => {
    const h = hunt.current
    if (!h) return
    saveNow.current?.() // so the next copy starts where this one is
    const mine = ++job.current
    setLooking(true)
    const s = await h.next()
    setLooking(false)
    if (job.current !== mine) return
    if (s) return play(s, false, resume())
    if (!broken) return setNote('There’s no other free, legal copy of this movie.')
    setNote('')
    setNoFull({ unsure: h.problem() === 'search' })
    playTrailer()
  }, [play, playTrailer, resume])

  useEffect(() => {
    const jobs = job
    const id = setTimeout(() => void start())
    return () => { clearTimeout(id); jobs.current++ }
  }, [start])

  const onError = (e: FrameError) => {
    if (view.kind !== 'playing') return
    if (e === 'unreachable') { saveNow.current?.(); return show({ kind: 'stopped', offline: !navigator.onLine }) }
    if (view.trailer) return playTrailer()
    setNote('That copy won’t play here, so Auri is trying another.')
    void tryNext(true)
  }

  /* ---------- progress ---------- */
  const watching = view.kind === 'playing' && !view.trailer ? view.source : null
  useEffect(() => {
    if (!media || !watching || !movie) return
    let at = 0
    let length = 0
    const look = () => { at = media.time() || at; length = media.duration() || length }
    const save = () => { if (at > 3 && length) saveMovie(movie, watching, at, length) }
    let n = 0
    const id = setInterval(() => { look(); if (++n % 5 === 0) save() }, 1000)
    const leave = () => { look(); save() }
    saveNow.current = leave
    addEventListener('pagehide', leave)
    document.addEventListener('visibilitychange', leave)
    return () => {
      clearInterval(id)
      saveNow.current = null
      removeEventListener('pagehide', leave)
      document.removeEventListener('visibilitychange', leave)
      save()
    }
  }, [media, watching, movie])

  const onState = (s: FrameState) => {
    setState(s)
    if (s === 'playing') setNote('')
    if (s === 'paused') saveNow.current?.()
    if (s !== 'ended' || view.kind !== 'playing') return
    const length = media?.duration() ?? 0
    if (!view.trailer && length && movie) saveMovie(movie, view.source, length, length)
    show({ kind: 'ended', trailer: view.trailer })
  }

  /* ---------- window ---------- */
  useEffect(() => {
    const f = () => setOnline(navigator.onLine)
    addEventListener('online', f)
    addEventListener('offline', f)
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { removeEventListener('online', f); removeEventListener('offline', f); document.body.style.overflow = before }
  }, [])

  // Archive films are Auri's own player, so its bars lie on the picture. YouTube's terms forbid covering its player, so there they go around it.
  const own = view.kind === 'playing' && view.source.kind === 'archive'
  const playing = state === 'playing'
  const reveals = useRef(false) // this tap only brings the bars back
  const { bars, poke } = useBars(`${full}${playing}`)
  const barsShown = !(own || full) || bars || !playing

  useEffect(() => {
    const k = (e: KeyboardEvent) => { poke(); if (e.key === 'Escape' && !document.fullscreenElement) { if (full) toggleFull(); else onClose() } }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [poke, full, toggleFull, onClose])

  /* ---------- what to say ---------- */
  const trailer = (view.kind === 'playing' || view.kind === 'ended') && view.trailer
  const badge = view.kind !== 'playing' ? null : trailer ? 'Trailer' : view.source.kind === 'archive' ? view.source.local ? 'Downloaded' : 'Internet Archive' : view.source.channel ? `YouTube · ${view.source.channel}` : 'YouTube'
  const local = view.kind === 'playing' && view.source.kind === 'archive' && !!view.source.local
  const waiting = view.kind === 'playing' && (!media || state === 'buffering')
  const status = view.kind === 'stopped' || view.kind === 'finding' ? ''
    : view.kind === 'playing' && local && !waiting && !note ? 'Playing from this device'
    : !online ? 'You’re offline. Playback goes on when you’re back.'
    : note ? note
    : view.kind !== 'playing' ? ''
    : waiting ? 'Loading…'
    : state === 'waiting' ? 'Starting. Press play if it doesn’t begin by itself.'
    : trailer ? 'Playing the official trailer' : `Playing the full movie${view.kind === 'playing' && view.source.kind === 'youtube' && view.source.voice ? `, in ${view.source.voice}` : ''}`
  const canSwitch = mode === 'watch' && !noFull && (view.kind === 'playing' || (view.kind === 'stopped' && !view.offline))
  const another = canSwitch && (
    <button type="button" disabled={looking} onClick={() => void tryNext(view.kind === 'stopped')} className={PILL}>{looking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shuffle className="h-4 w-4" />} Try Another Source</button>
  )
  const controls = <MovieControls media={media} playing={playing} full={full} onFull={toggleFull} captionsFirst={!own} />
  const over = own // bars on top of the picture
  const fill = full || own

  const picture = view.kind === 'playing' ? (
    view.source.kind === 'archive'
      ? <ArchiveVideo key={view.n} source={view.source} startAt={view.startAt} title={t?.title ?? ''} look={look} onReady={setMedia} onState={onState} onError={onError} />
      : <YouTubeFrame key={view.n} source={view.source} startAt={view.startAt} title={`${t?.title ?? ''}${trailer ? ' trailer' : ''}`} onReady={(p) => setMedia(youtubeMedia(p))} onState={onState} onError={onError} />
  ) : (
    <Screen title={t}>
      {failed ? (
        <Say heading={navigator.onLine ? 'This movie couldn’t be loaded' : 'You’re offline'} text="Check your connection, then try again." onRetry={onReload} offline={!navigator.onLine} />
      ) : view.kind === 'finding' ? <Finding step={movie ? view.step : null} trailer={mode === 'trailer'} />
        : view.kind === 'stopped' ? (
          view.offline ? <Say offline heading="You’re offline" text="Check your connection, then try again. Your place is saved." onRetry={() => void start()} />
            : noFull ? <Say heading="Full movie not free legally yet" text="There’s no trailer to show here either." onRetry={() => void start()} />
              : <Say heading={mode === 'trailer' ? 'No trailer to play' : 'This video won’t play'} text={mode === 'trailer' ? 'There’s no official trailer for this movie that plays here.' : 'Try again, or try another source.'} onRetry={() => void start()} />
        ) : (
          <div className="flex flex-col items-center gap-3 text-center">
            <p className="text-base font-semibold sm:text-xl">{trailer ? 'That was the trailer' : `You’ve finished ${t?.title ?? 'this movie'}`}</p>
            <div className="flex flex-wrap justify-center gap-2.5">
              <button type="button" onClick={() => void start()} className={PILL}><RotateCcw className="h-4 w-4" /> Watch again</button>
              <button type="button" onClick={onClose} className="rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black">Done</button>
            </div>
          </div>
        )}
    </Screen>
  )

  return createPortal(
    <motion.div ref={shell} role="dialog" aria-modal="true" aria-label={`${t?.title ?? 'Movie'}${mode === 'trailer' ? ' trailer' : ''}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }} onMouseMove={poke} onTouchStart={poke}
      className={`fixed inset-0 z-[60] flex flex-col bg-obsidian text-white ${fill ? 'overflow-hidden' : 'overflow-y-auto'} ${over && !barsShown ? 'cursor-none' : ''}`}>
      {barsShown && (
        <div className={`flex shrink-0 items-center gap-3 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6 ${over ? 'absolute inset-x-0 top-0 z-20 bg-gradient-to-b from-black/80 to-transparent pb-10' : 'pb-2'}`}>
          <button type="button" onClick={onClose} aria-label="Back" className="glass grid h-11 w-11 shrink-0 place-items-center rounded-full"><ArrowLeft className="h-5 w-5" /></button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm font-semibold sm:text-base">{t?.title}</h1>
            <p className="truncate text-xs text-white/60">{t?.year}</p>
          </div>
          {badge && <span className={`max-w-[45%] shrink-0 truncate rounded-full px-3 py-1 text-xs font-semibold ${trailer ? 'bg-white/20 text-white' : 'bg-emerald-500 text-black'}`}>{badge}</span>}
        </div>
      )}

      <div className={fill ? 'relative min-h-0 flex-1 bg-black' : 'relative mx-auto aspect-video w-full max-w-[max(20rem,calc((100svh-15rem)*1.7778))] shrink-0 overflow-hidden bg-black sm:rounded-[18px]'}>
        {picture}
        {over && (
          <button type="button" tabIndex={-1} aria-hidden onPointerDown={() => { reveals.current = !barsShown }} onClick={() => { if (reveals.current && matchMedia('(pointer: coarse)').matches) return poke(); if (playing) media?.pause(); else media?.play() }} className="absolute inset-0 z-10 grid cursor-[inherit] place-items-center">
            {waiting ? <Loader2 className="h-12 w-12 animate-spin text-white/90" /> : !playing && <span className="grid h-20 w-20 place-items-center rounded-full bg-black/55 ring-1 ring-white/25"><Play className="ml-1 h-8 w-8 fill-white" /></span>}
          </button>
        )}
        {over && <DubCaption text={caption} raised={barsShown} />}
      </div>

      {/* Hidden, not removed, while folded away: it holds the keyboard shortcuts and the chosen speed and sound. */}
      <div className={`w-full shrink-0 px-3 sm:px-6 ${barsShown ? '' : 'hidden'} ${over ? 'absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/85 to-transparent pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-12' : `mx-auto pt-3 ${full ? 'pb-3' : 'max-w-6xl'}`}`}>
        {over && <div className="mb-2.5 flex flex-wrap items-center gap-2.5"><p className="min-w-0 flex-1 basis-48 text-sm text-white/75" aria-live="polite">{status}</p><DubMenu media={media} playing={playing} onCaption={setCaption} /><LookMenu look={look} onLook={setLook} />{!local && movie && <DownloadButton movie={movie} />}{another}</div>}
        {controls}
      </div>
      {!barsShown && !over && (
        <button type="button" onClick={poke} aria-label="Show controls" className="grid h-5 w-full shrink-0 place-items-center bg-black text-white/50"><ChevronUp className="h-4 w-4" /></button>
      )}

      {!fill && (
        <div className="mx-auto w-full max-w-6xl space-y-5 px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-4 sm:px-8">
          <div className="flex flex-wrap items-center gap-2.5">
            <p className="min-w-0 flex-1 basis-56 text-sm text-white/65" aria-live="polite">{status}</p>
            {movie && (view.kind === 'playing' || view.kind === 'ended') && <button type="button" onClick={() => void start()} className={PILL}><RefreshCw className="h-4 w-4" /> Retry</button>}
            {another}
          </div>
          {noFull && movie && (
            <div className="glass space-y-3 rounded-[24px] p-5">
              <h2 className="font-semibold">Full movie not free legally yet</h2>
              <p className="text-sm text-white/65">{noFull.unsure ? 'Auri couldn’t check every free source just now. You can also look on these official services:' : 'Auri found no free, legal copy to play here. Look for it on these official services:'}</p>
              <Services movie={movie} />
              <p className="text-xs text-white/45">Some services aren’t available in every country, and some need a subscription.</p>
            </div>
          )}
        </div>
      )}
    </motion.div>,
    document.body,
  )
}

/** Fills the picture area while nothing is playing. */
function Screen({ title, children }: { title: Title | null; children: ReactNode }) {
  return (
    <>
      {title && <Artwork title={title} kind="backdrop" size="w780" eager className="absolute inset-0 h-full w-full opacity-30" />}
      <div className="absolute inset-0 grid place-items-center overflow-y-auto p-4">{children}</div>
    </>
  )
}

function Say({ heading, text, onRetry, offline }: { heading: string; text: string; onRetry: () => void; offline?: boolean }) {
  return (
    <div className="flex max-w-md flex-col items-center gap-2 text-center">
      {offline && <WifiOff className="h-8 w-8 text-white/70" />}
      <p className="text-base font-semibold sm:text-lg">{heading}</p>
      <p className="text-xs text-white/65 sm:text-sm">{text}</p>
      <button type="button" onClick={onRetry} className="mt-2 flex items-center gap-2 rounded-full bg-white px-5 py-2 text-sm font-semibold text-black"><RefreshCw className="h-4 w-4" /> Retry</button>
    </div>
  )
}

function Finding({ step, trailer }: { step: Step | null; trailer: boolean }) {
  const all: Step[] = ['archive', 'youtube', 'trailer']
  const at = step ? all.indexOf(step) : -1
  return (
    <div role="status" className="flex flex-col items-center gap-5">
      <div className="relative grid h-16 w-16 place-items-center">
        <motion.span className="absolute inset-0 rounded-full border-2 border-crimson/70" animate={{ scale: [0.7, 1.5], opacity: [0.9, 0] }} transition={{ duration: 1.6, repeat: Infinity, ease: 'easeOut' }} />
        <motion.span className="absolute inset-0 rounded-full border-2 border-gold/70" animate={{ scale: [0.7, 1.5], opacity: [0.9, 0] }} transition={{ duration: 1.6, repeat: Infinity, ease: 'easeOut', delay: 0.8 }} />
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
      <p className="text-base font-semibold sm:text-lg">{trailer ? 'Loading trailer…' : 'Finding best source…'}</p>
      {!trailer && (
        <ol className="flex flex-wrap justify-center gap-2 text-xs">
          {all.map((s, i) => (
            <li key={s} className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 transition ${i === at ? 'bg-white text-black' : 'bg-white/10 text-white/60'}`}>
              {i < at ? <Check className="h-3 w-3" /> : i === at ? <Loader2 className="h-3 w-3 animate-spin" /> : null}{STEPS[s]}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
