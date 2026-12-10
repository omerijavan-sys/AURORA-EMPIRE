// Private accounts and follow requests: the locked profile, Follow → Requested → cancel, the Private account
// setting, Follow requests under Alerts (Confirm / Delete), the alerts, Follow in suggestions, unfollowing.
// Also: before the database has them, Follow works as before and none of it shows.
import path from 'node:path';
import { chromium, serve, login, fakeSupabase, sampleData, watchErrors, ok, summary, SHOTS, ME, U2 } from './harness.mjs';

const U3 = '33333333-3333-3333-3333-333333333333', U4 = '44444444-4444-4444-4444-444444444444';
const site = await serve();
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
const at = ms => new Date(Date.now() - ms).toISOString();

let page = await ctx.newPage();
let errors = watchErrors(page);
page.on('dialog', d => d.accept());
await login(page);
const data = sampleData();
data.profiles.find(p => p.user_id === ME).is_private = false;
data.profiles.push(
  { user_id: U3, username: 'baraka', display_name: 'Baraka', avatar_url: null, bio: 'Private life', is_verified: false, is_private: true },
  { user_id: U4, username: 'chiku', display_name: 'Chiku', avatar_url: null, bio: null, is_verified: false, is_private: false },
);
data.posts.push({ id: 'post-baraka', user_id: U3, caption: 'hidden', media_url: null, media_type: 'text', media_items: null, thumbnail_url: null, likes_count: 0, hide_likes: false, allow_comments: true, visibility: 'public', location: null, is_adult: false, created_at: at(500e3) });
data.follow_requests.push({ id: 'req-1', requester_id: U4, target_id: ME, created_at: at(4e3) });
data.notifications.push(
  { id: 'n3', user_id: ME, actor_id: U4, type: 'follow_request', post_id: null, body: 'requested to follow you', read: false, created_at: at(4e3) },
  { id: 'n4', user_id: ME, actor_id: U3, type: 'follow_accept', post_id: null, body: 'accepted your follow request', read: false, created_at: at(3e3) },
);
const db = await fakeSupabase(page, data);

/* ---------- A private account you don't follow ---------- */
await page.goto(`${site.url}/elite/#/u/${U3}`);
await page.waitForSelector('.private-note');
ok(await page.locator('.prof-name .lock').count() === 1, 'private account shows a lock by the name');
ok(await page.isHidden('.prof-tabs') && await page.locator('#grid .tile').count() === 0, 'no posts, tabs or grid, only the private note');
ok(await page.locator('.stats a').count() === 0, 'followers and following lists are not links');
ok(await page.textContent('#follow') === 'Follow', 'button says Follow');
await page.screenshot({ path: path.join(SHOTS, 'private-profile.png') });
await page.click('#follow');
await page.waitForFunction(() => document.getElementById('follow').textContent === 'Requested' && !document.getElementById('follow').disabled);
ok(db.data.follow_requests.some(r => r.requester_id === ME && r.target_id === U3), 'Follow on a private account sends a request');
ok(!db.data.follows.some(f => f.follower_id === ME && f.following_id === U3), '…and does not follow');
ok(/waiting/.test(await page.textContent('.private-note')), 'the note says the request is waiting');
await page.reload();
await page.waitForSelector('#follow');
ok(await page.textContent('#follow') === 'Requested', 'Requested is remembered');
await page.click('#follow');
await page.waitForFunction(() => document.getElementById('follow').textContent === 'Follow');
ok(!db.data.follow_requests.some(r => r.requester_id === ME && r.target_id === U3), 'tapping Requested takes the request back');

/* ---------- Your own account: the setting ---------- */
await page.goto(`${site.url}/elite/#/settings`);
await page.waitForSelector('#privateRow:not([hidden])');
ok(!await page.isChecked('#private'), 'Private account starts off');
await page.click('#private');
await page.waitForFunction(() => !document.getElementById('private').disabled);
ok(db.data.profiles.find(p => p.user_id === ME).is_private === true, 'turning it on saves it');
await page.screenshot({ path: path.join(SHOTS, 'private-setting.png') });
await page.goto(`${site.url}/elite/#/profile`);
await page.waitForSelector('.prof-name');
ok(await page.locator('.prof-name .lock').count() === 1 && await page.locator('.private-note').count() === 0 && await page.isVisible('.prof-tabs'), 'your own private profile shows the lock and all your posts');

