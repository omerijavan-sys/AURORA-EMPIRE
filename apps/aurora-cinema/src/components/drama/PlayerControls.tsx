import { Captions, Gauge, Maximize, Minimize, Pause, Play, RotateCcw, RotateCw, SkipForward, Volume2, VolumeX } from 'lucide-react'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { YTPlayer } from '../../hooks/useYouTube'

const SPEEDS = [1, 1.25, 1.5, 2, 0.75]
const QUALITY: Record<string, string> = { highres: '4K', hd2160: '4K', hd1440: '1440p', hd1080: '1080p', hd720: '720p', large: '480p', medium: '360p', small: '240p', tiny: '144p' }

const clock = (s: number) => {
  const t = Math.max(0, Math.floor(isFinite(s) ? s : 0))
  const [h, m, sec] = [Math.floor(t / 3600), Math.floor(t / 60) % 60, String(t % 60).padStart(2, '0')]
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

interface Props {
  /** Null until a video is ready; the controls wait, greyed out. */
  player: YTPlayer | null
  playing: boolean
  full: boolean
  onFull: () => void
  onNext?: () => void
  /** The phone refused sound, so it plays without; onLoud: the viewer has turned it on. */
  silent: boolean
  onLoud: () => void
}

/** Auri's controls for a YouTube video. They sit under the picture, never on it. */
export function PlayerControls({ player, silent, onLoud, playing, full, onFull, onNext }: Props) {
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [chosen, setMuted] = useState(false)
  const muted = chosen || silent
  const [captions, setCaptions] = useState(true)
  const [rate, setRate] = useState(1)
  const [quality, setQuality] = useState('')

  // Each new video starts at the speed, sound and captions already chosen.
  useEffect(() => {
    if (!player) return
    if (rate !== 1) player.setPlaybackRate(rate)
    if (chosen) player.mute()
    if (!captions) player.unloadModule('captions')
    const id = setInterval(() => {
      setTime(player.getCurrentTime?.() ?? 0)
      setDuration(player.getDuration?.() ?? 0)
      setQuality(QUALITY[player.getPlaybackQuality?.() ?? ''] ?? '')
    }, 250)
    return () => { clearInterval(id); setTime(0); setDuration(0); setQuality('') }
    // Only a new player should re-apply the choices; the buttons apply them directly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player])

  const toggle = useCallback(() => { if (playing) player?.pauseVideo(); else player?.playVideo() }, [player, playing])
  const seek = useCallback((to: number) => {
    if (!player) return
    const t = Math.max(0, Math.min(player.getDuration() - 1, to))
    player.seekTo(t, true)
    setTime(t)
  }, [player])
  const skip = useCallback((s: number) => { if (player) seek(player.getCurrentTime() + s) }, [player, seek])
  const toggleMute = useCallback(() => {
    if (!player) return
    if (muted) player.unMute(); else player.mute()
    setMuted(!muted)
    onLoud()
  }, [player, muted, onLoud])
  const toggleCaptions = useCallback(() => {
    if (!player) return
    if (captions) player.unloadModule('captions')
    else { player.loadModule('captions'); player.setOption('captions', 'track', { languageCode: 'en' }) }
    setCaptions(!captions)
  }, [player, captions])
  const nextSpeed = () => {
    const r = SPEEDS[(SPEEDS.indexOf(rate) + 1) % SPEEDS.length]
    player?.setPlaybackRate(r)
    setRate(r)
  }

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'k' || (e.key === ' ' && tag !== 'BUTTON')) { e.preventDefault(); toggle() }
      else if (e.key === 'ArrowRight' || e.key === 'l') skip(10)
      else if (e.key === 'ArrowLeft' || e.key === 'j') skip(-10)
      else if (e.key === 'm') toggleMute()
      else if (e.key === 'c') toggleCaptions()
      else if (e.key === 'f') onFull()
    }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [toggle, skip, toggleMute, toggleCaptions, onFull])

  const off = !player
  return (
    <div className="glass w-full rounded-[24px] px-3 pb-2 pt-2 sm:px-5">
      <div className="flex items-center gap-3 px-1 text-xs tabular-nums text-white/80">
        <span>{clock(time)}</span>
        <div className="group relative h-6 flex-1">
          <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 overflow-hidden rounded-full bg-white/20 group-focus-within:ring-2 group-focus-within:ring-white/70">
            <div className="h-full rounded-full bg-gradient-to-r from-crimson to-gold" style={{ width: `${duration ? (time / duration) * 100 : 0}%` }} />
          </div>
          <input type="range" aria-label="Seek" aria-valuetext={`${clock(time)} of ${clock(duration)}`} min={0} max={duration || 1} step={1} value={time} disabled={off} onChange={(e) => seek(Number(e.target.value))} className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default" />
        </div>
        <span>{clock(duration)}</span>
      </div>
      <div className="flex items-center justify-between gap-0.5 sm:justify-start sm:gap-2">
        <Btn sound label={playing ? 'Pause' : 'Play'} off={off} onClick={toggle}>{playing ? <Pause className="h-5 w-5 fill-white" /> : <Play className="h-5 w-5 fill-white" />}</Btn>
        <Btn label="Back 10 seconds" off={off} onClick={() => skip(-10)}><RotateCcw className="h-5 w-5" /></Btn>
        <Btn label="Forward 10 seconds" off={off} onClick={() => skip(10)}><RotateCw className="h-5 w-5" /></Btn>
        {onNext && <Btn label="Next episode" onClick={onNext}><SkipForward className="h-5 w-5 fill-white" /></Btn>}
        <Btn sound label={muted ? 'Unmute' : 'Mute'} off={off} onClick={toggleMute}>{muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}</Btn>
        <div className="hidden flex-1 sm:block" />
        {quality && <span className="hidden px-2 text-xs text-white/55 sm:inline" title="YouTube picks the quality to suit your connection">{quality} · Auto</span>}
        <Btn label={`Speed ${rate}×`} off={off} onClick={nextSpeed}>{rate === 1 ? <Gauge className="h-5 w-5" /> : <span className="text-xs font-semibold">{rate}×</span>}</Btn>
        <Btn label={captions ? 'Subtitles off' : 'Subtitles on'} off={off} pressed={captions} onClick={toggleCaptions}><Captions className={`h-5 w-5 ${captions ? 'text-gold' : ''}`} /></Btn>
        <Btn label={full ? 'Exit full screen' : 'Full screen'} onClick={onFull}>{full ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}</Btn>
      </div>
    </div>
  )
}

function Btn({ label, onClick, off, pressed, sound, children }: { sound?: boolean; label: string; onClick: () => void; off?: boolean; pressed?: boolean; children: ReactNode }) {
  return <button type="button" data-sound={sound || undefined} aria-label={label} title={label} aria-pressed={pressed} disabled={off} onClick={onClick} className="grid h-10 min-w-9 shrink place-items-center rounded-full px-1.5 outline-none transition hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white disabled:opacity-35 sm:min-w-10">{children}</button>
}
