import { RefreshCw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { refresh } from '../lib/refresh'

const PULL = 72
const MAX = 110
const SPIN = 700
/** Players and open sheets are left alone: a pull there mustn't stop what is being watched or read. */
const NOT_HERE = '[role=dialog], [data-reel], input[type=range]'

/** Pull any page down from its top to refresh it. */
export function PullToRefresh() {
  const badge = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState(false)
  const [text, setText] = useState('')

  useEffect(() => {
    let from: { x: number; y: number } | null = null
    let pulled = 0
    let going = false
    let working = false
    const place = (y: number, smooth: boolean) => {
      const b = badge.current
      if (!b) return
      b.style.transition = smooth ? 'transform .25s ease, opacity .25s ease' : 'none'
      b.style.transform = `translate(-50%, ${y - 56}px)`
      b.style.opacity = String(Math.min(1, y / (PULL * 0.6)))
      const icon = b.querySelector('svg')
      if (icon) icon.style.transform = `rotate(${y * 3}deg)`
      b.dataset.ready = String(y >= PULL)
    }
    const start = (e: TouchEvent) => {
      from = null
      going = false
      const at = e.target as Element | null
      if (working || e.touches.length !== 1 || !at?.closest || at.closest(NOT_HERE)) return
      const own = at.closest('[data-browse]') // Micro Drama scrolls by itself
      if ((own ? own.scrollTop : scrollY) > 0 || (!own && at.closest('[aria-label="Micro Drama"]'))) return
      from = { x: e.touches[0].clientX, y: e.touches[0].clientY }
    }
    const move = (e: TouchEvent) => {
      if (!from) return
      if (e.touches.length !== 1) return end(true)
      const x = e.touches[0].clientX - from.x
      const y = e.touches[0].clientY - from.y
      if (!going) {
        if (Math.hypot(x, y) < 10) return
        if (y <= Math.abs(x) * 1.2) { from = null; return } // sideways through a row, or up the page
        going = true
      }
      if (e.cancelable && !passive) e.preventDefault()
      pulled = Math.min(MAX, Math.max(0, y - 10) * 0.5)
      place(pulled, false)
    }
    const end = (cancel: boolean) => {
      const far = pulled
      const was = going
      from = null
      going = false
      pulled = 0
      if (!was) return
      if (cancel || far < PULL) return place(0, true)
      if (!navigator.onLine) {
        place(0, true)
        setText('You’re offline, so this can’t be refreshed.')
        setTimeout(() => setText(''), 3000)
        return
      }
      working = true
      setBusy(true)
      place(PULL, true)
      void Promise.all([refresh(), new Promise((r) => setTimeout(r, SPIN))]).finally(() => { working = false; setBusy(false); place(0, true) })
    }
    // iPhones bounce the page unless the move is stopped. Elsewhere index.css does that, and scrolling stays smooth.
    const passive = !('ongesturestart' in window)
    const lift = () => end(false)
    const stop = () => end(true)
    document.addEventListener('touchstart', start, { passive: true })
    document.addEventListener('touchmove', move, { passive })
    document.addEventListener('touchend', lift)
    document.addEventListener('touchcancel', stop)
    return () => {
      document.removeEventListener('touchstart', start)
      document.removeEventListener('touchmove', move)
      document.removeEventListener('touchend', lift)
      document.removeEventListener('touchcancel', stop)
    }
  }, [])

  return (
    <>
      <div ref={badge} data-pull aria-hidden style={{ opacity: 0, transform: 'translate(-50%, -56px)' }} className="pointer-events-none fixed left-1/2 top-[env(safe-area-inset-top)] z-[55] grid h-11 w-11 place-items-center rounded-full bg-white text-black/45 shadow-xl data-[ready=true]:text-crimson">
        <span className={busy ? 'animate-spin' : ''}><RefreshCw className="h-5 w-5" /></span>
      </div>
      <p role="status" className={text ? 'pointer-events-none fixed inset-x-4 top-[max(1.25rem,env(safe-area-inset-top))] z-[55] mx-auto max-w-sm rounded-full bg-white px-4 py-2.5 text-center text-xs font-semibold text-black' : 'sr-only'}>{busy ? 'Refreshing' : text}</p>
    </>
  )
}
