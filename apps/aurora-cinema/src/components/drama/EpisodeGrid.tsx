import { Check } from 'lucide-react'
import { percent, useDramaStore } from '../../lib/drama/store'
import type { Drama } from '../../lib/drama/types'

/** Every episode as a button, with a tick when watched and a bar when part-way. */
export function EpisodeGrid({ drama, current, onPlay }: { drama: Drama; current?: number; onPlay: (episode: number) => void }) {
  const { episode } = useDramaStore()
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(3.5rem,1fr))] gap-2">
      {Array.from({ length: drama.totalEpisodes }, (_, i) => i + 1).map((n) => {
        const p = episode(drama.id, n)
        const on = n === current
        const pct = percent(p)
        return (
          <button key={n} type="button" onClick={() => onPlay(n)} aria-current={on ? 'true' : undefined} aria-label={`Episode ${n}${p?.completed ? ', watched' : pct ? `, ${Math.round(pct)}% watched` : ''}`}
            className={`relative h-12 overflow-hidden rounded-[14px] text-sm font-semibold tabular-nums outline-none transition focus-visible:ring-2 focus-visible:ring-white ${on ? 'bg-white text-black' : 'glass-thin hover:bg-white/15'} ${p?.completed && !on ? 'text-white/60' : ''}`}>
            {n}
            {p?.completed && <Check className={`absolute right-1.5 top-1.5 h-3 w-3 ${on ? 'text-black' : 'text-gold'}`} strokeWidth={3} />}
            {p && !p.completed && <span className="absolute inset-x-0 bottom-0 h-1 bg-white/15"><span className="block h-full bg-gradient-to-r from-crimson to-gold" style={{ width: `${pct}%` }} /></span>}
          </button>
        )
      })}
    </div>
  )
}
