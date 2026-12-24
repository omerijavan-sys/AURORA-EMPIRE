/* Where each whole drama was left on this device, so an hour-long one goes on from there without an account. Only ids and seconds. */
const KEY = 'ac:shorts:places'
const MOST = 40
type Places = [id: string, seconds: number][] // newest first

function read(): Places {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(p) ? p.filter((x) => Array.isArray(x) && /^[\w-]{11}$/.test(x[0]) && x[1] > 0) : []
  } catch { return [] }
}
export const placeOf = (id: string) => read().find((p) => p[0] === id)?.[1] ?? 0
export const placedIds = () => read().map((p) => p[0])
/** `seconds` 0: watched to the end. */
export function savePlace(id: string, seconds: number) {
  const others = read().filter((p) => p[0] !== id)
  try { localStorage.setItem(KEY, JSON.stringify((seconds > 0 ? [[id, Math.floor(seconds)], ...others] : others).slice(0, MOST))) } catch { /* storage off */ }
}
