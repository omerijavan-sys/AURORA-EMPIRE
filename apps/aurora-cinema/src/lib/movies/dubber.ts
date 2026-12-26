import { partCount, PART, speakingRate, spokenLines, type DubLanguage, type Line } from '../../../supabase/functions/_shared/dub.ts'
import { signedInHeader, SUPABASE_URL } from '../supabase'
import type { Media } from './media'
import { hasVoice, hush, speak } from './voice'

/* Speaks a film's dialogue in another language, in time with the picture, while the film's own sound is turned down.
 * Only for films in Auri's own player: public-domain films, and videos on the viewer's device (see interpreter.ts).
 * YouTube's terms don't allow changing the sound of its videos. */
export type DubState = 'loading' | 'on' | 'busy' | 'setup' | 'error' | 'same'

/** Seconds of dialogue to have ready. */
export const AHEAD = 90
const LATE = 1.5 // a line that is this far gone is skipped

/** A translated line, and when the one after it starts. `id` tells lines apart. */
export interface Cue extends Line { id: string; next: number }

/** Speaks and shows the line `cueAt` gives for each moment. Returns a function that stops it. */
export function speakAlong(media: Media, lang: DubLanguage, cueAt: (now: number) => Cue | null, onCaption: (text: string) => void): () => void {
  const voiced = hasVoice(lang)
  let said = ''
  let last = media.time()
  let quietAt = 0
  let shown = ''
  const show = (text: string) => { if (text !== shown) { shown = text; onCaption(text) } }
  const tick = () => {
    const now = media.time()
    if (now < last - 1 || now > last + 3) { hush(); said = ''; quietAt = 0 } // the viewer jumped
    const moving = now !== last
    last = now
    const cue = cueAt(now)
    const during = cue && now >= cue.start - 0.1
    if (voiced && moving && during && cue.id !== said && now < cue.start + LATE) {
      said = cue.id
      hush() // a line still being read makes way for the new one
      speak(cue.text, lang, speakingRate(cue.text, cue.next - now) * media.rate())
      quietAt = Math.max(cue.end, now + 1)
    }
    show(during ? cue.text : '')
    media.duck(now < quietAt)
  }
  const id = setInterval(tick, 150)
  return () => {
    clearInterval(id)
    hush()
    show('')
    media.duck(false)
  }
}

/** Dubs a film from its subtitles. `subtitles` is the film's subtitle file on archive.org and `raw` its text. */
export function startDub(media: Media, subtitles: string, raw: string, lang: DubLanguage, onState: (s: DubState) => void, onCaption: (text: string) => void): () => void {
  const m = /\/(?:cors|download)\/([^/]+)\/(.+)$/.exec(subtitles)
  if (!m || !SUPABASE_URL) { onState('error'); return () => {} }
  const [item, file] = [m[1], decodeURIComponent(m[2])]
  const script = spokenLines(raw) // the timings; the words come translated, a part at a time
  const parts = new Map<number, Line[] | 'asking'>()
  let gone = false
  let failed = 0
  let retryAt = 0

  const ask = async (part: number) => {
    parts.set(part, 'asking')
    try {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/film-dub?${new URLSearchParams({ item, file, lang, part: String(part) })}`, { headers: await signedInHeader() })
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

  onState('loading')
  const stop = speakAlong(media, lang, (now) => {
    let i = script.findIndex((l) => l.end > now)
    if (i < 0) i = script.length
    for (let p = Math.floor(i / PART); p < partCount(script.length) && script[p * PART].start < now + AHEAD; p++)
      if (!parts.has(p) && Date.now() > retryAt && ![...parts.values()].includes('asking')) void ask(p)
    const line = script[i]
    const ready = parts.get(Math.floor(i / PART))
    const text = Array.isArray(ready) ? ready[i % PART]?.text : null
    return line && text ? { ...line, text, id: String(i), next: script[i + 1]?.start ?? line.end + 2 } : null
  }, onCaption)
  return () => { gone = true; stop() }
}
