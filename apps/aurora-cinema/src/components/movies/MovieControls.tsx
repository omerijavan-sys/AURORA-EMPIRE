import { Captions, Gauge, Maximize, Minimize, Pause, PictureInPicture2, Play, RotateCcw, RotateCw, Volume2, VolumeX } from 'lucide-react'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { Media } from '../../lib/movies/media'

const SPEEDS = [1, 1.25, 1.5, 2, 0.5, 0.75]
export const clock = (s: number) => {
  const t = Math.max(0, Math.floor(isFinite(s) ? s : 0))
  const [h, m, sec] = [Math.floor(t / 3600), Math.floor(t / 60) % 60, String(t % 60).padStart(2, '0')]
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

interface Props {
  /** Null until something is ready to play; the controls wait, greyed out. */
  media: Media | null
  playing: boolean
  full: boolean
  onFull: () => void
  /** Subtitles start on for YouTube, and off for the Archive, where many are made by machine. */
  captionsFirst: boolean
}

export function MovieControls({ media, playing, full, onFull, captionsFirst }: Props) {
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [loaded, setLoaded] = useState(0)
  const [volume, setVolume] = useState(1)
  const [muted, setMuted] = useState(false)
  const [chosen, setChosen] = useState<boolean | null>(null)
  const captions = chosen ?? captionsFirst
  const [rate, setRate] = useState(1)

  // Each new source starts at the speed, sound and subtitles already chosen.
  useEffect(() => {
    if (!media) return
    if (rate !== 1) media.setRate(rate)
    if (muted || volume !== 1) media.setVolume(volume, muted)
    media.setCaptions?.(captions)
    const look = () => { setTime(media.time()); setDuration(media.duration()); setLoaded(media.loaded()) }
    const id = setInterval(look, 250)
    return () => clearInterval(id)
    // Only a new source should re-apply the choices; the buttons apply them directly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [media])

  const toggle = useCallback(() => { if (playing) media?.pause(); else media?.play() }, [media, playing])
  const seek = useCallback((to: number) => {
    if (!media) return
    const t = Math.max(0, Math.min(media.duration() - 1, to))
    media.seek(t)
    setTime(t)
  }, [media])
  const skip = useCallback((s: number) => { if (media) seek(media.time() + s) }, [media, seek])
  const sound = useCallback((v: number, m: boolean) => { media?.setVolume(v, m); setVolume(v); setMuted(m) }, [media])
  const toggleMute = useCallback(() => sound(volume || 1, !muted), [sound, volume, muted])
  const toggleCaptions = useCallback(() => { if (media?.setCaptions) { media.setCaptions(!captions); setChosen(!captions) } }, [media, captions])
  const nextSpeed = () => {
    const r = SPEEDS[(SPEEDS.indexOf(rate) + 1) % SPEEDS.length]
    media?.setRate(r)
    setRate(r)
  }

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if ((el?.tagName === 'INPUT' && (el as HTMLInputElement).type !== 'range') || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'k' || (e.key === ' ' && el?.tagName !== 'BUTTON' && el?.tagName !== 'A')) { e.preventDefault(); toggle() }
      else if (e.key === 'ArrowRight' || e.key === 'l') { if (el?.tagName !== 'INPUT') skip(10) }
      else if (e.key === 'ArrowLeft' || e.key === 'j') { if (el?.tagName !== 'INPUT') skip(-10) }
      else if (e.key === 'm') toggleMute()
      else if (e.key === 'c') toggleCaptions()
      else if (e.key === 'f') onFull()
    }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [toggle, skip, toggleMute, toggleCaptions, onFull])

  const off = !media
  const t = off ? 0 : time
  const d = off ? 0 : duration
  const part = (x: number) => `${d ? Math.min(100, (x / d) * 100) : 0}%`
  return (
    <div className="glass w-full rounded-[24px] px-3 pb-2 pt-2 sm:px-5">
      <div className="flex items-center gap-3 px-1 text-xs tabular-nums text-white/80">
        <span>{clock(t)}</span>
        <div className="group relative h-6 flex-1">
          <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 overflow-hidden rounded-full bg-white/20 group-focus-within:ring-2 group-focus-within:ring-white/70">
            <div data-loaded className="absolute inset-y-0 left-0 rounded-full bg-white/30" style={{ width: part(off ? 0 : loaded) }} />
            <div className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-crimson to-gold" style={{ width: part(t) }} />
          </div>
          <input type="range" aria-label="Seek" aria-valuetext={`${clock(t)} of ${clock(d)}`} min={0} max={d || 1} step={1} value={t} disabled={off} onChange={(e) => seek(Number(e.target.value))} className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default" />
        </div>
        <span>{clock(d)}</span>
      </div>
      <div className="flex items-center justify-between gap-0.5 sm:justify-start sm:gap-2">
        <Btn label={playing ? 'Pause' : 'Play'} off={off} onClick={toggle}>{playing ? <Pause className="h-5 w-5 fill-white" /> : <Play className="h-5 w-5 fill-white" />}</Btn>
        <Btn label="Back 10 seconds" off={off} onClick={() => skip(-10)}><RotateCcw className="h-5 w-5" /></Btn>
        <Btn label="Forward 10 seconds" off={off} onClick={() => skip(10)}><RotateCw className="h-5 w-5" /></Btn>
        <Btn label={muted ? 'Unmute' : 'Mute'} off={off} onClick={toggleMute}>{muted || !volume ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}</Btn>
        <input type="range" aria-label="Volume" min={0} max={1} step={0.05} value={muted ? 0 : volume} disabled={off} onChange={(e) => sound(Number(e.target.value), Number(e.target.value) === 0)} className="hidden h-1 w-24 cursor-pointer accent-white disabled:opacity-35 sm:block" />
        <div className="hidden flex-1 sm:block" />
        <Btn label={`Speed ${rate}×`} off={off} onClick={nextSpeed}>{rate === 1 ? <Gauge className="h-5 w-5" /> : <span className="text-xs font-semibold">{rate}×</span>}</Btn>
        {media?.setCaptions && <Btn label={captions ? 'Subtitles off' : 'Subtitles on'} pressed={captions} onClick={toggleCaptions}><Captions className={`h-5 w-5 ${captions ? 'text-gold' : ''}`} /></Btn>}
        {media?.pip && <Btn label="Picture in picture" onClick={() => void media.pip!().catch(() => {})}><PictureInPicture2 className="h-5 w-5" /></Btn>}
        <Btn label={full ? 'Exit full screen' : 'Full screen'} onClick={onFull}>{full ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}</Btn>
      </div>
    </div>
  )
}

function Btn({ label, onClick, off, pressed, children }: { label: string; onClick: () => void; off?: boolean; pressed?: boolean; children: ReactNode }) {
  return <button type="button" aria-label={label} title={label} aria-pressed={pressed} disabled={off} onClick={onClick} className="grid h-10 min-w-9 shrink place-items-center rounded-full px-1.5 outline-none transition hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white disabled:opacity-35 sm:min-w-10">{children}</button>
}
