import { ArrowLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { loadRow, ROWS } from '../../lib/movies/tmdbService'
import type { Title } from '../../lib/types'
import { MovieCard } from './MovieCard'
import { MovieRow } from './MovieRow'

/** New and popular films, most of which can only be previewed here. Kept apart from the films that play in full. */
export function Trailers({ onBack, onOpen, onFocus }: { onBack: () => void; onOpen: (m: Title) => void; onFocus: (m: Title) => void }) {
  const [rows, setRows] = useState<Record<string, { items: Title[]; live: boolean }>>({})
  useEffect(() => {
    let alive = true
    for (const r of ROWS) void loadRow(r).then((x) => { if (alive) setRows((s) => ({ ...s, [r.key]: x })) })
    return () => { alive = false }
  }, [])
  const card = (m: Title) => <MovieCard key={m.id} movie={m} onOpen={onOpen} onFocus={onFocus} />
  return (
    <div className="pb-10 pt-28 sm:pt-32">
      <div className="px-5 sm:px-10 lg:px-14">
        <button type="button" onClick={onBack} className="glass flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold"><ArrowLeft className="h-4 w-4" /> Movies</button>
        <h1 className="mt-5 text-4xl font-bold tracking-tight sm:text-5xl">New Trailers</h1>
        <p className="mt-2 max-w-2xl text-sm text-white/60">New and popular films. Most aren’t free to stream legally, so Auri plays the trailer and shows where the film is.</p>
      </div>
      <div className="space-y-3 pt-6 sm:space-y-5">{ROWS.map((r) => <MovieRow key={r.key} title={r.title} items={rows[r.key]?.items} card={card} />)}</div>
    </div>
  )
}
