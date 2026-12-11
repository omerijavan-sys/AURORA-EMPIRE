// Reels: full screen with Like, Comment, Repost, Save and Share on the side; double-tap likes; comments sheet.
// Feed: double-tap likes, "View all N comments", Suggested for you.
import path from 'node:path';
import { chromium, serve, login, fakeSupabase, watchErrors, ok, summary, SHOTS, ME } from './harness.mjs';

const site = await serve();
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
const errors = watchErrors(page);
await login(page);
await page.addInitScript(() => localStorage.setItem('elite:data-saver', '1')); // no autoplay: steady screenshots
const db = await fakeSupabase(page);

await page.goto(`${site.url}/elite/#/reels`);
await page.waitForSelector('.reel[data-id=reel-own] .reel-rail');
const reel = page.locator('.reel[data-id=reel-own]');
const box = await reel.boundingBox(), rail = await reel.locator('.reel-rail').boundingBox();
ok(box.height > 500 && rail.y + rail.height <= box.y + box.height, `reel fills the screen and its buttons are on it (${Math.round(box.height)}px)`);
for (const b of ['.like', '.rcomments', '.repost', '.save', '.rshare']) ok(await reel.locator(b).isVisible(), `reel button visible: ${b}`);
ok(await reel.locator('.ncomments').textContent() === '1', 'comment count shown');
const look = await page.evaluate(() => {
  const nav = document.querySelector('.nav'), r = document.querySelector('.reel[data-id=reel-own]');
  const bg = getComputedStyle(nav).backgroundColor, alpha = Number((bg.match(/rgba\([^)]*,\s*([\d.]+)\)/) || [])[1] ?? 1);
  return { cover: getComputedStyle(r.querySelector('.reel-cover img')).objectFit, alpha, under: r.getBoundingClientRect().bottom > nav.getBoundingClientRect().top,
    above: r.querySelector('.reel-rail').getBoundingClientRect().bottom <= nav.getBoundingClientRect().top };
});
ok(look.cover === 'contain', `reel shown whole, as uploaded, not cropped (${look.cover})`);
ok(look.alpha < 1 && look.under, `bottom bar is see-through, over the reel ${JSON.stringify(look)}`);
ok(look.above, 'reel buttons stay above the bottom bar');
const top = await page.evaluate(() => document.getElementById('reels').scrollTop), firstId = await page.locator('.reel').first().getAttribute('data-id');
ok(top === 0 && firstId === 'reel-own', `opens on the newest reel (${top}, ${firstId})`);
await page.screenshot({ path: path.join(SHOTS, 'reels-full.png') });

await reel.locator('.like').click();
await page.waitForFunction(() => document.querySelector('.reel[data-id=reel-own] .likes').textContent === '5');
ok(db.data.reel_likes.some(l => l.reel_id === 'reel-own' && l.user_id === ME), 'like saved');
await reel.locator('.save').click();
await page.waitForFunction(() => document.querySelector('.reel[data-id=reel-own] .save').dataset.on === '1' && !document.querySelector('.reel[data-id=reel-own] .save').disabled);
ok(db.data.reel_saves.some(l => l.reel_id === 'reel-own'), 'save stored');
await reel.locator('.repost').click();
await page.waitForFunction(() => !document.querySelector('.reel[data-id=reel-own] .repost').disabled);
ok(db.data.reel_reposts.some(l => l.reel_id === 'reel-own') && await reel.locator('.repost span').textContent() === 'Reposted', 'repost stored');

await reel.locator('.rcomments').click();
await page.waitForSelector('#reelSheet .rc');
ok(/First!/.test(await page.textContent('#reelSheet')), 'comments sheet lists comments');
await page.fill('#reelSheet input', 'Nice one');
await page.click('#reelSheet button[type=submit]');
await page.waitForFunction(() => document.querySelector('.reel[data-id=reel-own] .ncomments').textContent === '2');
ok(db.data.reel_comments.some(c => c.content === 'Nice one' && c.reel_id === 'reel-own'), 'comment posted and counted');
await page.screenshot({ path: path.join(SHOTS, 'reels-comments.png') });
await page.click('#reelSheet .sheet-x');
ok(await page.locator('#reelSheet').count() === 0, 'sheet closes');

// Double-tap on the second reel likes it
const two = page.locator('.reel[data-id=reel-post]');
await two.scrollIntoViewIfNeeded();
const c = await two.locator('.reel-cover').boundingBox();
await page.mouse.click(c.x + c.width / 2, c.y + c.height / 3);
await page.mouse.click(c.x + c.width / 2, c.y + c.height / 3);
await page.waitForFunction(() => document.querySelector('.reel[data-id=reel-post] .like').dataset.on === '1', null, { timeout: 3000 }).catch(() => {});
ok(await two.locator('.like').getAttribute('data-on') === '1', 'double-tap likes the reel');

// A shared reel link opens that reel first
await page.goto(`${site.url}/elite/#/reels/reel-post`);
await page.waitForSelector('.reel');
ok(await page.locator('.reel').first().getAttribute('data-id') === 'reel-post', 'shared link opens that reel first');

/* ---------- Feed ---------- */
await page.goto(`${site.url}/elite/#/feed`);
await page.waitForSelector('.post[data-id=post-multi]');
ok(/View 1 comment/.test(await page.locator('.post[data-id=post-multi] .view-comments').textContent()), 'feed: comment count link');
await page.click('.post[data-id=post-multi] .view-comments');
await page.waitForSelector('.post[data-id=post-multi] .comments-box:not([hidden]) .comment');
ok(true, 'feed: comment count opens comments');
await page.waitForSelector('.suggest .suggest-card', { timeout: 5000 }).catch(() => {});
ok(await page.locator('.suggest .suggest-card').count() === 1, 'feed: Suggested for you');
await page.click('.suggest-card .btn');
await page.waitForFunction(() => document.querySelector('.suggest-card .btn').textContent === 'Following');
ok(db.data.follows.some(f => f.follower_id === ME && f.following_id === '33333333-3333-3333-3333-333333333333'), 'feed: follow from suggestions');
await page.locator('.suggest').scrollIntoViewIfNeeded();
await page.screenshot({ path: path.join(SHOTS, 'feed-suggest.png') });

ok(errors.length === 0, `no errors ${errors.join(' | ')}`);
summary('reels');
await browser.close(); site.close();
