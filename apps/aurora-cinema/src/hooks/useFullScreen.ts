import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

const PHONE = '(pointer: coarse) and (max-width: 600px), (pointer: coarse) and (max-height: 600px)'
const PHONE_SIDEWAYS = '(pointer: coarse) and (orientation: landscape) and (max-height: 600px)'
const onPhone = () => matchMedia(PHONE).matches

/**
 * Full screen for a player. On a phone it starts by itself and turns the picture sideways, so the video is as big as the screen.
 * Where a page can't do that (iPhones), turning the phone sideways fills the window instead.
 */
export function useFullScreen(shell: RefObject<HTMLElement | null>) {
  const [real, setReal] = useState(false)
  const [filled, setFilled] = useState(false)
  const [sideways, setSideways] = useState(() => matchMedia(PHONE_SIDEWAYS).matches)
  const [left, setLeft] = useState(false) // left full screen while the phone is still sideways
  const full = real || filled || (sideways && !left)

  const wanted = useRef(false) // going full screen takes a moment, in which it may have been called off
  const enter = useCallback(async () => {
    wanted.current = true
    try {
      await shell.current?.requestFullscreen?.()
      if (!wanted.current && document.fullscreenElement) { void document.exitFullscreen().catch(() => {}); return true }
      if (!document.fullscreenElement) return false
      await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape').catch(() => { /* this screen can't be turned */ })
      return true
    } catch { return false }
  }, [shell])

  const leave = useCallback(() => {
    wanted.current = false
    setFilled(false)
    setLeft(true)
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
  }, [])

  const toggleFull = useCallback(() => {
    if (full) return leave()
    setLeft(false)
    void enter().then((ok) => { if (!ok) setFilled(true) })
  }, [full, enter, leave])

  const began = useRef(false)
  useEffect(() => {
    if (began.current) return
    began.current = true
    if (onPhone()) void enter() // follows the tap on the episode; without one the browser says no and nothing changes
  }, [enter])

  useEffect(() => {
    const changed = () => { setReal(!!document.fullscreenElement); if (!document.fullscreenElement) setFilled(false) }
    const turn = matchMedia(PHONE_SIDEWAYS)
    const turned = () => { setSideways(turn.matches); if (!turn.matches) setLeft(false) }
    document.addEventListener('fullscreenchange', changed)
    turn.addEventListener('change', turned)
    return () => {
      document.removeEventListener('fullscreenchange', changed)
      turn.removeEventListener('change', turned)
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    }
  }, [])

  return { full, toggleFull, leave }
}
