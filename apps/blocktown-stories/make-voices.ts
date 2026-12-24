/** Records the samples of the narrator voices: npm run voices. Only the ones that are missing, or all with --all. */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { record, tighten } from './server/tts';
import { SAMPLE, VOICES } from './shared/voices';

mkdirSync('public/voices', { recursive: true });
let failed = 0;
await Promise.all(VOICES.map(async (v) => {
  const file = `public/voices/${v.id}.mp3`;
  if (existsSync(file) && !process.argv.includes('--all')) return;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const said = await record(SAMPLE[v.lang], '+0%', v.name, v.pitch), cut = tighten(said.audio, said.words, Infinity, 0.2);
      writeFileSync(file, cut.audio);
      return console.log(`${v.id}: ${cut.duration.toFixed(1)} s, ${said.words.length} words`);
    } catch (e) { if (attempt === 2) { failed++; console.error(`${v.id} (${v.name}): ${(e as Error).message}`); } }
  }
}));
process.exit(failed ? 1 : 0);
