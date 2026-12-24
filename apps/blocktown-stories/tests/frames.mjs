// Draws moments of a story as pictures: node tests/frames.mjs story.json out.png 0.5,2,3.4  (or a count, or cuts, or list)
// or check that the camera never jumps: node tests/frames.mjs story.json - smooth
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const [story, out, which = '12'] = process.argv.slice(2);
const { chromium } = createRequire(import.meta.url)('playwright');
const vite = await createServer({ server: { port: 5199, strictPort: false }, logLevel: 'error' });
await vite.listen();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = false;
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => { failed = true; console.log('PAGE ERROR', e.message); });
  page.on('console', (m) => { if (m.type() === 'error') { failed = true; console.log('CONSOLE', m.text().slice(0, 600)); } });
  await page.goto(`${vite.resolvedUrls.local[0]}tests/scene/index.html`);
  await page.waitForFunction(() => document.title === 'ready', null, { timeout: 60_000 });
  const { cuts: plan, report } = await page.evaluate((s) => window.loadStory(s), JSON.parse(readFileSync(story, 'utf8')));
  report.lines.forEach((line, i) => console.log(String(i).padStart(2), line));
  report.rules.forEach((r) => console.log(r.ok ? 'PASS' : 'FAIL', r.text));
  if (report.crowds.length) {
    const least = report.crowds.reduce((a, b) => (b.all < a.all ? b : a));
    if (process.env.CROWDS) console.log(report.crowds.map((c) => `${c.all}/${c.moving} ${c.shot}`).join('\n'));
    console.log(least.all >= 20 ? 'PASS' : 'FAIL', `${least.all} townsfolk in the picture, ${least.moving} of them moving, in the emptiest wide shot (need 20): ${least.shot}`);
    if (least.all < 20) failed = true;
  }
  if (!report.ok) failed = true;
  if (which === 'list') throw null;
  if (which === 'audit') {
    const { checked, found } = await page.evaluate((end) => window.auditStory(end), plan.at(-1).end);
    for (const x of found) console.log('FAIL', `${x.kind}: ${x.n} of ${checked} moments, first ${x.first}`);
    if (found.length) failed = true; else console.log(`PASS scene audit: nothing wrong at ${checked} moments`);
    throw null;
  }
  if (which === 'smooth') {
    // At 30 fps nothing should move further than a fast glide; cranes and drones travel more.
    const moves = await page.evaluate((p) => window.roughest(p), plan);
    const jumps = moves.filter((m) => m.worst > (m.type === 'aerial' ? 1.6 : 0.8));
    if (jumps.length) { failed = true; console.log('FAIL the camera jumps inside a shot', jumps); } else console.log('PASS no jumps inside a shot');
    const jerks = await page.evaluate((p) => window.jerks(p), plan);
    if (jerks.length) { failed = true; console.log('FAIL somebody jerks', jerks); } else console.log('PASS no hand and no prop jerks');
    throw null;
  }
  const end = plan.at(-1).end;
  // "cuts" draws the middle of every shot.
  const times = which === 'cuts' ? plan.map((p) => p.start + (p.end - p.start) * 0.6) : which.includes(',') ? which.split(',').map(Number) : Array.from({ length: Number(which) }, (_, i) => ((i + 0.5) / Number(which)) * end);
  const dir = `${out}.d`;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const [i, t] of times.entries()) writeFileSync(`${dir}/${i}.jpg`, Buffer.from((await page.evaluate((x) => window.draw(x), t)).split(',')[1], 'base64'));
  const cols = Math.min(6, times.length);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${dir}/%d.jpg`, '-vf', `scale=320:-1,tile=${cols}x${Math.ceil(times.length / cols)}`, '-frames:v', '1', out]);
} catch (e) {
  if (e) throw e;
} finally {
  await browser.close();
  await vite.close();
}
process.exit(failed ? 1 : 0);
