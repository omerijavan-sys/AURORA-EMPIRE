export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}

export const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', ...extra } })

/** Calls TMDB with the server-side key. Supports a v4 read token (TMDB_READ_TOKEN) or a v3 key (TMDB_API_KEY). */
export async function tmdbFetch(path: string, params: URLSearchParams) {
  const token = Deno.env.get('TMDB_READ_TOKEN')
  const key = Deno.env.get('TMDB_API_KEY')
  if (!token && !key) throw new Error('TMDB key not configured')
  if (!token && key) params.set('api_key', key)
  if (!params.has('language')) params.set('language', 'en-US')
  const res = await fetch(`https://api.themoviedb.org/3${path}?${params.toString()}`, {
    headers: token ? { Authorization: `Bearer ${token}`, Accept: 'application/json' } : { Accept: 'application/json' },
  })
  return res
}
