import { RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { DramaDetails } from '../components/drama/DramaDetails'
import { DramaHome, DramaHomeSkeleton } from '../components/drama/DramaHome'
import { DramaPlayer } from '../components/drama/DramaPlayer'
import { MicroDrama } from '../components/shorts/MicroDrama'
import { asTitle, loadDramas, playableDramas } from '../lib/drama/catalog'
import type { Drama } from '../lib/drama/types'
import type { Title } from '../lib/types'

interface Props {
  /** What follows "#drama/" in the address: "", "goblin" or "goblin/3". */
  path: string
  onPath: (path: string, how: 'open' | 'replace' | 'back') => void
  onFocusTitle: (t: Title) => void
  /** Opens something in Movies: a film's id, or "dramas" for the ones to download. */
  onMovies: (path: string) => void
  onAccount: () => void
  /** The sign-in sheet is on top. */
  covered: boolean
}

/** Where the list was when a free drama was opened. */
let spot = 0

export function DramaSection({ path, onPath, onFocusTitle, onMovies, onAccount, covered }: Props) {
  const [dramas, setDramas] = useState<Drama[] | null>(null)
  const [failed, setFailed] = useState(false)
  const homeScroll = useRef(0)
  const keepSpot = () => { spot = scrollY }
  const [id, ep, short] = path.split('/')

  const load = useCallback(() => { loadDramas().then((d) => { setDramas(d); setFailed(false) }, () => setFailed(true)) }, [])
  useEffect(load, [load])

  // Each drama opens at its top; going back returns to where the list was.
  const shown = useRef(id)
  useLayoutEffect(() => {
    if (shown.current === id) return
    shown.current = id
    scrollTo({ top: id ? 0 : homeScroll.current, behavior: 'instant' })
  }, [id])

  // Back from a free drama, which opens in Movies.
  useLayoutEffect(() => {
    if (!dramas || !spot) return
    if (!id) scrollTo({ top: spot, behavior: 'instant' })
    spot = 0
  }, [dramas, id])

  const focus = useCallback((d: Drama) => onFocusTitle(asTitle(d)), [onFocusTitle])
  const go = (to: string) => { if (!id) homeScroll.current = scrollY; onPath(to, 'open') }
  const open = (d: Drama) => go(d.id)
  const play = (d: Drama, episode: number) => go(`${d.id}/${episode}`)
  const nextEpisode = useCallback((n: number) => onPath(`${id}/${n}`, 'replace'), [onPath, id])
  const closePlayer = useCallback(() => onPath(id, 'back'), [onPath, id])

  if (id === 'micro') return <MicroDrama category={ep} drama={short} covered={covered} onPath={onPath} onAccount={onAccount} />
  if (failed) return <Message text="The dramas couldn’t be loaded. Check your connection and try again." button="Retry" onClick={load} />
  if (!dramas) return <DramaHomeSkeleton />

  const drama = id ? dramas.find((d) => d.id === id) : undefined
  if (id && !drama) return <Message text="This drama isn’t in Auri." button="See all dramas" onClick={() => onPath('', 'replace')} />
  const episode = Number(ep)
  return (
    <>
      {/* The list stays mounted under a drama, so search, filters and rows are as they were on the way back. */}
      <div hidden={!!drama}><DramaHome dramas={dramas} active={!drama} onOpen={open} onPlay={play} onFocus={focus} onMicro={() => go('micro/for-you')} onMovies={(p) => { keepSpot(); onMovies(p) }} /></div>
      {drama && <DramaDetails key={drama.id} drama={drama} dramas={dramas} onBack={() => onPath('', 'back')} onOpen={open} onPlay={play} onFocus={focus} />}
      {drama && Number.isInteger(episode) && episode >= 1 && episode <= drama.totalEpisodes && (
        <DramaPlayer key={`play:${drama.id}`} drama={drama} episode={episode} onClose={closePlayer} onEpisode={nextEpisode} others={playableDramas(drama, dramas)} onOther={(d) => onPath(`${d.id}/1`, 'replace')} />
      )}
    </>
  )
}

function Message({ text, button, onClick }: { text: string; button: string; onClick: () => void }) {
  return (
    <div className="grid min-h-[80svh] place-items-center px-5">
      <div className="glass flex max-w-sm flex-col items-center rounded-[28px] px-6 py-10 text-center">
        <p className="text-sm text-white/80">{text}</p>
        <button type="button" onClick={onClick} className="mt-4 flex items-center gap-2 rounded-full bg-white px-5 py-2 text-sm font-semibold text-black"><RefreshCw className="h-4 w-4" /> {button}</button>
      </div>
    </div>
  )
}
