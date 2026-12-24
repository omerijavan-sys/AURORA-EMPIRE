import { useEffect, useRef, useState } from 'react'

/* Pulling a page down asks for its lists again. components/PullToRefresh.tsx is the gesture. */
let since = 0
/** Whether a remembered list may still be used: it isn't too old, and nobody has asked for a new one since. */
export const isFresh = (at: number, ttl: number) => Date.now() - at < ttl && at >= since
const before = new Set<() => void>()
/** Runs `f` just before a refresh, to let go of lists held in memory. */
export const onRefresh = (f: () => void) => { before.add(f); return () => { before.delete(f) } }

const pages: { current: () => void }[] = []
/** What a refresh does on this page. The page opened last answers; `base` is what happens when none does. */
export function useRefresh(f: () => void, base = false) {
  const now = useRef(f)
  useEffect(() => { now.current = f })
  useEffect(() => { if (base) pages.unshift(now); else pages.push(now); return () => { pages.splice(pages.indexOf(now), 1) } }, [base])
}

/** The website may have a newer version by now. The Android app carries its own. */
async function newVersion() {
  if (!import.meta.env.PROD || location.hostname === 'appassets.androidplatform.net') return false
  const mine = document.querySelector<HTMLScriptElement>('script[type=module][src]')?.src.split('/').pop()
  try {
    const html = await (await fetch(location.pathname, { cache: 'no-store', signal: AbortSignal.timeout(4000) })).text()
    return !!mine && /assets\/index[\w-]*/.test(html) && !html.includes(mine)
  } catch { return false }
}

export async function refresh() {
  if (await newVersion()) { location.reload(); return new Promise<void>(() => {}) }
  since = Date.now()
  before.forEach((f) => f())
  pages[pages.length - 1]?.current()
}

const kept = new Map<string, unknown>()
/** State that a refresh leaves alone, such as what was typed in a search box. */
export function useKept<T>(key: string, initial: T) {
  const [value, set] = useState<T>(() => (kept.has(key) ? (kept.get(key) as T) : initial))
  const now = useRef(value)
  useEffect(() => { now.current = value })
  useEffect(() => {
    const id = setTimeout(() => kept.delete(key)) // only for the page that comes straight after
    const off = onRefresh(() => kept.set(key, now.current))
    return () => { clearTimeout(id); off() }
  }, [key])
  return [value, set] as const
}
