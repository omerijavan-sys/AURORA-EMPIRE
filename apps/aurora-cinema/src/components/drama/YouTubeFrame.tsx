import { useEffect, useRef } from 'react'
import { loadYouTube, type YTPlayer } from '../../hooks/useYouTube'
import { withSound } from '../../lib/sound'
import type { Source } from '../../lib/drama/types'

export type FrameState = 'playing' | 'paused' | 'buffering' | 'ended' | 'waiting'
/** video: YouTube won't play this one here. unreachable: YouTube itself didn't answer. */
export type FrameError = 'video' | 'unreachable'

interface Props {
  source: Source
  startAt: number
  title: string
  onReady: (p: YTPlayer) => void
  onState: (s: FrameState) => void
  onError: (e: FrameError) => void
  /** Given: where the phone refuses sound, it starts silently instead of not at all, and this says so. See lib/sound. */
  onSound?: (on: boolean) => void
}

const STATES: Record<number, FrameState> = { [-1]: 'waiting', 0: 'ended', 1: 'playing', 2: 'paused', 3: 'buffering', 5: 'waiting' }
const READY_WITHIN = 20_000

/** YouTube's own player with its controls off. Nothing is ever drawn over it: YouTube's terms don't allow that. */
export function YouTubeFrame({ source, startAt, title, onReady, onState, onError, onSound }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const on = useRef({ onReady, onState, onError, onSound })
  useEffect(() => { on.current = { onReady, onState, onError, onSound } })

  useEffect(() => {
    let gone = false
    let player: YTPlayer | null = null
    const mount = document.createElement('div')
    host.current!.replaceChildren(mount)
    const sound = on.current.onSound ? withSound((yes) => on.current.onSound?.(yes)) : null
    const timer = setTimeout(() => !gone && on.current.onError('unreachable'), READY_WITHIN)
    loadYouTube().then((YT) => {
      if (gone) return
      player = new YT.Player(mount, {
        width: '100%',
        height: '100%',
        ...(source.videoId ? { videoId: source.videoId } : {}),
        playerVars: {
          autoplay: 1, ...sound?.vars, controls: 0, rel: 0, playsinline: 1, iv_load_policy: 3, disablekb: 1, fs: 0, cc_load_policy: 1, cc_lang_pref: 'en', hl: 'en',
          origin: location.origin, start: Math.floor(startAt),
          ...(source.playlist ? { listType: 'playlist', list: source.playlist.id, index: source.playlist.index } : {}),
        },
        events: {
          onReady: (e: { target: YTPlayer }) => {
            if (gone) return
            clearTimeout(timer)
            const frame = host.current?.querySelector('iframe')
            if (frame) frame.title = title
            on.current.onReady(e.target)
            sound?.ready(e.target)
            e.target.playVideo()
          },
          onStateChange: (e: { data: number }) => { if (!gone) { on.current.onState(STATES[e.data] ?? 'waiting'); sound?.state(e.data) } },
          onAutoplayBlocked: () => { if (!gone) sound?.blocked() },
          // 2, 5, 100, 101, 150: bad, removed or not embeddable. 153: YouTube refused this site, so other videos would fail too.
          onError: (e: { data: number }) => { if (!gone) on.current.onError(e.data === 153 ? 'unreachable' : 'video') },
        },
      })
    }).catch(() => { if (!gone) on.current.onError('unreachable') })
    return () => {
      gone = true
      clearTimeout(timer)
      sound?.stop()
      try { player?.destroy() } catch { /* already gone */ }
    }
    // The parent gives each source its own key, so this runs once per video.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return <div ref={host} className="absolute inset-0 [&>iframe]:h-full [&>iframe]:w-full" />
}
