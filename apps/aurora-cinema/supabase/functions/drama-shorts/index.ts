// Auri's Micro Drama feed: short upright dramas, and whole ones of an hour or more, from YouTube's official Data API. Keeps YOUTUBE_API_KEY server-side.
//   GET ?category=ceo-romance&pageToken=   ->  { videos, nextPageToken, notice? }
//   GET ?q=mafia wife&pageToken=           ->  the same, for any search
//   GET ?ids=a,b,c                         ->  { videos }  (shared links, My List)
//   GET ?episodes=<videoId>                ->  { episodes, more }  from the same channel
//   POST { report: videoId, reason }       ->  { ok: true }
import { cors, json } from '../_shared/cors.ts'
import { DRAMA_CATEGORIES } from '../_shared/dramaCategories.ts'
import { channelUploads, details, episodesOf, isVideoId, kindOf, numbersOf, search, seriesWords, ShortsError, type Kind, type ShortVideo } from '../_shared/shorts.ts'

const HOUR = 3_600_000
const PAGE = 20
/** YouTube allows about 100 searches a day for the whole key, and Auri's episode and film search need some of them. */
const FEED_SEARCHES = 70
const TYPED_SEARCHES = 50
/** Lists refresh when they're this old and someone is watching. Deeper pages change less, so they save searches. */
const FRESH = 6 * HOUR
const FRESH_DEEP = 48 * HOUR
const UPLOADS_FRESH = 12 * HOUR
/** YouTube's terms allow keeping its data for up to 30 days. */
const OLDEST = 28 * 24 * HOUR

