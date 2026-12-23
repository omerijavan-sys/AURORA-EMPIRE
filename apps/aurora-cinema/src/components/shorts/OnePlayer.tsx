import { useEffect, useRef, type CSSProperties } from 'react'
import { loadYouTube, type YTPlayer } from '../../hooks/useYouTube'

export type PlayState = 'loading' | 'playing' | 'paused' | 'buffering' | 'ended'
interface Props {
  /** null: nothing to play here. */
  videoId: string | null
  startAt: number
  title: string
  /** Something is on top of the player, so it's stopped and hidden. */
  covered: boolean
  style: CSSProperties
  onPlayer: (p: YTPlayer | null) => void
  onState: (s: PlayState) => void
  onError: (what: 'video' | 'unreachable') => void
}

/** The feed's only YouTube player. It loads the next video in place, so there is never a second one and sound stays on once turned on.
 * Nothing is drawn over it: YouTube's terms don't allow that. Taps on it are YouTube's own play and pause. */
export function OnePlayer({ videoId, startAt, title, covered, style, onPlayer, onState, onError }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const player = useRef<YTPlayer | null>(null)
  const now = useRef({ videoId, startAt, covered, loaded: null as string | null })
  const on = useRef({ onPlayer, onState, onError })
  useEffect(() => { on.current = { onPlayer, onState, onError } })
  const reveal = (yes: boolean) => { if (host.current) host.current.style.opacity = yes ? '1' : '0' }

  const some = !!videoId
  useEffect(() => {
    if (!some) return
    let gone = false
    let made: YTPlayer | null = null
    const mount = document.createElement('div')
    host.current!.replaceChildren(mount)
    const first = videoId!
    Object.assign(now.current, { videoId, startAt })
    const late = setTimeout(() => on.current.onError('unreachable'), 20_000)
    loadYouTube().then((YT) => {
      if (gone) return
      now.current.loaded = first // if the feed has moved on since, onReady catches up
      made = new YT.Player(mount, {
        width: '100%', height: '100%', videoId: first,
        playerVars: { autoplay: 1, mute: 1, controls: 0, rel: 0, playsinline: 1, iv_load_policy: 3, disablekb: 1, fs: 0, origin: location.origin, start: Math.floor(startAt) },
        events: {
          onReady: (e: { target: YTPlayer }) => {
            if (gone) return
            clearTimeout(late)
            player.current = e.target
            on.current.onPlayer(e.target)
            const n = now.current
            if (n.videoId && n.videoId !== n.loaded) { n.loaded = n.videoId; e.target.loadVideoById(n.videoId, n.startAt) }
            else if (n.covered || !n.videoId) e.target.pauseVideo()
            else e.target.playVideo()
          },
          onStateChange: (e: { data: number }) => {
            if (gone) return
            if (e.data === 1 && (now.current.covered || !now.current.videoId || document.hidden)) made?.pauseVideo()
            if (e.data === 1 || e.data === 2) reveal(true)
            on.current.onState(({ 0: 'ended', 1: 'playing', 2: 'paused', 3: 'buffering' } as Record<number, PlayState>)[e.data] ?? 'loading')
          },
          onError: (e: { data: number }) => { if (!gone) on.current.onError(e.data === 153 ? 'unreachable' : 'video') },
        },
      })
    }).catch(() => { if (!gone) on.current.onError('unreachable') })
    return () => {
      gone = true
      clearTimeout(late)
      player.current = null
      now.current.loaded = null
      on.current.onPlayer(null)
      try { made?.destroy() } catch { /* already gone */ }
    }
    // Only made once; later videos are loaded into it below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [some])

  // The picture underneath shows until the video does. After a moment YouTube shows anyway, so its own play button can be used.
  useEffect(() => {
    Object.assign(now.current, { videoId, startAt })
    reveal(false)
    const id = setTimeout(() => reveal(true), 2500)
    const p = player.current
    if (p && !videoId) p.pauseVideo()
    else if (p && videoId !== now.current.loaded) { now.current.loaded = videoId; on.current.onState('loading'); p.loadVideoById(videoId!, startAt) }
    else if (p) { p.seekTo(startAt, true); p.playVideo() }
    return () => clearTimeout(id)
    // startAt belongs to the video: a new one alone must not restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId])

  useEffect(() => {
    const before = now.current.covered
    now.current.covered = covered
    if (before === covered) return
    if (covered) player.current?.pauseVideo(); else if (now.current.videoId) player.current?.playVideo()
  }, [covered])
  useEffect(() => {
    let was = false
    const f = () => {
      if (document.hidden) { was = player.current?.getPlayerState?.() === 1; player.current?.pauseVideo() }
      else if (was && !now.current.covered) player.current?.playVideo()
    }
    document.addEventListener('visibilitychange', f)
    return () => document.removeEventListener('visibilitychange', f)
  }, [])
  useEffect(() => { const f = host.current?.querySelector('iframe'); if (f) f.title = title })

  return <div ref={host} data-player style={{ ...style, visibility: covered || !videoId ? 'hidden' : 'visible' }} className="absolute overflow-hidden rounded-[18px] bg-black opacity-0 [&>iframe]:h-full [&>iframe]:w-full" />
}
