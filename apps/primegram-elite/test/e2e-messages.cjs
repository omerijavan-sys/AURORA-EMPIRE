// Search, Alerts and Messages in a phone-sized browser against the pretend backend (mock.cjs; no real data is touched).
// Run: npm run build:app && npx vite preview --outDir build/assets --port 4173, then: node test/e2e-messages.cjs http://localhost:4173/
const { chromium, devices } = require('playwright');
const { install, data } = require('./mock.cjs');

(async () => {
  const d = data(); const { messages } = d; const log = [];
  const br = await chromium.launch();
  const ctx = await br.newContext({ ...devices['Galaxy S5'] });
  await install(ctx, d, log);
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) process.exitCode = 1; };
  const shot = n => p.screenshot({ path: `${process.env.SHOTS || require('os').tmpdir()}/${n}.png` });
  const BASE = process.argv[2];
  await p.goto(BASE); await p.waitForSelector('.auth');
  await p.fill('input[type=email]', 'me@x.co'); await p.fill('input[type=password]', 'Secret#123'); await p.click('button:has-text("Sign in")');
  await p.waitForSelector('nav');
  await p.waitForSelector('.badge'); ok((await p.textContent('.badge')) === '2', 'unread badge on Messages shows 2');

  // Search
  await p.click('nav button[aria-label=Search]'); await p.waitForSelector('.person');
  ok(await p.isVisible('text=New on Primegram'), 'search shows new people before typing');
  const before = log.length;
  await p.fill('input[type=search]', 'ama'); await p.waitForSelector('h2:has-text("People")'); await p.waitForTimeout(200);
  ok(log.slice(before).filter(l => l.includes('/rest/v1/profiles?') && l.includes('ilike')).length === 1, 'typing "ama" sends one search, not one per letter');
  ok(await p.isVisible('.person:has-text("Amani Wanjiru")'), 'finds Amani by name');
  ok(!(await p.isVisible('text=Blocked Person')), 'blocked person is not shown in search');
  await p.fill('input[type=search]', 'nairobi'); await p.waitForSelector('h2:has-text("Posts")');
  ok(await p.locator('.grid .tile').count() === 2, 'finds 2 posts by caption');
  await p.fill('input[type=search]', 'zzzz'); await p.waitForSelector('text=Nothing found');
  ok(true, 'empty search shows nothing-found message'); await shot('s3-search');

  // Alerts
  await p.click('.bell'); await p.waitForSelector('.alert');
  const alerts = await p.locator('.alert').allTextContents();
  ok(alerts.length === 3, `alerts list follow, comment and like (${alerts.length})`);
  ok(alerts[0].includes('commented: Beautiful!') && alerts.some(a => a.includes('started following you')) && alerts.some(a => a.includes('liked your post')), 'alerts are newest first with the right words');
  await shot('s3-alerts');
  await p.locator('.alert').first().click(); await p.waitForSelector('.comments'); ok(p.url().includes('#/p/p1'), 'tapping a comment alert opens the post');

  // Chats list
  await p.click('nav button[aria-label=Messages]'); await p.waitForSelector('.chat-row');
  const rows = await p.locator('.chat-row').allTextContents();
  ok(rows.length === 2 && rows[0].includes('Amani') && rows[0].includes('2'), 'chats list: newest first with unread count');
  ok(!rows[0].includes('secret') && rows[0].includes('Photo'), 'chats list preview skips a message I hid');
  const box = await p.locator('.alert .avatar, .chat-row .avatar').first().boundingBox(); ok(Math.abs(box.width - box.height) < 2, 'avatars stay round');
  await shot('s3-chats');

  // Open chat
  await p.locator('.chat-row').first().click(); await p.waitForSelector('.bubble');
  ok(!(await p.isVisible('text=secret')), 'message hidden by me is not shown');
  ok(!log.some(l => l.includes('dm.png')), 'photo in chat is not downloaded until tapped');
  ok(messages.filter(x => x.receiver_id === 'u1' && x.sender_id === 'u2' && !x.read).length === 0, 'opening the chat marks messages read');
  await p.click('text=Show photo'); await p.waitForSelector('.bubble img'); ok(true, 'photo shows after tapping');
  await p.fill('.say input:not([type=file])', 'Tuonane kesho'); await p.click('.say button'); await p.waitForSelector('.bubble.mine:has-text("Tuonane kesho")');
  ok(messages.some(x => x.content === 'Tuonane kesho' && x.sender_id === 'u1' && x.receiver_id === 'u2'), 'sent message saved');
  // A new incoming message arrives without reloading
  messages.push({ id: 'm99', sender_id: 'u2', receiver_id: 'u1', content: 'Sawa!', created_at: new Date().toISOString(), read: false, media_url: null, media_type: null, deleted_at: null, hidden_by: [] });
  await p.waitForSelector('.bubble:has-text("Sawa!")', { timeout: 8000 }); ok(true, 'new incoming message appears by itself');
  await shot('s3-chat');
  // Quiet chat slows down checks
  const n0 = log.filter(l => l.includes('/rest/v1/messages?') && l.includes('gt.')).length;
  await p.waitForTimeout(20000);
  const n1 = log.filter(l => l.includes('/rest/v1/messages?') && l.includes('gt.')).length;
  ok(n1 - n0 <= 4, `quiet chat checked ${n1 - n0} times in 20 s (backs off)`);
  // Leaving the chat stops checking
  await p.click('.chat .back'); await p.waitForSelector('.chat-row');
  await p.waitForFunction(() => !document.querySelector('.badge')); ok(true, 'unread badge clears after reading the chat');
  const n2 = log.filter(l => l.includes('gt.')).length; await p.waitForTimeout(6000);
  ok(log.filter(l => l.includes('gt.')).length === n2, 'leaving the chat stops checking for messages');

  // Message from a profile
  await p.click('nav button[aria-label=Search]'); await p.fill('input[type=search]', 'baraka'); await p.waitForSelector('.person:has-text("Baraka")');
  await p.click('.person:has-text("Baraka")'); await p.waitForSelector('.profile button:has-text("Message")'); await p.click('.profile button:has-text("Message")');
  await p.waitForSelector('.bubble:has-text("Niaje")'); ok(true, 'Message button on a profile opens that chat');
  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  await br.close();
})().catch(e => { console.error(e); process.exit(1); });
