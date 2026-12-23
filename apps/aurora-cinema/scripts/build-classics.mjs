// Builds public/classics.json: public-domain films with working full-length copies on the Internet Archive.
//   node scripts/build-classics.mjs          (needs the network; uses the app's TMDB proxy)
// Two kinds of film get in: those released so long ago that US copyright has run out, and those in CHECKED below.
import { readFileSync, writeFileSync } from 'node:fs'
import { getItem, isExpired, isSameFilm, classicsQuery, pickFile, plainName, searchArchive, CLASSIC_GENRES } from '../src/lib/movies/archiveService.ts'

// Released 1931 or later, and widely documented as public domain in the US because the copyright notice or renewal was missing.
// Main source: Wikipedia, "List of films in the public domain in the United States". Films it calls disputed are left out.
const CHECKED = `Night of the Living Dead|1968
Charade|1963
His Girl Friday|1940
Carnival of Souls|1962
The Little Shop of Horrors|1960
Plan 9 from Outer Space|1957
D.O.A.|1950
Detour|1945
Scarlet Street|1945
The Stranger|1946
Suddenly|1954
The Hitch-Hiker|1953
Kansas City Confidential|1952
Quicksand|1950
Too Late for Tears|1949
The Strange Love of Martha Ivers|1946
Woman on the Run|1950
Beat the Devil|1953
Africa Screams|1949
Algiers|1938
Angel and the Badman|1947
At War with the Army|1950
Attack of the Giant Leeches|1959
The Bat|1959
Becky Sharp|1935
The Big Wheel|1949
Bird of Paradise|1932
Blood on the Sun|1945
Blue Steel|1934
Bowery at Midnight|1942
The Brain That Wouldn't Die|1962
A Bucket of Blood|1959
Captain Kidd|1945
The Chase|1946
Cyrano de Bergerac|1950
The Deadly Companions|1961
Dementia 13|1963
The Devil Bat|1940
The Emperor Jones|1933
Father's Little Dividend|1951
A Farewell to Arms|1932
The Flying Deuces|1939
The Front Page|1931
Go for Broke!|1951
The Gorilla|1939
The Great Flamarion|1945
Gulliver's Travels|1939
Indestructible Man|1956
The Inspector General|1949
The Jackie Robinson Story|1950
Life with Father|1947
The Little Princess|1939
Love Affair|1939
Love Laughs at Andy Hardy|1946
The Lucky Texan|1934
Made for Each Other|1939
The Man from Utah|1934
Meet John Doe|1941
My Dear Secretary|1948
My Favorite Brunette|1947
Of Human Bondage|1934
Our Town|1940
The Outlaw|1943
The Painted Hills|1951
Penny Serenade|1941
Pot o' Gold|1941
Rage at Dawn|1955
Rain|1932
Randy Rides Alone|1934
The Red House|1947
Reefer Madness|1936
Riders of Destiny|1933
Road to Bali|1952
Royal Wedding|1951
Sagebrush Trail|1933
Salt of the Earth|1954
Santa Fe Trail|1940
The Screaming Skull|1958
Second Chorus|1940
The Southerner|1945
A Star Is Born|1937
The Star Packer|1934
Swing High, Swing Low|1937
Teenagers from Outer Space|1959
The Terror|1963
Till the Clouds Roll By|1946
Topper Returns|1941
Vengeance Valley|1951
The Wasp Woman|1959
West of the Divide|1934
White Zombie|1932
The Amazing Mr. X|1948
Popeye the Sailor Meets Sindbad the Sailor|1936
Popeye the Sailor Meets Ali Baba's Forty Thieves|1937`.split('\n').map((l) => { const [title, year] = l.split('|'); return { title, year: Number(year) } })

const LEFT_OUT = new Set([
  618, // The Birth of a Nation (1915): public domain, but racist propaganda that doesn't belong in a family app
  64852, // London After Midnight (1927): lost, so every copy is a modern reconstruction with its own copyright
])

const base = readFileSync(new URL('../build.sh', import.meta.url), 'utf8').match(/VITE_SUPABASE_URL=(\S+)/)[1]
const tmdb = async (path, params) => {
  const r = await fetch(`${base}/functions/v1/tmdb?${new URLSearchParams({ path, ...params })}`)
  if (!r.ok) throw new Error(`tmdb ${r.status}`)
  return r.json()
}
const same = (a, b) => a.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '').replace(/^the/, '') === b.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '').replace(/^the/, '')

async function build(want) {
  const { results } = await tmdb('/search/movie', { query: want.title, include_adult: 'false' })
  const hit = results.filter((r) => (same(r.title, want.title) || same(r.original_title, want.title)) && Math.abs(Number(r.release_date?.slice(0, 4)) - want.year) <= 1).sort((a, b) => b.vote_count - a.vote_count)[0]
  if (!hit) return { skip: 'not on TMDB' }
  if (LEFT_OUT.has(hit.id)) return { skip: 'left out on purpose' }
  const m = await tmdb(`/movie/${hit.id}`, {})
  const year = Number(m.release_date.slice(0, 4))
  if (!want.checked && !isExpired(year)) return { skip: `released ${year}` }
  const film = { title: m.title, originalTitle: m.original_title, year, runtime: m.runtime || null }
  const docs = await searchArchive(`mediatype:movies AND title:("${want.title.replace(/["\\]/g, ' ')}")`, 60)
  const ids = docs.filter((d) => isSameFilm(d, film)).slice(0, 8).map((d) => d.identifier)
  const archive = []
  for (const id of ids) {
    if (archive.length === 3) break
    const item = await getItem(id).catch(() => null)
    if (!item || /criterion|colou?ri[sz]ed|restor|blu-?ray/i.test([item.metadata?.description ?? ''].flat().join(' '))) continue
    if (pickFile(id, item, film)) archive.push(id)
  }
  if (!archive.length) return { skip: 'no matching full copy' }
  const genres = m.genres.map((g) => (g.name === 'Science Fiction' ? 'Sci-Fi' : g.name))
  return { film: { id: m.id, title: m.title, ...(m.original_title !== m.title ? { originalTitle: m.original_title } : {}), year, runtime: m.runtime || null, genres, rating: Math.round(m.vote_average * 10) / 10, votes: m.vote_count, poster: m.poster_path, backdrop: m.backdrop_path, overview: m.overview, archive } }
}

const old = new Map()
for (const g of [null, ...CLASSIC_GENRES]) {
  for (const d of await searchArchive(classicsQuery(g), g ? 60 : 200)) {
    const title = plainName([d.title ?? ''].flat()[0])
    const k = title.toLowerCase()
    if (title && !old.has(k)) old.set(k, { title, year: Number(d.year) })
  }
}
const wants = [...CHECKED.map((c) => ({ ...c, checked: true })), ...old.values()]
console.log(`${wants.length} films to look at`)
const films = new Map()
const queue = [...wants]
await Promise.all(Array.from({ length: 8 }, async () => {
  for (let w; (w = queue.shift());) {
    const r = await build(w).catch((e) => ({ skip: e.message }))
    if (r.film) films.set(r.film.id, r.film)
    else if (w.checked) console.log(`left out: ${w.title} (${w.year}): ${r.skip}`)
  }
}))
const list = [...films.values()].filter((f) => f.poster && f.overview && (f.votes >= 5)).sort((a, b) => b.votes - a.votes || a.id - b.id).map(({ votes: _, ...f }) => f)
writeFileSync(new URL('../public/classics.json', import.meta.url), `[\n${list.map((f) => JSON.stringify(f)).join(',\n')}\n]\n`)
console.log(`${list.length} films written`)
