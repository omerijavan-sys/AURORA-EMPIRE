// Foot Score data proxy: live scores, tables and news from public ESPN and BBC feeds, trimmed to what the app shows and cached briefly.
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'GET, OPTIONS' }
const ESPN = 'https://site.api.espn.com/apis'
const SPORT = /^(soccer|basketball|football|baseball|hockey|rugby|cricket|tennis|mma)$/
const LEAGUE = /^[a-z0-9._-]{1,30}$/

const cache = new Map<string, { at: number; ttl: number; body: string }>()
const out = (body: string, ttl: number, hit = false) =>
  new Response(body, { headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${Math.min(ttl, 15)}`, 'X-Cache': hit ? 'HIT' : 'MISS' } })
const fail = (msg: string, status = 400) => new Response(JSON.stringify({ error: msg }), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

const get = async (url: string) => {
  const r = await fetch(url, { headers: { Accept: 'application/json, application/rss+xml, text/xml', 'User-Agent': 'FootScore/1.0' } })
  if (!r.ok) throw new Error(`upstream ${r.status}`)
  return r
}

// deno-lint-ignore no-explicit-any
const team = (c: any) => ({ name: c?.team?.shortDisplayName || c?.team?.displayName || '', full: c?.team?.displayName || '', abbr: c?.team?.abbreviation || '', logo: c?.team?.logo || '', score: c?.score ?? '', winner: !!c?.winner })

async function scores(sport: string, league: string, date: string) {
  const j = await (await get(`${ESPN}/site/v2/sports/${sport}/${league}/scoreboard${date ? `?dates=${date}` : ''}`)).json()
  // deno-lint-ignore no-explicit-any
  const events = (j.events ?? []).map((e: any) => {
    const comp = e.competitions?.[0] ?? {}
    // deno-lint-ignore no-explicit-any
    const home = (comp.competitors ?? []).find((c: any) => c.homeAway === 'home') ?? comp.competitors?.[0]
    // deno-lint-ignore no-explicit-any
    const away = (comp.competitors ?? []).find((c: any) => c.homeAway === 'away') ?? comp.competitors?.[1]
    const st = e.status ?? comp.status ?? {}
    return {
      id: e.id, start: e.date, state: st.type?.state ?? 'pre', status: st.type?.shortDetail ?? '', clock: st.displayClock ?? '', period: st.period ?? 0,
      home: team(home), away: team(away), venue: comp.venue?.fullName ?? '',
      // deno-lint-ignore no-explicit-any
      notes: (comp.details ?? []).filter((d: any) => d.scoringPlay || d.redCard).slice(-6).map((d: any) => ({ t: d.clock?.displayValue ?? '', text: d.type?.text ?? '', who: d.athletesInvolved?.[0]?.displayName ?? '', home: d.team?.id === home?.team?.id })),
    }
  })
  return { league: j.leagues?.[0]?.name ?? league, events }
}

async function table(league: string) {
  const j = await (await get(`${ESPN}/v2/sports/soccer/${league}/standings`)).json()
  const group = j.children?.[0] ?? j
  // deno-lint-ignore no-explicit-any
  const rows = (group.standings?.entries ?? []).map((e: any) => {
    // deno-lint-ignore no-explicit-any
    const s = (n: string) => e.stats?.find((x: any) => x.name === n)?.displayValue ?? e.stats?.find((x: any) => x.name === n)?.value ?? ''
    return { team: e.team?.shortDisplayName || e.team?.displayName, logo: e.team?.logos?.[0]?.href ?? '', rank: Number(s('rank')) || 0, gp: s('gamesPlayed'), w: s('wins'), d: s('ties'), l: s('losses'), gd: s('pointDifferential'), pts: s('points') }
  })
  rows.sort((a: { rank: number }, b: { rank: number }) => a.rank - b.rank)
  return { league: group.name ?? j.name ?? league, rows }
}

const strip = (s: string) => s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').trim()
async function news(topic: string) {
  const feeds = ['https://feeds.bbci.co.uk/sport/football/rss.xml', 'https://feeds.bbci.co.uk/sport/football/transfers/rss.xml']
  const results = await Promise.allSettled(feeds.map(async (u) => (await (await get(u)).text())))
  const items: { title: string; text: string; link: string; at: string; transfer: boolean }[] = []
  const seen = new Set<string>()
  for (const r of results) {
    if (r.status !== 'fulfilled') continue
    for (const m of r.value.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
      const x = m[1], pick = (t: string) => strip((x.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)) ?? [])[1] ?? '')
      const title = pick('title'), link = pick('link')
      if (!title || seen.has(link)) continue
      seen.add(link)
      const text = pick('description')
      items.push({ title, text, link, at: pick('pubDate'), transfer: /transfer|sign(s|ed|ing)\b|loan|deal|bid for|move to|joins|contract|agree/i.test(`${title} ${text}`) })
    }
  }
  items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  return { items: (topic === 'transfers' ? items.filter((i) => i.transfer) : items).slice(0, 40) }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const q = new URL(req.url).searchParams
  const kind = q.get('kind') ?? 'scores', sport = q.get('sport') ?? 'soccer', league = q.get('league') ?? 'eng.1', date = q.get('date') ?? '', topic = q.get('topic') ?? 'all'
  if (!SPORT.test(sport) || !LEAGUE.test(league) || (date && !/^\d{8}$/.test(date)) || !/^(scores|table|news)$/.test(kind)) return fail('bad request')
  const key = `${kind}:${sport}:${league}:${date}:${topic}`
  const ttl = kind === 'scores' ? 15_000 : 300_000
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < hit.ttl) return out(hit.body, hit.ttl / 1000, true)
  try {
    const data = kind === 'scores' ? await scores(sport, league, date) : kind === 'table' ? await table(league) : await news(topic)
    const body = JSON.stringify(data)
    if (cache.size > 300) cache.delete(cache.keys().next().value!)
    cache.set(key, { at: Date.now(), ttl, body })
    return out(body, ttl / 1000)
  } catch (e) {
    if (hit) return out(hit.body, 5, true) // stale beats nothing
    return fail((e as Error).message, 502)
  }
})
