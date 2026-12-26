import { AudioLines, Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { DUB_LANGUAGES, isDubLanguage, type DubLanguage } from '../../../supabase/functions/_shared/dub.ts'
import { startDub, type DubState } from '../../lib/movies/dubber'
import { canListen, startInterpreter } from '../../lib/movies/interpreter'
import type { Media } from '../../lib/movies/media'
import { hasVoice, hush, loadVoices, speak } from '../../lib/movies/voice'

const KEY = 'ac:movies:dub'
const ALL = Object.keys(DUB_LANGUAGES) as DubLanguage[]
const SAY: Record<DubState, string> = {
  loading: 'Preparing the voice…', on: '', busy: 'The free AI voice is used up for now. Auri keeps trying, and Auri Premium members get their own daily voice time.', setup: 'The AI voice isn’t available for this video.', error: 'The voice didn’t load. Trying again…', same: 'It’s already in this language.',
}

/** Picks a language for Auri's AI voice. It reads a film's subtitles, or listens to a video on this device.
 * Languages this device can't speak are shown as subtitles only. */
export function DubMenu({ media, playing, onCaption }: { media: Media | null; playing: boolean; onCaption: (text: string) => void }) {
  const [lang, setLang] = useState<DubLanguage | ''>('')
  const [state, setState] = useState<DubState>('loading')
  const [voices, setVoices] = useState<DubLanguage[] | null>(null)
  useEffect(() => { void loadVoices().then(() => setVoices(ALL.filter(hasVoice))) }, [])

  const dub = media?.dub
  const listen = !dub && canListen() ? media?.listen : undefined
  useEffect(() => {
    if (!media || !lang) return
    if (dub) return startDub(media, dub.url, dub.text, lang, setState, onCaption)
    if (listen) return startInterpreter(media, listen, lang, setState, onCaption)
  }, [media, dub, listen, lang, onCaption])
  useEffect(() => { if (!playing) hush() }, [playing])

  if (!media || !voices) return null
  const usable = !!dub || !!listen
  const choose = (v: string) => {
    const next = isDubLanguage(v) ? v : ''
    if (next && voices.includes(next)) speak(' ', next, 1) // phones only let a page talk after a tap
    setState('loading')
    setLang(next)
    try { if (next) localStorage.setItem(KEY, next) } catch { /* storage off */ }
  }
  let first: DubLanguage | null = null
  try { const s = localStorage.getItem(KEY) ?? ''; if (isDubLanguage(s)) first = s } catch { /* storage off */ }
  const order = [...ALL].sort((a, b) => Number(b === first) - Number(a === first) || Number(voices.includes(b)) - Number(voices.includes(a)))
  const note = !lang || !usable ? '' : SAY[state] || (listen ? 'Translating live with AI' : '')
  return (
    <div className="flex min-w-0 items-center gap-2">
      <label className={`glass flex items-center gap-2 rounded-full py-2 pl-4 pr-2 text-sm font-semibold focus-within:ring-2 focus-within:ring-white ${lang && usable ? 'text-gold' : ''}`}>
        {lang && usable && state === 'loading' ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <AudioLines className="h-4 w-4 shrink-0" />}
        <span className="sr-only">AI voice dubbing</span>
        <select value={usable ? lang : ''} onChange={(e) => { choose(e.target.value); e.target.blur() }} className="max-w-36 bg-transparent py-0.5 outline-none [&>option]:bg-[#0d0f15] [&>option]:text-white">
          <option value="">AI voice: off</option>
          {usable ? order.map((v) => <option key={v} value={v}>{voices.includes(v) ? 'AI voice' : 'Subtitles only'}: {DUB_LANGUAGES[v]}</option>)
            : <option disabled value="none">Download this movie to use the AI voice</option>}
        </select>
      </label>
      {note && <span role="status" className="min-w-0 text-xs text-white/75">{note}</span>}
    </div>
  )
}

/** The translated words, on the picture. `raised` keeps them clear of the bars. */
export function DubCaption({ text, raised }: { text: string; raised: boolean }) {
  return text ? <p data-dub-caption className={`pointer-events-none absolute inset-x-4 ${raised ? 'top-20' : 'bottom-[12%]'} z-10 mx-auto w-fit max-w-3xl rounded-lg bg-black/70 px-3 py-1.5 text-center text-base font-semibold sm:text-xl`}>{text}</p> : null
}
