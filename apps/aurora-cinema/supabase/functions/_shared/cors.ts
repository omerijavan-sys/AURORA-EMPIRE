export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}

export const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', ...extra } })

/** Calls TMDB with the server-side key. Accepts a v4 read token (TMDB_READ_TOKEN, or a long TMDB_API_KEY) or a v3 key (TMDB_API_KEY). */
export async function tmdbFetch(path: string, params: URLSearchParams) {
  const secret = Deno.env.get('TMDB_READ_TOKEN') || Deno.env.get('TMDB_API_KEY')
  if (!secret) throw new Error('TMDB key not configured')
  const bearer = secret.length > 40 // v4 read tokens are long JWTs; v3 keys are 32 characters
  if (!bearer) params.set('api_key', secret)
  if (!params.has('language')) params.set('language', 'en-US')
  return await fetch(`https://api.themoviedb.org/3${path}?${params.toString()}`, {
    headers: bearer ? { Authorization: `Bearer ${secret}`, Accept: 'application/json' } : { Accept: 'application/json' },
  })
}
