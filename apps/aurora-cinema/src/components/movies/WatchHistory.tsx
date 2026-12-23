import { ArrowLeft, History, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { clearHistory, removeMovie, useMovieStore } from '../../lib/movies/store'
import type { Title } from '../../lib/types'
import { WatchedCard } from './MovieCard'

const day = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

export function WatchHistory({ onBack, onPlay }: { onBack: () => void; onPlay: (m: Title) => void }) {
  const { history } = useMovieStore()
  const [sure, setSure] = useState(false)
  return (
    <div className="min-h-[80svh] px-5 pb-10 pt-28 sm:px-10 sm:pt-32 lg:px-14">
      <button type="button" onClick={onBack} className="glass flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold"><ArrowLeft className="h-4 w-4" /> Movies</button>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Watch History</h1>
          <p className="mt-2 text-sm text-white/60">Full movies you’ve watched, kept only on this device.</p>
        </div>
        {history.length > 0 && (sure ? (
          <div className="flex flex-wrap items-center gap-2.5" role="group" aria-label="Clear history?">
            <span className="text-sm text-white/70">This also clears Continue Watching.</span>
            <button type="button" onClick={() => { clearHistory(); setSure(false) }} className="rounded-full bg-crimson px-4 py-2.5 text-sm font-semibold">Clear all</button>
            <button type="button" onClick={() => setSure(false)} className="glass rounded-full px-4 py-2.5 text-sm font-semibold">Keep</button>
          </div>
        ) : <button type="button" onClick={() => setSure(true)} className="glass flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold"><Trash2 className="h-4 w-4" /> Clear history</button>)}
      </div>
      {history.length ? (
        <div className="mt-8 grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] justify-items-start gap-x-4 gap-y-7 sm:grid-cols-[repeat(auto-fill,minmax(21rem,1fr))]">
          {history.map((w) => <WatchedCard key={w.movieId} item={w} note={day(w.lastWatched)} onPlay={onPlay} onRemove={() => removeMovie(w.movieId)} />)}
        </div>
      ) : (
        <div className="glass mt-10 flex flex-col items-center rounded-[28px] px-6 py-14 text-center">
          <History className="h-8 w-8 text-white/50" />
          <p className="mt-3 font-medium">Nothing watched yet</p>
          <p className="mt-1 max-w-sm text-sm text-white/60">Movies you start appear here, so you can pick them up again.</p>
        </div>
      )}
    </div>
  )
}
