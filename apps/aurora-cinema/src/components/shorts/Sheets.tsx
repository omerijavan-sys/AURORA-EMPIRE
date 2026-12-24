import { ExternalLink, Loader2, Play, RefreshCw, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { badgeOf, clock, getSeries, getShorts, isWhole, sendReport, viewsOf, type Series, type ShortVideo } from '../../lib/shorts/api'
import type { Watched } from '../../lib/shorts/mine'

/** Slides up from the bottom. The player stops and hides while one is open. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="absolute inset-0 z-20 flex flex-col justify-end">
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-black/60" />
      <div className="relative mx-auto flex max-h-[80%] w-full max-w-xl flex-col rounded-t-[28px] border-t border-white/15 bg-[#101218] pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between px-5 pb-2 pt-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" onClick={onClose} aria-label={`Close ${title}`} className="grid h-10 w-10 place-items-center rounded-full hover:bg-white/10"><X className="h-5 w-5" /></button>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-5 pb-2">{children}</div>
      </div>
    </div>
  )
}
const Busy = () => <p role="status" className="flex items-center gap-2 py-8 text-sm text-white/60"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>
const Failed = ({ onClick }: { onClick: () => void }) => (
  <div className="py-6 text-sm text-white/70"><p>That couldn’t be loaded.</p><button type="button" onClick={onClick} className="glass-thin mt-3 flex items-center gap-2 rounded-full px-4 py-2 font-semibold"><RefreshCw className="h-4 w-4" /> Retry</button></div>
)

function Item({ v, now, big, note, onPick }: { v: ShortVideo; now?: boolean; big?: string; note?: string; onPick: () => void }) {
  return (
    <button type="button" onClick={onPick} aria-current={now} className={`flex w-full items-center gap-3 rounded-[16px] p-2 text-left ${now ? 'bg-white/15' : 'hover:bg-white/10'}`}>
      <span className={`relative ${isWhole(v) ? 'h-[54px] w-24' : 'h-20 w-[45px]'} shrink-0 overflow-hidden rounded-[8px] bg-white/10`}><img src={v.thumbnail} alt="" loading="lazy" className="h-full w-full object-cover" /></span>
      <span className="min-w-0 flex-1">
        {big && <span className="block text-sm font-semibold">{big}</span>}
        <span className={`line-clamp-2 ${big ? 'text-xs text-white/60' : 'text-sm font-medium'}`}>{v.title}</span>
        <span className="mt-0.5 block text-xs text-white/50">{[note, clock(v.duration), viewsOf(v.views)].filter(Boolean).join(' · ')}</span>
      </span>
      {now ? <span className="text-xs font-semibold text-gold">Playing</span> : <Play className="h-4 w-4 shrink-0 text-white/60" />}
    </button>
  )
}

export function EpisodesSheet({ video, onPick, onClose }: { video: ShortVideo; onPick: (v: ShortVideo, series: ShortVideo[]) => void; onClose: () => void }) {
  const [s, setS] = useState<Series | 'failed' | null>(null)
  const [again, setAgain] = useState(0)
  useEffect(() => { let alive = true; setS(null); getSeries(video.videoId).then((x) => { if (alive) setS(x) }, () => { if (alive) setS('failed') }); return () => { alive = false } }, [video.videoId, again])
  return (
    <Sheet title="Episodes" onClose={onClose}>
      {!s ? <Busy /> : s === 'failed' ? <Failed onClick={() => setAgain(again + 1)} /> : (
        <>
          {s.episodes.length ? s.episodes.map((v) => <Item key={v.videoId} v={v} big={badgeOf(v) ?? undefined} now={v.videoId === video.videoId} onPick={() => onPick(v, s.episodes)} />)
            : <p className="py-3 text-sm text-white/65">{video.channel} hasn’t numbered other episodes of this drama.</p>}
          {s.more.length > 0 && <h3 className="pb-1 pt-4 text-sm font-semibold text-white/80">More from {video.channel}</h3>}
          {s.more.map((v) => <Item key={v.videoId} v={v} onPick={() => onPick(v, [])} />)}
        </>
      )}
    </Sheet>
  )
}

interface MineProps { saves: string[]; likes: string[]; watched: Watched[]; onPick: (v: ShortVideo, all: ShortVideo[], startAt: number) => void; onClose: () => void }
export function MineSheet({ saves, likes, watched, onPick, onClose }: MineProps) {
  const going = watched.filter((w) => !w.finished)
  const [tab, setTab] = useState<'saves' | 'watched' | 'likes'>(saves.length || !going.length ? 'saves' : 'watched')
  const [got, setGot] = useState<Record<string, ShortVideo> | 'failed' | null>(null)
  const [again, setAgain] = useState(0)
  const ids = (tab === 'saves' ? saves : tab === 'likes' ? likes : going.map((w) => w.id)).slice(0, 100)
  const wanted = ids.join()
  useEffect(() => {
    let alive = true
    setGot(null)
    getShorts(wanted ? wanted.split(',') : []).then((v) => { if (alive) setGot(Object.fromEntries(v.map((x) => [x.videoId, x]))) }, () => { if (alive) setGot('failed') })
    return () => { alive = false }
  }, [wanted, again])
  const list = got && got !== 'failed' ? ids.map((id) => got[id]).filter(Boolean) : []
  const at = (id: string) => watched.find((w) => w.id === id && !w.finished)?.position ?? 0
  return (
    <Sheet title="My dramas" onClose={onClose}>
      <div role="group" aria-label="Which dramas" className="mb-2 flex gap-2">
        {([['saves', 'My List'], ['watched', 'Continue'], ['likes', 'Liked']] as const).map(([k, l]) => (
          <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)} className={`rounded-full px-4 py-2 text-sm font-medium ${tab === k ? 'bg-white text-black' : 'glass-thin'}`}>{l}</button>
        ))}
      </div>
      {!got ? <Busy /> : got === 'failed' ? <Failed onClick={() => setAgain(again + 1)} />
        : list.length ? list.map((v) => <Item key={v.videoId} v={v} note={at(v.videoId) ? `Stopped at ${clock(at(v.videoId))}` : undefined} onPick={() => onPick(v, list, at(v.videoId))} />)
          : <p className="py-6 text-sm text-white/65">{tab === 'saves' ? 'Press Save on a drama to keep it here.' : tab === 'likes' ? 'Dramas you like show here.' : 'Dramas you stop halfway show here.'}</p>}
    </Sheet>
  )
}

export function CommentsSheet({ video, onClose }: { video: ShortVideo; onClose: () => void }) {
  return (
    <Sheet title="Comments" onClose={onClose}>
      <p className="py-2 text-sm text-white/70">Comments aren’t in Auri yet. You can read and write them on YouTube.</p>
      <a href={`https://www.youtube.com/watch?v=${video.videoId}`} target="_blank" rel="noopener" className="mb-3 mt-2 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black">Open on YouTube <ExternalLink className="h-4 w-4" /></a>
    </Sheet>
  )
}

const REASONS = ['Not a drama', 'Sexual or violent', 'Spam or misleading', 'Uploaded without permission', 'Something else']
export function ReportSheet({ video, onDone, onClose }: { video: ShortVideo; onDone: () => void; onClose: () => void }) {
  const [state, setState] = useState<'idle' | 'sending' | 'failed'>('idle')
  const send = (reason: string) => { setState('sending'); sendReport(video, reason).then(onDone, () => setState('failed')) }
  return (
    <Sheet title="Report" onClose={onClose}>
      <p className="pb-2 text-sm text-white/65">What’s wrong with this video?</p>
      {REASONS.map((r) => <button key={r} type="button" disabled={state === 'sending'} onClick={() => send(r)} className="block w-full rounded-[14px] px-3 py-3 text-left text-sm font-medium hover:bg-white/10 disabled:opacity-50">{r}</button>)}
      {state === 'failed' && <p role="alert" className="px-3 pt-2 text-sm text-amber-200">The report didn’t go through. Try again.</p>}
    </Sheet>
  )
}
