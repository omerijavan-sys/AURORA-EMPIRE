// The file is made while the video plays. Tests have no graphics card, so one is imitated: drawing costs nothing (and shows nothing).
// PART=fast (default) or PART=software: the browser as it is here, without a graphics card. Needs: npm run build and ffmpeg.
import { execFileSync } from 'node:child_process';
import { check, download, fakeVoice, lateness, out, results, start, pick } from './lib.mjs';

const part = process.env.PART || 'fast', seconds = 9;
const app = await start({ port: Number(process.env.PORT || 8821) });
const { page, log, errors } = app;
const free = `for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) WebGL2RenderingContext.prototype[k] = function () {};
{ const get = WebGL2RenderingContext.prototype.getParameter; WebGL2RenderingContext.prototype.getParameter = function (k) { return k === 0x9246 ? 'ANGLE (Test Graphics Card)' : get.call(this, k); }; }`;
let workers = 0;
const timings = [];
page.on('request', (r) => { if (r.url().includes('/video-app') && r.method() === 'POST') { const b = r.postDataJSON(); if (b?.action === 'report' && b.timing) timings.push(b.timing); } });
page.on('worker', (w) => { if (/film\.worker/.test(w.url())) workers++; });
const played = () => page.waitForFunction(() => !document.querySelector('.bar.playing'), null, { timeout: 60_000 });
const exported = async (n) => { await page.waitForFunction(() => !document.querySelector('.exporting') && document.querySelector('.download'), null, { timeout: 100_000 }); return log.filter((l) => l.startsWith('EXPORT'))[n]; };

try {
  if (part === 'fast') {
    await page.addInitScript(free);
    await page.route('**/film.worker*.js', async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, body: `${free}\n${await res.text()}` }); });
  }
  const voice = await fakeVoice(page, seconds);
  await page.goto(app.url);
  await page.getByRole('button', { name: 'Paste whole script' }).click();
  await page.fill('#script', 'My shadow just waved at my mom. I told her I was sick. "Yours looks hungry," said the night guard. Would you follow it?');
  await pick(page, 'size', '720p');
  await page.getByLabel('Background music').uncheck();
  if (part === 'software') {
    await page.locator('#export').click();
    await page.locator('.exporting').waitFor({ timeout: 60_000 });
    check(/graphics acceleration/.test(await page.locator('.exporting').innerText()), 'without a graphics card the export says why it is slow and what to do');
    await page.locator('.exporting').getByRole('button', { name: 'Cancel' }).click();
    await page.locator('.exporting').waitFor({ state: 'detached' });
  } else {
    await page.getByRole('button', { name: 'Generate Video' }).click();
    await page.locator('.bar.playing').waitFor({ timeout: 60_000 });
    await played();
    check(workers === 1, `the file is being made while the video plays (${workers} worker)`);
    check(!(await page.locator('.exporting, .download').count()) && !log.some((l) => l.startsWith('EXPORT')), 'nothing on the page says so, and nothing is saved unasked');
    let at = Date.now();
    await page.locator('#export').click();
    const first = await exported(0), wait = (Date.now() - at) / 1000;
    check(/begun while it played/.test(first), `Export takes that work: ready ${wait.toFixed(1)} s after the click (${first})`);
    await new Promise((r) => setTimeout(r, 500));
    const t = timings[0];
    check(t?.ahead === true && t.where === 'worker' && t.frames === Number(first.match(/\d+/)[0]) && t.seconds >= 0 && t.seconds < 30 && t.width === 720 && t.software === false,
      `the server is told how long it took: ${JSON.stringify(t)}`);
    // The picture is empty here, so e2e.mjs looks at pictures and this only counts them.
    const file = await download(page, page.locator('.download').first());
    const frames = Number(execFileSync('ffprobe', ['-v', 'error', '-count_packets', '-select_streams', 'v', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', file]).toString().replace(/\D/g, ''));
    check(frames === Number(first.match(/\d+/)[0]) && Math.abs(lateness(file, voice, 4)) < 20, `the file is whole: ${frames} frames, sound in time`);
    // Another look: what was made ahead for the old one must not be used.
    await page.getByRole('button', { name: 'Play it again' }).click();
    await page.locator('.bar.playing').waitFor({ timeout: 60_000 });
    await page.waitForTimeout(3500);
    const before = workers;
    await pick(page, 'caption'); await page.locator('#set-caption .choices .name').nth(1).click();
    await played();
    check(before === 2 && workers === 3, `other captions while it plays: it starts again with those (${workers} workers so far)`);
    await page.locator('#export').click();
    await page.waitForFunction(() => document.querySelectorAll('.download').length === 2, null, { timeout: 100_000 });
    check(true, 'and saves a second file');
  }
  check(!errors.length, `no page errors ${errors.join(' | ')}`);
} catch (e) {
  check(false, e.stack);
  await page.screenshot({ path: `${out}/failed-ahead.png` }).catch(() => undefined);
  console.log(log.slice(-12).join('\n'));
} finally { await app.stop(); }
process.exit(results.failed ? 1 : 0);
