import { useCallback, useEffect, useRef, useState } from 'react'

/** In the Android app, tells it which way up full screen should be. */
const app = () => (window as unknown as { AuriScreen?: { upright: (yes: boolean) => void } }).AuriScreen
const PHONE = '(pointer: coarse) and (max-width: 600px), (pointer: coarse) and (max-height: 600px)'
type Lockable = { lock?: (o: string) => Promise<void>; unlock?: () => void }

/** Real full screen for the reel on a phone: no browser bars, upright for upright dramas and sideways for widescreen ones.
 * iPhones don't let a page do this; there the reel fills the page, and the viewer turns the phone. */
export function useScreen(wide: boolean) {
  const [full, setFull] = useState(() => !!document.fullscreenElement)
  const [phone] = useState(() => matchMedia(PHONE).matches)
  const want = useRef(wide)
  const [refused, setRefused] = useState(false)
  const turn = useCallback(async () => {
    app()?.upright(!want.current)
    try { await (screen.orientation as unknown as Lockable).lock?.(want.current ? 'landscape' : 'portrait') } catch { /* this screen can't be turned */ }
  }, [])
  const enter = useCallback(async () => {
    app()?.upright(!want.current)
    try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); await turn() } catch { setRefused(true) }
  }, [turn])
  const leave = useCallback(() => {
    try { (screen.orientation as unknown as Lockable).unlock?.() } catch { /* wasn't locked */ }
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
  }, [])

  useEffect(() => { want.current = wide; if (document.fullscreenElement) void turn() }, [wide, turn])
  // Follows the tap that picked the drama. Without one the browser refuses, and nothing changes.
  const began = useRef(false)
  useEffect(() => { if (phone && !began.current) { began.current = true; if (typeof document.documentElement.requestFullscreen === 'function') void enter(); else setRefused(true) } }, [phone, enter])
  useEffect(() => {
    const f = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', f)
    return () => { document.removeEventListener('fullscreenchange', f); leave() }
  }, [leave])
  return { phone, full, refused, toggle: () => { if (full) leave(); else void enter() } }
}
