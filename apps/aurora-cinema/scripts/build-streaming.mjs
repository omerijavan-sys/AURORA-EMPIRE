// Builds public/streaming.json: whole films on their owners' own YouTube channels, each matched to its TMDB entry.
//   node scripts/build-streaming.mjs          (needs the network; uses the app's own functions)
// The drama-search function answers at most 20 new searches an hour and remembers them for two weeks, so if it stops early,
// run it again an hour later. Films already in the file stay unless their video has gone from the results' channels: check with --fresh.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const QUERIES = readFileSync(new URL('./streaming-searches.txt', import.meta.url), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
/** Auri's main audience. A film has to play here. */
const COUNTRY = 'KE'
const OUT = new URL('../public/streaming.json', import.meta.url)

const base = readFileSync(new URL('../build.sh', import.meta.url), 'utf8').match(/VITE_SUPABASE_URL=(\S+)/)[1]
const get = async (fn, params) => {
  for (let i = 0; ; i++) {
    const r = await fetch(`${base}/functions/v1/${fn}?${new URLSearchParams(params)}`).catch(() => null)
    if (r?.ok) return r.json()
    if (r?.status === 429 || i === 2) throw new Error(`${fn} ${r?.status ?? 'offline'}`)
    await new Promise((ok) => setTimeout(ok, 1000 * (i + 1)))
  }
}
const pool = async (items, n, f) => { const q = [...items]; await Promise.all(Array.from({ length: n }, async () => { for (let x; (x = q.shift()) !== undefined;) await f(x) })) }

const squash = (s) => s.normalize('NFKD').toLowerCase().replace(/&/g, 'and').replace(/[^\p{L}\p{N}]/gu, '')
const bare = (s) => squash(s).replace(/^the/, '')
const NOISE = /\b(?:full|movies?|film|hd|uhd|4k|ultra|1080p|2k|hindi|dubbed|south|indian|superhit|super ?hit|blockbuster|bollywood|classic|new|released?|latest|free|official|action|comedy|horror|romantic|romance|thriller|drama|family|with|english|subtitles?|subs?|eng|in|movie|watch|online|best|old|hit)\b/gi
const NOT_ONE_FILM = /\b(?:scenes?|jukebox|songs?|trailer|teaser|episodes?|ep ?\d+|part \d|back to back|double feature|marathon|compilation|movies collection|explained|case files|killers|documentary series)\b/i

