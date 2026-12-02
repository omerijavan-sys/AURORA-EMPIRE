import { AnimatePresence, motion } from 'framer-motion'
import { ArrowUp, Loader2, Mic, MicOff, Sparkles, Wand2 } from 'lucide-react'
import { useCallback, useState } from 'react'
import { useSpeech } from '../hooks/useSpeech'
import { PROMPT_IDEAS, recommend } from '../lib/concierge'
import type { Recommendation, Title } from '../lib/types'
import { RecCard } from './RecCard'

interface Props { onOpen: (t: Title) => void; compact?: boolean; initialPrompt?: string }

export function Concierge({ onOpen, compact, initialPrompt = '' }: Props) {
  const [prompt, setPrompt] = useState(initialPrompt)
  const [loading, setLoading] = useState(false)
  const [recs, setRecs] = useState<Recommendation[] | null>(null)
  const [asked, setAsked] = useState('')
  const [source, setSource] = useState<'ai' | 'tmdb' | 'catalog' | null>(null)

  const run = useCallback(async (q: string) => {
    const text = q.trim()
    if (!text) return
    setLoading(true)
    setAsked(text)
    try {
      const r = await recommend(text)
      setRecs(r.recs)
      setSource(r.source)
    } finally {
      setLoading(false)
    }
  }, [])

  const speech = useSpeech(useCallback((text: string, final: boolean) => {
    setPrompt(text)
    if (final) void run(text)
  }, [run]))

  return (
    <div>
      <form
        onSubmit={(e) => { e.preventDefault(); void run(prompt) }}
        className="relative rounded-[30px] p-[1.5px]"
        style={{ background: 'linear-gradient(120deg, rgba(255,45,85,0.7), rgba(255,255,255,0.15) 40%, rgba(245,196,81,0.7))' }}
      >
        <div className="glass glass-strong flex items-center gap-2 rounded-[29px] py-2 pl-4 pr-2">
          <Wand2 className="h-5 w-5 shrink-0 text-gold" />
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe your vibe — “a mind-bending sci-fi thriller like Inception under 2 hours”"
            aria-label="Describe what you want to watch"
            className={`min-w-0 flex-1 bg-transparent outline-none placeholder:text-white/40 ${compact ? 'py-2 text-sm' : 'py-2.5 text-[15px] sm:text-base'}`}
          />
          {speech.supported && (
            <button type="button" onClick={speech.listening ? speech.stop : speech.start} aria-label={speech.listening ? 'Stop listening' : 'Speak your request'}
              className={`grid h-10 w-10 shrink-0 place-items-center rounded-full transition ${speech.listening ? 'bg-crimson text-white shadow-[0_0_24px_rgba(255,45,85,0.7)]' : 'hover:bg-white/10'}`}>
              {speech.listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
          )}
          <button type="submit" disabled={!prompt.trim() || loading} aria-label="Get recommendations" className="cta-led grid h-10 w-10 shrink-0 place-items-center rounded-full disabled:opacity-50">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
          </button>
        </div>
      </form>

      <div className="no-scrollbar -mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1">
        {PROMPT_IDEAS.map((p) => (
          <button key={p} type="button" onClick={() => { setPrompt(p); void run(p) }} className="glass-thin shrink-0 rounded-full px-3.5 py-1.5 text-xs text-white/85 transition hover:bg-white/15">
            {p}
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait">
        {loading && (
          <motion.div key="loading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-6 grid gap-3 sm:grid-cols-2">
            {Array.from({ length: compact ? 2 : 4 }).map((_, i) => <div key={i} className="glass h-44 animate-pulse rounded-[26px]" />)}
          </motion.div>
        )}
        {!loading && recs && (
          <motion.div key={asked} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-6">
            <div className="mb-3 flex items-center gap-2 text-xs text-white/60">
              <Sparkles className="h-3.5 w-3.5 text-gold" />
              <span>{recs.length ? `Curated for “${asked}”` : `Nothing matched “${asked}” — try loosening a constraint.`}</span>
              {source && recs.length > 0 && <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] uppercase tracking-wider">{source === 'ai' ? 'AI copilot' : source === 'tmdb' ? 'Live TMDB' : 'Aurora catalog'}</span>}
            </div>
            <div className={`grid gap-3 ${compact ? '' : 'sm:grid-cols-2'}`}>
              {recs.map((r, i) => <RecCard key={`${r.title.type}:${r.title.id}`} rec={r} index={i} onOpen={onOpen} />)}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
