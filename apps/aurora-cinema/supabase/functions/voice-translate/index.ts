// The ears of Auri's live voice translator. The player sends up to 30 seconds of sound from a video saved on the viewer's device;
// this writes down what is said, in whatever language it is, and translates it. The sound and the words are not stored.
//   POST ?lang=en  (body: 16 kHz mono WAV)  ->  { from: "chinese", same: false, lines: [{ start, end, text }] }   times are within the sound sent
import { cors, json } from '../_shared/cors.ts'
import { DUB_LANGUAGES, isDubLanguage } from '../_shared/dub.ts'
import { heardLines, wavSeconds, type Segment } from '../_shared/heard.ts'
import { translate } from '../_shared/translate.ts'

const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
/** Seconds of sound a day for the whole app: 6 hours. Groq's free plan allows 8. */
const PER_DAY = 21_600
/** Seconds an hour for one visitor. Playing at normal speed uses 3,600. */
const PER_HOUR = 5400

const used = new Map<string, { since: number; seconds: number }>()
function tooMuch(req: Request, seconds: number) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown'
  let u = used.get(ip)
  if (!u || Date.now() - u.since > 3_600_000) {
    if (used.size > 5000) used.clear()
    used.set(ip, (u = { since: Date.now(), seconds: 0 }))
  }
  if (u.seconds + seconds > PER_HOUR) return true
  u.seconds += seconds
  return false
}
async function allowed(seconds: number): Promise<boolean> {
  const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/auri_voice_claim`, {
    method: 'POST', headers: { apikey: service, Authorization: `Bearer ${service}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ s: Math.ceil(seconds), cap: PER_DAY }),
  })
  if (!res.ok) throw new Error(`usage ${res.status}`) // without the count there is no limit, so don't spend
  return (await res.json()) === true
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405)
  const lang = new URL(req.url).searchParams.get('lang') ?? ''
  if (!isDubLanguage(lang) || Number(req.headers.get('content-length') ?? 0) > 1_000_000) return json({ error: 'bad request' }, 400)
  const key = Deno.env.get('GROQ_API_KEY')
  if (!key) return json({ error: 'setup' }, 503)
  try {
    const sound = new Uint8Array(await req.arrayBuffer())
    const seconds = wavSeconds(sound)
    if (seconds === null) return json({ error: 'bad request' }, 400)
    if (tooMuch(req, seconds) || !await allowed(seconds)) return json({ error: 'busy' }, 429)

    const form = new FormData()
    form.append('file', new Blob([sound], { type: 'audio/wav' }), 'sound.wav')
    form.append('model', Deno.env.get('GROQ_WHISPER_MODEL') || 'whisper-large-v3')
    form.append('response_format', 'verbose_json')
    form.append('temperature', '0')
    const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form, signal: AbortSignal.timeout(40_000) })
    if (res.status === 429) return json({ error: 'busy' }, 429)
    if (!res.ok) throw new Error(`groq ${res.status} ${(await res.text()).slice(0, 300)}`)
    const heard = await res.json() as { language?: string; segments?: Segment[] }
    const lines = heardLines(heard.segments ?? [], seconds)
    const from = (heard.language ?? '').toLowerCase()
    const same = from === lang || from === DUB_LANGUAGES[lang].toLowerCase()
    if (!lines.length || same) return json({ from, same: same && lines.length > 0, lines: [] })
    const words = await translate(lines.map((l) => l.text), DUB_LANGUAGES[lang])
    return json({ from, same: false, lines: lines.map((l, i) => ({ ...l, text: words[i] })) })
  } catch (e) {
    console.error('voice-translate:', (e as Error).message)
    return json({ error: 'failed' }, 502)
  }
})