/* ---------- database (service role only) ---------- */
const rest = `${Deno.env.get('SUPABASE_URL')}/rest/v1`
const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const headers = { apikey: service, Authorization: `Bearer ${service}`, 'Content-Type': 'application/json' }
// deno-lint-ignore no-explicit-any
async function db(path: string, init: RequestInit = {}): Promise<any> {
  const res = await fetch(`${rest}/${path}`, { ...init, headers: { ...headers, ...init.headers } })
  const text = await res.text()
  if (!res.ok) throw new Error(`db ${path.split('?')[0]} ${res.status} ${text.slice(0, 200)}`)
  return text ? JSON.parse(text) : null
}
interface Kept { key: string; videos: ShortVideo[]; at: number }
const memory = new Map<string, Kept>()
const age = (k: Kept) => Date.now() - k.at
async function recall(keys: string[]): Promise<Map<string, Kept>> {
  const found = new Map<string, Kept>()
  const missing = keys.filter((k) => { const m = memory.get(k); if (m && age(m) < 10 * 60_000) { found.set(k, m); return false } return true })
  if (!missing.length) return found
  const list = missing.map((k) => `"${k.replace(/["\\]/g, '')}"`).join(',')
  const rows = await db(`auri_shorts_cache?select=key,videos,fetched_at&fetched_at=not.is.null&key=in.(${encodeURIComponent(list)})`) as { key: string; videos: ShortVideo[]; fetched_at: string }[]
  for (const r of rows) {
    const k = { key: r.key, videos: r.videos.map((v) => ({ ...v, ...numbersOf(v.title, v.duration) })), at: Date.parse(r.fetched_at) }
    if (age(k) < OLDEST) found.set(r.key, k)
  }
  return found
}
async function remember(key: string, videos: ShortVideo[]): Promise<Kept> {
  const k = { key, videos, at: Date.now() }
  if (memory.size > 300) memory.delete(memory.keys().next().value!)
  memory.set(key, k)
  await db('auri_shorts_cache?on_conflict=key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ key, videos, fetched_at: new Date(k.at).toISOString() }) })
  return k
}
/** 'yes', 'busy' (someone else is fetching it now) or 'spent' (today's searches are used up). Counts the search. */
const claim = (key: string, cap: number): Promise<'yes' | 'busy' | 'spent'> => db('rpc/auri_shorts_claim', { method: 'POST', body: JSON.stringify({ k: key, cap }) })

let blocked: { at: number; ids: Set<string> } | null = null
async function allowed(videos: ShortVideo[]) {
  if (!blocked || Date.now() - blocked.at > 60_000) {
    const rows = await db('auri_shorts_blocklist?select=id') as { id: string }[]
    blocked = { at: Date.now(), ids: new Set(rows.map((r) => r.id)) }
  }
  return videos.filter((v) => !blocked!.ids.has(v.videoId) && !blocked!.ids.has(v.channelId))
}

/* ---------- per visitor, so one person can't use up everyone's day ---------- */
const asked = new Map<string, { since: number; n: number }>()
function tooMany(req: Request, what: string, perHour: number) {
  const who = `${what}:${req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown'}`
  const a = asked.get(who)
  if (!a || Date.now() - a.since > HOUR) {
    if (asked.size > 5000) asked.clear()
    asked.set(who, { since: Date.now(), n: 1 })
    return false
  }
  return ++a.n > perHour
}

/* ---------- the feed ---------- */
interface Feed { name: string; category: string; queries: string[]; channels: string[]; kind: Kind; cap: number }
const key = () => { const k = Deno.env.get('YOUTUBE_API_KEY'); if (!k) throw new ShortsError('key', 'YOUTUBE_API_KEY is not set'); return k }
/** Every query once by relevance, then once by views: that's the "relevance and popular" mix. Each is one batch.
 * The channels' own uploads are batches too, taking turns with the first searches. */
type Batch = { channels: string[] } | { search: number }
function plan(f: Feed): Batch[] {
  if (f.kind === 'long') return [{ channels: f.channels }]
  const out: Batch[] = []
  for (let i = 0; i < Math.max(f.channels.length, f.queries.length * 2); i++) {
    if (i < f.queries.length * 2) out.push({ search: i })
    if (i < f.channels.length) out.push({ channels: [f.channels[i]] })
  }
  return out
}
const keyOf = (f: Feed, batch: number) => `${f.name}:${batch}`

/** A channel's newest uploads, read once for every list that uses them. */
async function uploads(channel: string): Promise<Kept> {
  const name = `uploads:${channel}`
  const read = async () => remember(name, await channelUploads(channel, key()))
  const kept = (await recall([name])).get(name)
  if (!kept) return read()
  if (age(kept) > UPLOADS_FRESH) later(read)
  return kept
}
/** Shorter ones on the apps' channels are mostly trailers. */
const CLIP = 45
/** What a list takes from its channels. Whole dramas: the channels in turns, and first the upright ones, which fill a phone's screen.
 * Episodes: the most watched. */
async function fromChannels(f: Feed, channels: string[]): Promise<ShortVideo[]> {
  const got = await Promise.allSettled(channels.map(uploads))
  const lists = got.flatMap((g) => (g.status === 'fulfilled' ? [g.value.videos.filter((v) => kindOf(v.duration) === f.kind)] : []))
  if (!lists.length) throw (got[0] as PromiseRejectedResult).reason
  const videos = f.kind === 'long'
    ? Array.from({ length: Math.max(...lists.map((l) => l.length)) }, (_, i) => lists.flatMap((l) => l[i] ?? [])).flat().sort((a, b) => Number(!!a.wide) - Number(!!b.wide))
    : lists.flat().filter((v) => v.duration >= CLIP).sort((a, b) => b.views - a.views)
  return videos.map((v) => ({ ...v, category: f.category }))
}
/** Finishes after the answer has gone out, for the next visit. */
// deno-lint-ignore no-explicit-any
const later = (job: () => Promise<unknown>) => (globalThis as any).EdgeRuntime?.waitUntil(job().catch((e) => console.error('drama-shorts refresh:', e.message)))

/** Searches for one batch and keeps the answer. Leaves out what earlier batches already have. */
async function fetchBatch(f: Feed, batch: number): Promise<Kept | 'busy' | 'spent'> {
  const yt = key()
  if (Date.now() < noQuotaUntil) return 'spent'
  const may = await claim(keyOf(f, batch), f.cap)
  if (may !== 'yes') return may
  const ids = await search(f.queries[batch % f.queries.length], batch < f.queries.length ? 'relevance' : 'viewCount', yt).catch((e) => {
    if (e instanceof ShortsError && e.reason === 'quota') noQuotaUntil = Date.now() + 10 * 60_000
    throw e
  })
  const [found, before] = await Promise.all([details(ids, f.category, yt), recall(Array.from({ length: batch }, (_, i) => keyOf(f, i)))])
  const seen = new Set([...before.values()].flatMap((k) => k.videos.map((v) => v.videoId)))
  return remember(keyOf(f, batch), found.filter((v) => !seen.has(v.videoId)))
}
/** YouTube itself said the day's searches are gone: no point asking again for a while. */
let noQuotaUntil = 0
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms))

