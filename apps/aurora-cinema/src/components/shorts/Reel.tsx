import { ArrowDown, ArrowLeft, ArrowUp, Bookmark, Check, Ellipsis, Flag, Heart, ListVideo, Loader2, Maximize, MessageCircle, Minimize, Pause, Play, Plus, Share2, SkipForward, Volume2, VolumeX } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { YTPlayer } from '../../hooks/useYouTube'
import { badgeOf, CATEGORIES, clock, getSeries, isDubbed, isWhole, labelOf, type ShortVideo, viewsOf } from '../../lib/shorts/api'
import type { useMine } from '../../lib/shorts/mine'
import { placeOf, savePlace } from '../../lib/shorts/places'
import type { Feed } from './Browse'
import { OnePlayer, type PlayState } from './OnePlayer'
import { Note, Round } from './parts'
import { CommentsSheet, EpisodesSheet, ReportSheet, Sheet } from './Sheets'
import { useScreen } from './useScreen'

interface Props {
  feed: Feed
  /** The drama that was picked. */
  start: string
  /** Where it was left, when it was opened from a list that knows. */
  startAt?: number
  mine: ReturnType<typeof useMine>
  toast: string
  covered: boolean
  say: (text: string) => void
  onToggle: (list: 'likes' | 'saves' | 'follows', key: string) => void
  onShare: (v: ShortVideo) => void
  onBack: () => void
}
/* The player gets the whole screen except one strip for the buttons: YouTube's terms don't allow anything on top of it.
 * On most phones an upright video is as wide as the screen, and the strip only takes what is left under it. */
const STRIP = 68
/** With this much room the title fits too. */
const TITLED = 108
const PANEL = 340
const LOAD_AHEAD = 6

