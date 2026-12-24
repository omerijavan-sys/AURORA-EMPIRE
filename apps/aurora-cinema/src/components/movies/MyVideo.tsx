import { ArrowLeft, Loader2, Play } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useBars } from '../../hooks/useBars'
import { useFullScreen } from '../../hooks/useFullScreen'
import { useLook } from '../../lib/movies/looks'
import type { Media } from '../../lib/movies/media'
import type { MovieSource } from '../../lib/movies/types'
import type { FrameState } from '../drama/YouTubeFrame'
import { ArchiveVideo } from './ArchiveVideo'
import { DubCaption, DubMenu } from './DubMenu'
import { LookMenu } from './LookMenu'
import { MovieControls } from './MovieControls'

/** Plays a video from the viewer's own device, with picture enhancement and the live voice translator. The video itself never leaves the device. */
export function MyVideo({ file, onClose }: { file: File; onClose: () => void }) {
  const shell = useRef<HTMLDivElement>(null)
  const [url, setUrl] = useState('')
  const [media, setMedia] = useState<Media | null>(null)
  const [state, setState] = useState<FrameState>('waiting')
  const [failed, setFailed] = useState(false)
  const [caption, setCaption] = useState('')
  const [look, setLook] = useLook()
  const { full, toggleFull } = useFullScreen(shell)
  const playing = state === 'playing'
  const { bars, poke } = useBars(`${full}${playing}`)
  const shown = bars || !playing
  const reveals = useRef(false) // this tap only brings the bars back
  const name = file.name.replace(/\.\w{2,5}$/, '')

  useEffect(() => {
    const u = URL.createObjectURL(file)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address has to be freed again, so it can't be made while rendering
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [file])
  const source = useMemo((): Extract<MovieSource, { kind: 'archive' }> => ({ kind: 'archive', key: url, itemId: '', url, local: { file: url } }), [url])

  useEffect(() => {
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = before }
  }, [])
  useEffect(() => {
    const k = (e: KeyboardEvent) => { poke(); if (e.key === 'Escape' && !document.fullscreenElement) { if (full) toggleFull(); else onClose() } }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [poke, full, toggleFull, onClose])
  const ready = useCallback((m: Media) => setMedia(m), [])

  return createPortal(
    <div ref={shell} role="dialog" aria-modal="true" aria-label={name} onMouseMove={poke} onTouchStart={poke} className={`fixed inset-0 z-[60] overflow-hidden bg-black text-white ${shown ? '' : 'cursor-none'}`}>
      {url && !failed && <ArchiveVideo key={url} source={source} startAt={0} title={name} look={look} onReady={ready} onState={setState} onError={() => setFailed(true)} />}
      {failed ? (
        <div className="absolute inset-0 grid place-items-center p-6 text-center">
          <div><p className="font-semibold">This video won’t play here</p><p className="mt-1 text-sm text-white/65">This device can’t read its format. MP4 (H.264) works best.</p></div>
        </div>
      ) : (
        <button type="button" tabIndex={-1} aria-hidden onPointerDown={() => { reveals.current = !shown }} onClick={() => { if (reveals.current && matchMedia('(pointer: coarse)').matches) return poke(); if (playing) media?.pause(); else media?.play() }} className="absolute inset-0 z-10 grid cursor-[inherit] place-items-center">
          {!media || state === 'buffering' ? <Loader2 className="h-12 w-12 animate-spin text-white/90" /> : !playing && <span className="grid h-20 w-20 place-items-center rounded-full bg-black/55 ring-1 ring-white/25"><Play className="ml-1 h-8 w-8 fill-white" /></span>}
        </button>
      )}
      <DubCaption text={caption} raised={shown} />
      {shown && (
        <div className="absolute inset-x-0 top-0 z-20 flex items-center gap-3 bg-gradient-to-b from-black/80 to-transparent px-3 pb-10 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6">
          <button type="button" onClick={onClose} aria-label="Back" className="glass grid h-11 w-11 shrink-0 place-items-center rounded-full"><ArrowLeft className="h-5 w-5" /></button>
          <h1 className="min-w-0 flex-1 truncate text-sm font-semibold sm:text-base">{name}</h1>
          <span className="shrink-0 rounded-full bg-emerald-500 px-3 py-1 text-xs font-semibold text-black">Your video</span>
        </div>
      )}
      {/* Hidden, not removed, while folded away: it holds the shortcuts and the running translator. */}
      <div className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/85 to-transparent px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-12 sm:px-6 ${shown ? '' : 'hidden'}`}>
        <div className="mb-2.5 flex flex-wrap items-center gap-2.5"><DubMenu media={media} playing={playing} onCaption={setCaption} /><LookMenu look={look} onLook={setLook} /></div>
        <MovieControls media={media} playing={playing} full={full} onFull={toggleFull} captionsFirst={false} />
      </div>
    </div>,
    document.body,
  )
}
