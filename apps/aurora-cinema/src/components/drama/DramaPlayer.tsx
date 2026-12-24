import { motion } from 'framer-motion'
import { ArrowLeft, AudioLines, ChevronUp, ExternalLink, Loader2, Play, RefreshCw, RotateCcw, Shuffle, WifiOff } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { YTPlayer } from '../../hooks/useYouTube'
import { useFullScreen } from '../../hooks/useFullScreen'
import { asTitle } from '../../lib/drama/catalog'
import { findEpisode, officialSites } from '../../lib/drama/episodes'
import { resumePoint, saveEpisode, savedVoice, saveVoice, type Voice } from '../../lib/drama/store'
import type { Drama, Source } from '../../lib/drama/types'
import { getTrailerKey } from '../../lib/tmdb'
import { Artwork } from '../Artwork'
import { Chip } from './DramaHome'
import { DramaCard } from './DramaCard'
import { EpisodeGrid } from './EpisodeGrid'
import { PlayerControls } from './PlayerControls'
import { YouTubeFrame, type FrameError, type FrameState } from './YouTubeFrame'

interface Props { drama: Drama; episode: number; onClose: () => void; onEpisode: (episode: number) => void
  /** Dramas that do play in full, offered when this one doesn't. */
  others: Drama[]; onOther: (d: Drama) => void }

/** Why the full episode isn't playing. */
type Missing = 'none' | 'setup' | 'busy' | 'error'
type View = { episode: number } & (
  | { kind: 'finding' }
  | { kind: 'playing'; source: Source; trailer: boolean; startAt: number }
  | { kind: 'ended'; trailer: boolean; left: number | null }
  | { kind: 'stopped'; offline: boolean }
)

const MISSING: Record<Missing, { title: string; text: string }> = {
  none: { title: 'This episode isn’t free on YouTube', text: 'No official channel has this episode for you to watch here. It may be on one of the official sites below.' },
  setup: { title: 'Full episodes aren’t switched on yet', text: 'Auri can’t search YouTube for this episode yet. It may be on one of the official sites below.' },
  busy: { title: 'Episode search is busy', text: 'Too many episodes were looked up today. Try again later, or use an official site below.' },
  error: { title: 'Couldn’t look for this episode', text: 'The episode search didn’t answer. Try again, or use an official site below.' },
}
const COUNTDOWN = 5
const PILL = 'glass flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50'

