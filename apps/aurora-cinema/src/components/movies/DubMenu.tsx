import { AudioLines, Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { DUB_LANGUAGES, isDubLanguage, type DubLanguage } from '../../../supabase/functions/_shared/dub.ts'
import { startDub, type DubState } from '../../lib/movies/dubber'
import type { Media } from '../../lib/movies/media'
import { canSpeak, hasVoice, hush, loadVoices, speak } from '../../lib/movies/voice'

const KEY = 'ac:movies:dub'
const SAY: Record<DubState, string> = {
  loading: 'Preparing the voice…', on: '', busy: 'Voice dubbing is used up for now. Try again later.', setup: 'Voice dubbing isn’t available for this film.', error: 'The voice didn’t load. Trying again…',
}

/** Picks a language for Auri's AI voice. Shown only for films with subtitles, on devices that can speak. */
export function DubMenu({ media, playing }: { media: Media | null; playing: boolean }) {
  const [lang, setLang] = useState<DubLanguage | ''>('')
  const [state, setState] = useState<DubState>('loading')
  const [voices, setVoices] = useState<DubLanguage[]>([])
  useEffect(() => { void loadVoices().then(() => setVoices((Object.keys(DUB_LANGUAGES) as DubLanguage[]).filter(hasVoice))) }, [])

  const dub = media?.dub
  useEffect(() => {
    if (!media || !dub || !lang) return
    return startDub(media, dub.url, dub.text, lang, setState)
  }, [media, dub, lang])
  useEffect(() => { if (!playing) hush() }, [playing])

  if (!dub || !canSpeak() || !voices.length) return null
  const choose = (v: string) => {
    const next = isDubLanguage(v) ? v : ''
    if (next) speak(' ', next, 1) // phones only let a page talk after a tap
    setState('loading')
    setLang(next)
    try { if (next) localStorage.setItem(KEY, next) } catch { /* storage off */ }
  }
  let first: DubLanguage | null = null
  try { const s = localStorage.getItem(KEY) ?? ''; if (isDubLanguage(s) && voices.includes(s)) first = s } catch { /* storage off */ }
  const order = first ? [first, ...voices.filter((v) => v !== first)] : voices
  return (
    <div className="flex min-w-0 items-center gap-2">
      <label className={`glass flex items-center gap-2 rounded-full py-2 pl-4 pr-2 text-sm font-semibold focus-within:ring-2 focus-within:ring-white ${lang ? 'text-gold' : ''}`}>
        {lang && state === 'loading' ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <AudioLines className="h-4 w-4 shrink-0" />}
        <span className="sr-only">AI voice dubbing</span>
        <select value={lang} onChange={(e) => { choose(e.target.value); e.target.blur() }} className="max-w-36 bg-transparent py-0.5 outline-none [&>option]:bg-[#0d0f15] [&>option]:text-white">
          <option value="">AI voice: off</option>
          {order.map((v) => <option key={v} value={v}>AI voice: {DUB_LANGUAGES[v]}</option>)}
        </select>
      </label>
      {lang && SAY[state] && <span role="status" className="min-w-0 text-xs text-white/75">{SAY[state]}</span>}
    </div>
  )
}
