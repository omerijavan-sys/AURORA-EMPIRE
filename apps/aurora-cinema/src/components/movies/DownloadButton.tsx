import { Check, Download as Arrow, Loader2, RefreshCw, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { downloadChoices, inMB, PROBLEMS, removeDownload, startDownload, useDownloads } from '../../lib/movies/downloads'
import type { Movie } from '../../lib/movies/types'

const PILL = 'glass flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold disabled:opacity-60'

/** Saves a public-domain film on this device. Shows nothing for films that can't be saved. */
export function DownloadButton({ movie }: { movie: Movie }) {
  const d = useDownloads().get(movie.id)
  const [choices, setChoices] = useState<Awaited<ReturnType<typeof downloadChoices>>>(null)
  const [asking, setAsking] = useState(false)
  const [sure, setSure] = useState(false)
  useEffect(() => {
    let alive = true
    downloadChoices(movie).then((c) => { if (alive) setChoices(c) }, () => { /* the Archive didn't answer: no button */ })
    return () => { alive = false }
  }, [movie])

  if (d?.status === 'saved') {
    return sure ? (
      <span className="flex items-center gap-2" role="group" aria-label="Delete download?">
        <button type="button" onClick={() => { setSure(false); void removeDownload(d.id) }} className="flex items-center gap-2 rounded-full bg-crimson px-5 py-3 text-sm font-semibold"><Trash2 className="h-4 w-4" /> Delete {inMB(d.size)}</button>
        <button type="button" onClick={() => setSure(false)} className={PILL}>Keep</button>
      </span>
    ) : <button type="button" onClick={() => setSure(true)} className={PILL}><Check className="h-4 w-4 text-emerald-300" /> Downloaded</button>
  }
  if (d && d.status !== 'failed') {
    return (
      <span className={`${PILL} pr-2`} role="status">
        <Loader2 className="h-4 w-4 animate-spin" /> {d.status === 'waiting' ? 'Waiting to download' : `Downloading ${d.size ? `${Math.floor((d.got / d.size) * 100)}%` : inMB(d.got)}`}
        <button type="button" aria-label="Cancel download" onClick={() => void removeDownload(d.id)} className="-my-2 grid h-8 w-8 place-items-center rounded-full hover:bg-white/10"><X className="h-4 w-4" /></button>
      </span>
    )
  }
  if (!choices) return null
  return (
    <>
      <button type="button" aria-expanded={asking} onClick={() => setAsking(!asking)} className={PILL}>{d ? <RefreshCw className="h-4 w-4" /> : <Arrow className="h-4 w-4" />} {d ? 'Download again' : 'Download'}</button>
      {(asking || d) && (
        <div className="glass basis-full space-y-3 rounded-[24px] p-5" role="group" aria-label="Download options">
          {d?.problem && <p className="text-sm text-white/80" role="alert">{PROBLEMS[d.problem]}</p>}
          <div className="flex flex-wrap gap-2.5">
            {choices.files.map((f) => (
              <button key={f.url} type="button" onClick={() => { setAsking(false); void startDownload(movie, choices.source, f) }} className="flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black">
                {f.small ? 'Smaller file' : choices.files.length > 1 ? 'Best quality' : 'Download'} · {inMB(f.size)}
              </button>
            ))}
          </div>
          <p className="text-xs text-white/60">Wi-Fi is best for this. Keep Auri open until it finishes: a download that breaks off starts again.</p>
        </div>
      )}
    </>
  )
}
