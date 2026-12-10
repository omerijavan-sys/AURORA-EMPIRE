// Tagging people in posts: the tag button and "with @name" line, the list of tagged people,
// "Remove me", tagging on Create and in Edit post, the Tagged tab, and the alert.
// Also: before the database has post_tags, all of it stays hidden and nothing breaks.
import path from 'node:path';
import { chromium, serve, login, fakeSupabase, sampleData, watchErrors, ok, summary, SHOTS, ME, U2 } from './harness.mjs';

const U3 = '33333333-3333-3333-3333-333333333333';
const site = await serve();
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
const at = ms => new Date(Date.now() - ms).toISOString();

let page = await ctx.newPage();
let errors = watchErrors(page);
page.on('dialog', d => d.accept());
await login(page);
const data = sampleData();
data.profiles.push({ user_id: U3, username: 'baraka', display_name: 'Baraka', avatar_url: null, bio: null, is_verified: false });
data.post_tags = [
  { id: 't1', post_id: 'post-multi', user_id: ME, created_at: at(50e3) },
  { id: 't2', post_id: 'post-multi', user_id: U3, created_at: at(40e3) },
];
data.notifications.push({ id: 'n3', user_id: ME, actor_id: U2, type: 'mention', post_id: 'post-multi', body: 'tagged you in a post', read: false, created_at: at(5e3) });
const db = await fakeSupabase(page, data);

/* ---------- Seeing tags ---------- */
await page.goto(`${site.url}/elite/#/feed`);
const multi = '.post[data-id=post-multi]';
await page.waitForSelector(`${multi} .tag-btn`);
ok(/with @me and @baraka/.test(await page.textContent(`${multi} .tagged`)), 'photo post says who is tagged');
ok(await page.locator('.post[data-id=post-video] .tag-btn, .post[data-id=post-video] .tagged').count() === 0, 'untagged post: no tag button or line');
await page.click(`${multi} .tag-btn`);
await page.waitForSelector(`${multi} .tag-panel li`);
ok(await page.locator(`${multi} .tag-panel li`).count() === 2, 'tag button lists the tagged people');
ok(await page.locator(`${multi} .tag-panel .tag-rm`).count() === 0 && await page.locator(`${multi} .tag-panel .tag-off`).count() === 1, 'not the owner: only "Remove me", on your own name');
await page.waitForTimeout(600);
await page.screenshot({ path: path.join(SHOTS, 'tags-panel.png') });
await page.click(`${multi} .tag-off`);
await page.waitForFunction(m => document.querySelectorAll(`${m} .tag-panel li`).length === 1, multi);
ok(!db.data.post_tags.some(t => t.post_id === 'post-multi' && t.user_id === ME), 'Remove me takes you off the post');
ok(/with @baraka/.test(await page.textContent(`${multi} .tagged`)) && !/@me/.test(await page.textContent(`${multi} .tagged`)), 'line updates after Remove me');

/* ---------- Tagging in Edit post ---------- */
const mine = '.post[data-id=post-mine]';
await page.click(`${mine} .more`);
await page.click(`${mine} [data-do=edit]`);
await page.waitForSelector(`${mine} .edit-tags:not([hidden]) input`);
await page.fill(`${mine} .edit-tags input`, 'ami');
await page.waitForSelector(`${mine} .tag-found button`);
ok(await page.locator(`${mine} .tag-found button`).count() === 1, 'search finds people by name, never yourself');
await page.click(`${mine} .tag-found button`);
await page.waitForSelector(`${mine} .chip`);
await page.fill(`${mine} .edit-tags input`, 'bar');
await page.click(`${mine} .tag-found button`);
await page.waitForFunction(m => document.querySelectorAll(`${m} .chip`).length === 2, mine);
await page.screenshot({ path: path.join(SHOTS, 'tags-edit.png') });
await page.click(`${mine} [data-do=save]`);
await page.waitForSelector(`${mine} .tagged`);
const minTags = () => db.data.post_tags.filter(t => t.post_id === 'post-mine').map(t => t.user_id).sort();
ok(JSON.stringify(minTags()) === JSON.stringify([U2, U3].sort()), `Edit post saves the tags: ${minTags()}`);
ok(await page.locator(`${mine} .tag-btn`).count() === 0 && /with @amina and @baraka/.test(await page.textContent(`${mine} .tagged`)), 'text post: "with" line, no button');

