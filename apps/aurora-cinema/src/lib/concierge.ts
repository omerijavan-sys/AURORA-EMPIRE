import { CATALOG } from './catalog'
import { formatRuntime, region } from './images'
import { backendReady, invokeFunction } from './supabase'
import { discover, GENRE_IDS, mapItem, searchTitles } from './tmdb'
import type { MediaType, Recommendation, Title } from './types'

export interface Intent {
  type?: MediaType
  maxRuntime?: number
  genres: string[]
  moods: string[]
  like?: Title
  wantsTopRated: boolean
  phrase: string
}

const GENRE_WORDS: [RegExp, string][] = [
  [/\b(sci[- ]?fi|science fiction|space|alien|future|cyberpunk)\b/, 'Sci-Fi'],
  [/\b(action|fight|explosive|blockbuster)\b/, 'Action'],
  [/\b(thriller|suspense|suspenseful)\b/, 'Thriller'],
  [/\b(comed(y|ies)|funny|laugh|hilarious)\b/, 'Comedy'],
  [/\b(horror|scary|spooky|terrifying)\b/, 'Horror'],
  [/\b(romance|romantic|love story|date night)\b/, 'Romance'],
  [/\b(drama|dramatic)\b/, 'Drama'],
  [/\b(animated|animation|anime|cartoon)\b/, 'Animation'],
  [/\b(crime|gangster|heist|detective)\b/, 'Crime'],
  [/\b(mystery|whodunit|puzzle)\b/, 'Mystery'],
  [/\b(documentar(y|ies)|true story)\b/, 'Documentary'],
  [/\b(music|concert|live show|musical)\b/, 'Music'],
  [/\b(family|kids|children)\b/, 'Family'],
  [/\b(fantasy|dragons?|magic)\b/, 'Fantasy'],
  [/\b(war|battle)\b/, 'War'],
  [/\b(history|historical|period)\b/, 'History'],
  [/\b(adventure|quest|journey)\b/, 'Adventure'],
]

const MOOD_WORDS: [RegExp, string[], string][] = [
  [/\b(mind[- ]?bending|twist(y|s)?|cerebral|trippy|brain|smart|inception)\b/, ['mind-bending', 'twist', 'cerebral'], 'Mind-bending twists'],
  [/\b(friends|group|party|crowd|squad|together)\b/, ['crowd-pleaser', 'friends', 'party'], 'Great with a group'],
  [/\b(feel[- ]?good|uplifting|happy|wholesome|inspiring)\b/, ['feel-good', 'inspiring'], 'Leaves you smiling'],
  [/\b(emotional|cry|tear|moving|heartfelt)\b/, ['emotional'], 'Emotional punch'],
  [/\b(intense|tense|edge of|gripping|adrenaline|thrilling)\b/, ['tense', 'intense', 'adrenaline'], 'Edge-of-seat tension'],
  [/\b(cozy|chill|relax|light|easy)\b/, ['cozy', 'feel-good', 'funny'], 'Easy, cozy watch'],
  [/\b(epic|grand|spectacle|big screen)\b/, ['epic', 'spectacle'], 'Big-screen spectacle'],
  [/\b(african|africa|kenya|kenyan|nigeria|nigerian|nollywood|south african|regional|local)\b/, ['african', 'regional', 'kenyan'], 'African storytelling'],
  [/\b(stylish|beautiful|gorgeous|visual)\b/, ['stylish', 'atmospheric'], 'Stunning visuals'],
  [/\b(dark|gritty|bleak)\b/, ['dark', 'neo-noir', 'antihero'], 'Dark and gritty'],
  [/\b(time travel|time loop|time)\b/, ['time', 'time loop'], 'Plays with time'],
]

export function parseIntent(prompt: string): Intent {
  const q = prompt.toLowerCase()
  let type: MediaType | undefined
  if (/\b(series|show|shows|tv|binge|episodes?|season)\b/.test(q)) type = 'tv'
  else if (/\b(movie|movies|film|films|flick)\b/.test(q)) type = 'movie'

  let maxRuntime: number | undefined
  const m = q.match(/(?:under|less than|below|max|shorter than|<)\s*(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m)\b/)
  if (m) maxRuntime = Math.round(Number(m[1]) * (m[2].startsWith('h') ? 60 : 1))
  else if (/\b(short|quick)\b/.test(q)) maxRuntime = type === 'tv' ? 35 : 100

  const genres = GENRE_WORDS.filter(([re]) => re.test(q)).map(([, g]) => g)
  const moods = MOOD_WORDS.filter(([re]) => re.test(q)).flatMap(([, tags]) => tags)

  let like: Title | undefined
  const likeMatch = q.match(/\b(?:like|similar to|vibes? of|in the vein of)\s+([^,.!?]+)/)
  if (likeMatch) {
    const frag = likeMatch[1].trim()
    like = CATALOG.filter((t) => frag.startsWith(t.title.toLowerCase()) || frag.includes(t.title.toLowerCase())).sort((a, b) => b.title.length - a.title.length)[0]
  }
  if (!like) like = CATALOG.filter((t) => t.title.length > 4 && q.includes(t.title.toLowerCase())).sort((a, b) => b.title.length - a.title.length)[0]

  return { type, maxRuntime, genres: [...new Set(genres)], moods: [...new Set(moods)], like, wantsTopRated: /\b(best|top|greatest|acclaimed|must[- ]see)\b/.test(q), phrase: prompt }
}

