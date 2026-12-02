import { useEffect, useState } from 'react'

const cache = new Map<string, string>()

/** Samples the dominant vivid colour of an image (CORS permitting); falls back to the provided accent. */
export function useDominantColor(src: string | null | undefined, fallback: string) {
  const [color, setColor] = useState(() => (src && cache.get(src)) || fallback)
  useEffect(() => {
    if (!src) { setColor(fallback); return }
    const hit = cache.get(src)
    if (hit) { setColor(hit); return }
    setColor(fallback)
    let alive = true
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.decoding = 'async'
    img.onload = () => {
      try {
        const c = document.createElement('canvas')
        const w = (c.width = 48)
        const h = (c.height = 27)
        const ctx = c.getContext('2d', { willReadFrequently: true })!
        ctx.drawImage(img, 0, 0, w, h)
        const d = ctx.getImageData(0, 0, w, h).data
        let r = 0, g = 0, b = 0, wt = 0
        for (let i = 0; i < d.length; i += 4) {
          const R = d[i], G = d[i + 1], B = d[i + 2]
          const max = Math.max(R, G, B), min = Math.min(R, G, B)
          const sat = max === 0 ? 0 : (max - min) / max
          const lum = max / 255
          const weight = sat * sat * (lum > 0.15 && lum < 0.95 ? 1 : 0.05) + 0.001
          r += R * weight; g += G * weight; b += B * weight; wt += weight
        }
        const out = `rgb(${Math.round(r / wt)} ${Math.round(g / wt)} ${Math.round(b / wt)})`
        cache.set(src, out)
        if (alive) setColor(out)
      } catch {
        if (alive) setColor(fallback)
      }
    }
    img.onerror = () => alive && setColor(fallback)
    img.src = src
    return () => { alive = false }
  }, [src, fallback])
  return color
}
