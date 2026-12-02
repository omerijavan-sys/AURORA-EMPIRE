// TMDB proxy: keeps the API key server-side, allow-lists paths, and caches responses.
import { cors, json, tmdbFetch } from '../_shared/cors.ts'

const ALLOWED = [
  /^\/trending\/(all|movie|tv)\/(day|week)$/,
  /^\/(movie|tv)\/(popular|top_rated|now_playing|upcoming|on_the_air|airing_today)$/,
  /^\/discover\/(movie|tv)$/,
  /^\/search\/(multi|movie|tv)$/,
  /^\/(movie|tv)\/\d+$/,
  /^\/(movie|tv)\/\d+\/(videos|credits|aggregate_credits|similar|recommendations|watch\/providers)$/,
  /^\/tv\/\d+\/season\/\d+$/,
  /^\/genre\/(movie|tv)\/list$/,
]

const cache = new Map<string, { at: number; body: string; status: number }>()
const TTL_MS = 10 * 60 * 1000
const MAX_ENTRIES = 500

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'GET') return json({ error: 'method not allowed' }, 405)

  const url = new URL(req.url)
  const path = url.searchParams.get('path') ?? ''
  if (!ALLOWED.some((re) => re.test(path))) return json({ error: 'path not allowed' }, 400)

  const params = new URLSearchParams()
  for (const [k, v] of url.searchParams) {
    if (k === 'path' || k === 'api_key') continue
    if (v.length > 200) return json({ error: 'parameter too long' }, 400)
    params.set(k, v)
  }
  params.sort()
  const key = `${path}?${params.toString()}`

  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < TTL_MS) {
    return new Response(hit.body, { status: hit.status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=600', 'X-Cache': 'HIT' } })
  }

  try {
    const res = await tmdbFetch(path, params)
    const body = await res.text()
    if (res.ok) {
      if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!)
      cache.set(key, { at: Date.now(), body, status: res.status })
    }
    return new Response(body, {
      status: res.status,
      headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': res.ok ? 'public, max-age=600, stale-while-revalidate=3600' : 'no-store', 'X-Cache': 'MISS' },
    })
  } catch (e) {
    return json({ error: (e as Error).message }, 503)
  }
})
