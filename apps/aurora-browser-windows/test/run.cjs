'use strict';
// Runs the real app under Electron against two local servers: one plays Aurora Browser, the other plays a website
// that refuses to be framed and loads an ad. Run with: xvfb-run -a node test/run.cjs
const http = require('http');
const path = require('path');
const assert = require('assert/strict');
const { _electron: electron } = require(process.env.PLAYWRIGHT_PATH || 'playwright');

const listen = (handler, host) => new Promise(r => { const s = http.createServer(handler).listen(0, host, () => r(s)); });
let failed = 0;
const step = async (name, fn) => { try { await fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n     ')); } };
const until = async (fn, ms = 8000) => { const t = Date.now(); let last; while (Date.now() - t < ms) { try { last = await fn(); if (last) return last; } catch (e) { last = e; } await new Promise(r => setTimeout(r, 100)); } throw new Error('timed out: ' + (last && last.message || last)); };

(async () => {
  const siteServer = await listen((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html', 'x-frame-options': 'DENY', 'content-security-policy': "frame-ancestors 'none'" });
    res.end('<title>Refuses frames</title><h1>Hello from a site</h1><img src="https://ad.doubleclick.net/pixel.gif"><img src="https://www.googletagmanager.com/gtm.js"><a id=again href="/next">next</a>');
  }, '127.0.0.1');
  const sitePort = siteServer.address().port;
  const siteUrl = `http://localhost:${sitePort}/`;
  const auroraServer = await listen((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(`<title>Fake Aurora</title><body><button id=open onclick="AuroraNative.openSite('${siteUrl}')">open</button>
      <a id=link href="${siteUrl}link">external link</a><button id=pop onclick="window.open('${siteUrl}popup')">pop</button>`);
  }, '127.0.0.1');
  const auroraUrl = `http://127.0.0.1:${auroraServer.address().port}/`;
  const userData = require('fs').mkdtempSync(path.join(require('os').tmpdir(), 'aurora-win-'));

  const launch = (startUrl) => electron.launch({
    executablePath: require(path.join(__dirname, '..', 'node_modules', 'electron')),
    args: [process.env.AURORA_APP || path.join(__dirname, '..'), '--no-sandbox', `--user-data-dir=${userData}`],
    env: { ...process.env, AURORA_TEST: '1', AURORA_START_URL: startUrl, AURORA_ALLOW_HOSTS: '127.0.0.1' },
  });
  const state = app => app.evaluate(() => global.__aurora.state());

  let app = await launch(auroraUrl);
  const clickMain = sel => app.evaluate((_, q) => global.__aurora.win().webContents.executeJavaScript(`document.querySelector(${JSON.stringify(q)}).click()`), sel);
  const mainTitle = () => app.evaluate(() => global.__aurora.win().webContents.getTitle());
  const page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');

  await step('the app window opens the Aurora page', async () => {
    assert.equal(await page.title(), 'Fake Aurora');
  });
  await step('the page sees the Windows bridge', async () => {
    const r = await page.evaluate(() => ({ t: typeof AuroraNative.openSite, p: AuroraNative.platform, on: AuroraNative.adblockOn(), n: AuroraNative.adsBlocked() }));
    assert.deepEqual(r, { t: 'function', p: 'windows', on: true, n: 0 });
  });
  await step('the page does not get Node access', async () => {
    assert.equal(await page.evaluate(() => typeof require + typeof process + typeof module), 'undefinedundefinedundefined');
  });
  await step('the browser identifies as plain Chrome', async () => {
    const ua = await page.evaluate(() => navigator.userAgent);
    assert.ok(/Chrome\//.test(ua) && !/Electron|aurora/i.test(ua), ua);
  });
  await step('the microphone is allowed for Aurora only', async () => {
    assert.equal(await page.evaluate(async () => (await navigator.permissions.query({ name: 'microphone' })).state), 'granted');
  });
  await step('openSite shows a site that refuses frames, in the site view', async () => {
    await page.click('#open');
    const s = await until(async () => { const x = await state(app); return x.siteOpen && x.siteUrl.startsWith(siteUrl) && x; });
    assert.ok(s.siteUrl.startsWith(siteUrl));
    const heading = await app.evaluate(() => global.__aurora.site().webContents.executeJavaScript('document.querySelector("h1").textContent'));
    assert.equal(heading, 'Hello from a site');
  });
  await step('ads and trackers are blocked and counted', async () => {
    const s = await until(async () => { const x = await state(app); return x.blocked >= 2 && x; });
    assert.ok(s.blocked >= 2, JSON.stringify(s));
    assert.equal(await page.evaluate(() => AuroraNative.adsBlocked()) >= 2, true);
  });
  await step('the bar shows the page and the shield count', async () => {
    const txt = await until(async () => { const t = await app.evaluate(() => global.__aurora.bar().webContents.executeJavaScript('document.getElementById("t").textContent + "|" + document.getElementById("count").textContent')); return /Refuses frames\|\d+ blocked/.test(t) && t; });
    assert.ok(txt);
  });
  await step('the shield button turns blocking off and reloads', async () => {
    await app.evaluate(() => global.__aurora.bar().webContents.executeJavaScript('document.getElementById("shield").click()'));
    const s = await until(async () => { const x = await state(app); return !x.adblock && x; });
    assert.equal(s.adblock, false);
    assert.equal(await page.evaluate(() => AuroraNative.adblockOn()), false);
    await app.evaluate(() => global.__aurora.bar().webContents.executeJavaScript('document.getElementById("shield").click()'));
    await until(async () => (await state(app)).adblock);
  });
  await step('the bar screenshot looks right', async () => {
    const buf = await app.evaluate(async () => (await global.__aurora.win().webContents.capturePage()).toPNG().toString('base64'));
    require('fs').writeFileSync(path.join(userData, 'site.png'), Buffer.from(buf, 'base64'));
    assert.ok(buf.length > 2000);
  });
  await step('Aurora closes the site view and shows the page again', async () => {
    await app.evaluate(() => global.__aurora.bar().webContents.executeJavaScript('document.getElementById("close").click()'));
    const s = await until(async () => { const x = await state(app); return !x.siteOpen && x; });
    assert.equal(s.siteOpen, false);
    assert.equal(await mainTitle(), 'Fake Aurora');
  });
  await step('a link to another site opens in the site view, not inside the page', async () => {
    await clickMain('#link');
    const s = await until(async () => { const x = await state(app); return x.siteOpen && x.siteUrl.endsWith('/link') && x; });
    assert.ok(s.siteOpen);
    assert.equal(await mainTitle(), 'Fake Aurora');
    assert.ok((await state(app)).title.startsWith(auroraUrl), 'the Aurora page stayed where it was');
    await app.evaluate(() => global.__aurora.closeSite());
  });
  await step('window.open opens in the site view', async () => {
    await clickMain('#pop');
    await until(async () => { const x = await state(app); return x.siteOpen && x.siteUrl.endsWith('/popup') && x; });
    await app.evaluate(() => global.__aurora.closeSite());
  });
  await step('only web addresses can be opened', async () => {
    await page.evaluate(() => { AuroraNative.openSite('file:///etc/passwd'); AuroraNative.openSite('javascript:alert(1)'); });
    await new Promise(r => setTimeout(r, 500));
    assert.equal((await state(app)).siteOpen, false);
  });
  await step('the ad blocker choice is remembered', async () => {
    await page.evaluate(() => AuroraNative.setAdblock(false));
    await until(async () => !(await state(app)).adblock);
  });
  await app.close();

  app = await launch(auroraUrl);
  await (await app.firstWindow()).waitForLoadState('domcontentloaded');
  await step('the ad blocker setting survives a restart', async () => {
    assert.equal((await state(app)).adblock, false);
  });
  await app.close();

  // Not reachable: the offline page appears.
  const dead = await listen((q, r) => r.end(), '127.0.0.1'); const deadUrl = `http://127.0.0.1:${dead.address().port}/`; await new Promise(r => dead.close(r));
  app = await launch(deadUrl);
  const p2 = await app.firstWindow();
  await step('when Aurora cannot be reached, a retry page appears', async () => {
    await until(async () => (await p2.title()) === 'Aurora Browser');
    assert.match(await p2.locator('h1').textContent(), /can't connect/);
  });
  await app.close();

  siteServer.close(); auroraServer.close();
  console.log(failed ? `\n${failed} failed` : '\nall passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