/** The names a video title may hold: each piece between separators, as it is and without words like "Full Hindi Movie". */
function namesIn(title) {
  const pieces = title.replace(/#\S+/g, ' ').split(/[|｜•()[\]{}~]|\s[-–—l]\s|\s-|-\s|:\s/u)
  const whole = title.split(/[|｜(]/)[0]
  const out = new Set()
  for (const p of [whole, ...pieces]) {
    for (const s of [p, p.replace(NOISE, ' '), p.replace(/\b(?:full|hindi|hd)\b[\s\S]*$/i, ' ')]) {
      const t = s.replace(/\b(?:19|20)\d\d\b/g, ' ').replace(/[^\p{L}\p{N}\p{M}'’&!?.:, ]/gu, ' ').replace(/\s+/g, ' ').replace(/^[ .,:]+|[ .,:]+$/g, '')
      if (bare(t).length > 1 && t.split(' ').length <= 9) out.add(t)
    }
  }
  return [...out].slice(0, 9)
}

/** How alike two names are, 0 to 1. Indian titles are spelled many ways in English: "Velaiilla Pattadhari", "Velaiyilla Pattathari". */
function alike(a, b) {
  const [x, y] = [bare(a), bare(b)]
  if (x === y) return 1
  if (Math.min(x.length, y.length) < 7) return 0
  let row = Array.from({ length: y.length + 1 }, (_, i) => i)
  for (let i = 1; i <= x.length; i++) {
    const next = [i]
    for (let j = 1; j <= y.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1))
    row = next
  }
  return 1 - row[y.length] / Math.max(x.length, y.length)
}
const digits = (s) => (s.match(/\d+/g) ?? []).join()

async function match(v) {
  if (NOT_ONE_FILM.test(v.title)) return null
  const said = squash(v.title)
  const years = [...v.title.matchAll(/\b((?:19|20)\d\d)\b/g)].map((m) => Number(m[1]))
  let best = null
  const seen = new Set()
  for (const name of namesIn(v.title)) {
    const { results } = await get('tmdb', { path: '/search/movie', query: name, include_adult: 'false' }).catch(() => ({ results: [] }))
    for (const r of results.filter((r) => [r.title, r.original_title].some((t) => t && alike(t, name) >= 0.8 && digits(t) === digits(name))).slice(0, 5)) {
      if (seen.has(r.id)) continue
      seen.add(r.id)
      const m = await get('tmdb', { path: `/movie/${r.id}`, append_to_response: 'credits' }).catch(() => null)
      if (!m?.runtime || m.adult || !m.poster_path || !m.overview || !m.release_date) continue
      const off = Math.abs(m.runtime - v.minutes)
      const year = Number(m.release_date.slice(0, 4))
      const people = [...(m.credits?.cast ?? []).slice(0, 12), ...(m.credits?.crew ?? []).filter((c) => c.job === 'Director')].filter((p) => p.name.includes(' ') && said.includes(squash(p.name))).length
      const rightYear = years.some((y) => Math.abs(y - year) <= 1)
      // Channels put this year's date on old films, so a wrong year only counts against a film nobody in the title is in.
      const exact = [m.title, m.original_title].some((t) => bare(t) === bare(name))
      // Everything on Mosfilm's channel is its own, so the name and the length are enough.
      const own = /мосфильм|mosfilm/.test(squash(v.channel)) && m.original_language === 'ru'
      const sure = !exact ? people >= 2 && off <= Math.max(25, m.runtime * 0.2) : own ? off <= Math.max(8, m.runtime * 0.08) : people >= 2 ? off <= Math.max(25, m.runtime * 0.2) : people === 1 ? off <= Math.max(15, m.runtime * 0.12) : rightYear ? off <= Math.max(6, m.runtime * 0.06) : !years.length && off <= 3 && bare(name).length >= 9 && results.filter((x) => bare(x.title) === bare(name)).length === 1
      if (!sure) continue
      const score = people * 10 + (rightYear ? 8 : 0) - off / 5
      if (!best || score > best.score) best = { m, score, year, name }
    }
  }
  return best
}

const LEFT_OUT = new Set([
  421471, // Flower (2017): sexual content about a minor
])

const LANGUAGES = [['Hindi dub', /hindi.{0,25}dub|dub.{0,15}hindi/i], ['English', /eng(?:lish)? dub/i]]
const audio = (v, m) => LANGUAGES.find(([, re]) => re.test(v.title))?.[0] ?? (/^(?:goldmines|penmovies|shemaroo|ultramovie|rajshri)/.test(squash(v.channel)) && !['hi', 'ur'].includes(m.original_language) ? 'Hindi dub' : undefined)

const videos = new Map()
await pool(QUERIES, 5, async (q) => {
  try { for (const v of (await get('drama-search', { kind: 'movie', q })).videos) videos.set(v.id, v) } catch (e) { console.log(`not searched: ${q}: ${e.message}`) }
})
const playable = [...videos.values()].filter((v) => !v.blocked?.includes(COUNTRY) && (!v.allowed || v.allowed.includes(COUNTRY)))
console.log(`${videos.size} videos, ${playable.length} play in ${COUNTRY}`)

const films = new Map(existsSync(OUT) && !process.argv.includes('--fresh') ? JSON.parse(readFileSync(OUT, 'utf8')).map((f) => [f.id, f]) : [])
const unmatched = []
await pool(playable, 12, async (v) => {
  const hit = await match(v)
  if (!hit) { unmatched.push(v.title); return }
  const { m } = hit
  if (LEFT_OUT.has(m.id)) return
  const old = films.get(m.id)
  const source = { id: v.id, channel: v.channel, ...(audio(v, m) ? { audio: audio(v, m) } : {}), ...(v.captions ? { captions: true } : {}) }
  if (old) { if (!old.youtube.some((y) => y.id === v.id) && old.youtube.length < 4) old.youtube.push(source); return }
  films.set(m.id, {
    id: m.id, title: m.title, ...(m.original_title !== m.title ? { originalTitle: m.original_title } : {}), year: hit.year, runtime: m.runtime,
    genres: m.genres.length ? m.genres.map((g) => (g.name === 'Science Fiction' ? 'Sci-Fi' : g.name)) : ['Drama'], language: m.original_language, rating: Math.round(m.vote_average * 10) / 10, votes: m.vote_count,
    poster: m.poster_path, backdrop: m.backdrop_path, overview: m.overview.slice(0, 400), youtube: [source],
  })
})
const list = [...films.values()].sort((a, b) => b.votes - a.votes || a.id - b.id)
for (const f of list) f.youtube.sort((a, b) => a.id.localeCompare(b.id))
writeFileSync(OUT, `[\n${list.map((f) => JSON.stringify(f)).join(',\n')}\n]\n`)
console.log(`${list.length} films written, ${unmatched.length} videos not matched`)
if (process.env.SHOW) console.log(unmatched.join('\n'))
