import type { YTPlayer } from '../../hooks/useYouTube'

/** What the player's controls can do, whichever source is playing. Missing functions mean the source can't do it. */
export interface Media {
  play: () => void
  pause: () => void
  seek: (t: number) => void
  time: () => number
  duration: () => number
  /** Loaded up to this second. */
  loaded: () => number
  setRate: (r: number) => void
  setVolume: (v: number, muted: boolean) => void
  setCaptions?: (on: boolean) => void
  rate: () => number
  /** Turns the film down while Auri's voice speaks over it. Does nothing for YouTube, whose sound may not be changed. */
  duck: (on: boolean) => void
  /** The subtitles Auri's voice can read, for films it may dub. */
  dub?: { url: string; text: string }
  /** A file on this device that Auri's voice can listen to, when there are no subtitles to read. */
  listen?: string
  pip?: () => Promise<void>
}

export const youtubeMedia = (p: YTPlayer): Media => ({
  play: () => p.playVideo(),
  pause: () => p.pauseVideo(),
  seek: (t) => p.seekTo(t, true),
  time: () => p.getCurrentTime?.() ?? 0,
  duration: () => p.getDuration?.() ?? 0,
  loaded: () => ((p as YTPlayer & { getVideoLoadedFraction?: () => number }).getVideoLoadedFraction?.() ?? 0) * (p.getDuration?.() ?? 0),
  setRate: (r) => p.setPlaybackRate(r),
  rate: () => 1,
  duck: () => {},
  setVolume: (v, muted) => { p.setVolume(Math.round(v * 100)); if (muted) p.mute(); else p.unMute() },
  setCaptions: (on) => {
    if (on) { p.loadModule('captions'); p.setOption('captions', 'track', { languageCode: 'en' }) } else p.unloadModule('captions')
  },
})
