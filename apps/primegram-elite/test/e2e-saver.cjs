// Data saver, saved copies and offline opening in a phone-sized browser against the pretend backend (mock.cjs).
// Run: npm run build:app && npx vite preview --outDir build/assets --port 4173, then: node test/e2e-saver.cjs http://localhost:4173/
const { chromium, devices } = require('playwright');
const { install, data } = require('./mock.cjs');

(async () => {
  const d = data();
  for (let i = 0; i < 6; i++) d.posts.push({ ...d.posts[0], id: `img${i}`, caption: `Photo ${i}`, media_url: `https://cdn.test/photo${i}.png`, created_at: d.ago(10 + i) });
  d.posts.sort((a, b) => b.created_at.localeCompare(a.created_at));
  d.profiles[1].avatar_url = 'https://cdn.test/amani.png';
  const log = [];
  const br = await chromium.launch();
  const ctx = await br.newContext({ ...devices['Galaxy S5'] });
  await install(ctx, d, log);
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) process.exitCode = 1; };
  const shot = n => p.screenshot({ path: `${process.env.SHOTS || require('os').tmpdir()}/${n}.png` });
  const imgs = () => log.filter(l => l.startsWith('IMG '));
  const BASE = process.argv[2];

  await p.goto(BASE); await p.waitForSelector('.auth');
  await p.fill('input[type=email]', 'me@x.co'); await p.fill('input[type=password]', 'Secret#123'); await p.click('button:has-text("Sign in")');
  await p.waitForSelector('.post'); await p.waitForTimeout(800);
  ok(imgs().some(l => l.includes('photo0')), 'saver off (fast connection): photos load as usual');
  const seenBefore = imgs().map(l => l.split('/').pop());

  // Turn the saver on from the profile
  await p.click('nav button[aria-label=Profile]'); await p.waitForSelector('.saver');
  ok(await p.isVisible('.saver .seg .on:has-text("Auto")'), 'saver starts on Auto');
  await p.click('.saver button:has-text("On")');
  ok((await p.textContent('.saver')).includes('Photos wait for a tap'), 'saver On explains what it does');
  // Fresh start so nothing is on screen yet
  d.posts.unshift({ ...d.posts[0], id: 'new1', caption: 'Brand new photo', media_url: 'https://cdn.test/brandnew.png', created_at: new Date().toISOString() });
  await p.evaluate(() => { localStorage.removeItem('elite_feed'); location.hash = '/feed'; }); await p.reload(); await p.waitForSelector('.post');
  await p.waitForTimeout(800);
  ok(!imgs().some(l => l.includes('brandnew')), 'saver on: a new photo is not downloaded');
  ok(await p.isVisible('.post:has-text("Brand new photo") .tap-photo'), 'saver on: new photo shows "tap to load"');
  ok(await p.isVisible('.post:has-text("Photo 0") img.media'), 'saver on: a photo seen before shows without a tap (already on the phone)');
  await shot('s4-saver-feed');
  await p.click('.post:has-text("Brand new photo") .tap-photo'); await p.waitForSelector('.post:has-text("Brand new photo") img.media');
  await p.waitForTimeout(500); ok(imgs().some(l => l.includes('brandnew')), 'tapping loads the photo');

  // Auto turns on by itself on a slow connection
  await p.click('nav button[aria-label=Profile]'); await p.click('.saver button:has-text("Auto")');
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 2000, downloadThroughput: 50000, uploadThroughput: 20000, connectionType: 'cellular3g' });
  await p.waitForTimeout(800);
  const eff = await p.evaluate(() => navigator.connection && navigator.connection.effectiveType);
  const autoText = await p.textContent('.saver');
  ok(autoText.includes('On now'), `Auto is on over a slow connection (phone reports ${eff})`);
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });

  // Data counter
  const used = await p.textContent('.saver');
  ok(/Data used this month: \d/.test(used) && !used.includes(': 0 KB'), 'data counter shows usage: ' + used.match(/Data used this month: ([^R]+)/)[1].trim());

  // Offline: the app opens from the phone with the saved feed
  await p.click('nav button[aria-label=Home]'); await p.waitForSelector('.post');
  await p.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller); ok(true, 'offline app shell is installed');
  await p.click('nav button[aria-label=Messages]'); await p.waitForSelector('.chat-row');
  await ctx.setOffline(true); d.offline = true;
  await p.reload(); await p.waitForSelector('.offline');
  ok(await p.isVisible('text=You\'re offline'), 'offline: app still opens and says it is offline');
  ok(await p.locator('.chat-row').count() === 2, 'offline: saved chats list shows');
  await p.click('nav button[aria-label=Home]'); await p.waitForSelector('.post');
  ok(await p.locator('.post').count() >= 5, 'offline: saved feed shows');
  await shot('s4-offline');
  await ctx.setOffline(false); d.offline = false;
  await p.waitForSelector('.offline', { state: 'detached', timeout: 20000 }); ok(true, 'offline notice goes away when back online');

  // Sign out clears saved copies
  await p.click('nav button[aria-label=Profile]'); await p.click('text=Sign out'); await p.waitForSelector('.auth');
  ok(await p.evaluate(() => !localStorage.getItem('elite_feed') && !Object.keys(localStorage).some(k => k.startsWith('elite_chats'))), 'signing out removes saved feed and chats from the phone');
  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  await br.close();
})().catch(e => { console.error(e); process.exit(1); });
