// Close friends: the list (Settings → Close friends: suggestions, search, add, remove), sharing a story to
// Close friends, the green ring and the "Close friends" label in the viewer.
// Also: before the database has close_friends, none of it shows.
import path from 'node:path';
import { chromium, serve, login, fakeSupabase, sampleData, watchErrors, ok, summary, SHOTS, ME, U2, PUBLIC, PNG } from './harness.mjs';

const U3 = '33333333-3333-3333-3333-333333333333';
const site = await serve();
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
const at = ms => new Date(Date.now() - ms).toISOString();
const story = (id, user_id, visibility, minsAgo) => ({ id, user_id, media_type: 'story', media_url: `${PUBLIC}${user_id}/${id}.jpg`, thumbnail_url: null, caption: 'Story', music_title: null, music_artist: null, views_count: 0, likes_count: 0, is_adult: false, visibility, created_at: at(minsAgo * 60e3) });

let page = await ctx.newPage();
let errors = watchErrors(page);
await login(page);
const data = sampleData();
data.profiles.push({ user_id: U3, username: 'baraka', display_name: 'Baraka', avatar_url: null, bio: null, is_verified: false });
const db = await fakeSupabase(page, data);

/* ---------- The list ---------- */
await page.goto(`${site.url}/elite/#/settings`);
await page.waitForSelector('#cfRow:not([hidden])');
ok(/Share stories with just them/.test(await page.textContent('#cfRow')), 'Settings has Close friends');
await page.click('#cfRow');
await page.waitForSelector('#cfSug .cf-row');
ok(await page.evaluate(() => location.hash) === '#/friends', 'it opens the list');
ok(/No one yet/.test(await page.textContent('#cfList')), 'empty list says so');
ok(await page.locator(`#cfSug .cf-row[data-id="${U2}"]`).count() === 1, 'people who follow you are suggested');
await page.click(`#cfSug .cf-row[data-id="${U2}"] [data-do=add]`);
await page.waitForSelector(`#cfList .cf-row[data-id="${U2}"]`);
ok(db.data.close_friends.some(r => r.owner_id === ME && r.friend_id === U2), 'Add puts them on your list');
ok(await page.locator('#cfSug .cf-row').count() === 0 && await page.isHidden('#cfSugHead'), 'they leave the suggestions');
await page.fill('#cfQ', 'bar');
await page.waitForSelector(`#cfFound .cf-row[data-id="${U3}"] [data-do=add]`);
await page.click(`#cfFound .cf-row[data-id="${U3}"] [data-do=add]`);
await page.waitForSelector(`#cfFound .cf-row[data-id="${U3}"] [data-do=remove]`);
ok(db.data.close_friends.length === 2 && /Your list · 2/.test(await page.textContent('#cfHead')), 'search finds anyone and adds them');
ok((await page.locator('#cfList .cf-row').evaluateAll(l => l.map(x => x.dataset.id)))[0] === U3, 'the newest is first');
await page.screenshot({ path: path.join(SHOTS, 'close-friends.png') });
await page.click(`#cfList .cf-row[data-id="${U2}"] [data-do=remove]`);
await page.waitForFunction(id => !document.querySelector(`#cfList .cf-row[data-id="${id}"]`), U2);
ok(!db.data.close_friends.some(r => r.friend_id === U2), 'Remove takes them off');
await page.reload();
await page.waitForSelector('#cfList .cf-row');
ok(await page.locator('#cfList .cf-row').count() === 1, 'the list is kept');

/* ---------- Sharing a story to close friends ---------- */
await page.goto(`${site.url}/elite/#/story/new`);
await page.waitForSelector('#cfPick:not([hidden])');
ok(/1 person/.test(await page.textContent('#cfPick')) && await page.textContent('#cfEdit') === 'Edit close friends', 'the story composer offers Close friends, with how many');
await page.setInputFiles('#sFile', { name: 'p.png', mimeType: 'image/png', buffer: PNG });
await page.waitForFunction(() => !document.getElementById('sShare').disabled);
await page.check('#cfPick input');
await page.click('#sShare');
await page.waitForFunction(() => location.hash === '#/feed');
const made = db.data.posts.find(p => p.media_type === 'story' && p.user_id === ME);
ok(made?.visibility === 'close_friends', `story saved for close friends: ${made?.visibility}`);

/* ---------- Seeing close friends stories ---------- */
db.data.posts.push(story('s-cf', U2, 'close_friends', 5), story('s-open', U3, 'public', 3));
await page.goto(`${site.url}/elite/#/feed`);
await page.reload(); // sharing already moved to #/feed, so load it again with the new stories
await page.waitForSelector('.story-item:nth-child(2) .story-dot');
const rings = await page.locator('.story-dot').evaluateAll(l => l.map(b => ({ label: b.getAttribute('aria-label'), cf: b.classList.contains('cf') })));
ok(rings.find(r => /amina/.test(r.label))?.cf && !rings.find(r => /baraka/.test(r.label))?.cf, `green ring only for close friends stories: ${JSON.stringify(rings)}`);
ok(rings[0].cf, 'your own close friends story is green too');
await page.screenshot({ path: path.join(SHOTS, 'close-friends-ring.png'), clip: { x: 0, y: 52, width: 360, height: 110 } });
await page.click('.story-dot[aria-label^="amina"]');
await page.waitForSelector('.story-viewer .cf-tag');
ok(/Close friends/.test(await page.textContent('.story-viewer .story-top')), 'the viewer labels it Close friends');
await page.screenshot({ path: path.join(SHOTS, 'close-friends-viewer.png') });
await page.click('.story-close');

// An empty list: the option is there but waits for a list
db.data.close_friends = [];
await page.goto(`${site.url}/elite/#/story/new`);
await page.waitForSelector('#cfPick:not([hidden])');
ok(await page.isDisabled('#cfPick input') && await page.textContent('#cfEdit') === 'Choose your close friends', 'empty list: Close friends waits, with a link to choose them');
ok(errors.length === 0, `no errors ${errors.join(' | ')}`);
await page.close();

/* ---------- Before the database has close_friends ---------- */
page = await ctx.newPage();
errors = watchErrors(page);
await login(page);
const old = sampleData(); delete old.close_friends;
await fakeSupabase(page, old);
await page.goto(`${site.url}/elite/#/settings`);
await page.waitForSelector('#logout');
await page.waitForTimeout(300);
ok(await page.isHidden('#cfRow'), 'old database: no Close friends in Settings');
await page.goto(`${site.url}/elite/#/story/new`);
await page.waitForSelector('#sShare');
await page.waitForTimeout(300);
ok(await page.isHidden('#cfPick') && await page.isHidden('#cfEdit'), 'old database: stories offer Everyone and Followers only');
ok(errors.filter(e => !/40[04]/.test(e)).length === 0, `old database: no errors ${errors.join(' | ')}`);
await page.close();

summary('closefriends');
await browser.close(); site.close();