/* ---------- Follow requests ---------- */
await page.goto(`${site.url}/elite/#/alerts`);
await page.waitForSelector('.req-row');
ok(/1 person is waiting/.test(await page.textContent('.req-row')), 'Alerts shows Follow requests with how many are waiting');
const texts = (await page.locator('#alertList li').allTextContents()).map(t => t.replace(/\s+/g, ' '));
ok(texts.some(t => /@chiku requested to follow you/.test(t)) && texts.some(t => /@baraka accepted your follow request/.test(t)), `alerts read right: ${texts.slice(0, 2).join(' / ')}`);
ok(texts.every(t => (t.match(/follow request|requested to follow/g) || []).length <= 1), 'no repeated text under the alerts');
await page.waitForTimeout(400);
await page.screenshot({ path: path.join(SHOTS, 'private-alerts.png') });
await page.click('.req-row');
await page.waitForSelector('.req [data-do=yes]');
ok(await page.evaluate(() => location.hash) === '#/requests' && /chiku/.test(await page.textContent('#reqList')), 'Follow requests opens with who is waiting');
await page.waitForTimeout(400);
await page.screenshot({ path: path.join(SHOTS, 'private-requests.png') });
await page.click('.req [data-do=yes]');
await page.waitForSelector('.req-actions >> text=Now follows you');
ok(db.data.follows.some(f => f.follower_id === U4 && f.following_id === ME) && !db.data.follow_requests.length, 'Confirm makes them a follower');
await page.waitForFunction(() => !document.querySelector('.req'));
ok(/No follow requests/.test(await page.textContent('#reqMore')), 'the list empties');
db.data.follow_requests.push({ id: 'req-2', requester_id: U3, target_id: ME, created_at: at(1e3) });
await page.reload();
await page.waitForSelector('.req [data-do=no]');
await page.click('.req [data-do=no]');
await page.waitForFunction(() => !document.querySelector('.req'));
ok(!db.data.follows.some(f => f.follower_id === U3 && f.following_id === ME) && !db.data.follow_requests.length, 'Delete turns a request down');
db.data.follow_requests.push({ id: 'req-3', requester_id: U3, target_id: ME, created_at: at(1e3) });
await page.reload();
await page.waitForSelector('.req [data-do=yes]');
db.data.follow_requests = [];  // they cancelled meanwhile
await page.click('.req [data-do=yes]');
await page.waitForFunction(() => !document.querySelector('.req'));
ok(true, 'a request cancelled meanwhile just goes away');

/* ---------- Follow elsewhere ---------- */
await page.goto(`${site.url}/elite/#/feed`);
await page.waitForSelector('.suggest-card .btn');
await page.click('.suggest-card .btn');
await page.waitForFunction(() => document.querySelector('.suggest-card .btn').textContent === 'Requested');
ok(db.data.follow_requests.some(r => r.requester_id === ME && r.target_id === U3), 'Follow in suggestions sends a request to a private account');

// Unfollowing a private account locks it again
db.data.profiles.find(p => p.user_id === U2).is_private = true;
await page.goto(`${site.url}/elite/#/u/${U2}`);
await page.waitForSelector('#grid .tile');
ok(await page.locator('.private-note').count() === 0, 'a private account you follow shows its posts');
await page.click('#follow');
await page.waitForSelector('.private-note');
ok(!db.data.follows.some(f => f.follower_id === ME && f.following_id === U2) && await page.textContent('#follow') === 'Follow', 'unfollowing a private account hides its posts again');
ok(errors.length === 0, `no errors ${errors.join(' | ')}`);
await page.close();

/* ---------- Before the database has them ---------- */
page = await ctx.newPage();
errors = watchErrors(page);
await login(page);
const old = sampleData(); delete old.follow_requests;
const odb = await fakeSupabase(page, old);
await page.goto(`${site.url}/elite/#/feed`);
await page.waitForSelector('.suggest-card .btn');
await page.click('.suggest-card .btn');
await page.waitForFunction(() => document.querySelector('.suggest-card .btn').textContent === 'Following');
ok(odb.data.follows.some(f => f.follower_id === ME && f.following_id === U3), 'old database: Follow follows as before');
await page.goto(`${site.url}/elite/#/settings`);
await page.waitForSelector('#logout');
await page.waitForTimeout(300);
ok(await page.isHidden('#privateRow'), 'old database: no Private account setting');
await page.goto(`${site.url}/elite/#/alerts`);
await page.waitForSelector('#alertList li');
ok(await page.locator('.req-row').count() === 0, 'old database: no Follow requests row');
ok(errors.filter(e => !/40[04]/.test(e)).length === 0, `old database: no errors ${errors.join(' | ')}`);
await page.close();

summary('privacy');
await browser.close(); site.close();
