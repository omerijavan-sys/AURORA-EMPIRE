import { motion } from 'framer-motion'
import { Bookmark, Compass, Drama, Film, Search, Sparkles, Tv, User, CloudOff, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLibrary } from '../lib/library'
import type { Page } from '../lib/types'

export const NAV: { id: Page; label: string; icon: typeof Compass }[] = [
  { id: 'discover', label: 'Discover', icon: Compass },
  { id: 'movies', label: 'Movies', icon: Film },
  { id: 'tv', label: 'TV Shows', icon: Tv },
  { id: 'drama', label: 'Drama', icon: Drama },
  { id: 'ai', label: 'AI Cinema', icon: Sparkles },
  { id: 'watchlist', label: 'Watchlist', icon: Bookmark },
]

function useScrolled(y = 40) {
  const [s, setS] = useState(false)
  useEffect(() => {
    const f = () => setS(scrollY > y)
    f()
    addEventListener('scroll', f, { passive: true })
    return () => removeEventListener('scroll', f)
  }, [y])
  return s
}

function Dock({ page, onNavigate, compact, id }: { page: Page; onNavigate: (p: Page) => void; compact: boolean; id: string }) {
  return (
    <motion.nav layout transition={{ type: 'spring', stiffness: 300, damping: 30 }} className="glass flex items-center gap-1 rounded-full p-1.5" aria-label="Primary">
      {NAV.map(({ id: pid, label, icon: Icon }) => {
        const active = page === pid
        return (
          <button key={pid} type="button" onClick={() => onNavigate(pid)} aria-current={active ? 'page' : undefined} aria-label={label}
            className="relative flex items-center gap-2 rounded-full px-2.5 py-2 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-white min-[375px]:px-3 sm:px-4">
            {active && <motion.span layoutId={`dock-pill-${id}`} className="absolute inset-0 rounded-full bg-white shadow-[0_6px_24px_-6px_rgba(255,255,255,0.5)]" transition={{ type: 'spring', stiffness: 420, damping: 32 }} />}
            <Icon className={`relative h-4 w-4 ${active ? 'text-black' : 'text-white/80'} ${pid === 'ai' && !active ? 'text-gold' : ''}`} />
            <motion.span layout className={`relative whitespace-nowrap ${active ? 'inline text-black' : `text-white/80 ${compact ? 'hidden' : 'hidden xl:inline'}`}`}>
              {label}
            </motion.span>
          </button>
        )
      })}
    </motion.nav>
  )
}

interface Props { page: Page; onNavigate: (p: Page) => void; onSearch: () => void; onAccount: () => void }

export function TopBar({ page, onNavigate, onSearch, onAccount }: Props) {
  const scrolled = useScrolled()
  const { session, syncing, online } = useLibrary()
  return (
    <>
      <header className="pointer-events-none fixed inset-x-0 top-0 z-40 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="flex items-center gap-3 px-3 sm:px-6 lg:px-10">
          <button type="button" onClick={() => onNavigate('discover')} className={`pointer-events-auto flex items-center gap-2 rounded-full py-1.5 pl-1.5 pr-4 transition ${scrolled ? 'glass' : ''}`} aria-label="Auri home">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-[conic-gradient(from_200deg,#ff2d55,#f5c451,#ff2d55)] shadow-[0_0_20px_rgba(255,45,85,0.5)]">
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-white"><path d="M8 5.5v13l10.5-6.5z" /></svg>
            </span>
            <span className="text-[15px] font-semibold tracking-tight">Auri</span>
          </button>
          <div className="pointer-events-auto mx-auto hidden md:block">
            <Dock page={page} onNavigate={onNavigate} compact={scrolled} id="top" />
          </div>
          <div className="pointer-events-auto ml-auto flex items-center gap-2 md:ml-0">
            {!online && <span className="glass grid h-10 w-10 place-items-center rounded-full" title="Offline — changes will sync later"><CloudOff className="h-4 w-4 text-white/70" /></span>}
            <button type="button" onClick={onSearch} className="glass flex h-10 items-center gap-2 rounded-full pl-3.5 pr-3.5 text-sm text-white/80 lg:pr-12" aria-label="Search and ask AI">
              <Search className="h-4 w-4" /><span className="hidden lg:inline">Search or ask AI</span>
              <kbd className="ml-6 hidden rounded-md border border-white/15 px-1.5 text-[10px] text-white/50 xl:inline">/</kbd>
            </button>
            <button type="button" onClick={onAccount} className="glass grid h-10 w-10 place-items-center rounded-full" aria-label={session ? 'Account' : 'Sign in'}>
              {syncing ? <RefreshCw className="h-4 w-4 animate-spin" /> : session ? (
                <span className="grid h-7 w-7 place-items-center rounded-full bg-gradient-to-br from-crimson to-gold text-xs font-bold">{session.user.email?.[0]?.toUpperCase()}</span>
              ) : <User className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden">
        <div className="pointer-events-auto"><Dock page={page} onNavigate={onNavigate} compact id="bottom" /></div>
      </div>
    </>
  )
}
