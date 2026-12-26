import type { DubLanguage, Line } from '../../../supabase/functions/_shared/dub.ts'
import { signedInHeader, SUPABASE_URL } from '../supabase'
import { AHEAD, speakAlong, type DubState } from './dubber'
import type { Media } from './media'
import { heardTo, quietest, RATE, silent, wav, type Span } from './sound.ts'

/* Translates a video that has no subtitles, in any language, while it plays.
 * A second, silent copy of the video runs ahead of the picture at three times the speed. What it hears goes to the voice-translate
 * function in short stretches, and comes back as translated lines with their times. Only for files on this device: a page can't
 * read the sound of YouTube's player, and YouTube's terms forbid it. */

/** Three times normal speed into a 48 kHz recorder gives exactly the 16 kHz sound that speech recognition wants. */
const SPEED = 3
/** Seconds to listen before asking for a translation. Short while the voice is close behind, so it starts soon; longer once there's
 * time, because whole conversations are understood better. */
const stretch = (ahead: number) => (ahead < 4 ? 8 : ahead < 10 ? 7 : ahead < 18 ? 12 : 24)
const EAR = `registerProcessor('ear', class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(4800); this.n = 0 }
  process([input]) {
    const size = input[0] ? input[0].length : 0
    for (let i = 0; i < size; i++) {
      let x = 0
      for (const c of input) x += c[i]
      this.b[this.n++] = x / input.length
      if (this.n === this.b.length) { this.port.postMessage(this.b.slice()); this.n = 0 }
    }
    return true
  }
})`

export const canListen = () => typeof AudioWorkletNode !== 'undefined' && !!SUPABASE_URL

export function startInterpreter(media: Media, file: string, lang: DubLanguage, onState: (s: DubState) => void, onCaption: (text: string) => void): () => void {
  let gone = false
  const spans = new Set<Span>()
  let lines: Line[] = []
  /** What the copy has heard since the last cut, starting at `from`. */
  let parts: Float32Array[] = []
  let length = 0
  let from = -1
  let asking = 0
  let failed = 0
  let retryAt = 0
  let sames = 0
  let moving = false // a seek is under way

  const ctx = new AudioContext({ sampleRate: RATE * SPEED })
  const copy = new Audio()
  copy.preservesPitch = false
  copy.preload = 'auto'
  copy.src = file
  const reset = () => { parts = []; length = 0; from = -1 }
  const rate = () => { if (copy.playbackRate !== SPEED) copy.playbackRate = SPEED }

  const translate = async (sound: Float32Array, span: Span) => {
    spans.add(span)
    if (silent(sound)) return
    asking++
    try {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/voice-translate?lang=${lang}`, { method: 'POST', headers: { 'Content-Type': 'audio/wav', ...await signedInHeader() }, body: wav(sound) })
      if (!res.ok) throw new Error(String(res.status))
      const got = (await res.json()) as { same: boolean; lines: Line[] }
      if (gone) return
      failed = 0
      lines = [...lines.filter((l) => l.start < span.from || l.start >= span.to), ...got.lines.map((l) => ({ ...l, start: l.start + span.from, end: l.end + span.from }))].sort((a, b) => a.start - b.start)
      sames = got.same ? sames + 1 : got.lines.length ? 0 : sames
      onState(sames ? 'same' : 'on')
    } catch (e) {
      spans.delete(span) // it is listened to again
      const code = (e as Error).message
      retryAt = Date.now() + (code === '429' ? 60_000 : Math.min(60_000, 4000 * 2 ** failed++))
      if (!gone) { copy.pause(); reset(); onState(code === '429' ? 'busy' : code === '503' || code === '404' ? 'setup' : 'error') }
    } finally { asking-- }
  }
  const cut = (all: boolean) => {
    if (!length) return
    const sound = new Float32Array(length)
    let at = 0
    for (const p of parts) { sound.set(p, at); at += p.length }
    const end = all ? length : quietest(sound)
    const rest = sound.slice(end)
    const span = { from, to: from + end / RATE }
    parts = rest.length ? [rest] : []
    length = rest.length
    from = span.to
    if (all) from = -1
    void translate(sound.slice(0, end), span)
  }
  const hear = (sound: Float32Array) => {
    if (gone || moving || copy.paused || copy.readyState < 3) return
    const now = copy.currentTime
    const took = sound.length / RATE
    if (from < 0) {
      if (now <= 0) return
      if (now < took) sound = sound.slice(Math.round((took - now) * RATE)) // the silence before the video began
      from = Math.max(0, now - took)
    }
    else if (Math.abs(from + length / RATE + took - now) > 1) { // it stalled, so the times no longer match
      cut(true)
      from = Math.max(0, now - took)
    }
    parts.push(sound)
    length += sound.length
    if (length >= stretch(from - media.time()) * RATE) cut(false)
  }

  let ears = false
  void (async () => {
    const url = URL.createObjectURL(new Blob([EAR], { type: 'text/javascript' }))
    try {
      await ctx.audioWorklet.addModule(url)
      if (gone) return
      const ear = new AudioWorkletNode(ctx, 'ear', { numberOfOutputs: 1 })
      ear.port.onmessage = (e) => hear(e.data as Float32Array)
      ctx.createMediaElementSource(copy).connect(ear).connect(ctx.destination) // the ear gives out no sound; it only has to be connected to run
      await ctx.resume()
      ears = true
    } catch { if (!gone) onState('error') } finally { URL.revokeObjectURL(url) }
  })()
  copy.addEventListener('ended', () => { const at = from; cut(true); if (at >= 0) spans.add({ from: at, to: Infinity }) })
  copy.addEventListener('seeked', () => { moving = false })
  copy.addEventListener('error', () => { if (!gone) onState('error') })

  /** Keeps the copy listening just ahead of the picture, and moves it when the viewer jumps. */
  const lead = () => {
    if (!ears || Date.now() < retryAt || moving) return
    const now = media.time()
    const end = media.duration()
    const mine = from >= 0 ? { from, to: from + length / RATE } : null
    const edge = heardTo(mine ? [...spans, mine] : spans, now)
    if (edge >= now + AHEAD || (end && edge >= end - 0.5) || asking > 2) { if (!copy.paused) copy.pause(); return }
    const at = mine ? mine.to : copy.currentTime
    if (Math.abs(at - edge) > 1.5) {
      reset()
      moving = true
      copy.currentTime = Math.max(0, edge - 0.2)
    }
    if (copy.paused && !copy.ended && edge < now + AHEAD - 20) { rate(); void copy.play().catch(() => { /* tried again in a moment */ }) }
  }

  onState('loading')
  const timer = setInterval(lead, 250)
  const stop = speakAlong(media, lang, (now) => {
    const i = lines.findIndex((l) => l.end > now)
    const l = lines[i]
    return l ? { ...l, id: l.start.toFixed(2), next: lines[i + 1]?.start ?? l.end + 2 } : null
  }, onCaption)
  return () => {
    gone = true
    clearInterval(timer)
    stop()
    copy.pause()
    copy.removeAttribute('src')
    copy.load()
    void ctx.close().catch(() => {})
  }
}
