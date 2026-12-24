import { isFresh } from '../refresh.ts'

/* Answers from TMDB and the Internet Archive, kept on this device to save requests and to work offline. */
const PREFIX = 'ac:mc:'
const MAX = 80
export const HOUR = 3_600_000

interface Entry<T> { t: number; d: T }
const read = <T>(key: string): Entry<T> | null => {
  try { return JSON.parse(localStorage.getItem(PREFIX + key) ?? 'null') as Entry<T> | null } catch { return null }
}

function write(key: string, d: unknown) {
  try {
    const old = Object.keys(localStorage).filter((k) => k.startsWith(PREFIX))
    if (old.length >= MAX) {
      const age = (k: string) => Number(/^\{"t":(\d+)/.exec(localStorage.getItem(k) ?? '')?.[1] ?? 0)
      old.sort((a, b) => age(a) - age(b)).slice(0, 20).forEach((k) => localStorage.removeItem(k))
    }
    localStorage.setItem(PREFIX + key, JSON.stringify({ t: Date.now(), d }))
  } catch { /* storage full or off: ask again next time */ }
}

const running = new Map<string, Promise<unknown>>()

/** The remembered answer while it is fresh, otherwise a new one. If asking fails, an old answer is better than none.
 * Pulling to refresh renews the lists, but not what was looked up for one film: YouTube only allows about 100 searches a day. */
export function cached<T>(key: string, ttl: number, ask: () => Promise<T>): Promise<T> {
  const hit = read<T>(key)
  if (hit && (ttl > 24 * HOUR ? Date.now() - hit.t < ttl : isFresh(hit.t, ttl))) return Promise.resolve(hit.d)
  let job = running.get(key) as Promise<T> | undefined
  if (!job) {
    job = ask().then(
      (d) => { write(key, d); return d },
      (e: unknown) => { if (hit) return hit.d; throw e },
    ).finally(() => running.delete(key))
    running.set(key, job)
  }
  return job
}
