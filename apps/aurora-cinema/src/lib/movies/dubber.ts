import { partCount, PART, speakingRate, spokenLines, type DubLanguage, type Line } from '../../../supabase/functions/_shared/dub.ts'
import { SUPABASE_URL } from '../supabase'
import type { Media } from './media'
import { hush, speak } from './voice'

/* Speaks a film's dialogue in another language, in time with the picture, while the film's own sound is turned down.
 * Only for Internet Archive films, which are in the public domain. YouTube's terms don't allow changing the sound of its videos. */
export type DubState = 'loading' | 'on' | 'busy' | 'setup' | 'error'

const AHEAD = 90 // seconds of dialogue to have ready
const LATE = 1.5 // a line that is this far gone is skipped

/** Starts dubbing. `subtitles` is the film's subtitle file on archive.org and `raw` its text. Returns a function that stops it. */
export function startDub(media: Media, subtitles: string, raw: string, lang: DubLanguage, onState: (s: DubState) => void): () => void {
  const m = /\/(?:cors|download)\/([^/]+)\/(.+)$/.exec(subtitles)
  if (!m || !SUPABASE_URL) { onState('error'); return () => {} }
  const [item, file] = [m[1], decodeURIComponent(m[2])]
  const script = spokenLines(raw) // the timings; the words come translated, a part at a time
  const parts = new Map<number, Line[] | 'asking'>()
  let gone = false
  let failed = 0
  let retryAt = 0
  let said = -1
  let last = media.time()
  let quietAt = 0

  const ask = async (part: number) => {
    parts.set(part, 'asking')
    try {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/film-dub?${new URLSearchParams({ item, file, lang, part: String(part) })}`)
      if (!res.ok) throw new Error(String(res.status))
      parts.set(part, ((await res.json()) as { lines: Line[] }).lines)
      failed = 0
      if (!gone) onState('on')
    } catch (e) {
      parts.delete(part)
      const code = (e as Error).message
      retryAt = Date.now() + Math.min(60_000, 4000 * 2 ** failed++)
      if (!gone) onState(code === '429' ? 'busy' : code === '503' || code === '404' ? 'setup' : 'error')
    }
  }

  const tick = () => {
    const now = media.time()
    if (now < last - 1 || now > last + 3) { hush(); said = -1; quietAt = 0 } // the viewer jumped
    const moving = now !== last
    last = now
    let i = script.findIndex((l) => l.end > now)
    if (i < 0) i = script.length
    for (let p = Math.floor(i / PART); p < partCount(script.length) && script[p * PART].start < now + AHEAD; p++)
      if (!parts.has(p) && Date.now() > retryAt && ![...parts.values()].includes('asking')) void ask(p)

    const line = script[i]
    if (moving && line && i !== said && now >= line.start - 0.1 && now < line.start + LATE) {
      const ready = parts.get(Math.floor(i / PART))
      const text = Array.isArray(ready) ? ready[i % PART]?.text : null
      if (text) {
        said = i
        const room = (script[i + 1]?.start ?? line.end + 2) - now
        hush() // a line still being read makes way for the new one
        speak(text, lang, speakingRate(text, room) * media.rate())
        quietAt = Math.max(line.end, now + 1)
      }
    }
    media.duck(now < quietAt)
  }
  onState('loading')
  const id = setInterval(tick, 150)
  return () => {
    gone = true
    clearInterval(id)
    hush()
    media.duck(false)
  }
}
