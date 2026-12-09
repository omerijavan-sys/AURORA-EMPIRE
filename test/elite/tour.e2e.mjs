// A full tour of PrimeGram Elite on a small, slow phone: every screen and its main action.
// Checks each screen finishes loading, has no errors, fits a 320 px screen and only asks the database for things it has.
import path from 'node:path';
import { chromium, serve, login, fakeSupabase, watchErrors, ok, summary, ME, U2, SHOTS } from './harness.mjs';

const site = await serve();
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = watchErrors(page);
page.on('dialog', d => d.accept());

// Slow 3G and a slow phone.
const cdp = await ctx.newCDPSession(page);
await cdp.send('Network.enable');
await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: 50 * 1024, uploadThroughput: 25 * 1024 });
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

/* ---------- Logged out ---------- */
let appBytes = 0;
page.on('response', async r => { if (r.url().startsWith(site.url)) { try { appBytes += (await r.body()).length; } catch { /* redirects */ } } });
await page.goto(`${site.url}/elite/`);
await page.waitForSelector('#authForm');
ok(appBytes < 120 * 1024, `whole app downloads in ${Math.round(appBytes / 1024)} KB (limit 120 KB)`);
const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
ok(await fits(), 'login screen fits 320 px');
await page.click('#authForm button[type=submit]');
ok((await page.textContent('#authErr')).includes('valid email'), 'login checks the email');
await page.click('.tabs button[data-m=signup]');
ok(await page.locator('input[name=name]').count() === 1, 'sign-up asks for a name');
await page.screenshot({ path: path.join(SHOTS, 'tour-login.png') });

/* ---------- Signed in ---------- */
await login(page);
const db = await fakeSupabase(page);
const loaded = async name => {
  // Done when no "Loading…" is left on screen (feeds, lists and the wallet balance all show one while they wait).
  await page.waitForFunction(() => !/Loading…|…$/m.test(document.getElementById('main').innerText.trim()) || document.querySelector('#main .error:not(:empty)'), null, { timeout: 30000 })
    .catch(() => {});
  const text = await page.locator('#main').innerText();
  ok(!/Loading…/.test(text), `${name}: finished loading`);
  ok(await fits(), `${name}: fits 320 px`);
  await page.screenshot({ path: path.join(SHOTS, `tour-${name}.png`) });
};
const go = async (hash, name) => { await page.goto(`${site.url}/elite/${hash}`); await loaded(name); };

// Home (a fresh load, so the session saved above is picked up; after this, screens change like in the app)
await page.goto('about:blank');
await go('#/feed', 'home');
ok(await page.locator('.post').count() === 3, 'home: shows the posts');
ok(await page.locator('.post[data-id=post-multi] .carousel .slide').count() === 3, 'home: photos swipe');
ok(await page.locator('.post[data-id=post-multi] .like').getAttribute('data-on') === '1', 'home: knows what I liked');
await page.locator('.post[data-id=post-multi] .comments').click();
await page.waitForSelector('.post[data-id=post-multi] .comment');
await page.locator('.post[data-id=post-multi] .comments-box input').fill('Nice one');
await page.locator('.post[data-id=post-multi] .comments-box button[type=submit]').click();
await page.waitForFunction(() => document.querySelectorAll('.post[data-id=post-multi] .comment').length === 2);
ok(db.data.post_comments.some(c => c.content === 'Nice one' && c.user_id === ME), 'home: comment saved');
ok(await page.locator('#badge').textContent() === '1', 'alerts badge shows 1 unread');

// Search
await go('#/search', 'search');
await page.fill('#main input[type=search]', 'ami');
await page.waitForFunction(() => /amina/.test(document.getElementById('main').innerText), null, { timeout: 15000 }).catch(() => {});
ok(/amina/.test(await page.locator('#main').innerText()), 'search: finds people');
await page.screenshot({ path: path.join(SHOTS, 'tour-search-results.png') });

