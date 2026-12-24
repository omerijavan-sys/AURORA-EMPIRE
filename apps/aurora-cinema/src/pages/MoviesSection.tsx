import { RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Classics } from '../components/movies/Classics'
import { FreeDramas } from '../components/movies/FreeDramas'
import { Downloads } from '../components/movies/Downloads'
import { MovieDetails } from '../components/movies/MovieDetails'
import { MoviePlayer } from '../components/movies/MoviePlayer'
import { MoviesHome } from '../components/movies/MoviesHome'
import { MyVideo } from '../components/movies/MyVideo'
import { Trailers } from '../components/movies/Trailers'
import { WatchHistory } from '../components/movies/WatchHistory'
import { getMovie } from '../lib/movies/tmdbService'
import type { Movie } from '../lib/movies/types'
import type { Title } from '../lib/types'

interface Props {
  /** What follows "#movies/" in the address: "", "classics", "dramas", "trailers", "downloads", "downloads/video", "history", "808", "808/watch" or "808/trailer". */
  path: string
  onPath: (path: string, how: 'open' | 'replace' | 'back') => void
  /** Leaves for the Drama tab. */
  onDrama: () => void
  onFocusTitle: (t: Title) => void
  /** Opens the sheet with watch party, collections and paid services. */
  onMore: (t: Title) => void
}

export function MoviesSection({ path, onPath, onDrama, onFocusTitle, onMore }: Props) {
  const [place, mode] = path.split('/')
  const id = /^\d+$/.test(place) ? Number(place) : null
  const page = place === 'classics' || place === 'dramas' || place === 'downloads' || place === 'history' || place === 'trailers' ? place : null
  const [known, setKnown] = useState<Title | null>(null)
  const [movie, setMovie] = useState<Movie | null>(null)
  const [failed, setFailed] = useState<number | null>(null)
  const [tries, setTries] = useState(0)
  /** A video from the viewer's device. It can't survive a reload, so the page behind it shows then. */
  const [video, setVideo] = useState<File | null>(null)

  const seed = useRef<Title | null>(null)
  useEffect(() => {
    if (!id) return
    let alive = true
    getMovie(id, seed.current?.id === id ? seed.current : undefined).then((m) => { if (alive) { setMovie(m); setFailed(null) } }, () => { if (alive) setFailed(id) })
    return () => { alive = false }
  }, [id, tries])

  // Each page opens at its top; going back returns to where the last one was.
  const spots = useRef<Record<string, number>>({})
  const shown = useRef(place)
  useLayoutEffect(() => {
    if (shown.current === place) return
    shown.current = place
    scrollTo({ top: spots.current[place] ?? 0, behavior: 'instant' })
  }, [place])

  const go = (to: string) => {
    spots.current[place] = scrollY
    const next = to.split('/')[0]
    if (next !== place) delete spots.current[next]
    onPath(to, 'open')
  }
  const open = (m: Title) => { seed.current = m; setKnown(m); go(String(m.id)) }
  const play = (m: Title) => { seed.current = m; setKnown(m); go(`${m.id}/watch`) }
  const close = useCallback(() => onPath(place, 'back'), [onPath, place])
  const back = () => onPath('', 'back')

  const full = movie?.id === id ? movie : null
  const title = full ?? (known?.id === id ? known : null)
  const unknown = path !== '' && !id && !page
  return (
    <>
      {/* The home page stays mounted, so search, filters and rows are as they were on the way back. */}
      <div hidden={!!place}><MoviesHome active={!place} onOpen={open} onPlay={play} onPage={go} onFocus={onFocusTitle} /></div>
      {page === 'classics' && <Classics onBack={back} onOpen={open} onFocus={onFocusTitle} />}
      {page === 'dramas' && <FreeDramas onBack={() => (history.state?.inside ? back() : onDrama())} onOpen={open} onDownloads={() => go('downloads')} onFocus={onFocusTitle} />}
      {page === 'trailers' && <Trailers onBack={back} onOpen={open} onFocus={onFocusTitle} />}
      {page === 'downloads' && <Downloads onBack={back} onPlay={play} onDramas={() => go('dramas')} onClassics={() => go('classics')} onVideo={(f) => { setVideo(f); go('downloads/video') }} />}
      {page === 'downloads' && mode === 'video' && video && <MyVideo file={video} onClose={close} />}
      {page === 'history' && <WatchHistory onBack={back} onPlay={play} />}
      {id && title && <MovieDetails key={id} title={title} movie={full} onBack={back} onOpen={open} onPlay={(m) => go(`${id}/${m}`)} onMore={onMore} onFocus={onFocusTitle} />}
      {id && !title && failed !== id && <div className="h-[80svh] animate-pulse bg-gradient-to-b from-white/[0.05] to-transparent" role="status" aria-label="Loading movie" />}
      {((id && !title && failed === id) || unknown) && (
        <div className="grid min-h-[80svh] place-items-center px-5">
          <div className="glass flex max-w-sm flex-col items-center rounded-[28px] px-6 py-10 text-center">
            <p className="text-sm text-white/80">{unknown ? 'This page isn’t in Auri.' : 'This movie couldn’t be loaded. Check your connection and try again.'}</p>
            <div className="mt-4 flex gap-2.5">
              {!unknown && <button type="button" onClick={() => { setFailed(null); setTries((n) => n + 1) }} className="flex items-center gap-2 rounded-full bg-white px-5 py-2 text-sm font-semibold text-black"><RefreshCw className="h-4 w-4" /> Retry</button>}
              <button type="button" onClick={() => onPath('', 'replace')} className="glass rounded-full px-5 py-2 text-sm font-semibold">All movies</button>
            </div>
          </div>
        </div>
      )}
      {id && (mode === 'watch' || mode === 'trailer') && (
        <MoviePlayer key={`${id}:${mode}`} title={title} movie={full} failed={failed === id && !full} onReload={() => { setFailed(null); setTries((n) => n + 1) }} mode={mode} onClose={close} />
      )}
    </>
  )
}
