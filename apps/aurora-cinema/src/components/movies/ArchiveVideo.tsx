import { useEffect, useRef, useState } from 'react'
import { loadSubtitles } from '../../lib/movies/archiveService'
import { lookStyle, type Look } from '../../lib/movies/looks'
import type { Media } from '../../lib/movies/media'
import type { MovieSource } from '../../lib/movies/types'
import type { FrameError, FrameState } from '../drama/YouTubeFrame'
import { LookFilters } from './LookMenu'

interface Props {
  source: Extract<MovieSource, { kind: 'archive' }>
  startAt: number
  title: string
  /** Picture enhancement. */
  look: Look
  onReady: (m: Media) => void
  onState: (s: FrameState) => void
  onError: (e: FrameError) => void
}

/** The Archive's servers can be slow to start a big film. */
const START_WITHIN = 40_000
/** The film's own sound while Auri's voice speaks. */
const DUCKED = 0.15

/** Plays a film file, streamed from the Internet Archive or saved on this device, in Auri's own player. */
export function ArchiveVideo({ source, startAt, title, look, onReady, onState, onError }: Props) {
  const ref = useRef<HTMLVideoElement>(null)
  const on = useRef({ onReady, onState, onError })
  useEffect(() => { on.current = { onReady, onState, onError } })
  const [subs, setSubs] = useState<string | null>(null)
  const [words, setWords] = useState('')
  const sound = useRef({ volume: 1, ducked: false })
  const [subsDone, setSubsDone] = useState(!source.subtitles)

  useEffect(() => {
    if (!source.subtitles) return
    let url = ''
    let gone = false
    ;(source.local ? source.local.subtitles ? Promise.resolve(source.local.subtitles) : Promise.reject(new Error('none')) : loadSubtitles(source.subtitles.url)).then((vtt) => {
      if (gone) return
      url = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }))
      setSubs(url)
      setWords(vtt)
    }).catch(() => { /* the film plays without them */ }).finally(() => { if (!gone) setSubsDone(true) })
    return () => { gone = true; if (url) URL.revokeObjectURL(url) }
  }, [source])

  useEffect(() => {
    const v = ref.current!
    let ready = false
    const trouble = () => on.current.onError(navigator.onLine || source.local ? 'video' : 'unreachable')
    const timer = setTimeout(() => { if (!ready) trouble() }, START_WITHIN)
    const meta = () => {
      ready = true
      clearTimeout(timer)
      if (startAt > 0 && startAt < v.duration - 5) v.currentTime = startAt
      v.play().catch(() => on.current.onState('waiting')) // the browser wants a tap first
    }
    const state = (s: FrameState) => () => on.current.onState(s)
    const failed = () => { clearTimeout(timer); trouble() }
    const events: [string, () => void][] = [
      ['loadedmetadata', meta], ['playing', state('playing')], ['pause', () => { if (!v.ended) on.current.onState('paused') }],
      ['waiting', state('buffering')], ['ended', state('ended')], ['error', failed],
    ]
    events.forEach(([n, f]) => v.addEventListener(n, f))
    v.src = source.local?.file ?? source.url
    return () => {
      clearTimeout(timer)
      events.forEach(([n, f]) => v.removeEventListener(n, f))
      v.removeAttribute('src')
      v.load() // stops the download
    }
    // The parent gives each source its own key, so this runs once per film file.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Sharpening is dropped on devices that can't keep up with it: a smooth picture matters more.
  const [light, setLight] = useState(false)
  useEffect(() => {
    const v = ref.current
    if (light || look === 'off' || !v?.getVideoPlaybackQuality) return
    let before = v.getVideoPlaybackQuality()
    let bad = 0
    const id = setInterval(() => {
      const now = v.getVideoPlaybackQuality()
      const [all, lost] = [now.totalVideoFrames - before.totalVideoFrames, now.droppedVideoFrames - before.droppedVideoFrames]
      before = now
      if (v.paused || document.hidden || all < 30) return
      bad = lost / all > 0.25 ? bad + 1 : 0
      if (bad >= 2) setLight(true)
    }, 3000)
    return () => clearInterval(id)
  }, [look, light])

  // The controls learn about subtitles once it's known whether they loaded.
  const [meta, setMeta] = useState(false)
  useEffect(() => {
    const v = ref.current
    if (!v || !meta || !subsDone) return
    on.current.onReady({
      play: () => void v.play().catch(() => {}),
      pause: () => v.pause(),
      seek: (t) => { v.currentTime = t },
      time: () => v.currentTime,
      duration: () => (isFinite(v.duration) ? v.duration : 0),
      loaded: () => {
        for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= v.currentTime + 0.5 && v.buffered.end(i) >= v.currentTime) return v.buffered.end(i)
        return v.currentTime
      },
      setRate: (r) => { v.playbackRate = r },
      rate: () => v.playbackRate,
      setVolume: (x, muted) => { sound.current.volume = x; v.volume = x * (sound.current.ducked ? DUCKED : 1); v.muted = muted },
      duck: (on) => { if (sound.current.ducked !== on) { sound.current.ducked = on; v.volume = sound.current.volume * (on ? DUCKED : 1) } },
      ...(subs && source.subtitles && words ? { dub: { url: source.subtitles.url, text: words } } : source.local ? { listen: source.local.file } : {}),
      ...(subs ? { setCaptions: (show: boolean) => { if (v.textTracks[0]) v.textTracks[0].mode = show ? 'showing' : 'hidden' } } : {}),
      ...(document.pictureInPictureEnabled && 'requestPictureInPicture' in v ? {
        pip: async () => { if (document.pictureInPictureElement) await document.exitPictureInPicture(); else await v.requestPictureInPicture() },
      } : {}),
    })
  }, [meta, subsDone, subs, words, source])

  return (
    <>
    <LookFilters />
    <video ref={ref} playsInline preload="auto" aria-label={title} onLoadedMetadata={() => setMeta(true)} style={{ filter: lookStyle(look, light) }} className="absolute inset-0 h-full w-full bg-black object-contain">
      {subs && <track kind="subtitles" src={subs} srcLang="en" label="English" />}
    </video>
    </>
  )
}
