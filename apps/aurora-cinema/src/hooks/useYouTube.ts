/* Minimal typed loader for the YouTube IFrame Player API. */
export interface YTPlayer {
  playVideo(): void
  pauseVideo(): void
  seekTo(s: number, allowSeekAhead: boolean): void
  getCurrentTime(): number
  getDuration(): number
  getPlayerState(): number
  setPlaybackRate(r: number): void
  getAvailablePlaybackRates(): number[]
  setPlaybackQuality(q: string): void
  getAvailableQualityLevels(): string[]
  getPlaybackQuality(): string
  mute(): void
  unMute(): void
  isMuted(): boolean
  setVolume(v: number): void
  loadModule(m: string): void
  unloadModule(m: string): void
  setOption(module: string, option: string, value: unknown): void
  loadVideoById(id: string, start?: number): void
  destroy(): void
}

interface YTNamespace {
  Player: new (el: HTMLElement | string, opts: Record<string, unknown>) => YTPlayer
  PlayerState: { PLAYING: number; PAUSED: number; ENDED: number; BUFFERING: number; CUED: number }
}

declare global {
  interface Window { YT?: YTNamespace; onYouTubeIframeAPIReady?: () => void }
}

let loading: Promise<YTNamespace> | null = null
export function loadYouTube(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT)
  if (loading) return loading
  loading = new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => { prev?.(); resolve(window.YT!) }
    const s = document.createElement('script')
    s.src = 'https://www.youtube.com/iframe_api'
    s.async = true
    s.onerror = () => { loading = null; reject(new Error('youtube-blocked')) }
    document.head.appendChild(s)
  })
  return loading
}

export const ytEmbed = (key: string, opts: Record<string, string | number> = {}) => {
  const p = new URLSearchParams({ autoplay: '1', mute: '1', controls: '0', playsinline: '1', rel: '0', modestbranding: '1', loop: '1', playlist: key, iv_load_policy: '3', disablekb: '1', ...Object.fromEntries(Object.entries(opts).map(([k, v]) => [k, String(v)])) })
  return `https://www.youtube-nocookie.com/embed/${key}?${p.toString()}`
}
