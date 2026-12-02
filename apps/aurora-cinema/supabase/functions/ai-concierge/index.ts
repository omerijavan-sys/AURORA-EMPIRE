// AI "Vibe & Mood" concierge: an LLM picks titles + writes "Why you'll love it" tags, TMDB grounds every pick.
import { cors, json, tmdbFetch } from '../_shared/cors.ts'

interface Pick { title: string; year?: number; media_type: 'movie' | 'tv'; reasons: string[] }

const SYSTEM = `You are a film and TV concierge. Given a viewer's request, choose 8 real, released titles that best fit it.
Honour every hard constraint (runtime, movie vs series, "like X" means similar but never X itself).
Reply with JSON only: {"picks":[{"title":string,"year":number,"media_type":"movie"|"tv","reasons":[string,string,string]}]}
Each reason is a punchy tag of 2-6 words explaining why this viewer will love it (e.g. "Twisty dream-logic plotting", "Runs 1h 33m").`

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405)

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  if (!apiKey) return json({ error: 'AI not configured' }, 501)

  let prompt = ''
  let region = 'US'
  try {
    const body = await req.json()
    prompt = String(body.prompt ?? '').slice(0, 500).trim()
    region = String(body.region ?? 'US').slice(0, 2).toUpperCase()
  } catch {
    return json({ error: 'invalid body' }, 400)
  }
  if (!prompt) return json({ error: 'prompt required' }, 400)

  const ai = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: Deno.env.get('AI_MODEL') ?? 'claude-haiku-5-5',
      max_tokens: 1200,
      system: SYSTEM,
      messages: [{ role: 'user', content: `Viewer region: ${region}\nRequest: ${prompt}` }],
    }),
  })
  if (!ai.ok) return json({ error: `ai ${ai.status}` }, 502)
  const data = await ai.json()
  const text: string = data.content?.find((c: { type: string }) => c.type === 'text')?.text ?? ''
  let picks: Pick[] = []
  try {
    picks = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)).picks ?? []
  } catch {
    return json({ error: 'unparseable ai response' }, 502)
  }

  const resolved = await Promise.all(
    picks.slice(0, 10).map(async (p) => {
      const type = p.media_type === 'tv' ? 'tv' : 'movie'
      const params = new URLSearchParams({ query: p.title, include_adult: 'false' })
      if (p.year) params.set(type === 'movie' ? 'year' : 'first_air_date_year', String(p.year))
      try {
        const r = await tmdbFetch(`/search/${type}`, params)
        if (!r.ok) return null
        const item = (await r.json()).results?.[0]
        if (!item?.poster_path) return null
        return { item, media_type: type, reasons: (p.reasons ?? []).map(String).slice(0, 3) }
      } catch {
        return null
      }
    }),
  )
  return json({ picks: resolved.filter(Boolean) })
})
