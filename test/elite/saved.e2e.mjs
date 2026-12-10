// Saved posts (bookmark on a post, Saved tab on your profile) and replies to comments.
// Also: before the database has post_saves and post_comments.parent_id, Save and Reply stay hidden and nothing breaks.
import path from 'node:path';
import { chromium, serve, login, fakeSupabase, sampleData, watchErrors, ok, summary, SHOTS, ME, U2 } from './harness.mjs';

const site = await serve();
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

/* ---------- With the new tables ---------- */
let page = await ctx.newPage();
let errors = watchErrors(page);
await login(page);
const data = sampleData();
data.reel_saves = [{ user_id: ME, reel_id: 'reel-own', created_at: new Date(Date.now() - 5e3).toISOString() }];
data.post_comments.forEach(c => { c.parent_id = null; });
const db = await fakeSupabase(page, data);

await page.goto(`${site.url}/elite/#/feed`);
await page.waitForSelector('.post[data-id=post-multi] .psave');
await page.click('.post[data-id=post-multi] .psave');
await page.waitForFunction(() => { const b = document.querySelector('.post[data-id=post-multi] .psave'); return b.dataset.on === '1' && !b.disabled; });
ok(db.data.post_saves.some(s => s.post_id === 'post-multi' && s.user_id === ME), 'save a post');

// Replies
await page.click('.post[data-id=post-multi] .view-comments');
await page.waitForSelector('.post[data-id=post-multi] .reply-btn');
await page.click('.post[data-id=post-multi] .reply-btn');
const input = page.locator('.post[data-id=post-multi] form input');
ok(/^@me /.test(await input.inputValue()) && /Replying to @me/.test(await page.textContent('.post[data-id=post-multi] .replying')), 'Reply names the person and says who you are answering');
await input.fill('@me thanks!');
await page.click('.post[data-id=post-multi] form button[type=submit]');
await page.waitForSelector('.post[data-id=post-multi] .replies .comment.reply');
const reply = db.data.post_comments.find(c => c.content === '@me thanks!');
ok(reply && reply.parent_id === 'c1' && reply.post_id === 'post-multi', `reply stored under its comment: ${JSON.stringify(reply)}`);
ok(await page.isHidden('.post[data-id=post-multi] .replying'), 'composer goes back to a plain comment');
await page.screenshot({ path: path.join(SHOTS, 'comment-reply.png') });

// Reopen: replies show under their comment
await page.click('.post[data-id=post-multi] .comments');
await page.click('.post[data-id=post-multi] .comments');
await page.waitForSelector('.post[data-id=post-multi] .thread[data-top=c1] .replies .reply');
ok(true, 'replies load under their comment');

// Saved tab: the saved post and the saved reel, newest first
await page.goto(`${site.url}/elite/#/profile`);
await page.waitForSelector('.prof-tabs [data-kind=saved]');
await page.click('.prof-tabs [data-kind=saved]');
await page.waitForSelector('#grid .tile');
const hrefs = await page.locator('#grid .tile').evaluateAll(a => a.map(x => x.getAttribute('href')));
ok(JSON.stringify(hrefs) === JSON.stringify(['#/p/post-multi', '#/reels/reel-own']), `Saved shows posts and reels, newest first: ${hrefs}`);
await page.screenshot({ path: path.join(SHOTS, 'profile-saved.png') });
await page.goto(`${site.url}/elite/#/u/${U2}`);
await page.waitForSelector('.prof-tabs');
ok(await page.locator('.prof-tabs [data-kind=saved]').count() === 0, 'Saved tab only on your own profile');
ok(errors.length === 0, `no errors ${errors.join(' | ')}`);
await page.close();

/* ---------- Before the database has them ---------- */
page = await ctx.newPage();
errors = watchErrors(page);
await login(page);
const old = sampleData(); delete old.post_saves;
await fakeSupabase(page, old); // no post_saves table
await page.route('**/rest/v1/post_comments?select=*parent_id*', r => r.fulfill({ status: 400, contentType: 'application/json', body: '{"code":"42703","message":"column post_comments.parent_id does not exist"}' }));
await page.goto(`${site.url}/elite/#/feed`);
await page.waitForSelector('.post[data-id=post-multi]');
ok(await page.locator('.psave').count() === 0, 'old database: no Save button');
await page.click('.post[data-id=post-multi] .view-comments');
await page.waitForSelector('.post[data-id=post-multi] .comment');
ok(/Lovely/.test(await page.textContent('.post[data-id=post-multi] .comments-box')) && await page.locator('.reply-btn').count() === 0, 'old database: comments show, without Reply');
ok(errors.filter(e => !/40[04]/.test(e)).length === 0, `old database: no errors ${errors.join(' | ')}`);
await page.close();

summary('saved');
await browser.close(); site.close();
