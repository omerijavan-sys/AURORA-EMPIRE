import { motion } from 'framer-motion'
import { X } from 'lucide-react'
import { useEffect } from 'react'
import { freeEmbed, type FreeSource } from '../lib/free'

/** Plays a free, legal full film (Internet Archive or YouTube) in a dimmed theatre. */
export function FreePlayer({ title, source, onClose }: { title: string; source: FreeSource; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [onClose])
  return (
    <motion.div className="fixed inset-0 z-[60] flex flex-col bg-black/95" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="flex items-center justify-between px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="min-w-0"><div className="truncate text-sm font-semibold">{title}</div><div className="text-xs text-white/50">Free to watch · {source.kind === 'youtube' ? 'YouTube' : 'Internet Archive'}</div></div>
        <button type="button" onClick={onClose} aria-label="Close" className="glass grid h-10 w-10 shrink-0 place-items-center rounded-full"><X className="h-4 w-4" /></button>
      </div>
      <div className="grid min-h-0 flex-1 place-items-center p-2 sm:p-6">
        <iframe title={title} src={freeEmbed(source)} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" className="aspect-video max-h-full w-full max-w-6xl rounded-2xl bg-black" />
      </div>
    </motion.div>
  )
}