// Owner sees × beside each name and can untag from the list
await page.goto(`${site.url}/elite/#/p/post-mine`);
await page.waitForSelector(`${mine} .tagged`);
await page.click(`${mine} .more`);
await page.click(`${mine} [data-do=edit]`);
await page.waitForFunction(m => document.querySelectorAll(`${m} .edit-tags .chip`).length === 2, mine);
ok(true, 'Edit post starts with the people already tagged');
await page.click(`${mine} .chip[data-id="${U3}"] button`);
await page.click(`${mine} [data-do=save]`);
await page.waitForFunction(m => !document.querySelector(`${m} .edit-box`), mine);
ok(JSON.stringify(minTags()) === JSON.stringify([U2]), `removing a chip untags them: ${minTags()}`);
await page.click(`${mine} .tag-list`);
await page.waitForSelector(`${mine} .tag-panel .tag-rm`);
ok(await page.locator(`${mine} .tag-panel .tag-off`).count() === 0, 'owner gets × beside each name, from the "with" line');
await page.click(`${mine} .tag-panel .tag-rm`);
await page.waitForFunction(m => !document.querySelector(`${m} .tagged`) && !document.querySelector(`${m} .tag-panel`), mine);
ok(minTags().length === 0, 'owner removes a tag from the list');

/* ---------- Tagging on Create ---------- */
await page.goto(`${site.url}/elite/#/create`);
await page.waitForSelector('#tagBox:not([hidden]) input');
await page.fill('#caption', 'Lunch with friends');
await page.fill('#tagBox input', 'amina');
await page.click('#tagBox .tag-found button');
await page.waitForSelector('#tagBox .chip');
await page.click('#share');
await page.waitForFunction(() => location.hash === '#/feed');
const made = db.data.posts.find(p => p.caption === 'Lunch with friends');
ok(made && db.data.post_tags.some(t => t.post_id === made.id && t.user_id === U2), 'Create tags people on the new post');

/* ---------- Tagged tab and alert ---------- */
db.data.post_tags.push({ id: 't9', post_id: 'post-video', user_id: ME, created_at: at(1e3) });
await page.goto(`${site.url}/elite/#/profile`);
await page.waitForSelector('.prof-tabs [data-kind=tagged]:not([hidden])');
await page.click('.prof-tabs [data-kind=tagged]');
await page.waitForSelector('#grid .tile');
const hrefs = await page.locator('#grid .tile').evaluateAll(a => a.map(x => x.getAttribute('href')));
ok(JSON.stringify(hrefs) === JSON.stringify(['#/p/post-video']), `Tagged tab shows posts you are tagged in: ${hrefs}`);
await page.goto(`${site.url}/elite/#/u/${U2}`);
await page.click('.prof-tabs [data-kind=tagged]');
await page.waitForSelector('#grid .tile');
const theirs = await page.locator('#grid .tile').evaluateAll(a => a.map(x => x.getAttribute('href')));
ok(JSON.stringify(theirs) === JSON.stringify([`#/p/${made.id}`]), `someone else's Tagged tab: ${theirs}`);
await page.goto(`${site.url}/elite/#/alerts`);
await page.waitForSelector('#alertList li');
const first = await page.textContent('#alertList li');
ok(/@amina tagged you in a post/.test(first) && !/mentioned you/.test(first) && (first.match(/tagged you in a post/g) || []).length === 1, `alert reads "tagged you in a post": ${first.replace(/\s+/g, ' ').trim()}`);
ok(errors.length === 0, `no errors ${errors.join(' | ')}`);
await page.close();

/* ---------- Before the database has post_tags ---------- */
page = await ctx.newPage();
errors = watchErrors(page);
await login(page);
const old = sampleData(); delete old.post_tags;
await fakeSupabase(page, old);
await page.goto(`${site.url}/elite/#/feed`);
await page.waitForSelector('.post[data-id=post-mine] .more');
await page.click('.post[data-id=post-mine] .more');
await page.click('.post[data-id=post-mine] [data-do=edit]');
await page.waitForSelector('.post[data-id=post-mine] .edit-box');
await page.waitForTimeout(300);
ok(await page.locator('.tag-btn, .tagged').count() === 0 && await page.isHidden('.post[data-id=post-mine] .edit-tags'), 'old database: no tags in the feed or Edit post');
await page.goto(`${site.url}/elite/#/create`);
await page.waitForSelector('#share');
await page.waitForTimeout(300);
ok(await page.isHidden('#tagBox'), 'old database: no Tag people on Create');
await page.goto(`${site.url}/elite/#/profile`);
await page.waitForSelector('.prof-tabs');
await page.waitForTimeout(300);
ok(await page.isHidden('.prof-tabs [data-kind=tagged]'), 'old database: no Tagged tab');
ok(errors.filter(e => !/40[04]/.test(e)).length === 0, `old database: no errors ${errors.join(' | ')}`);
await page.close();

summary('tags');
await browser.close(); site.close();
