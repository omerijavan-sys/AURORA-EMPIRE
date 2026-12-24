import { ArrowLeft, Download as Arrow, FolderOpen, Play, RefreshCw, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { inMB, PROBLEMS, removeDownload, retryDownload, useDownloads, type Download } from '../../lib/movies/downloads'
import type { Title } from '../../lib/types'
import { Artwork } from '../Artwork'

const PILL = 'glass flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold'

export function Downloads({ onBack, onPlay, onDramas, onClassics, onVideo }: { onDramas: () => void; onVideo: (f: File) => void; onBack: () => void; onPlay: (m: Title) => void; onClassics: () => void }) {
  const all = [...useDownloads().values()].sort((a, b) => b.added - a.added)
  const used = all.reduce((n, d) => n + (d.status === 'saved' ? d.size : 0), 0)
  return (
    <div className="min-h-[80svh] px-5 pb-10 pt-28 sm:px-10 sm:pt-32 lg:px-14">
      <button type="button" onClick={onBack} className={PILL}><ArrowLeft className="h-4 w-4" /> Movies</button>
      <h1 className="mt-5 text-4xl font-bold tracking-tight sm:text-5xl">Downloads</h1>
      <p className="mt-2 max-w-2xl text-sm text-white/60">{used ? `${inMB(used)} on this device. ` : ''}Saved movies play without a connection. Free Dramas and Free Classics can be saved. The rest play from YouTube, which doesn’t allow downloads.</p>
      <section className="glass mt-6 max-w-4xl rounded-[24px] p-5" aria-label="Play your own video">
        <h2 className="font-semibold">Play a video from this device</h2>
        <p className="mt-1 max-w-2xl text-sm text-white/60">Auri can sharpen the picture, and translate the talking into your language with an AI voice. The video stays on your device. Only while the AI voice is on, short pieces of its sound are sent to be translated, and they aren’t kept.</p>
        <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black focus-within:ring-2 focus-within:ring-gold">
          <FolderOpen className="h-4 w-4" /> Open video
          <input type="file" accept="video/*,.mkv" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onVideo(f) }} />
        </label>
      </section>
      {all.length ? <ul className="mt-8 grid max-w-4xl gap-3">{all.map((d) => <Item key={d.id} d={d} onPlay={onPlay} />)}</ul> : (
        <div className="glass mt-10 flex flex-col items-center rounded-[28px] px-6 py-14 text-center">
          <Arrow className="h-8 w-8 text-white/50" />
          <p className="mt-3 font-medium">Nothing downloaded yet</p>
          <p className="mt-1 max-w-sm text-sm text-white/60">Open a free drama or classic and press Download.</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2.5">
            <button type="button" onClick={onDramas} className="rounded-full bg-white px-5 py-2 text-sm font-semibold text-black">Free Dramas</button>
            <button type="button" onClick={onClassics} className="rounded-full bg-white px-5 py-2 text-sm font-semibold text-black">Free Classics</button>
          </div>
        </div>
      )}
    </div>
  )
}

function Item({ d, onPlay }: { d: Download; onPlay: (m: Title) => void }) {
  const [sure, setSure] = useState(false)
  const part = d.size ? d.got / d.size : 0
  const busy = d.status === 'waiting' || d.status === 'saving'
  return (
    <li aria-label={d.movie.title} className="glass flex items-center gap-4 rounded-[22px] p-3">
      <div className="aspect-[2/3] w-16 shrink-0 overflow-hidden rounded-[12px] sm:w-20"><Artwork title={d.movie} kind="poster" className="h-full w-full" /></div>
      <div className="min-w-0 flex-1">
        <h2 className="truncate font-semibold">{d.movie.title}</h2>
        <p className="mt-0.5 text-xs text-white/60">{[d.movie.year, d.status === 'saved' ? inMB(d.size) : d.status === 'waiting' ? 'Waiting for the one before it' : d.status === 'saving' ? `${inMB(d.got)} of ${inMB(d.size)}` : null].filter(Boolean).join(' · ')}</p>
        {d.status === 'failed' && <p className="mt-1 text-xs text-amber-200">{PROBLEMS[d.problem ?? 'network']}</p>}
        {busy && <div role="progressbar" aria-label={`Downloading ${d.movie.title}`} aria-valuenow={Math.floor(part * 100)} aria-valuemin={0} aria-valuemax={100} className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/15"><span className="block h-full rounded-full bg-gradient-to-r from-crimson to-gold transition-[width]" style={{ width: `${part * 100}%` }} /></div>}
        <div className="mt-2.5 flex flex-wrap gap-2">
          {d.status === 'saved' && !sure && <button type="button" onClick={() => onPlay(d.movie)} className="flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-black"><Play className="h-4 w-4 fill-black" /> Play</button>}
          {d.status === 'failed' && <button type="button" onClick={() => void retryDownload(d)} className={PILL}><RefreshCw className="h-4 w-4" /> Try again</button>}
          {busy ? <button type="button" onClick={() => void removeDownload(d.id)} className={PILL}><X className="h-4 w-4" /> Cancel</button>
            : d.status === 'saved' && sure ? <><button type="button" onClick={() => void removeDownload(d.id)} className="rounded-full bg-crimson px-4 py-2 text-sm font-semibold">Delete</button><button type="button" onClick={() => setSure(false)} className={PILL}>Keep</button></>
              : <button type="button" aria-label={`Delete ${d.movie.title}`} onClick={() => (d.status === 'saved' ? setSure(true) : void removeDownload(d.id))} className={PILL}><Trash2 className="h-4 w-4" /></button>}
        </div>
      </div>
    </li>
  )
}
