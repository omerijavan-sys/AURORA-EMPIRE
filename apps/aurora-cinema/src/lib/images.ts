export const IMG = (path: string | null | undefined, size: 'w92' | 'w185' | 'w300' | 'w342' | 'w500' | 'w780' | 'w1280' | 'original' = 'w500') =>
  path ? (/^(?:http|data:)/.test(path) ? path : `https://image.tmdb.org/t/p/${size}${path}`) : null

export const ytThumb = (key: string) => `https://i.ytimg.com/vi/${key}/hqdefault.jpg`

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase()

export const formatRuntime = (min: number | null | undefined) => {
  if (!min) return null
  const h = Math.floor(min / 60)
  const m = min % 60
  return h ? `${h}h ${m.toString().padStart(2, '0')}m` : `${m}m`
}

export const region = (() => {
  try {
    const loc = Intl.DateTimeFormat().resolvedOptions().locale || navigator.language
    const r = loc.split('-')[1]
    return r && r.length === 2 ? r.toUpperCase() : 'KE'
  } catch {
    return 'KE'
  }
})()