async function readBatch(f: Feed, batch: number, spent: boolean): Promise<{ videos: ShortVideo[]; old?: boolean } | 'spent' | ShortsError> {
  const kept = (await recall([keyOf(f, batch)])).get(keyOf(f, batch))
  if (kept) {
    // Shown at once; the new list is fetched behind it.
    if (age(kept) > (batch ? FRESH_DEEP : FRESH)) later(() => fetchBatch(f, batch))
    return { videos: kept.videos, old: age(kept) > 24 * HOUR + (batch ? FRESH_DEEP : FRESH) }
  }
  if (spent) return 'spent'
  try {
    const got = await fetchBatch(f, batch)
    if (got === 'spent') return 'spent'
    if (got !== 'busy') return { videos: got.videos }
  } catch (e) {
    console.error('drama-shorts:', (e as Error).message)
    return e instanceof ShortsError ? e : new ShortsError('failed', (e as Error).message)
  }
  for (let i = 0; i < 8; i++) { // another visitor asked a moment ago
    await wait(700)
    const now = (await recall([keyOf(f, batch)])).get(keyOf(f, batch))
    if (now) return { videos: now.videos }
  }
  return new ShortsError('failed', 'busy')
}

const SPENT = 'YouTube’s searches for today are used up. More new dramas come tomorrow.'
const KEPT = 'YouTube’s searches for today are used up, so these are dramas Auri already has.'
/** Matches among what's already kept, for when no search can be made. `about`: any of these, each with all its words.
 * `whole`: only whole dramas from the channels' own lists. */
async function fromKept(about: string[], category: string, whole = false): Promise<ShortVideo[]> {
  const wanted = about.map(seriesWords).filter((w) => w.length)
  if (!wanted.length) return []
  const rows = await db(`auri_shorts_cache?select=videos&fetched_at=gt.${new Date(Date.now() - OLDEST).toISOString()}${whole ? '&key=like.uploads:*' : ''}&limit=200`) as { videos: ShortVideo[] }[]
  const by = new Map(rows.flatMap((r) => r.videos ?? []).map((v) => [v.videoId, v]))
  const fits = (v: ShortVideo) => { const t = v.title.toLowerCase(); return (!whole || kindOf(v.duration) === 'long') && wanted.some((words) => words.every((w) => t.includes(w))) }
  return [...by.values()].filter(fits).sort((a, b) => b.views - a.views).slice(0, 60).map((v) => ({ ...v, category, ...numbersOf(v.title, v.duration) }))
}

async function feed(f: Feed, token: string, about: string[]) {
  const m = /^(\d{1,2})\.(\d{1,3})$/.exec(token)
  const steps = plan(f)
  let batch = m ? Number(m[1]) : 0
  let from = m ? Number(m[2]) : 0
  // A search also finds whole dramas, which come first.
  const whole = f.category === 'search' && !token ? (await allowed(await fromKept(about, f.category, true))).slice(0, 10) : []
  const videos: ShortVideo[] = []
  let notice: string | undefined
  let failure: ShortsError | undefined
  let spent = false
  // A batch can be thin after the checks, so up to three are read to fill a page. Searches that can't be made today are passed over.
  for (let read = 0; read < 3 && batch < steps.length && videos.length < PAGE / 2;) {
    const step = steps[batch]
    const got = 'search' in step ? await readBatch(f, step.search, spent)
      : await fromChannels(f, step.channels).then((videos) => ({ videos })).catch((e) => { console.error('drama-shorts uploads:', e.message); return e instanceof ShortsError ? e : new ShortsError('failed', e.message) })
    if (got === 'spent' || got instanceof ShortsError) {
      if (got === 'spent' || got.reason === 'quota') spent = true
      else {
        failure = got
        if ('search' in step) break // tried again with the same token
      }
      batch++
      from = 0
      continue
    }
    read++
    if ('old' in got && got.old) notice = 'Showing dramas saved earlier: YouTube’s searches for today are used up.'
    const slice = (await allowed(got.videos)).slice(from, from + PAGE - videos.length)
    videos.push(...slice)
    from += slice.length
    if (!slice.length || from >= got.videos.length) { batch++; from = 0 }
  }
  if (failure && !videos.length) return json({ error: failure.reason === 'key' ? 'setup' : 'failed' }, 502)
  if (spent && batch >= steps.length) notice = SPENT
  if (spent && !videos.length && !token) {
    videos.push(...await allowed(await fromKept(about, f.category)))
    if (videos.length) notice = KEPT
  }
  if (whole.length) videos.unshift(...whole.filter((w) => !videos.some((v) => v.videoId === w.videoId)))
  return json({ videos, nextPageToken: batch < steps.length ? `${batch}.${from}` : null, ...(notice ? { notice } : {}) }, 200, notice ? {} : { 'Cache-Control': 'public, max-age=300' })
}

