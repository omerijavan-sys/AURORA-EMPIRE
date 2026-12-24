// Builds public/shared-films.json: modern films whose makers released them under a licence that lets anyone share them,
// also in an app that earns money (so no "NonCommercial" ones).
//   node scripts/build-shared.mjs          (needs the network; uses the app's TMDB proxy)
// Each film was checked by hand on its maker's site. The script checks that the upload states an open licence and has the whole film.
import { readFileSync, writeFileSync } from 'node:fs'
import { getItem, fileChoices, pickFile } from '../src/lib/movies/archiveService.ts'

const BLENDER = 'Blender Foundation'
const BY3 = { name: 'CC BY 3.0', url: 'https://creativecommons.org/licenses/by/3.0/' }
const BY4 = { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' }
const FILMS = [
  { id: 45745, archive: 'Sintel', by: BLENDER, licence: BY3 },
  { id: 20529, archive: 'Sita_Sings_the_Blues', by: 'Nina Paley', licence: { name: 'CC0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' } },
  { id: 133701, archive: 'Tears-of-Steel', by: BLENDER, licence: BY3 },
  { id: 358332, archive: 'CosmosLaundromatFirstCycle', by: BLENDER, licence: BY4 },
  { id: 891761, archive: 'sprite-fright', by: 'Blender Studio', licence: BY4 },
  { id: 9761, archive: 'ElephantsDream', by: BLENDER, licence: { name: 'CC BY 2.5', url: 'https://creativecommons.org/licenses/by/2.5/' } },
  { id: 74890, archive: 'valkaama', by: 'Tim Baumann', licence: { name: 'CC BY-SA 3.0', url: 'https://creativecommons.org/licenses/by-sa/3.0/' } },
]
const base = readFileSync(new URL('../build.sh', import.meta.url), 'utf8').match(/VITE_SUPABASE_URL=(\S+)/)[1]

const list = await Promise.all(FILMS.map(async ({ id, archive, by, licence }) => {
  const r = await fetch(`${base}/functions/v1/tmdb?${new URLSearchParams({ path: `/movie/${id}` })}`)
  if (!r.ok) throw new Error(`tmdb ${r.status}`)
  const m = await r.json()
  const item = await getItem(archive)
  if (!/creativecommons\.org\/(?:licenses\/by(?:-sa)?\/|publicdomain\/zero\/)/.test(item.metadata?.licenseurl ?? '')) throw new Error(`${m.title}: no open licence on the upload`)
  const film = { title: m.title, originalTitle: m.original_title, year: Number(m.release_date.slice(0, 4)), runtime: m.runtime || null }
  const source = pickFile(archive, item, film)
  if (!source) throw new Error(`${m.title}: no whole copy (${m.runtime} min)`)
  console.log(m.title, film.year, m.runtime, m.original_language, source.url.split('/').pop(), source.subtitles?.url.split('/').pop() ?? '-', fileChoices(archive, item, film).map((f) => Math.round(f.size / 1e6)).join('/'))
  return { id, title: m.title, year: film.year, runtime: film.runtime, genres: m.genres.map((g) => (g.name === 'Science Fiction' ? 'Sci-Fi' : g.name)), rating: Math.round(m.vote_average * 10) / 10, votes: m.vote_count, language: m.original_language, poster: m.poster_path, backdrop: m.backdrop_path, overview: m.overview, archive: [archive], by, licence }
}))
writeFileSync(new URL('../public/shared-films.json', import.meta.url), `[\n${list.map((f) => JSON.stringify(f)).join(',\n')}\n]\n`)
