import { useCallback, useState } from 'react'

/* Picture enhancement for videos in Auri's own player. The browser applies it while the video plays, so nothing is uploaded or changed.
 * YouTube's terms don't allow altering its player, so it isn't offered there. */
export const LOOKS = {
  off: { name: 'Original', css: '', sharp: '' },
  hd: { name: 'Sharper', css: 'contrast(1.05) saturate(1.05)', sharp: 'auri-sharp' },
  vivid: { name: 'Vivid colour', css: 'contrast(1.1) saturate(1.35)', sharp: 'auri-sharp' },
  bright: { name: 'Brighter', css: 'brightness(1.28) contrast(0.98) saturate(1.1)', sharp: '' },
  restore: { name: 'Old film repair', css: 'contrast(1.15) brightness(1.04)', sharp: 'auri-restore' },
} as const
export type Look = keyof typeof LOOKS
const KEY = 'ac:movies:look'

/** The style for a look. `light` leaves out sharpening, for phones that can't keep up. */
export const lookStyle = (look: Look, light: boolean) => [LOOKS[look].sharp && !light ? `url(#${LOOKS[look].sharp})` : '', LOOKS[look].css].filter(Boolean).join(' ') || undefined

export function useLook() {
  const [look, set] = useState<Look>(() => {
    try { const s = localStorage.getItem(KEY) ?? ''; return Object.hasOwn(LOOKS, s) ? (s as Look) : 'off' } catch { return 'off' }
  })
  const setLook = useCallback((l: Look) => { set(l); try { localStorage.setItem(KEY, l) } catch { /* storage off */ } }, [])
  return [look, setLook] as const
}
