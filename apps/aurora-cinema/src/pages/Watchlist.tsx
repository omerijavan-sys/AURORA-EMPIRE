import { motion } from 'framer-motion'
import { Bookmark, FolderPlus, Play, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { PosterCard } from '../components/PosterCard'
import { useLibrary } from '../lib/library'
import type { Title } from '../lib/types'

export function Watchlist({ onOpen, onPlay, onBrowse }: { onOpen: (t: Title) => void; onPlay: (t: Title) => void; onBrowse: () => void }) {
  const { watchlist, continueWatching, collections, createCollection, deleteCollection, toggleInCollection, clearProgress } = useLibrary()
  const [filter, setFilter] = useState<'all' | 'movie' | 'tv'>('all')
  const [name, setName] = useState('')
  const items = watchlist.filter((w) => filter === 'all' || w.title.type === filter)

  return (
    <div className="px-5 pb-10 pt-32 sm:px-10 sm:pt-36 lg:px-14">
      <motion.h1 initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="text-4xl font-bold tracking-tight sm:text-5xl">Your Watchlist</motion.h1>
      <p className="mt-2 text-sm text-white/60">Saved on this device and synced to your account when you're signed in.</p>

      {continueWatching.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 text-lg font-semibold">Continue Watching</h2>
          <div className="no-scrollbar -mx-5 flex gap-4 overflow-x-auto px-5 pb-4 pt-2 sm:-mx-10 sm:px-10 lg:-mx-14 lg:px-14">
            {continueWatching.map((c) => (
              <div key={`${c.title.type}:${c.title.id}`}>
                <PosterCard title={c.title} variant="landscape" onOpen={onPlay} />
                <div className="mt-2 flex items-center justify-between gap-2 px-1 text-xs text-white/60">
                  <span className="flex items-center gap-1.5"><Play className="h-3 w-3 fill-white/60" />{c.label ?? 'Trailer'}</span>
                  <button type="button" onClick={() => clearProgress(c.title)} aria-label={`Remove ${c.title.title} from Continue Watching`} className="rounded-full p-1 hover:bg-white/10"><X className="h-3.5 w-3.5" /></button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="mt-10">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Saved Titles <span className="text-white/40">· {watchlist.length}</span></h2>
          <div className="glass-thin flex rounded-full p-1">
            {(['all', 'movie', 'tv'] as const).map((f) => (
              <button key={f} type="button" onClick={() => setFilter(f)} className="relative rounded-full px-4 py-1.5 text-sm" aria-pressed={filter === f}>
                {filter === f && <motion.span layoutId="wl-filter" className="absolute inset-0 rounded-full bg-white" />}
                <span className={`relative ${filter === f ? 'text-black' : 'text-white/80'}`}>{f === 'all' ? 'All' : f === 'movie' ? 'Movies' : 'Series'}</span>
              </button>
            ))}
          </div>
        </div>
        {items.length === 0 ? (
          <div className="glass flex flex-col items-center rounded-[28px] px-6 py-14 text-center">
            <Bookmark className="h-8 w-8 text-white/50" />
            <p className="mt-3 font-medium">Nothing saved yet</p>
            <p className="mt-1 max-w-sm text-sm text-white/60">Tap “Watchlist” on any title to keep it here — it works offline too.</p>
            <button type="button" onClick={onBrowse} className="cta-led mt-5 rounded-full px-5 py-2.5 text-sm font-semibold">Discover something</button>
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(9.25rem,1fr))] justify-items-center gap-x-3 gap-y-6 sm:grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))]">
            {items.map((w) => <PosterCard key={`${w.title.type}:${w.title.id}`} title={w.title} onOpen={onOpen} />)}
          </div>
        )}
      </section>

      <section className="mt-14">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Collections</h2>
          <form className="glass flex items-center gap-2 rounded-full py-1 pl-4 pr-1" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { createCollection(name); setName('') } }}>
            <FolderPlus className="h-4 w-4 text-white/60" />
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New collection" aria-label="New collection name" className="w-40 bg-transparent text-sm outline-none placeholder:text-white/40" />
            <button type="submit" className="rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-black">Create</button>
          </form>
        </div>
        {collections.length === 0 ? (
          <p className="text-sm text-white/55">Group titles your way — “Date Night”, “Friday with the crew”, “Nolan marathon”. Add titles from any detail sheet.</p>
        ) : (
          <div className="space-y-8">
            {collections.map((c) => (
              <div key={c.id}>
                <div className="mb-2 flex items-center gap-3">
                  <h3 className="font-semibold">{c.name}</h3>
                  <span className="text-xs text-white/45">{c.items.length} titles</span>
                  <button type="button" onClick={() => deleteCollection(c.id)} aria-label={`Delete collection ${c.name}`} className="ml-auto rounded-full p-2 text-white/60 hover:bg-white/10 hover:text-white"><Trash2 className="h-4 w-4" /></button>
                </div>
                {c.items.length ? (
                  <div className="no-scrollbar -mx-5 flex gap-3 overflow-x-auto px-5 pb-4 pt-2 sm:-mx-10 sm:px-10 lg:-mx-14 lg:px-14">
                    {c.items.map((t) => (
                      <div key={`${t.type}:${t.id}`} className="relative">
                        <PosterCard title={t} onOpen={onOpen} />
                        <button type="button" onClick={() => toggleInCollection(c.id, t)} aria-label={`Remove ${t.title} from ${c.name}`} className="glass absolute -right-1 -top-1 z-20 grid h-7 w-7 place-items-center rounded-full"><X className="h-3.5 w-3.5" /></button>
                      </div>
                    ))}
                  </div>
                ) : <p className="text-sm text-white/50">Empty — add titles from their detail sheet.</p>}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
