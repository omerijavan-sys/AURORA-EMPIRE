// Comment likes and story highlights. Also: before the database has their tables, both stay hidden and nothing breaks.
import path from 'node:path';
import { chromium, serve, login, fakeSupabase, sampleData, watchErrors, ok, summary, SHOTS, ME, U2, PUBLIC } from './harness.mjs';

const site = await serve();
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
const old = d => new Date(Date.now() - d * 86400e3).toISOString();
const story = (id, user, days, file) => ({ id, user_id: user, caption: 'Story', media_url: `${PUBLIC}${user}/${file}`, media_type: 'story', media_items: null, thumbnail_url: null, likes_count: 0, hide_likes: false, allow_comments: true, visibility: 'public', location: null, is_adult: false, views_count: 3, created_at: old(days) });

/* ---------- With the new tables ---------- */
let page = await ctx.newPage();
let errors = watchErrors(page);
await login(page);
const data = sampleData();
data.posts.push(story('s-old', ME, 10, 'a.png'), story('s-older', ME, 20, 'b.png'), story('s-theirs', U2, 5, 'c.png'));
data.post_comment_likes = [{ user_id: U2, comment_id: 'c1', created_at: old(0) }];
data.story_highlights = [{ id: 'h-them', user_id: U2, title: 'Nairobi', cover_url: `${PUBLIC}${U2}/c.png`, created_at: old(4) }];
data.story_highlight_items = [{ highlight_id: 'h-them', post_id: 's-theirs', created_at: old(4) }];
const db = await fakeSupabase(page, data);

// Comment likes
await page.goto(`${site.url}/elite/#/feed`);
await page.waitForSelector('.post[data-id=post-multi] .view-comments');
await page.click('.post[data-id=post-multi] .view-comments');
await page.waitForSelector('.post[data-id=post-multi] .c-like');
const like = page.locator('.comment[data-id=c1] .c-like');
ok(await like.textContent() === '1' && await like.getAttribute('data-on') === '0', 'comment shows its like count');
await like.click();
await page.waitForFunction(() => { const b = document.querySelector('.comment[data-id=c1] .c-like'); return b.dataset.on === '1' && !b.disabled; });
ok(await like.textContent() === '2' && db.data.post_comment_likes.some(l => l.user_id === ME && l.comment_id === 'c1'), 'like a comment');
await like.click();
await page.waitForFunction(() => { const b = document.querySelector('.comment[data-id=c1] .c-like'); return b.dataset.on === '0' && !b.disabled; });
ok(await like.textContent() === '1' && !db.data.post_comment_likes.some(l => l.user_id === ME), 'unlike a comment');

// Someone else's highlight: watch it
await page.goto(`${site.url}/elite/#/u/${U2}`);
await page.waitForSelector('.hl[data-id=h-them]');
ok(await page.locator('.hl-new').count() === 0, "no New on someone else's profile");
await page.click('.hl[data-id=h-them]');
await page.waitForSelector('.story-viewer .story-stage img');
ok(await page.textContent('.story-viewer .story-top b') === 'Nairobi', 'highlight plays in the story viewer with its name');
ok(await page.locator('.story-viewer .s-hl-out').count() === 0, "no editing someone else's highlight");
await page.keyboard.press('Escape');

// Your own: New highlight from past stories
await page.goto(`${site.url}/elite/#/profile`);
await page.waitForSelector('.hl-new');
await page.click('.hl-new');
await page.waitForSelector('.hl-tile');
ok(await page.locator('.hl-tile').count() === 2, 'New highlight lists your past stories (even older than 24 hours)');
await page.fill('.hl-sheet input[name=title]', 'Trips');
await page.locator('.hl-tile').nth(0).click();
await page.locator('.hl-tile').nth(1).click();
ok(await page.textContent('.hl-sheet .btn') === 'Add 2', 'picker counts the chosen stories');
await page.screenshot({ path: path.join(SHOTS, 'highlight-new.png') });
await page.click('.hl-sheet .btn');
await page.waitForSelector('.hl[aria-label="Highlight Trips"]');
const h = db.data.story_highlights.find(x => x.title === 'Trips');
const items = db.data.story_highlight_items.filter(i => i.highlight_id === h.id).map(i => i.post_id);
ok(h.user_id === ME && h.cover_url.endsWith('/b.png') && JSON.stringify(items) === '["s-older","s-old"]', `highlight saved oldest first with a cover: ${JSON.stringify({ h, items })}`);
await page.screenshot({ path: path.join(SHOTS, 'profile-highlights.png') });

// Watch it, remove a story, rename
await page.click('.hl[aria-label="Highlight Trips"]');
await page.waitForSelector('.story-viewer .s-hl-out');
page.once('dialog', d => d.accept('Holidays'));
await page.click('.story-viewer .s-hl-name');
await page.waitForFunction(() => document.querySelector('.story-viewer .story-top b').textContent === 'Holidays');
ok(db.data.story_highlights.find(x => x.id === h.id).title === 'Holidays', 'rename a highlight');
await page.click('.story-viewer .s-hl-out');
await page.waitForTimeout(300);
ok(db.data.story_highlight_items.filter(i => i.highlight_id === h.id).length === 1, 'remove a story from a highlight');
await page.keyboard.press('Escape');

// From the story viewer: ＋ Highlight
const fresh = sampleData();
fresh.posts.push({ ...story('s-now', ME, 0, 'd.png'), created_at: new Date(Date.now() - 60e3).toISOString() });
Object.assign(db.data, { posts: fresh.posts });
await page.goto(`${site.url}/elite/#/feed`);
await page.waitForSelector('.story-dot[aria-label="Your story"]');
await page.click('.story-dot[aria-label="Your story"]');
await page.waitForSelector('.story-viewer .s-hl');
await page.click('.story-viewer .s-hl');
await page.waitForSelector('.hl-panel .hl-choice');
await page.click('.hl-panel .hl-choice');
await page.waitForSelector('.hl-panel .hl-done');
ok(db.data.story_highlight_items.some(i => i.highlight_id === h.id && i.post_id === 's-now'), 'add the story on screen to a highlight');
await page.waitForFunction(() => !document.querySelector('.hl-panel'));
ok(await page.isVisible('.story-viewer'), 'viewer stays open after adding');
ok(errors.length === 0, `no errors ${errors.join(' | ')}`);
await page.close();

/* ---------- Before the database has them ---------- */
page = await ctx.newPage();
errors = watchErrors(page);
await login(page);
const before = sampleData();
delete before.post_comment_likes; delete before.story_highlights; delete before.story_highlight_items;
await fakeSupabase(page, before);
await page.goto(`${site.url}/elite/#/feed`);
await page.waitForSelector('.post[data-id=post-multi] .view-comments');
await page.click('.post[data-id=post-multi] .view-comments');
await page.waitForSelector('.post[data-id=post-multi] .comment');
ok(await page.locator('.c-like').count() === 0, 'old database: comments without hearts');
await page.goto(`${site.url}/elite/#/profile`);
await page.waitForSelector('#grid');
await page.waitForTimeout(300);
ok(await page.isHidden('#hlBox'), 'old database: no highlights row');
ok(errors.filter(e => !/404/.test(e)).length === 0, `old database: no errors ${errors.join(' | ')}`);
await page.close();

summary('highlights');
await browser.close(); site.close();
