import type { YTPlayer } from '../hooks/useYouTube'

/* Dramas start by themselves with their sound on. Browsers only allow that once the page has been tapped, and iPhones are stricter still,
 * so where it's refused the drama plays silently instead of standing still, and the first tap in Auri brings the sound. */
const IN_APP = location.hostname === 'appassets.androidplatform.net' // the Android app always allows sound
const tapped = () => IN_APP || (navigator.userActivation?.hasBeenActive ?? true)
const START_WITHIN = 4000

export interface Sound {
  /** What to start the player with. */
  vars: { mute?: 1 }
  /** Call these from the player's own events. */
  ready: (p: YTPlayer) => void
  state: (n: number) => void
  blocked: () => void
  stop: () => void
}

/** `onSound(false)`: it plays without sound because the phone refused it. */
export function withSound(onSound: (on: boolean) => void): Sound {
  let player: YTPlayer | null = null
  let silent = !tapped()
  let trying = false
  /** One try by itself, and one after a tap: a phone that says no pauses the drama each time. */
  const tries = { itself: true, tap: true }
  let slow = 0
  let settle = 0

  const loud = (how: 'itself' | 'tap') => {
    if (!player || !silent || !tries[how] || !tapped()) return
    tries[how] = false
    silent = false
    trying = true
    clearTimeout(settle)
    settle = window.setTimeout(() => { trying = false }, 1000)
    player.unMute()
    player.setVolume(100)
    onSound(true)
  }
  const blocked = () => {
    clearTimeout(slow)
    if (!player || silent || player.isMuted?.()) return // muted: the viewer chose that
    silent = true
    trying = false
    player.mute()
    player.playVideo()
    onSound(false)
  }
  /** Any tap turns the sound on, except on the buttons that decide about sound and playing themselves. */
  const tap = (e: Event) => {
    const own = e instanceof KeyboardEvent ? ['m', ' ', 'k'].includes(e.key) : (e.target as Element | null)?.closest?.('[data-sound]')
    if (own) { silent = trying = tries.itself = tries.tap = false } else loud('tap')
  }
  const taps = ['click', 'touchend', 'keydown'] as const
  taps.forEach((t) => document.addEventListener(t, tap, true))

  return {
    vars: silent ? { mute: 1 } : {},
    ready: (p) => {
      player = p
      onSound(!silent)
      if (!silent) slow = window.setTimeout(() => { if ([-1, 5].includes(p.getPlayerState?.())) blocked() }, START_WITHIN)
    },
    state: (n) => {
      if (n === 1) { clearTimeout(slow); if (silent) loud('itself') }
      else if (n === 2 && trying && !document.hidden) blocked()
    },
    blocked,
    stop: () => { clearTimeout(slow); clearTimeout(settle); player = null; taps.forEach((t) => document.removeEventListener(t, tap, true)) },
  }
}
