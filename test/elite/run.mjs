// Runs every PrimeGram Elite browser test, one after another: node test/elite/run.mjs
// Needs Playwright with Chromium. Uses a pretend PrimeGram X database, never the real one.
// Screenshots go to $ELITE_SHOTS (default: a folder in the system temp directory).
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tests = ['tour', 'reels', 'saved', 'highlights', 'create', 'swipe', 'settings', 'video', 'manage', 'stories', 'storyactions', 'account', 'autoplay', 'tags', 'privacy', 'closefriends', 'sound', 'music', 'gallery'];
const only = process.argv.slice(2);
let failed = [];
for (const name of only.length ? only : tests) {
  const started = Date.now();
  const r = spawnSync(process.execPath, [path.join(here, `${name}.e2e.mjs`)], { encoding: 'utf8', timeout: 10 * 60 * 1000 });
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  const passed = (out.match(/^PASS /gm) || []).length, fails = out.split('\n').filter(l => l.startsWith('FAIL '));
  const bad = r.status !== 0;
  console.log(`${bad ? '✗' : '✓'} ${name}: ${passed} passed${fails.length ? `, ${fails.length} failed` : ''} (${Math.round((Date.now() - started) / 1000)} s)`);
  if (bad) {
    failed.push(name);
    console.log(fails.length ? fails.map(l => `    ${l}`).join('\n') : out.split('\n').slice(-15).map(l => `    ${l}`).join('\n'));
  }
}
console.log(failed.length ? `\nFailed: ${failed.join(', ')}` : '\nAll PrimeGram Elite tests passed.');
process.exitCode = failed.length ? 1 : 0;
