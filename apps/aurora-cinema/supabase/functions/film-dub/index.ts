// The words for Auri's voice dubbing of public-domain films. It reads a film's own subtitles from the Internet Archive, translates them once,
// and keeps the result for everyone. The voice itself is the viewer's own device, so no sound is made or stored here.
//   GET ?item=his_girl_friday&file=his_girl_friday.asr.srt&lang=sw&part=0  ->  { parts: number, lines: Line[] }
import { cors, json } from '../_shared/cors.ts'
import { DUB_LANGUAGES, isDubLanguage, PART, partCount, spokenLines, type Line } from '../_shared/dub.ts'
import { services, translate } from '../_shared/translate.ts'
import { claimPremium, premiumUser } from '../_shared/premium.ts'

const table = `${Deno.env.get('SUPABASE_URL')}/rest/v1/auri_film_dub`
const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const auth = { apikey: service, Authorization: `Bearer ${service}`, 'Content-Type': 'application/json' }
/** Translations a day for the whole app: about 25 films. It keeps the AI bill small whatever happens. */
const PER_DAY = 600
const PER_HOUR = 90
const MAX_PARTS = 80
/** Auri Premium: each member's own 200 new parts a day (about 8 films), outside the shared pool. */
const PREMIUM_PER_DAY = 200

const source = new Map<string, Line[]>()
async function linesOf(item: string, file: string): Promise<Line[] | null> {
  const key = `${item}/${file}`
  const known = source.get(key)
  if (known) return known
  const meta = await fetch(`https://archive.org/metadata/${item}/metadata/mediatype`, { signal: AbortSignal.timeout(15_000) }).then((r) => r.json()).catch(() => null)
  if (meta?.result !== 'movies') return null
  const res = await fetch(`https://archive.org/download/${item}/${file.split('/').map(encodeURIComponent).join('/')}`, { signal: AbortSignal.timeout(20_000) })
  if (!res.ok || Number(res.headers.get('content-length') ?? 0) > 1_000_000) return null
  const lines = spokenLines((await res.text()).slice(0, 1_000_000))
  if (source.size > 40) source.clear()
  source.set(key, lines)
  return lines
}

const asked = new Map<string, { since: number; n: number }>()
function tooMany(req: Request) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown'
  const a = asked.get(ip)
  if (!a || Date.now() - a.since > 3_600_000) {
    if (asked.size > 5000) asked.clear()
    asked.set(ip, { since: Date.now(), n: 1 })
    return false
  }
  return ++a.n > PER_HOUR
}

async function usedToday() {
  const since = new Date(Date.now() - 86_400_000).toISOString()
  const res = await fetch(`${table}?select=part&made_at=gte.${since}&limit=1`, { headers: { ...auth, Prefer: 'count=exact' } })
  if (!res.ok) throw new Error(`table ${res.status}`) // without the count there is no limit, so don't spend
  await res.body?.cancel()
  return Number(res.headers.get('content-range')?.split('/')[1] ?? PER_DAY)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'GET') return json({ error: 'method not allowed' }, 405)
  const q = new URL(req.url).searchParams
  const [item, file, lang, part] = [q.get('item') ?? '', q.get('file') ?? '', q.get('lang') ?? '', Number(q.get('part') ?? 0)]
  if (!/^[\w.-]{2,100}$/.test(item) || !/^[^\\?#]{1,200}\.(?:srt|vtt)$/i.test(file) || file.split('/').includes('..') || !isDubLanguage(lang) || !Number.isInteger(part) || part < 0 || part >= MAX_PARTS) return json({ error: 'bad request' }, 400)

  const day = { 'Cache-Control': 'public, max-age=86400' }
  try {
    const where = `item=eq.${encodeURIComponent(item)}&file=eq.${encodeURIComponent(file)}&lang=eq.${lang}&part=eq.${part}`
    const saved = await fetch(`${table}?select=parts,lines&${where}`, { headers: auth }).then((r) => (r.ok ? r.json() : []))
    if (saved[0]) return json(saved[0], 200, day)

    if (!services().length) return json({ error: 'setup' }, 503)
    const member = await premiumUser(req)
    if (!member && tooMany(req)) return json({ error: 'busy' }, 429)
    const all = await linesOf(item, file)
    if (!all) return json({ error: 'no subtitles' }, 404)
    const parts = Math.min(MAX_PARTS, partCount(all.length))
    const mine = all.slice(part * PART, part * PART + PART)
    if (!mine.length) return json({ parts, lines: [] }, 200, day)
    // Premium members use their own allowance first, so the shared pool running out doesn't stop them.
    const own = member ? await claimPremium(member, 'dub_parts', 1, PREMIUM_PER_DAY) : false
    if (!own && await usedToday() >= PER_DAY) return json({ error: 'busy' }, 429)
    const words = await translate(mine.map((l) => l.text), DUB_LANGUAGES[lang])
    const lines = mine.map((l, i) => ({ ...l, text: words[i] }))
    await fetch(`${table}?on_conflict=item,file,lang,part`, {
      method: 'POST', headers: { ...auth, Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ item, file, lang, part, parts, lines }),
    }).catch(() => {})
    return json({ parts, lines }, 200, day)
  } catch (e) {
    console.error('film-dub:', (e as Error).message)
    return json({ error: 'failed' }, 502)
  }
})
