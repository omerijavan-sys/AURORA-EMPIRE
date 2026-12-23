import { DRAMA_CATEGORIES } from '../../../supabase/functions/_shared/dramaCategories.ts'
import type { ShortVideo } from '../../../supabase/functions/_shared/shorts.ts'
import { invokeFunction, SUPABASE_URL } from '../supabase'

/* Micro Drama's server side: supabase/functions/drama-shorts. The YouTube key stays there. */
export type { ShortVideo }
export const CATEGORIES = DRAMA_CATEGORIES.map(({ id, label }) => ({ id, label }))
export const labelOf = (id: string) => CATEGORIES.find((c) => c.id === id)?.label ?? null

export interface FeedPage { videos: ShortVideo[]; nextPageToken: string | null; notice?: string }
export type FeedSource = { category: string } | { q: string }
const NAME = 'drama-shorts'
export const getFeed = (from: FeedSource, pageToken: string) => invokeFunction<FeedPage>(NAME, { query: { ...from, ...(pageToken ? { pageToken } : {}) } })

export async function getShorts(ids: string[]): Promise<ShortVideo[]> {
  const packs = Array.from({ length: Math.ceil(ids.length / 50) }, (_, i) => ids.slice(i * 50, i * 50 + 50))
  return (await Promise.all(packs.map((p) => invokeFunction<{ videos: ShortVideo[] }>(NAME, { query: { ids: p.join(',') } })))).flatMap((r) => r.videos)
}

export interface Series { episodes: ShortVideo[]; more: ShortVideo[] }
const series = new Map<string, Promise<Series>>()
export function getSeries(id: string): Promise<Series> {
  const known = series.get(id)
  if (known) return known
  const asking = invokeFunction<Series>(NAME, { query: { episodes: id } })
  asking.catch(() => series.delete(id))
  // Every episode of a series has the same list, so it's asked for once.
  void asking.then((s) => { for (const v of s.episodes) series.set(v.videoId, asking) }, () => {})
  series.set(id, asking)
  return asking
}
export const sendReport = (v: ShortVideo, reason: string) => invokeFunction(NAME, { body: { report: v.videoId, reason, title: v.title, channelId: v.channelId } })
export const feedReady = !!SUPABASE_URL

/** `?drama=<videoId>` in the address: opens Micro Drama on that video. Read once, before the app looks at the address. */
export const sharedShort: string | null = (() => {
  const url = new URL(location.href)
  const id = url.searchParams.get('drama')
  if (!id || !/^[\w-]{11}$/.test(id)) return null
  url.searchParams.delete('drama')
  history.replaceState(null, '', `${url.pathname}${url.search}#drama/micro/for-you`)
  return id
})()

export const badgeOf = (v: ShortVideo) => (v.episode === null ? null : `Ep ${v.episode}${v.part === null ? '' : ` · Part ${v.part}`}`)
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
export const viewsOf = (n: number) => (n ? `${new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n)} views` : null)
