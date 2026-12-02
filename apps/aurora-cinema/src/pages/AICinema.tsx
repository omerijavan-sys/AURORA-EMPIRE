import { motion } from 'framer-motion'
import { Sparkles } from 'lucide-react'
import { Concierge } from '../components/Concierge'
import type { Title } from '../lib/types'

export function AICinema({ onOpen }: { onOpen: (t: Title) => void }) {
  return (
    <div className="mx-auto max-w-5xl px-5 pb-10 pt-32 sm:px-10 sm:pt-36">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 140, damping: 20 }}>
        <div className="glass-thin mb-5 inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium text-gold"><Sparkles className="h-3.5 w-3.5" />AI Cinema Copilot</div>
        <h1 className="text-balance text-4xl font-bold tracking-tight sm:text-6xl">
          Tell us the vibe.<br />
          <span className="bg-gradient-to-r from-crimson via-[#ff7a59] to-gold bg-clip-text text-transparent">We'll find the film.</span>
        </h1>
        <p className="mt-4 max-w-2xl text-white/65">Type or speak what you're in the mood for — a feeling, a runtime, a film you loved, who you're watching with. You'll get a curated shortlist with the reasons each one fits.</p>
      </motion.div>
      <div className="mt-8"><Concierge onOpen={onOpen} /></div>
    </div>
  )
}
