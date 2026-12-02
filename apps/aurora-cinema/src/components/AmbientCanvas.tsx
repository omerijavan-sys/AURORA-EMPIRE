import { motion } from 'framer-motion'
import { useDominantColor } from '../hooks/useDominantColor'
import { IMG } from '../lib/images'
import type { Title } from '../lib/types'

/** Obsidian canvas with backlight halos that sample the focused title's artwork. */
export function AmbientCanvas({ focus }: { focus: Title | null }) {
  const color = useDominantColor(IMG(focus?.backdrop ?? focus?.poster, 'w300'), focus?.accent ?? '#3a1a2a')
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-obsidian">
      <motion.div className="absolute -left-[20%] -top-[25%] h-[85vh] w-[85vw] rounded-full blur-[120px]" animate={{ backgroundColor: color, opacity: 0.32 }} transition={{ duration: 1.6, ease: 'easeOut' }} />
      <motion.div className="absolute -bottom-[30%] -right-[15%] h-[70vh] w-[70vw] rounded-full blur-[140px]" animate={{ backgroundColor: color, opacity: 0.18 }} transition={{ duration: 2.2, ease: 'easeOut' }} />
      <div className="absolute inset-0 bg-[radial-gradient(120%_80%_at_50%_120%,rgba(5,6,9,0)_0%,#050609_70%)] opacity-60" />
    </div>
  )
}
