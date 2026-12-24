// PART=frozen: the system stops the whole app in the middle of an export, then lets it go on.
// PART=reclaimed: the system takes the video encoder and the graphics away in the middle, as phones do.
// PART=repeat: several exports in a row. Needs: npm run build and ffmpeg. For a hidden tab see hidden.mjs.
import { execFileSync } from 'node:child_process';
import { check, download, fakeVoice, inspect, out, results, sleep, start } from './lib.mjs';

const part = process.env.PART || 'repeat';
const width = Number(process.env.WIDTH || 720), seconds = Number(process.env.SECONDS || (part === 'repeat' ? 4 : 7.5));
const away = Number(process.env.AWAY || 30);
const script = 'My shadow just waved at my mom. I told her I was sick. "Yours looks hungry," said the night guard. Would you follow it?';
const app = await start({ port: Number(process.env.PORT || 8801) });
const { page, context, log } = app;
const frame = () => page.evaluate(() => Number(document.querySelector('.exporting .row.small span')?.textContent.match(/Frame ([\d,]+)/)?.[1].replace(',', '') ?? -1));

/** Memory of this test's own page and graphics processes after a clean-up, in MB. Other browsers on the machine do not count. */
async function memory() {
  const cdp = await context.newCDPSession(page);
  await cdp.send('HeapProfiler.collectGarbage');
  await sleep(1500);
  const all = execFileSync('ps', ['-eo', 'pid,ppid,rss,args']).toString().trim().split('\n').slice(1).map((l) => l.trim().split(/\s+/)).map(([pid, ppid, rss, ...args]) => ({ pid, ppid, rss: Number(rss) / 1024, args: args.join(' ') }));
  const mine = new Set([String(process.pid)]);
  for (let size = 0; size !== mine.size;) { size = mine.size; for (const p of all) if (mine.has(p.ppid)) mine.add(p.pid); }
  return all.filter((p) => mine.has(p.pid) && /--type=(renderer|gpu)/.test(p.args)).reduce((n, p) => n + p.rss, 0);
}

async function begin() {
  await page.goto(app.url);
  await page.getByRole('button', { name: 'Paste script' }).click();
  await page.fill('#script', script);
  await page.selectOption('#quality', String(width));
  await page.getByLabel('Quiet background music').uncheck();
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: 'Generate Video' }).click();
  await page.locator('.exporting').waitFor({ timeout: 60_000 });
}
// Counted from the log: the app keeps only the last three videos.
const finish = async (n = 0) => {
  for (let k = 0; log.filter((l) => l.startsWith('EXPORT')).length <= n; k++) { if (k > 800) throw new Error(`export ${n + 1} did not finish in 400 s`); await sleep(500); }
  await page.waitForFunction(() => !document.querySelector('.exporting'), null, { timeout: 30_000 });
};

if (part === 'reclaimed') {
  // Breaks the encoder at its 80th picture and the graphics at their 150th, once each.
  const trouble = `(() => {
    let pictures = 0, contexts = [], broken = 0;
    const Real = self.VideoEncoder;
    self.VideoEncoder = class extends Real {
      constructor(init) { super(init); this.fail = init.error; }
      encode(...a) { pictures++; if (pictures === 80) { broken++; this.close(); this.fail(new DOMException('Codec reclaimed due to inactivity.', 'QuotaExceededError')); return; }
        if (pictures === 150) { broken++; contexts.at(-1).getExtension('WEBGL_lose_context').loseContext(); }
        return super.encode(...a); }
    };
    const get = OffscreenCanvas.prototype.getContext;
    OffscreenCanvas.prototype.getContext = function (kind, ...a) { const c = get.call(this, kind, ...a); if (c && kind === 'webgl2') contexts.push(c); return c; };
  })();`;
  await page.route('**/film.worker*.js', async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, body: trouble + (await res.text()) }); });
}
try {
  const voice = await fakeVoice(page, seconds);
  await begin();
  await page.waitForFunction(() => /Frame ([5-9]|\d\d)/.test(document.querySelector('.exporting')?.textContent ?? ''), null, { timeout: 90_000, polling: 200 });

  if (part === 'frozen') {
    // What a phone does to an app that is not on screen: everything stops, then goes on.
    const cdp = await context.newCDPSession(page);
    const from = await frame();
    await cdp.send('Page.setWebLifecycleState', { state: 'frozen' });
    await sleep(away * 1000);
    await cdp.send('Page.setWebLifecycleState', { state: 'active' });
    await sleep(1500);
    const to = await frame();
    check(to < 0 || to >= from, `after ${away} s frozen it goes on from frame ${from} (now ${to})`);
  }
  await finish();
  const files = [await download(page, page.locator('a.download').first())];
  inspect(files[0], { width, voice, name: part ?? 'export' });
  console.log(log.filter((l) => /^(EXPORT|Export)/.test(l)).join('\n'));

  if (part === 'reclaimed') check(log.some((l) => /^EXPORT.* 2 blocks redone/.test(l)), 'the encoder and the graphics were lost once each; only those two seconds were drawn again');
  if (part === 'repeat') {
    const used = [await memory()];
    for (let n = 1; n < Number(process.env.TIMES || 3); n++) {
      await page.getByRole('button', { name: 'Generate Video' }).dblclick();
      await page.locator('.exporting').waitFor({ timeout: 60_000 });
      await finish(n);
      files.push(await download(page, page.locator('a.download').first()));
      inspect(files.at(-1), { width, voice, name: `export ${n + 1}` });
      await sleep(2500);
      used.push(await memory());
    }
    check((await page.locator('.ready').count()) === Math.min(3, files.length), `the last ${Math.min(3, files.length)} videos stay ready to download`);
    check(new Set(files).size === files.length, `${files.length} different file names: ${files.map((f) => f.split('/').pop()).join(', ')}`);
    check(used.at(-1) < used[0] + 250, `memory after each export: ${used.map((m) => m.toFixed(0)).join(', ')} MB`);
    check(log.filter((l) => l.startsWith('EXPORT')).length === files.length, 'a double click starts one export, not two');
  }
  check(app.errors.length === 0, `no page errors ${app.errors.join('; ')}`);
} catch (e) {
  check(false, e.stack);
  await page.screenshot({ path: `${out}/failed-${part}.png` }).catch(() => undefined);
  console.log(log.slice(-15).join('\n'));
} finally {
  await app.stop();
}
process.exit(results.failed ? 1 : 0);