export function Reel({ feed, start, startAt: opened, mine, toast, covered, say, onToggle, onShare, onBack }: Props) {
  const { videos, setVideos, status, more } = feed
  const root = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [active, setActive] = useState(() => Math.max(0, videos.findIndex((x) => x.videoId === start)))
  const here = useRef(active)
  useEffect(() => { here.current = active })
  const v = videos[active] as ShortVideo | undefined
  const wide = !!v?.wide
  const screen = useScreen(wide)

  useLayoutEffect(() => {
    const el = root.current!
    const measure = () => {
      const s = getComputedStyle(el)
      setSize({ w: el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight), h: el.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom) })
    }
    measure()
    const o = new ResizeObserver(measure)
    o.observe(el)
    return () => o.disconnect()
  }, [])

  /* ---------- playing ---------- */
  const [player, setPlayer] = useState<YTPlayer | null>(null)
  const [state, setState] = useState<PlayState>('loading')
  const [sound, setSound] = useState(false)
  const [unreachable, setUnreachable] = useState(false)
  const [sheet, setSheet] = useState<null | 'episodes' | 'comments' | 'report' | 'more'>(null)
  const [watchedLong, setWatchedLong] = useState<string | null>(null)
  const [ending, setEnding] = useState<string | null>(null)
  const finished = useRef(new Set<string>())
  const firstAt = useRef(opened)
  const saved = v ? (v.videoId === start && firstAt.current !== undefined ? firstAt.current : isWhole(v) && !finished.current.has(v.videoId) ? placeOf(v.videoId) : 0) : 0

  // Browsers only start a video by itself without sound. After a tap in Auri sound is allowed on most phones, so it comes on
  // by itself; where the phone answers by pausing the video, it goes on without sound.
  const wantSound = useRef(navigator.userActivation?.hasBeenActive ?? false)
  const trying = useRef(false)
  const setLoud = useCallback((yes: boolean) => { if (!player) return; if (yes) { player.unMute(); player.setVolume(100) } else player.mute(); setSound(yes) }, [player])
  const toggleSound = () => { wantSound.current = false; setLoud(!sound) }
  const togglePlay = useCallback(() => { trying.current = false; if (player) { if (state === 'playing') player.pauseVideo(); else player.playVideo() } }, [player, state])
  const onState = (s: PlayState) => {
    setState(s)
    if (s === 'playing' && wantSound.current) {
      wantSound.current = false
      trying.current = true
      setLoud(true)
      setTimeout(() => { trying.current = false }, 1000)
    } else if (s === 'paused' && trying.current && !document.hidden) { trying.current = false; setLoud(false); player?.playVideo() }
    if (s !== 'ended' || !player || !v) return
    finished.current.add(v.videoId)
    mine.watch(v.videoId, 0, true)
    if (isWhole(v)) { savePlace(v.videoId, 0); goTo(active + 1) } else { setEnding(v.videoId); player.seekTo(0, true); player.playVideo() } // round again
  }
  const removed = useRef(false)
  const onError = (what: 'video' | 'unreachable') => {
    if (what === 'unreachable') return setUnreachable(true)
    // It can't play here (removed, or blocked in this country): the next one takes its place.
    if (v) { if (v.videoId === start) say('That drama won’t play here, so here’s another.'); removed.current = true; setVideos((all) => all.filter((x) => x.videoId !== v.videoId)) }
  }

  const id = v?.videoId
  const whole = !!v && isWhole(v)
  const watch = mine.watch
  useEffect(() => {
    if (!player || !id) return
    const over = finished.current
    let at = 0
    let length = 0
    const look = () => { if (player.getPlayerState?.() === 1) { at = player.getCurrentTime() || at; length = player.getDuration() || length } }
    let done = false
    const save = () => {
      if (at <= 3 || !length || done) return
      const end = over.has(id) || at / length > (whole ? 0.97 : 0.92)
      watch(id, at, end)
      if (whole) savePlace(id, end ? 0 : at)
    }
    let n = 0
    const t = setInterval(() => {
      look()
      if (at > 4) setWatchedLong(id)
      if (length && at / length > 0.85) setEnding(id)
      if (++n % 20 === 0) save()
    }, 500)
    const away = () => { look(); save() }
    const hidden = () => { if (document.hidden) save() } // the player is already paused by then
    addEventListener('pagehide', away)
    document.addEventListener('visibilitychange', hidden)
    return () => { clearInterval(t); removeEventListener('pagehide', away); document.removeEventListener('visibilitychange', hidden); save(); done = true }
  }, [player, id, whole, watch])

  /* ---------- the shape of it ---------- */
  const desk = size.w >= 860 && size.h > 500
  const lying = !desk && size.w > size.h && size.h <= 500
  // Held sideways, the strip folds away while playing. A tap on the picture pauses it, which brings the strip back.
  const [fresh, setFresh] = useState(true)
  useEffect(() => { setFresh(true); const t = setTimeout(() => setFresh(false), 4000); return () => clearTimeout(t) }, [id, lying])
  const spare = Math.floor(size.h - (size.w * 16) / 9)
  const strip = desk ? 0 : lying ? (fresh || state !== 'playing' || toast || sheet ? STRIP : 0) : wide || spare >= TITLED ? Math.max(TITLED, Math.min(132, spare)) : Math.max(STRIP, spare)
  const boxH = Math.max(0, size.h - strip)
  const shape = wide ? 16 / 9 : 9 / 16
  const boxW = desk ? Math.floor(Math.min(size.w - PANEL - 48, size.h * shape)) : size.w
  const boxX = desk ? Math.max(0, Math.floor((size.w - PANEL - boxW) / 2)) : 0

  /* ---------- where we are ---------- */
  // Turning the phone, or the strip folding away, keeps the same drama in place.
  useLayoutEffect(() => { scroller.current?.scrollTo({ top: here.current * boxH, behavior: 'instant' }) }, [boxH])
  // Taking a video out would make the browser jump to an older one, so the place is put back.
  useLayoutEffect(() => {
    if (!removed.current) return
    removed.current = false
    const el = scroller.current
    el?.scrollTo({ top: here.current * el.clientHeight, behavior: 'instant' })
  }, [videos])
  const settle = useRef(0)
  const onScroll = () => {
    clearTimeout(settle.current)
    settle.current = window.setTimeout(() => { const el = scroller.current; if (el && el.clientHeight) setActive(Math.round(el.scrollTop / el.clientHeight)) }, 110)
  }
  useEffect(() => () => clearTimeout(settle.current), [])
  const goTo = useCallback((i: number) => {
    const el = scroller.current
    if (!el || i < 0) return
    el.scrollTo({ top: i * el.clientHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  }, [])
  useEffect(() => { if (status === 'idle' && active >= videos.length - LOAD_AHEAD) void more() }, [active, videos.length, status, more])
  const told = useRef(false)
  useEffect(() => { if (wide && screen.phone && screen.refused && !lying && !told.current) { told.current = true; say('Turn your phone sideways for the biggest picture.') } }, [wide, screen.phone, screen.refused, lying, say])

  /* ---------- episodes ---------- */
  const [next, setNext] = useState<{ of: string; v: ShortVideo } | null>(null)
  /** Puts `add` right after the drama on screen. */
  const insert = useCallback((after: string, add: ShortVideo[]) => setVideos((all) => {
    const at = all.findIndex((x) => x.videoId === after)
    if (at < 0) return all
    const before = all.slice(0, at + 1)
    const extra = add.filter((x) => !before.some((y) => y.videoId === x.videoId))
    return [...before, ...extra, ...all.slice(at + 1).filter((x) => !extra.some((y) => y.videoId === x.videoId))]
  }), [setVideos])
  // Once someone stays with an episode, the one after it is found and becomes the next swipe.
  const follow = v && v.episode !== null && watchedLong === v.videoId ? v : null
  useEffect(() => {
    if (!follow) return
    let alive = true
    getSeries(follow.videoId).then((s) => {
      const n = s.episodes[s.episodes.findIndex((x) => x.videoId === follow.videoId) + 1]
      if (!alive || !n || s.episodes.every((x) => x.videoId !== follow.videoId)) return
      setNext({ of: follow.videoId, v: n })
      insert(follow.videoId, [n])
    }, () => { /* the feed simply goes on */ })
    return () => { alive = false }
  }, [follow, insert])
  const nextUp = v && next?.of === v.videoId && ending === v.videoId ? next.v : null
  const [jump, setJump] = useState<string | null>(null)
  useEffect(() => {
    if (!jump) return
    const i = videos.findIndex((x) => x.videoId === jump)
    setJump(null)
    if (i >= 0) goTo(i)
  }, [jump, videos, goTo])
  const playEpisode = (e: ShortVideo, series: ShortVideo[]) => {
    setSheet(null)
    if (!v || e.videoId === v.videoId) return
    const from = series.findIndex((x) => x.videoId === e.videoId)
    insert(v.videoId, [e, ...(from >= 0 ? series.slice(from + 1, from + 2) : [])])
    setJump(e.videoId)
  }

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (covered || (e.target as HTMLElement)?.tagName === 'INPUT') return
      if (e.key === 'Escape') { if (sheet) setSheet(null); else onBack() }
      if (sheet) return
      if (e.key === 'ArrowDown') { e.preventDefault(); goTo(active + 1) }
      if (e.key === 'ArrowUp') { e.preventDefault(); goTo(active - 1) }
      if (e.key === ' ' && (e.target as HTMLElement)?.tagName !== 'BUTTON') { e.preventDefault(); togglePlay() }
    }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [covered, sheet, active, goTo, togglePlay, onBack])

  /* ---------- buttons ---------- */
  const liked = !!v && mine.likes.includes(v.videoId)
  const kept = !!v && mine.saves.includes(v.videoId)
  const label = v ? labelOf(v.category) : null
  const followed = !!v && mine.follows.includes(v.category)
  const badge = v && (badgeOf(v) ?? (isDubbed(v) ? 'English dub' : null))
  const back = <Round label="Back" onClick={onBack}><ArrowLeft className="h-6 w-6" /></Round>
  const playButton = <Round label={state === 'playing' ? 'Pause' : 'Play'} onClick={togglePlay}>{state === 'playing' ? <Pause className="h-6 w-6 fill-white" /> : <Play className="h-6 w-6 fill-white" />}</Round>
  const soundButton = sound ? <Round label="Mute" onClick={toggleSound}><Volume2 className="h-6 w-6" /></Round>
    : <button type="button" aria-label="Sound on" onClick={toggleSound} className="grid h-11 w-11 shrink-0 place-items-center"><span className="grid h-9 w-9 place-items-center rounded-full bg-white text-black"><VolumeX className="h-5 w-5" /></span></button>
  const like = <Round label="Like" on={liked} onClick={() => v && onToggle('likes', v.videoId)}><Heart className={`h-6 w-6 ${liked ? 'fill-crimson text-crimson' : ''}`} /></Round>
  const save = <Round label="Save" on={kept} onClick={() => v && onToggle('saves', v.videoId)}><Bookmark className={`h-6 w-6 ${kept ? 'fill-gold text-gold' : ''}`} /></Round>
  const list = <Round label="Episodes" onClick={() => setSheet('episodes')}><ListVideo className="h-6 w-6" /></Round>
  const onward = nextUp
    ? <button type="button" aria-label="Next Episode" title="Next Episode" onClick={() => playEpisode(nextUp, [])} className="cta-led grid h-10 w-11 shrink-0 place-items-center rounded-full"><SkipForward className="h-5 w-5 fill-white" /></button>
    : <Round label="Next" onClick={() => goTo(active + 1)}><ArrowDown className="h-6 w-6" /></Round>
  const followButton = v && label && v.category !== CATEGORIES[0].id && (
    <button type="button" aria-pressed={followed} aria-label={`Follow ${label}`} onClick={() => onToggle('follows', v.category)} className="flex shrink-0 items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold">{followed ? <><Check className="h-3.5 w-3.5 text-emerald-300" /> Following {label}</> : <><Plus className="h-3.5 w-3.5" /> Follow {label}</>}</button>
  )
  const fullButton = (screen.phone || !!document.documentElement.requestFullscreen) && <Extra label={screen.full ? 'Leave full screen' : 'Full screen'} icon={screen.full ? <Minimize /> : <Maximize />} onClick={() => { setSheet(null); screen.toggle() }} />
  const extras = v && (
    <div className="grid grid-cols-2 gap-2">
      <Extra label="Share" icon={<Share2 />} onClick={() => { setSheet(null); onShare(v) }} />
      <Extra label="Comments" icon={<MessageCircle />} onClick={() => setSheet('comments')} />
      <Extra label="Previous" icon={<ArrowUp />} disabled={active === 0} onClick={() => { setSheet(null); goTo(active - 1) }} />
      <Extra label="Report" icon={<Flag />} onClick={() => setSheet('report')} />
      {fullButton}
    </div>
  )
  const about = v && (
    <>
      <h2 className="text-base font-semibold leading-snug">{v.title}</h2>
      <a href={`https://www.youtube.com/watch?v=${v.videoId}`} target="_blank" rel="noopener" className="block text-xs text-white/65">{[v.channel.trim(), viewsOf(v.views), 'YouTube'].filter(Boolean).join(' · ')}</a>
      <div className="flex flex-wrap items-center gap-2">{badge && <span className="rounded-full bg-gold px-2.5 py-1 text-xs font-bold text-black">{badge}</span>}{followButton}</div>
    </>
  )
  const progress = v && <Progress key={v.videoId} player={player} length={v.duration} />
  const message = <p role="status" className={`pointer-events-none absolute inset-x-3 top-0 z-10 mx-auto max-w-sm rounded-full bg-white px-4 py-2.5 text-center text-xs font-semibold text-black transition-opacity ${toast ? '' : 'opacity-0'}`}>{toast}</p>

  const last = active >= videos.length
  return (
    <div ref={root} data-reel className="absolute inset-0 z-10 overflow-hidden bg-black pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)] text-white">
      <div className="relative h-full">
        <div ref={scroller} onScroll={onScroll} tabIndex={-1} style={{ height: boxH }} className="no-scrollbar relative snap-y snap-mandatory overflow-y-auto overscroll-contain outline-none [overflow-anchor:none]">
          {videos.map((x, i) => (
            <article key={x.videoId} aria-label={x.title} aria-hidden={i !== active} inert={i !== active} style={{ height: boxH }} className="relative w-full snap-start snap-always">
              {Math.abs(i - active) <= 2 && boxH > 0 && <div style={{ left: boxX, width: boxW, height: boxH }} className="absolute grid place-items-center"><img src={x.thumbnail} alt="" className={x.wide ? 'aspect-video max-h-full w-full object-cover' : 'aspect-[9/16] max-h-full max-w-full object-cover'} /></div>}
            </article>
          ))}
          <div style={{ height: boxH }} className="grid w-full snap-start snap-always place-items-center p-8">
            {status === 'loading' || status === 'idle' ? <Loader2 aria-label="Loading more" className="h-8 w-8 animate-spin text-white/60" />
              : status === 'failed' ? <Note text="The next dramas couldn’t be loaded." button="Retry" onClick={() => void more()} />
                : <Note text="That’s everything in this list." button="Pick another drama" onClick={onBack} />}
          </div>
          {boxH > 0 && <OnePlayer videoId={id ?? null} startAt={saved} title={v?.title ?? 'Micro drama'} covered={covered || !!sheet || last || unreachable} style={{ left: boxX, top: active * boxH, width: boxW, height: boxH }} onPlayer={setPlayer} onState={onState} onError={onError} />}
        </div>
        {unreachable && <div role="alert" className="absolute inset-0 z-10 grid place-items-center bg-black p-8"><Note text="YouTube’s player didn’t answer. Check your connection." button="Retry" onClick={() => location.reload()} /></div>}

        {desk ? (
          <aside style={{ width: PANEL, left: Math.min(size.w - PANEL, boxX + boxW + 24) }} className="absolute inset-y-0 z-20 flex flex-col justify-end gap-4 overflow-y-auto px-4 py-6">
            <div className="mb-auto">{back}</div>
            {about}
            {progress}
            <div className="flex items-center justify-between">{playButton}{soundButton}{like}{save}{list}{onward}</div>
            {extras}
            <div className="relative h-12 shrink-0">{message}</div>
          </aside>
        ) : (
          <div data-strip style={{ height: strip }} className="relative z-20 flex flex-col justify-end overflow-hidden px-1.5">
            {v && strip >= TITLED && (
              <button type="button" onClick={() => setSheet('more')} className="flex min-h-0 flex-1 items-center gap-2 px-2 text-left">
                {badge && <span className="shrink-0 rounded-md bg-gold px-1.5 py-0.5 text-[10px] font-bold text-black">{badge}</span>}
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{v.title}</span>
              </button>
            )}
            {progress}
            <div className="flex h-12 shrink-0 items-center justify-between">
              {back}{v && <>{playButton}{soundButton}{like}{save}{list}<Round label="More" onClick={() => setSheet('more')}><Ellipsis className="h-6 w-6" /></Round>{onward}</>}
            </div>
            {message}
          </div>
        )}
      </div>

      {sheet === 'more' && v && <Sheet title="This drama" onClose={() => setSheet(null)}><div className="space-y-3 pb-2">{about}{extras}</div></Sheet>}
      {sheet === 'episodes' && v && <EpisodesSheet video={v} onPick={playEpisode} onClose={() => setSheet(null)} />}
      {sheet === 'comments' && v && <CommentsSheet video={v} onClose={() => setSheet(null)} />}
      {sheet === 'report' && v && <ReportSheet video={v} onDone={() => { setSheet(null); say('Thanks. The report was sent.') }} onClose={() => setSheet(null)} />}
    </div>
  )
}