// Create (details are tested in create/video/settings tests)
await go('#/create', 'create');

// Reels: PrimeGram X's Reels page shows every reel, including ones made from video posts.
await go('#/reels', 'reels');
ok(await page.locator('.reel').count() === 2, `reels: shows all reels, including video posts (${await page.locator('.reel').count()})`);
await page.locator('.reel-cover').first().click();
ok(await page.locator('video.reel-video, .reel video').count() === 1, 'reels: tap plays one video');

// Alerts
await go('#/alerts', 'alerts');
ok(await page.locator('#main .row').count() === 2, 'alerts: lists them');

// Profile, edit, someone else, followers, one post
await go('#/profile', 'profile');
ok(/Me Myself|@me/.test(await page.locator('#main').innerText()), 'profile: mine');
ok(/1\s*follower\b/.test(await page.locator('#main').innerText()) && /1\s*following/.test(await page.locator('#main').innerText()), 'profile: follower counts');
await go('#/profile/edit', 'edit-profile');
await go(`#/u/${U2}`, 'their-profile');
ok(await page.locator('.grid .tile').count() === 2, 'their profile: post grid');
await go(`#/followers/${U2}`, 'followers');
ok(/me/.test(await page.locator('#main').innerText()), 'followers: listed');
await go('#/p/post-multi', 'one-post');

// Messages
await go('#/messages', 'messages');
ok(/Amina W\./.test(await page.locator('#main').innerText()), 'messages: conversation listed');
await go(`#/messages/${U2}`, 'chat');
ok(/How are you\?/.test(await page.locator('#msgs').innerText()) && /Great, thanks/.test(await page.locator('#msgs').innerText()), 'chat: shows our conversation');
await page.fill('#composer input', 'Sawa, tuonane kesho');
await page.click('#composer button');
await page.waitForFunction(() => /Sawa, tuonane kesho/.test(document.getElementById('msgs').innerText), null, { timeout: 15000 }).catch(() => {});
ok(db.data.messages.some(m => m.content === 'Sawa, tuonane kesho' && m.sender_id === ME), 'chat: message sent');

// Wallet
await go('#/wallet', 'wallet');
ok(/1,250|1250/.test(await page.textContent('#bal')), 'wallet: balance');
ok(await page.locator('#txs li').count() === 2, 'wallet: transactions');

// Aurora AI
await go('#/ai', 'ai');
await page.fill('#aiForm input', 'Habari?');
await page.click('#aiForm button');
await page.waitForFunction(() => /Aurora/.test([...document.querySelectorAll('.msg')].at(-1)?.innerText || '') && !/thinking/.test([...document.querySelectorAll('.msg')].at(-1).innerText), null, { timeout: 20000 }).catch(() => {});
ok(await page.locator('.msg strong, .msg b').count() >= 1, 'ai: streamed answer shown with bold text');
await page.screenshot({ path: path.join(SHOTS, 'tour-ai-answer.png') });

// Log out goes back to the login screen
await go('#/profile', 'profile-again');
await page.click('#main a[href="#/settings"]');
await page.waitForSelector('.prefs');
await loaded('settings');
const out = page.locator('#main button, #main a').filter({ hasText: /log ?out/i }).first();
if (await out.count()) {
  await out.click();
  await page.waitForSelector('#authForm', { timeout: 30000 }).catch(() => {});
  ok(await page.locator('#authForm').count() === 1, 'log out returns to login');
  ok(await page.evaluate(() => localStorage.getItem('elite:session')) === null, 'log out forgets the session');
  ok(db.log.some(l => l.m === 'POST' && l.path === '/auth/v1/logout'), 'log out tells the server');
}
else ok(false, 'settings has a Log out button');

ok(db.unknown.length === 0, `only asks the database for things it has ${db.unknown.join(' | ')}`);
ok(errors.length === 0, `no errors ${errors.join(' | ')}`);
summary('tour');
await browser.close(); site.close();
