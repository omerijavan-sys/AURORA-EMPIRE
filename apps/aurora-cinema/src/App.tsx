import { AnimatePresence, motion } from 'framer-motion'
import { useCallback, useEffect, useState } from 'react'
import { AmbientCanvas } from './components/AmbientCanvas'
import { AuthSheet } from './components/AuthSheet'
import { DetailSheet } from './components/DetailSheet'
import { Footer } from './components/Footer'
import { TopBar } from './components/Nav'
import { SearchModal } from './components/SearchModal'
import { TheaterPlayer } from './components/TheaterPlayer'
import { CATALOG } from './lib/catalog'
import { makeRoomCode, PartyRoom } from './lib/party'
import { getDetail } from './lib/tmdb'
import type { MediaType, Page, Title } from './lib/types'
import { AICinema } from './pages/AICinema'
import { Browse } from './pages/Browse'
import { DramaSection } from './pages/DramaSection'
import { Watchlist } from './pages/Watchlist'

const PAGES: Page[] = ['discover', 'movies', 'tv', 'drama', 'ai', 'watchlist']
const pageFromHash = (): Page => {
  const h = location.hash.replace('#', '').split('/')[0] as Page
  return PAGES.includes(h) ? h : 'discover'
}

/** The part after "#drama/": a drama id, then an episode number while one plays. */
const dramaPathFromHash = () => (location.hash.startsWith('#drama/') ? decodeURIComponent(location.hash.slice(7)) : '')

const partyName = () => {
  try {
    const k = 'ac:party:name'
    const v = localStorage.getItem(k)
    if (v) return v
    const n = `Guest ${Math.floor(1000 + Math.random() * 9000)}`
    localStorage.setItem(k, n)
    return n
  } catch {
    return 'Guest'
  }
}

interface PlayState { title: Title; videoKey?: string; label?: string; party?: PartyRoom | null }

export default function App() {
  const [page, setPage] = useState<Page>(pageFromHash)
  const [dramaPath, setDramaPath] = useState(dramaPathFromHash)
  const [focus, setFocus] = useState<Title | null>(null)
  const [detail, setDetail] = useState<Title | null>(null)
  const [play, setPlay] = useState<PlayState | null>(null)
  const [search, setSearch] = useState<null | 'search' | 'ai'>(null)
  const [account, setAccount] = useState(false)

  const navigate = useCallback((p: Page) => {
    setPage(p)
    setDramaPath('')
    history.pushState(null, '', p === 'discover' ? location.pathname : `#${p}`)
    scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  const openDrama = useCallback((path: string, how: 'open' | 'replace' | 'back') => {
    // Opened from inside Auri: step back in history, so the phone's back button and this one agree.
    if (how === 'back' && history.state?.drama) { history.back(); return }
    const url = path ? `#drama/${path}` : '#drama'
    if (how === 'open') history.pushState({ drama: true }, '', url)
    else history.replaceState(history.state, '', url)
    setDramaPath(path)
  }, [])

  useEffect(() => {
    const f = () => { setPage(pageFromHash()); setDramaPath(dramaPathFromHash()) }
    addEventListener('popstate', f)
    return () => removeEventListener('popstate', f)
  }, [])

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA' && !play && !dramaPath.includes('/')) { e.preventDefault(); setSearch('search') }
    }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [play, dramaPath])

  // Join a watch party from an invite link: ?party=CODE&t=movie:27205
  useEffect(() => {
    const u = new URL(location.href)
    const code = u.searchParams.get('party')
    const t = u.searchParams.get('t')
    if (!code || !t) return
    const [type, idStr] = t.split(':') as [MediaType, string]
    const id = Number(idStr)
    if (!['movie', 'tv'].includes(type) || !id) return
    let room: PartyRoom | null = null
    ;(async () => {
      const seed = CATALOG.find((x) => x.id === id && x.type === type)
      const d = await getDetail(type, id, seed).catch(() => null)
      if (!d) return
      room = new PartyRoom(code.toUpperCase().slice(0, 8), partyName())
      await room.connect()
      setPlay({ title: d, party: room })
    })()
    history.replaceState(null, '', location.pathname + location.hash)
  }, [])

  const openPlayer = useCallback((t: Title, videoKey?: string, label?: string) => setPlay({ title: t, videoKey, label }), [])

  const startParty = useCallback(async (t: Title) => {
    const room = new PartyRoom(makeRoomCode(), partyName())
    await room.connect()
    setPlay({ title: t, party: room })
  }, [])

  const closePlayer = useCallback(() => {
    play?.party?.leave()
    setPlay(null)
  }, [play])

  const open = useCallback((t: Title) => { setSearch(null); setDetail(t) }, [])

  return (
    <div className="relative min-h-svh">
      <AmbientCanvas focus={detail ?? focus} />
      <TopBar page={page} onNavigate={navigate} onSearch={() => setSearch(page === 'ai' ? 'ai' : 'search')} onAccount={() => setAccount(true)} />

      <main>
        <AnimatePresence mode="wait">
          <motion.div key={page} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
            {(page === 'discover' || page === 'movies' || page === 'tv') && <Browse page={page} onOpen={open} onPlay={(t) => openPlayer(t)} onFocusTitle={setFocus} />}
            {page === 'drama' && <DramaSection path={dramaPath} onPath={openDrama} onFocusTitle={setFocus} />}
            {page === 'ai' && <AICinema onOpen={open} />}
            {page === 'watchlist' && <Watchlist onOpen={open} onPlay={(t) => openPlayer(t)} onBrowse={() => navigate('discover')} />}
          </motion.div>
        </AnimatePresence>
      </main>

      <Footer />

      <AnimatePresence>
        {detail && (
          <DetailSheet
            key={`${detail.type}:${detail.id}`}
            title={detail}
            onClose={() => setDetail(null)}
            onOpen={(t) => setDetail(t)}
            onPlay={openPlayer}
            onParty={(t) => void startParty(t)}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>{search && <SearchModal initialMode={search} onClose={() => setSearch(null)} onOpen={open} />}</AnimatePresence>
      <AnimatePresence>{account && <AuthSheet onClose={() => setAccount(false)} />}</AnimatePresence>
      <AnimatePresence>
        {play && <TheaterPlayer key={`${play.title.type}:${play.title.id}:${play.videoKey ?? ''}:${play.party?.code ?? ''}`} {...play} onClose={closePlayer} />}
      </AnimatePresence>
    </div>
  )
}