function Extra({ label, icon, disabled, onClick }: { label: string; icon: ReactNode; disabled?: boolean; onClick: () => void }) {
  return <button type="button" disabled={disabled} onClick={onClick} className="flex items-center gap-2.5 rounded-[14px] bg-white/[0.08] px-3.5 py-2.5 text-left text-sm font-medium hover:bg-white/15 disabled:opacity-40 [&>svg]:h-5 [&>svg]:w-5 [&>svg]:shrink-0">{icon} {label}</button>
}
function Progress({ player, length }: { player: YTPlayer | null; length: number }) {
  const [at, setAt] = useState(0)
  useEffect(() => { const t = setInterval(() => setAt(player?.getCurrentTime?.() ?? 0), 250); return () => clearInterval(t) }, [player])
  const total = player?.getDuration?.() || length
  return (
    <div className="flex h-5 shrink-0 items-center gap-2 px-2 text-[11px] tabular-nums text-white/75">
      <input type="range" aria-label="Seek" aria-valuetext={`${clock(at)} of ${clock(total)}`} min={0} max={total} step={0.1} value={Math.min(at, total)} onChange={(e) => { const s = Number(e.target.value); setAt(s); player?.seekTo(s, true) }} className="h-1 min-w-0 flex-1 cursor-pointer accent-crimson" />
      <span>{clock(at)} / {clock(total)}</span>
    </div>
  )
}