const moodLabel = (tag: string) => MOOD_WORDS.find(([, tags]) => tags.includes(tag))?.[2]

export function rank(candidates: Title[], intent: Intent, limit = 8): Recommendation[] {
  const seen = new Set<string>()
  return candidates
    .filter((t) => {
      const k = `${t.type}:${t.id}`
      if (seen.has(k)) return false
      seen.add(k)
      if (intent.like && t.id === intent.like.id && t.type === intent.like.type) return false
      if (intent.type && t.type !== intent.type) return false
      if (intent.maxRuntime && t.type === 'movie' && t.runtime && t.runtime > intent.maxRuntime) return false
      if (intent.maxRuntime && t.type === 'tv' && t.runtime && t.runtime > intent.maxRuntime) return false
      return true
    })
    .map((t) => {
      const reasons: string[] = []
      let score = t.rating * (intent.wantsTopRated ? 1.4 : 0.7)
      const gHits = t.genres.filter((g) => intent.genres.includes(g))
      score += gHits.length * 3
      if (intent.genres.length && !gHits.length) score -= 4
      const tags = t.tags ?? []
      const mHits = tags.filter((x) => intent.moods.includes(x))
      score += mHits.length * 2.5
      const labels = [...new Set(mHits.map(moodLabel).filter(Boolean) as string[])]
      reasons.push(...labels.slice(0, 2))
      if (intent.like) {
        const shared = [...t.genres.filter((g) => intent.like!.genres.includes(g)), ...tags.filter((x) => intent.like!.tags?.includes(x))]
        score += shared.length * 1.8
        if (shared.length >= 2) reasons.push(`${intent.like.title} DNA: ${[...new Set(shared)].slice(0, 2).join(' + ')}`)
      }
      if (gHits.length && reasons.length < 3) reasons.push(gHits.slice(0, 2).join(' · '))
      if (intent.maxRuntime && t.runtime) reasons.push(`${t.type === 'tv' ? 'Episodes ~' : 'Runs '}${formatRuntime(t.runtime)}`)
      if (t.rating >= 8) reasons.push(`Loved by audiences · ${t.rating.toFixed(1)}`)
      if (!reasons.length) reasons.push(t.genres.slice(0, 2).join(' · ') || 'Hand-picked for you')
      return { title: t, reasons: [...new Set(reasons)].slice(0, 3), score }
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
}

interface RemotePick { item: Record<string, unknown>; media_type: MediaType; reasons: string[] }

/** Ask the AI copilot (edge function) first, fall back to TMDB discover + local ranking, then the built-in catalog. */
export async function recommend(prompt: string): Promise<{ recs: Recommendation[]; intent: Intent; source: 'ai' | 'tmdb' | 'catalog' }> {
  const intent = parseIntent(prompt)
  if (backendReady) {
    try {
      const r = await invokeFunction<{ picks: RemotePick[] }>('ai-concierge', { body: { prompt, region } })
      const recs = r.picks
        .map((p, i) => {
          const t = mapItem(p.item as never, p.media_type)
          return t ? { title: t, reasons: p.reasons.slice(0, 3), score: 100 - i } : null
        })
        .filter((x): x is Recommendation => !!x && !!x.title.poster)
      if (recs.length) return { recs, intent, source: 'ai' }
    } catch { /* fall through */ }
    try {
      const types: MediaType[] = intent.type ? [intent.type] : ['movie', 'tv']
      const pools = await Promise.all(
        types.map((type) => {
          const ids = intent.genres.map((g) => GENRE_IDS[g]?.[type]).filter(Boolean)
          const params: Record<string, string> = { sort_by: intent.wantsTopRated ? 'vote_average.desc' : 'popularity.desc', 'vote_count.gte': intent.wantsTopRated ? '800' : '150' }
          if (ids.length) params.with_genres = ids.join(',')
          if (intent.maxRuntime && type === 'movie') params['with_runtime.lte'] = String(intent.maxRuntime)
          if (intent.moods.includes('african')) params.with_origin_country = 'KE|NG|ZA|GH'
          return discover(type, params).catch(() => [])
        }),
      )
      const likePool = intent.like ? await searchTitles(intent.like.title).catch(() => []) : []
      const candidates = [...pools.flat(), ...likePool.slice(1)]
      const recs = rank(candidates, { ...intent, maxRuntime: undefined })
      if (recs.length >= 3) return { recs, intent, source: 'tmdb' }
    } catch { /* fall through */ }
  }
  return { recs: rank(CATALOG, intent), intent, source: 'catalog' }
}

export const PROMPT_IDEAS = [
  'A mind-bending sci-fi thriller like Inception under 2 hours',
  'Best action movies to watch with friends tonight',
  'A cozy, funny series with short episodes',
  'Epic fantasy series I can binge this weekend',
  'African stories that feel inspiring',
  'Something tense and gripping, but not horror',
]
