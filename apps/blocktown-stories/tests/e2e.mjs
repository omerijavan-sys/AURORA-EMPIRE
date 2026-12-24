// Drives the real UI: idea -> script -> direct -> voice -> record -> download, then checks the file.
// By default /api/script and /api/tts are stubbed so it runs without internet.
// LIVE=1 uses the real Groq and Edge services (needs GROQ_API_KEY).
// Needs: npm run build, Playwright with Chromium, and ffmpeg/ffprobe.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const live = process.env.LIVE === '1';
const out = 'test-output';
const port = 8799;
mkdirSync(out, { recursive: true });

const idea = process.env.IDEA || 'the taller you are, the richer you are';
const full = readFileSync('shared/example.ts', 'utf8').split('EXAMPLE_SCRIPT = `')[1].split('`')[0];
const short = 'Here, the taller you are, the richer you are. I am very short. I stood on a box and got plus ten dollars. Then the box broke, and I lost it all.';
const script = process.env.SHORT === '1' ? short : full;

const server = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], { env: { ...process.env, PORT: String(port) }, stdio: 'inherit' });
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = false;
const check = (ok, message) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${message}`); failed ||= !ok; };

try {
  for (let i = 0; i < 40; i++) {
    if (await fetch(`http://127.0.0.1:${port}/api/health`).then((r) => r.ok, () => false)) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, acceptDownloads: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  if (!live) {
    const seconds = script.split(/\s+/).length / 2.7;
    const tone = `${out}/tone.mp3`;
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `sine=frequency=330:duration=${seconds}`, '-ar', '24000', '-b:a', '48k', tone]);
    await page.route('**/api/script', (r) => r.fulfill({ json: { script, words: script.split(/\s+/).length, model: 'stub' } }));
    await page.route('**/api/tts', (r) => r.fulfill({ json: { audio: readFileSync(tone).toString('base64'), words: [], duration: seconds, estimated: true } }));
  }

  await page.goto(`http://127.0.0.1:${port}/`);
  await page.getByRole('button', { name: 'Generate Video' }).waitFor();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/ui-start.png` });
  if (process.env.FAST === '1') {
    await page.selectOption('#quality', '0.6667');
    await page.waitForTimeout(1500);
  }
  await page.fill('#idea', idea);
  await page.getByRole('button', { name: 'Generate Script' }).click();
  await page.waitForFunction(() => document.querySelector('#script').value.length > 50, null, { timeout: 90_000 });
  const written = await page.inputValue('#script');
  check(written.split(/\s+/).length >= 20, `script written (${written.split(/\s+/).length} words)`);

  await page.getByRole('button', { name: 'Generate Video' }).click();
  await page.locator('.bar').waitFor({ timeout: 180_000 });
  await page.waitForTimeout(6000);
  await page.screenshot({ path: `${out}/ui-recording.png` });
  const link = page.locator('a.download');
  await link.waitFor({ timeout: 400_000 });
  await page.screenshot({ path: `${out}/ui-done.png` });
  const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);
  const file = `${out}/${download.suggestedFilename()}`;
  await download.saveAs(file);

  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]).toString());
  const video = probe.streams.find((s) => s.codec_type === 'video');
  const audio = probe.streams.find((s) => s.codec_type === 'audio');
  const duration = Number(probe.format.duration);
  check(video?.width === 1080 && video?.height === 1920, `video is ${video?.width}x${video?.height} ${video?.codec_name}`);
  check(Boolean(audio), `audio track: ${audio?.codec_name}`);
  // A video that hangs has gaps between its frames. Every frame must follow the last by 1/30 s.
  const stamps = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', file]).toString().trim().split(/[\s,]+/).map(Number).sort((a, b) => a - b);
  const gaps = stamps.slice(1).map((x, i) => x - stamps[i]);
  check(stamps.length > 250 && Math.max(...gaps) < 0.036, `${stamps.length} frames, longest gap between two ${(Math.max(...gaps) * 1000).toFixed(0)} ms`);
  check(/all checks pass/.test(await page.locator('.shots summary').textContent()), await page.locator('.shots summary').textContent());
  check(duration > (process.env.SHORT === '1' ? 10 : 35), `duration ${duration.toFixed(1)}s`);
  const warnings = await page.locator('.notice.warn').allTextContents();
  console.log('warnings:', warnings);
  if (live) check(!warnings.some((w) => /voiceover|director|word timings/i.test(w)), 'real director and voice were used');
  check(errors.length === 0, `no page errors ${errors.join('; ')}`);
  for (const [i, at] of [0.08, 0.3, 0.55, 0.8].entries()) {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(duration * at), '-i', file, '-frames:v', '1', '-vf', 'scale=360:-1', `${out}/frame${i}.png`]);
  }
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${out}/frame%d.png`, '-vf', 'tile=4x1', '-frames:v', '1', `${out}/frames.png`]);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${out}/ui-mobile.png`, fullPage: true });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  check(!overflow, 'no sideways scrolling on a phone');
  writeFileSync(`${out}/result.json`, JSON.stringify({ file, duration, warnings }, null, 2));
} finally {
  await browser.close();
  server.kill();
}
process.exit(failed ? 1 : 0);
