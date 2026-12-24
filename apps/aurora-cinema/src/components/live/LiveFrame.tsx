import { useEffect, useRef } from 'react'
import { loadYouTube, type YTPlayer } from '../../hooks/useYouTube'
import { withSound } from '../../lib/sound'
import type { Channel } from '../../lib/live/channels'

export type LiveState = 'loading' | 'playing' | 'paused'
/** off: the channel has nothing live, or doesn't allow playing here. unreachable: YouTube didn't answer. */
export type LiveError = 'off' | 'unreachable'

interface Props {
  channel: Channel
  onState: (s: LiveState) => void
  onError: (e: LiveError) => void
  onSound: (on: boolean) => void
}

const READY_WITHIN = 20_000

/** YouTube's own player, with its own controls, showing what the channel has live right now. Nothing is drawn over it. */
export function LiveFrame({ channel, onState, onError, onSound }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const on = useRef({ onState, onError, onSound })
  useEffect(() => { on.current = { onState, onError, onSound } })

  useEffect(() => {
    let gone = false
    let player: YTPlayer | null = null
    const mount = document.createElement('div')
    host.current!.replaceChildren(mount)
    const sound = withSound((yes) => on.current.onSound(yes))
    const timer = setTimeout(() => !gone && on.current.onError('unreachable'), READY_WITHIN)
    on.current.onState('loading')
    loadYouTube().then((YT) => {
      if (gone) return
      player = new YT.Player(mount, {
        width: '100%',
        height: '100%',
        videoId: 'live_stream',
        playerVars: {
          channel: channel.youtube, autoplay: 1, ...sound.vars, controls: 1, rel: 0, playsinline: 1, iv_load_policy: 3,
          modestbranding: 1, hl: 'en', origin: location.origin,
        },
        events: {
          onReady: (e: { target: YTPlayer }) => {
            if (gone) return
            clearTimeout(timer)
            const frame = host.current?.querySelector('iframe')
            if (frame) { frame.title = `${channel.name} live`; frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen' }
            sound.ready(e.target)
            e.target.playVideo()
          },
          onStateChange: (e: { data: number }) => {
            if (gone) return
            sound.state(e.data)
            if (e.data === 1) on.current.onState('playing')
            else if (e.data === 2) on.current.onState('paused')
          },
          onAutoplayBlocked: () => { if (!gone) sound.blocked() },
          // 153: YouTube refused this site. Anything else: nothing live now, or the owner doesn't allow it to play outside YouTube.
          onError: (e: { data: number }) => { if (!gone) on.current.onError(e.data === 153 ? 'unreachable' : 'off') },
        },
      })
    }).catch(() => { if (!gone) on.current.onError('unreachable') })
    return () => {
      gone = true
      clearTimeout(timer)
      sound.stop()
      try { player?.destroy() } catch { /* already gone */ }
    }
    // The parent gives each channel its own key, so this runs once per channel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return <div ref={host} className="absolute inset-0 [&>iframe]:h-full [&>iframe]:w-full" />
}
