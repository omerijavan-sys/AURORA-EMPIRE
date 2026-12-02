import { AnimatePresence, motion } from 'framer-motion'
import { Loader2, Search, Sparkles, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { searchTitles } from '../lib/tmdb'
import type { Title } from '../lib/types'
import { Concierge } from './Concierge'
import { PosterCard } from './PosterCard'

interface Props { onClose: () => void; onOpen: (t: Title) => void; initialMode?: 'search' | 'ai' }

export function SearchModal({ onClose, onOpen, initialMode = 'search' }: Props) {
  const [mode, setMode] = useState<'search' | 'ai'>(initialMode)
  const [q, setQ] = useState('')
  const [results, setResults] = useState<Title[]>([])
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', k)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { removeEventListener('keydown', k); document.body.style.overflow = prev }
  }, [onClose])

  useEffect(() => { if (mode === 'search') setTimeout(() => input.current?.focus(), 80) }, [mode])

  useEffect(() => {
    if (mode !== 'search') return
    if (!q.trim()) { setResults([]); return }
    setBusy(true)
    const id = setTimeout(async () => {
      setResults(await searchTitles(q))
      setBusy(false)
    }, 280)
    return () => clearTimeout(id)
  }, [q, mode])

  return (
    <motion.div className="fixed inset-0 z-50 flex justify-center p-3 pt-[max(1rem,env(safe-area-inset-top))] sm:p-8" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.button type="button" aria-label="Close search" onClick={onClose} className="absolute inset-0 bg-black/55" />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Search and AI concierge"
        initial={{ y: -30, scale: 0.97, opacity: 0 }}
        animate={{ y: 0, scale: 1, opacity: 1 }}
        exit={{ y: -20, scale: 0.97, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 260, damping: 26 }}
        className="glass glass-strong relative z-10 flex max-h-full w-full max-w-4xl flex-col overflow-hidden rounded-[34px]"
      >
        <div className="flex items-center gap-2 border-b border-white/10 p-3">
          <div className="glass-thin flex rounded-full p-1">
            {(['search', 'ai'] as const).map((m) => (
              <button key={m} type="button" onClick={() => setMode(m)} className="relative flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-medium" aria-pressed={mode === m}>
                {mode === m && <motion.span layoutId="search-mode" className="absolute inset-0 rounded-full bg-white" transition={{ type: 'spring', stiffness: 380, damping: 30 }} />}
                <span className={`relative flex items-center gap-1.5 ${mode === m ? 'text-black' : 'text-white/80'}`}>
                  {m === 'search' ? <Search className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}{m === 'search' ? 'Search' : 'Ask AI'}
                </span>
              </button>
            ))}
          </div>
          <div className="flex-1" />
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-full hover:bg-white/10"><X className="h-4 w-4" /></button>
        </div>

        <div className="no-scrollbar overflow-y-auto p-4 sm:p-6">
          <AnimatePresence mode="wait">
            {mode === 'search' ? (
              <motion.div key="s" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }}>
                <label className="glass flex items-center gap-3 rounded-full px-5 py-3">
                  <Search className="h-5 w-5 text-white/60" />
                  <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Titles, genres, moods…" aria-label="Search titles" className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-white/40" />
                  {busy && <Loader2 className="h-4 w-4 animate-spin text-white/60" />}
                </label>
                {q.trim() && !busy && results.length === 0 && (
                  <div className="mt-8 text-center text-sm text-white/60">
                    No titles found for “{q}”.{' '}
                    <button type="button" onClick={() => setMode('ai')} className="font-semibold text-gold underline-offset-4 hover:underline">Ask the AI concierge instead</button>
                  </div>
                )}
                <div className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(9.25rem,1fr))] justify-items-center gap-x-3 gap-y-5 sm:grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))]">
                  {results.map((t) => <PosterCard key={`${t.type}:${t.id}`} title={t} onOpen={(x) => { onOpen(x) }} />)}
                </div>
                {!q.trim() && <p className="mt-6 text-center text-sm text-white/50">Start typing, or switch to <b>Ask AI</b> to search by mood.</p>}
              </motion.div>
            ) : (
              <motion.div key="a" initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }}>
                <Concierge onOpen={onOpen} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </motion.div>
  )
}
