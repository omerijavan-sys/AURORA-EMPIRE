import { ArrowLeft, Check, Library, Loader2, Play, Plus, Search, X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { badgeOf, CATEGORIES, clock, isDubbed, isWhole, labelOf, type ShortVideo, viewsOf } from '../../lib/shorts/api'
import { Chip } from '../drama/DramaHome'
import { DramaRow } from '../drama/DramaRow'
import { Note, Round } from './parts'
import type { useFeed } from './useFeed'

export type Feed = ReturnType<typeof useFeed>
export const WHOLE = 'full'

interface Props {
  category: string
  /** What was searched for, or ''. */
  q: string
  typed: string
  feed: Feed
  /** Whole dramas, for the row on For You. */
  whole: Feed
  /** Whole dramas and episodes that were left halfway, with the second each stopped at. */
  going: { v: ShortVideo; at: number }[]
  follows: string[]
  online: boolean
  toast: string
  /** The reel is on top. */
  behind: boolean
  onType: (text: string) => void
  onSearch: (text: string) => void
  onCategory: (id: string) => void
  onFollow: (id: string) => void
  onPick: (v: ShortVideo, from: 'main' | 'whole' | 'going') => void
  onMine: () => void
  onBack: () => void
}

/** Many dramas to choose from. Picking one opens the reel. */
export function Browse({ category, q, typed, feed, whole, going, follows, online, toast, behind, onType, onSearch, onCategory, onFollow, onPick, onMine, onBack }: Props) {
  const { videos, status, more } = feed
  const page = useRef<HTMLDivElement>(null)
  const near = () => { const el = page.current; return !!el && el.scrollHeight - el.scrollTop - el.clientHeight < el.clientHeight }
  // Also when the first page doesn't fill a tall screen.
  useEffect(() => { if (status === 'idle' && near()) void more() }, [status, videos.length, more])
  useEffect(() => { page.current?.scrollTo({ top: 0, behavior: 'instant' }) }, [category, q])
  const chips = useRef<HTMLDivElement>(null)
  useEffect(() => { const c = chips.current?.querySelector<HTMLElement>('[aria-pressed=true]'); if (c) chips.current!.scrollTo({ left: c.offsetLeft - 60, behavior: 'smooth' }) }, [category, q])

  const home = !q && category === CATEGORIES[0].id
  const long = videos.filter(isWhole)
  const short = videos.filter((v) => !isWhole(v))
  const followed = follows.includes(category)
  const followable = !q && !home
  const name = q ? `Results for “${q}”` : home ? 'For You' : labelOf(category)
  return (
    <div ref={page} data-browse inert={behind} aria-hidden={behind} onScroll={() => { if (status === 'idle' && near()) void more() }} className="absolute inset-0 isolate overflow-y-auto overscroll-contain bg-obsidian pb-[max(2rem,env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-10 space-y-2 bg-obsidian/95 pb-2 pt-[max(0.6rem,env(safe-area-inset-top))] backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-2 px-3">
          <Round label="Back" onClick={onBack}><ArrowLeft className="h-5 w-5" /></Round>
          <form role="search" onSubmit={(e) => { e.preventDefault(); if (typed.trim().length > 1) onSearch(typed.trim()); (document.activeElement as HTMLElement | null)?.blur() }} className="flex min-w-0 flex-1 items-center gap-2 rounded-full bg-white/10 px-3.5 py-2">
            <Search className="h-4 w-4 shrink-0 text-white/60" />
            <input value={typed} onChange={(e) => onType(e.target.value)} maxLength={80} placeholder="Search micro dramas" aria-label="Search micro dramas" enterKeyHint="search" className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-white/40" />
            {(typed || q) && <button type="button" aria-label="Clear search" onClick={() => onSearch('')}><X className="h-4 w-4 text-white/60" /></button>}
          </form>
          <Round label="My dramas" onClick={onMine}><Library className="h-5 w-5" /></Round>
        </div>
        <div ref={chips} role="group" aria-label="Categories" className="no-scrollbar relative flex gap-1.5 overflow-x-auto px-3">
          {CATEGORIES.map((c) => <Chip key={c.id} on={!q && c.id === category} onClick={() => onCategory(c.id)}>{follows.includes(c.id) ? `✓ ${c.label}` : c.label}</Chip>)}
        </div>
      </header>

      {home && (
        <div className="pt-3">
          <DramaRow title="Continue Watching" count={going.length}>
            {going.map(({ v, at }) => <div key={v.videoId} className={`shrink-0 snap-start ${isWhole(v) ? 'w-52' : 'w-28'}`}><Card v={v} at={at} onPick={() => onPick(v, 'going')} /></div>)}
          </DramaRow>
          <DramaRow title="Full Dramas, 1 to 3 Hours" count={whole.videos.length}>
            {whole.videos.slice(0, 20).map((v) => <div key={v.videoId} className="w-52 shrink-0 snap-start sm:w-64"><Card v={v} onPick={() => onPick(v, 'whole')} /></div>)}
            <button type="button" onClick={() => onCategory(WHOLE)} className="glass-thin grid aspect-video w-40 shrink-0 place-items-center rounded-[14px] text-sm font-semibold">See all full dramas</button>
          </DramaRow>
        </div>
      )}

      <section aria-label={name ?? 'Dramas'} className="px-3 pt-2 sm:px-10 lg:px-14">
        <div className="mb-3 flex items-center justify-between gap-3 px-2 sm:px-0">
          <h1 className="min-w-0 truncate text-lg font-semibold tracking-tight sm:text-xl">{name}</h1>
          {followable && <button type="button" aria-pressed={followed} aria-label={`Follow ${name}`} onClick={() => onFollow(category)} className="flex shrink-0 items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold">{followed ? <><Check className="h-3.5 w-3.5 text-emerald-300" /> Following</> : <><Plus className="h-3.5 w-3.5" /> Follow</>}</button>}
        </div>
        {long.length > 0 && <Grid wide>{long.map((v) => <Card key={v.videoId} v={v} onPick={() => onPick(v, 'main')} />)}</Grid>}
        {long.length > 0 && short.length > 0 && <h2 className="mb-3 mt-6 px-2 text-base font-semibold sm:px-0">Short episodes</h2>}
        {short.length > 0 && <Grid>{short.map((v) => <Card key={v.videoId} v={v} onPick={() => onPick(v, 'main')} />)}</Grid>}

        {videos.length ? (
          <div className="grid min-h-24 place-items-center pt-6">
            {status === 'loading' ? <Loader2 aria-label="Loading more" className="h-7 w-7 animate-spin text-white/60" />
              : status === 'failed' ? <Note text="More dramas couldn’t be loaded." button="Retry" onClick={() => void more()} />
                : status === 'end' && <p className="text-sm text-white/60">{toast || 'That’s everything here for now.'}</p>}
          </div>
        ) : status === 'loading' ? <Loading wide={category === WHOLE && !q} /> : (
          <div className="grid min-h-[45svh] place-items-center">
            {!online ? <Note text="You’re offline. Micro dramas play from YouTube, so they need a connection." button="Retry" onClick={() => void more()} />
              : status === 'failed' ? <Note text="The dramas couldn’t be loaded." button="Retry" onClick={() => void more()} />
                : q ? <Note text={toast || `No dramas found for “${q}”.`} button="Back to all dramas" onClick={() => onSearch('')} />
                  : <Note text={toast || 'No dramas here right now. Try another category.'} button="Retry" onClick={() => void more()} />}
          </div>
        )}
      </section>
    </div>
  )
}

const Grid = ({ wide, children }: { wide?: boolean; children: ReactNode }) => (
  <div className={`grid gap-x-2.5 gap-y-5 ${wide ? 'grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] sm:grid-cols-[repeat(auto-fill,minmax(16rem,1fr))]' : 'grid-cols-[repeat(auto-fill,minmax(6.4rem,1fr))] sm:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))]'}`}>{children}</div>
)

function Card({ v, at = 0, onPick }: { v: ShortVideo; at?: number; onPick: () => void }) {
  const badge = badgeOf(v) ?? (isDubbed(v) ? 'English dub' : null)
  return (
    <button type="button" data-card onClick={onPick} aria-label={`Play ${v.title}`} className="group block w-full text-left outline-none">
      <span className={`relative block w-full overflow-hidden rounded-[14px] bg-white/[0.06] group-focus-visible:ring-2 group-focus-visible:ring-white ${isWhole(v) ? 'aspect-video' : 'aspect-[9/16]'}`}>
        <img src={v.thumbnail} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
        <span className="absolute inset-0 grid place-items-center opacity-0 transition group-hover:opacity-100"><Play className="h-9 w-9 fill-white drop-shadow-lg" /></span>
        {badge && <span className="absolute left-1.5 top-1.5 rounded-md bg-gold px-1.5 py-0.5 text-[10px] font-bold text-black">{badge}</span>}
        <span className="absolute bottom-1.5 right-1.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold">{at ? `${clock(at)} of ` : ''}{clock(v.duration)}</span>
        {at > 0 && <span className="absolute inset-x-0 bottom-0 h-1 bg-white/25"><span className="block h-full bg-crimson" style={{ width: `${Math.min(100, (at / v.duration) * 100)}%` }} /></span>}
      </span>
      <span className="mt-1.5 line-clamp-2 text-xs font-medium leading-snug sm:text-sm">{v.title}</span>
      <span className="mt-0.5 block truncate text-[11px] text-white/55">{[v.channel.trim(), viewsOf(v.views)].filter(Boolean).join(' · ')}</span>
    </button>
  )
}
const Loading = ({ wide }: { wide: boolean }) => (
  <div role="status" aria-label="Loading micro dramas" className="animate-pulse"><Grid wide={wide}>{Array.from({ length: 12 }, (_, i) => <span key={i} className={`rounded-[14px] bg-white/[0.08] ${wide ? 'aspect-video' : 'aspect-[9/16]'}`} />)}</Grid></div>
)