async function episodes(id: string) {
  const yt = key()
  const [video] = await allowed(await details([id], 'episode', yt, 'any'))
  if (!video) return json({ episodes: [], more: [] })
  const kind = kindOf(video.duration)
  let all = (await allowed((await uploads(video.channelId)).videos)).filter((v) => kindOf(v.duration) === kind)
  let list = episodesOf(video, all)
  // An older series can be further back than the channel's newest 200 uploads: one search inside the channel finds it.
  const words = seriesWords(video.title).slice(0, 6)
  if (video.episode !== null && list.length < 2 && words.length) {
    const own = `series:${video.channelId}:${words.join(' ')}`.slice(0, 150)
    let found = (await recall([own])).get(own)
    // An extra: without it the rest of the answer is still good.
    if (!found && Date.now() > noQuotaUntil && (await claim(own, FEED_SEARCHES)) === 'yes') found = await remember(own, await details(await search(words.join(' '), 'relevance', yt, video.channelId), 'episode', yt)).catch((e) => { console.error('drama-shorts series:', e.message); return undefined })
    if (found) { all = [...all, ...await allowed(found.videos)]; list = episodesOf(video, all) }
  }
  const listed = new Set([id, ...list.map((v) => v.videoId)])
  return json({ episodes: list.length > 1 ? list : [], more: all.filter((v) => !listed.has(v.videoId)).slice(0, 30) }, 200, { 'Cache-Control': 'public, max-age=3600' })
}

async function report(req: Request) {
  const body = await req.json().catch(() => null)
  const id = String(body?.report ?? '')
  if (!isVideoId(id)) return json({ error: 'bad video' }, 400)
  if (tooMany(req, 'report', 10)) return json({ error: 'slow down' }, 429)
  const text = (v: unknown, n: number) => String(v ?? '').slice(0, n)
  await db('auri_shorts_reports', { method: 'POST', body: JSON.stringify({ video_id: id, reason: text(body.reason, 200) || 'Other', title: text(body.title, 200), channel_id: text(body.channelId, 40) }) })
  return json({ ok: true })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    if (req.method === 'POST') return await report(req)
    if (req.method !== 'GET') return json({ error: 'method not allowed' }, 405)
    const p = new URL(req.url).searchParams
    const token = p.get('pageToken') ?? ''
    if (p.has('ids')) {
      const ids = p.get('ids')!.split(',').filter(isVideoId).slice(0, 50)
      if (!ids.length) return json({ videos: [] })
      if (tooMany(req, 'ids', 120)) return json({ error: 'slow down' }, 429)
      return json({ videos: await allowed(await details(ids, 'saved', key(), 'any')) }, 200, { 'Cache-Control': 'public, max-age=3600' })
    }
    if (p.has('episodes')) {
      const id = p.get('episodes')!
      if (!isVideoId(id)) return json({ error: 'bad video' }, 400)
      if (tooMany(req, 'episodes', 120)) return json({ error: 'slow down' }, 429)
      return await episodes(id)
    }
    const q = (p.get('q') ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
    if (q) {
      if (q.length < 2 || q.length > 80) return json({ error: 'bad search' }, 400)
      if (tooMany(req, 'search', 60)) return json({ error: 'slow down' }, 429)
      return await feed({ name: `q:${q.replace(/["\\]/g, '')}`, category: 'search', queries: [/drama|skit|film/.test(q) ? q : `${q} short drama`], channels: [], kind: 'short', cap: TYPED_SEARCHES }, token, [q])
    }
    const c = DRAMA_CATEGORIES.find((x) => x.id === (p.get('category') || DRAMA_CATEGORIES[0].id))
    if (!c) return json({ error: 'no such category' }, 404)
    return await feed({ name: `cat:${c.id}`, category: c.id, queries: c.queries, channels: c.channels ?? [], kind: c.long ? 'long' : 'short', cap: FEED_SEARCHES }, token, c.label.split('/'))
  } catch (e) {
    console.error('drama-shorts:', (e as Error).message)
    const reason = e instanceof ShortsError ? e.reason : 'failed'
    return reason === 'quota' ? json({ error: 'quota' }, 429) : reason === 'key' ? json({ error: 'setup' }, 503) : json({ error: 'failed' }, 502)
  }
})
