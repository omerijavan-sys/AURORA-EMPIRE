// Official YouTube videos for Auri: drama episodes, and full films for Movies. Keeps YOUTUBE_API_KEY server-side and remembers answers,
// because YouTube allows only about 100 searches a day on a new key.
//   GET ?q=Eternal Love episode 1 eng sub official  ->  { videos: OfficialVideo[] }
//   GET ?kind=series&q=Eternal Love&also=三生三世十里桃花  ->  every episode at once, from the channels' playlists
//   GET ?kind=dub&q=...  ->  its English-dubbed episodes
//   GET ?kind=movie&q=Stalker 1979 full movie official free
import { cors, json } from '../_shared/cors.ts'
import { searchDub, searchOfficial, searchSeries, YouTubeError, type OfficialVideo } from '../_shared/youtube.ts'

const HOUR = 3_600_000
const KEEP_MS = 14 * 24 * HOUR // YouTube's terms allow storing results for up to 30 days
const KEEP_EMPTY_MS = 2 * 24 * HOUR
const memory = new Map<string, { at: number; videos: OfficialVideo[] }>()

/* The auri_drama_search table (see migrations). Without it, answers are only kept in memory. */
const table = `${Deno.env.get('SUPABASE_URL')}/rest/v1/auri_drama_search`
const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const auth = { apikey: service, Authorization: `Bearer ${service}`, 'Content-Type': 'application/json' }

const fresh = (row: { at: number; videos: OfficialVideo[] }) => Date.now() - row.at < (row.videos.length ? KEEP_MS : KEEP_EMPTY_MS)

async function recall(q: string) {
  const hit = memory.get(q)
  if (hit && fresh(hit)) return hit.videos
  try {
    const res = await fetch(`${table}?select=videos,fetched_at&query=eq.${encodeURIComponent(q)}`, { headers: auth })
    const row = res.ok ? (await res.json())[0] : null
    if (!row) return null
    const entry = { at: Date.parse(row.fetched_at), videos: row.videos as OfficialVideo[] }
    if (!fresh(entry)) return null
    memory.set(q, entry)
    return entry.videos
  } catch { return null }
}

async function remember(q: string, videos: OfficialVideo[]) {
  if (memory.size > 500) memory.delete(memory.keys().next().value!)
  memory.set(q, { at: Date.now(), videos })
  await fetch(`${table}?on_conflict=query`, {
    method: 'POST',
    headers: { ...auth, Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({ query: q, videos, fetched_at: new Date().toISOString() }),
  }).catch(() => {})
}

/* New searches per visitor, so one person can't use up everyone's daily allowance. */
const PER_HOUR = 20
const asked = new Map<string, { since: number; n: number }>()
function tooMany(req: Request) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown'
  const a = asked.get(ip)
  if (!a || Date.now() - a.since > HOUR) {
    if (asked.size > 5000) asked.clear()
    asked.set(ip, { since: Date.now(), n: 1 })
    return false
  }
  a.n += 1
  return a.n > PER_HOUR
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'GET') return json({ error: 'method not allowed' }, 405)
  const ask = new URL(req.url).searchParams
  const q = (ask.get('q') ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
  if (q.length < 3 || q.length > 150) return json({ error: 'bad query' }, 400)

  const kind = ask.get('kind')
  const saved = kind === 'movie' || kind === 'series' || kind === 'dub' ? `${kind}: ${q}`.slice(0, 150) : q
  const known = await recall(saved)
  if (known) return json({ videos: known }, 200, { 'Cache-Control': 'public, max-age=3600' })

  const key = Deno.env.get('YOUTUBE_API_KEY')
  if (!key) return json({ error: 'setup' }, 503)
  if (tooMany(req)) return json({ error: 'quota' }, 429)
  try {
    const videos = kind === 'series' || kind === 'dub'
      ? await (kind === 'dub' ? searchDub : searchSeries)([q, ...ask.getAll('also').map((s) => s.trim().slice(0, 100)).filter(Boolean).slice(0, 4)], key)
      : await searchOfficial(q, key, kind === 'movie' ? 'movie' : 'episode')
    await remember(saved, videos)
    return json({ videos }, 200, { 'Cache-Control': 'public, max-age=3600' })
  } catch (e) {
    console.error('drama-search:', (e as Error).message)
    const reason = e instanceof YouTubeError ? e.reason : 'failed'
    return reason === 'quota' ? json({ error: 'quota' }, 429) : reason === 'key' ? json({ error: 'setup' }, 503) : json({ error: 'failed' }, 502)
  }
})