export function DramaPlayer({ drama: d, episode, onClose, onEpisode, others, onOther }: Props) {
  const shell = useRef<HTMLDivElement>(null)
  const sources = useRef({ list: [] as Source[], at: 0, searchedAgain: false })
  const job = useRef(0)
  const saveNow = useRef<(() => void) | null>(null)
  const [view, setView] = useState<View>({ kind: 'finding', episode })
  const [missing, setMissing] = useState<Missing | null>(null)
  const [player, setPlayer] = useState<YTPlayer | null>(null)
  const [state, setState] = useState<FrameState>('waiting')
  /** Playing without sound, because the phone refused it. */
  const [silent, setSilent] = useState(false)
  const [note, setNote] = useState('')
  const [looking, setLooking] = useState(false)
  const [online, setOnline] = useState(navigator.onLine)
  const { full, toggleFull, leave } = useFullScreen(shell)
  // With no episode to show, the ways to go on matter more than a big empty picture.
  useEffect(() => { if (missing) leave() }, [missing, leave])
  const [bars, setBars] = useState(true)
  const [voice, setVoice] = useState<Voice>(savedVoice)
  // A dub is looked for when the drama is known to have one, or when the viewer asks here.
  const [askedDub, setAskedDub] = useState(false)
  const wantDub = voice === 'dub' && (!!d.dub || askedDub)
  const hasNext = episode < d.totalEpisodes

  /* ---------- finding something to play ---------- */
  const show = useCallback((v: View) => { setPlayer(null); setSilent(false); setState('waiting'); setView(v) }, [])

  const playSource = useCallback((at: number) => {
    saveNow.current?.() // so the new upload starts exactly where this one is
    sources.current.at = at
    setMissing(null)
    show({ kind: 'playing', episode, source: sources.current.list[at], trailer: false, startAt: resumePoint(d.id, episode) })
  }, [show, d.id, episode])

  /** Says there is no full episode. The trailer never starts by itself: it would look like the same episode over and over. */
  const giveUp = useCallback((why: Missing) => {
    setMissing(why)
    show({ kind: 'stopped', episode, offline: !navigator.onLine })
  }, [show, episode])

  const playTrailer = useCallback(async () => {
    const mine = ++job.current
    setNote('')
    setLooking(true)
    const key = d.tmdbId || d.trailer ? await getTrailerKey(asTitle(d)) : null
    setLooking(false)
    if (job.current !== mine) return
    if (key) show({ kind: 'playing', episode, source: { key: `trailer:${key}`, videoId: key }, trailer: true, startAt: 0 })
    else setNote('There’s no official trailer that plays here.')
  }, [show, d, episode])

  const start = useCallback(async () => {
    const mine = ++job.current
    setNote('')
    setMissing(null)
    if (!navigator.onLine) return show({ kind: 'stopped', episode, offline: true })
    show({ kind: 'finding', episode })
    const r = await findEpisode(d, episode, { dub: wantDub })
    if (job.current !== mine) return
    sources.current = { list: r.sources, at: 0, searchedAgain: false }
    if (!r.sources.length) return giveUp(r.status === 'found' ? 'none' : r.status)
    playSource(0)
    if (wantDub && !r.sources[0].dub) setNote('No official English dub of this episode, so this is the original.')
  }, [show, playSource, giveUp, d, episode, wantDub])

  /** Moves to the next upload. When the current one can't play (`broken`), running out of uploads ends with saying so. */
  const tryNext = useCallback(async (broken: boolean) => {
    const s = sources.current
    if (s.at + 1 < s.list.length) return playSource(s.at + 1)
    const mine = ++job.current
    let why: Missing = 'none'
    if (!s.searchedAgain) {
      s.searchedAgain = true
      setLooking(true)
      const r = await findEpisode(d, episode, { dub: wantDub, more: true })
      setLooking(false)
      if (job.current !== mine) return
      const more = r.sources.filter((x) => !s.list.some((y) => y.key === x.key))
      if (more.length) { s.list = [...s.list, ...more]; return playSource(s.at + 1) }
      if (r.status !== 'found') why = r.status
    }
    if (broken) { setNote(''); giveUp(why) } else setNote('There’s no other official upload of this episode.')
  }, [playSource, giveUp, d, episode, wantDub])

  useEffect(() => {
    const jobs = job
    const id = setTimeout(() => void start())
    return () => { clearTimeout(id); jobs.current++ }
  }, [start])

  const onError = (e: FrameError) => {
    if (e === 'unreachable') return show({ kind: 'stopped', episode, offline: !navigator.onLine })
    if (view.kind !== 'playing') return
    if (view.trailer) { setNote('The trailer won’t play here.'); return show({ kind: 'stopped', episode, offline: false }) }
    setNote('That upload won’t play here, so Auri is trying another.')
    void tryNext(true)
  }

  /** The effect above starts again with the new voices, from the same place. */
  const choose = (v: Voice) => { saveNow.current?.(); saveVoice(v); setVoice(v); setAskedDub(v === 'dub') }

  /* ---------- progress ---------- */
  const watched = view.kind === 'playing' && !view.trailer ? view.episode : null
  useEffect(() => {
    if (!player || watched === null) return
    let at = 0
    let length = 0
    const look = () => { at = player.getCurrentTime?.() || at; length = player.getDuration?.() || length }
    const save = () => { if (at > 3 && length) saveEpisode(d.id, watched, at, length) }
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
  }, [player, watched, d.id])

  const onState = (s: FrameState) => {
    setState(s)
    if (s === 'playing') setNote('')
    if (s === 'paused') saveNow.current?.()
    if (s !== 'ended' || view.kind !== 'playing') return
    const length = player?.getDuration() ?? 0
    if (!view.trailer && length) saveEpisode(d.id, view.episode, length, length)
    // The effect above also saves on the way out, a second behind; both count as finished.
    show({ kind: 'ended', episode, trailer: view.trailer, left: !view.trailer && hasNext ? COUNTDOWN : null })
  }

  const left = view.kind === 'ended' ? view.left : null
  useEffect(() => {
    if (left === null) return
    const id = setTimeout(() => {
      if (left > 1) setView((v) => (v.kind === 'ended' ? { ...v, left: left - 1 } : v))
      else onEpisode(episode + 1)
    }, 1000)
    return () => clearTimeout(id)
  }, [left, episode, onEpisode])

  /* ---------- window ---------- */
  useEffect(() => {
    const f = () => setOnline(navigator.onLine)
    addEventListener('online', f)
    addEventListener('offline', f)
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { removeEventListener('online', f); removeEventListener('offline', f); document.body.style.overflow = before }
  }, [])

  // In full screen the bars fold away while playing. A tap on the picture pauses it, which brings them back.
  const playing = state === 'playing'
  const hide = useRef(0)
  const poke = useCallback(() => {
    setBars(true)
    clearTimeout(hide.current)
    hide.current = window.setTimeout(() => setBars(false), 3500)
  }, [])
  useEffect(() => { poke(); return () => clearTimeout(hide.current) }, [poke, full, playing])
  const barsShown = !full || bars || !playing || silent

  useEffect(() => {
    const k = (e: KeyboardEvent) => { poke(); if (e.key === 'Escape' && !document.fullscreenElement) { if (full) toggleFull(); else onClose() } }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [poke, full, toggleFull, onClose])

  /* ---------- what to say ---------- */
  const trailer = view.kind === 'playing' && view.trailer
  const spoken = view.kind === 'playing' && !view.trailer && !!view.source.dub
  const status = view.kind === 'stopped' ? note
    : !online ? 'You’re offline. Playback goes on when you’re back.'
    : note ? note
    : view.kind === 'finding' ? 'Looking for this episode on official channels…'
    : view.kind !== 'playing' ? ''
    : !player || state === 'buffering' ? 'Loading…'
    : state === 'waiting' ? 'Starting. Press play if it doesn’t begin by itself.'
    : silent ? 'Your phone started this without sound. Tap anywhere here to turn it on.'
    : trailer ? 'Playing the official trailer'
    : view.source.channel ? `${spoken ? 'English dub' : 'Original voices'}, from ${view.source.channel} on YouTube` : 'Playing from YouTube'

  const sites = (
    <div className="flex flex-wrap justify-center gap-2.5 sm:justify-start">
      {officialSites(d).map((s) => <a key={s.name} href={s.url} target="_blank" rel="noopener" className={PILL}>Watch on {s.name} <ExternalLink className="h-3.5 w-3.5 opacity-70" /></a>)}
    </div>
  )

  return createPortal(
    <motion.div ref={shell} role="dialog" aria-modal="true" aria-label={`${d.title}, episode ${episode}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }} onMouseMove={poke} onTouchStart={poke}
      className={`fixed inset-0 z-[60] flex flex-col bg-obsidian text-white ${full ? 'overflow-hidden' : 'overflow-y-auto'}`}>
      {barsShown && (
        <div className="flex shrink-0 items-center gap-3 px-3 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6">
          <button type="button" onClick={onClose} aria-label="Back" className="glass grid h-11 w-11 shrink-0 place-items-center rounded-full"><ArrowLeft className="h-5 w-5" /></button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm font-semibold sm:text-base">{d.title}</h1>
            <p className={`truncate text-xs ${full && silent ? 'font-semibold text-gold' : 'text-white/60'}`}>{full && silent ? 'Tap here to turn the sound on' : `Episode ${episode} of ${d.totalEpisodes}`}</p>
          </div>
          {full && d.dub && <button type="button" onClick={() => choose(wantDub ? 'original' : 'dub')} className={`${PILL} shrink-0`}><AudioLines className="h-4 w-4" /> {wantDub ? 'English dub' : 'Original voices'}</button>}
        </div>
      )}

      <div className={full ? 'relative min-h-0 flex-1 bg-black' : 'relative mx-auto aspect-video w-full max-w-[max(20rem,calc((100svh-15rem)*1.7778))] shrink-0 overflow-hidden bg-black sm:rounded-[18px]'}>
        {view.kind === 'playing' ? (
          <YouTubeFrame key={`${view.episode}:${view.source.key}`} source={view.source} startAt={view.startAt} title={`${d.title} ${view.trailer ? 'trailer' : `episode ${view.episode}`}`} onReady={setPlayer} onState={onState} onError={onError} onSound={(on) => setSilent(!on)} />
        ) : (
          <Screen drama={d}>
            {view.kind === 'finding' && <div role="status" className="flex flex-col items-center gap-3"><Loader2 className="h-9 w-9 animate-spin text-white/80" /><p className="text-sm text-white/70">Finding Episode {episode}</p></div>}
            {view.kind === 'stopped' && (
              <div className="flex max-w-md flex-col items-center gap-2 text-center">
                {view.offline && <WifiOff className="h-8 w-8 text-white/70" />}
                <h2 className="text-base font-semibold sm:text-lg">{view.offline ? 'You’re offline' : missing ? MISSING[missing].title : 'This video won’t play'}</h2>
                <p className="text-xs text-white/65 sm:text-sm">{view.offline ? 'Check your connection, then try again.' : missing ? MISSING[missing].text : 'YouTube didn’t answer. Try again, or try another upload.'}</p>
                <div className="mt-2 flex flex-wrap justify-center gap-2.5">
                  <button type="button" onClick={() => void start()} className="flex items-center gap-2 rounded-full bg-white px-5 py-2 text-sm font-semibold text-black"><RefreshCw className="h-4 w-4" /> Retry</button>
                  {missing && !view.offline && <button type="button" disabled={looking} onClick={() => void playTrailer()} className={PILL}><Play className="h-4 w-4" /> Watch the trailer</button>}
                </div>
              </div>
            )}
            {view.kind === 'ended' && (
              <div className="flex flex-col items-center gap-3 text-center">
                <p className="text-base font-semibold sm:text-xl" aria-live="polite">{view.trailer ? 'That was the trailer' : view.left !== null ? `Episode ${episode + 1} in ${view.left}` : hasNext ? `Episode ${episode} finished` : `You’ve finished ${d.title}`}</p>
                <div className="flex flex-wrap justify-center gap-2.5">
                  {hasNext && !view.trailer && <button type="button" onClick={() => onEpisode(episode + 1)} className="cta-led flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold"><Play className="h-4 w-4 fill-white" /> Play now</button>}
                  {view.left !== null
                    ? <button type="button" onClick={() => setView({ ...view, left: null })} className={PILL}>Cancel</button>
                    : <button type="button" onClick={() => void start()} className={PILL}><RotateCcw className="h-4 w-4" /> Watch again</button>}
                </div>
              </div>
            )}
          </Screen>
        )}
      </div>

      {/* Hidden, not removed, while folded away: it holds the keyboard shortcuts and the chosen speed and sound. */}
      <div className={`mx-auto w-full shrink-0 px-3 pt-3 sm:px-6 ${barsShown ? '' : 'hidden'} ${full ? 'pb-3' : 'max-w-6xl'}`}>
        <PlayerControls player={player} silent={silent} onLoud={() => setSilent(false)} playing={playing} full={full} onFull={toggleFull} onNext={hasNext ? () => onEpisode(episode + 1) : undefined} />
      </div>
      {!barsShown && (
        <button type="button" onClick={poke} aria-label="Show controls" className="grid h-5 w-full shrink-0 place-items-center bg-black text-white/50"><ChevronUp className="h-4 w-4" /></button>
      )}

      {!full && (
        <div className="mx-auto w-full max-w-6xl space-y-6 px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-4 sm:px-8">
          <div className="flex flex-wrap items-center gap-2.5">
            <p className="min-w-0 flex-1 basis-56 text-sm text-white/65" aria-live="polite">{status}</p>
            {view.kind !== 'finding' && view.kind !== 'stopped' && <button type="button" onClick={() => void start()} className={PILL}><RefreshCw className="h-4 w-4" /> Retry</button>}
            {(view.kind === 'playing' || (view.kind === 'stopped' && !view.offline)) && !missing && <button type="button" disabled={looking} onClick={() => void tryNext(view.kind === 'stopped')} className={PILL}>{looking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shuffle className="h-4 w-4" />} Try Another Source</button>}
          </div>
          {missing && (
            <div className="glass space-y-3 rounded-[24px] p-5">
              <h2 className="font-semibold">Where else to look</h2>
              {sites}
              {others.length > 0 && (
                <>
                  <h2 className="pt-3 font-semibold">These play in full right now</h2>
                  <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1 pt-2">{others.map((x) => <DramaCard key={x.id} drama={x} onOpen={onOther} />)}</div>
                </>
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2.5" role="group" aria-label="Voices">
            <span className="text-sm font-semibold">Voices</span>
            <Chip on={wantDub} onClick={() => choose('dub')}>English dub</Chip>
            <Chip on={!wantDub} onClick={() => choose('original')}>Original with subtitles</Chip>
          </div>
          <section aria-label="Episodes">
            <h2 className="mb-3 font-semibold">Episodes</h2>
            <EpisodeGrid drama={d} current={episode} onPlay={onEpisode} />
          </section>
        </div>
      )}
    </motion.div>,
    document.body,
  )
}

/** Fills the picture area while no YouTube video is in it. */
function Screen({ drama, children }: { drama: Drama; children: ReactNode }) {
  return (
    <>
      <Artwork title={asTitle(drama)} kind="backdrop" size="w780" eager className="absolute inset-0 h-full w-full opacity-30" />
      <div className="absolute inset-0 grid place-items-center overflow-y-auto p-4">{children}</div>
    </>
  )
}
