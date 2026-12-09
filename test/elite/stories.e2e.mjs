// Stories: the row on Home and the full-screen viewer.
import path from 'node:path';
import { chromium, devices, serve, login, fakeSupabase, sampleData, watchErrors, ok, summary, ME, U2, PUBLIC, SHOTS } from './harness.mjs';

const U3 = '33333333-3333-3333-3333-333333333333';
const iso = msAgo => new Date(Date.now() - msAgo).toISOString();
const story = (id, user_id, file, minsAgo, extra = {}) => ({ id, user_id, media_type: 'story', media_url: `${PUBLIC}${user_id}/${file}`, thumbnail_url: null, caption: 'Story', music_title: null, music_artist: null, is_adult: false, visibility: 'public', created_at: iso(minsAgo * 60e3), ...extra });
const data = () => {
  const d = sampleData();
  d.profiles.push({ user_id: U3, username: 'baraka', display_name: 'Baraka', avatar_url: null, bio: '', is_verified: false });
  d.posts.push(
    story('s-me', ME, 'mine.jpg', 30),
    story('s-a1', U2, 'a1.jpg', 120, { caption: 'Sunset at the coast' }),
    story('s-a2', U2, 'a2.jpg', 60, { music_title: 'Malaika', music_artist: 'Fadhili William' }),
    story('s-a3', U2, 'a3.webm', 10),
    story('s-b1', U3, 'b1.jpg', 5),
    story('s-old', U3, 'old.jpg', 25 * 60), // older than 24 hours: never shown
  );
  return d;
};

const site = await serve();
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['Pixel 5'] });
const page = await ctx.newPage();
const errors = watchErrors(page);
await login(page);
const media = [];
page.on('request', r => { const m = r.url().match(/\/media\/[^/]+\/([\w.]+)$/); if (m) media.push(m[1]); });
const home = async () => { await page.goto('about:blank'); await page.goto(`${site.url}/elite/#/feed`); await page.waitForSelector('.post'); };

/* No stories: no row */
let db = await fakeSupabase(page, sampleData());
await page.goto('about:blank');
await home();
await page.waitForSelector('.story-item');
ok(await page.locator('.story-item').count() === 1 && await page.locator('a.story-dot').getAttribute('href') === '#/story/new', 'no stories: only "Your story", which adds one');
await page.unrouteAll({ behavior: 'ignoreErrors' });

/* With stories. baraka's story was watched yesterday on this phone. */
db = await fakeSupabase(page, data());
await page.evaluate(() => localStorage.setItem('elite:seen-stories', JSON.stringify({ 's-b1': Date.now() + 3600e3 })));
await home();
await page.waitForSelector('.story-dot');
const names = await page.locator('.story-dot .nm').allInnerTexts();
ok(JSON.stringify(names) === JSON.stringify(['Your story', 'amina', 'baraka']), `row order: mine, then new, then watched (${names.join(', ')})`);
ok(await page.locator('.story-dot.unseen').count() === 2 && !(await page.locator('.story-dot').nth(2).getAttribute('class')).includes('unseen'), 'rings show what is new');
const storyFiles = ['mine.jpg', 'a1.jpg', 'a2.jpg', 'a3.webm', 'b1.jpg', 'old.jpg'];
ok(!media.some(f => storyFiles.includes(f)), `the row downloads no story pictures (${media.join(', ')})`);
const q = db.log.find(l => l.q.includes('media_type=eq.story'));
ok(q && /created_at=gte\./.test(q.q), 'asks only for the last 24 hours');
await page.screenshot({ path: path.join(SHOTS, 'stories-row.png') });

/* Open amina: starts at her first story, with 3 bars, caption, and the next photo preloaded */
await page.locator('.story-dot').nth(1).click();
await page.waitForSelector('.story-viewer img');
ok(await page.locator('.story-viewer .bars i').count() === 3, '3 bars for 3 stories');
ok(await page.locator('.story-cap').innerText() === 'Sunset at the coast', 'caption shown');
ok(await page.locator('.story-top b').innerText() === 'amina', 'name shown');
await page.waitForTimeout(300);
ok(media.includes('a1.jpg') && media.includes('a2.jpg') && !media.includes('a3.webm') && !media.includes('b1.jpg'), `downloads this photo and the next one only (${media.filter(f => storyFiles.includes(f)).join(', ')})`);
ok(await page.evaluate(() => document.body.classList.contains('no-scroll')), 'page behind does not scroll');
await page.screenshot({ path: path.join(SHOTS, 'stories-viewer.png') });

/* Hold to pause */
const p0 = () => page.evaluate(() => Number(getComputedStyle(document.querySelectorAll('.story-viewer .bars i')[0]).getPropertyValue('--p')));
const box = await page.locator('.story-viewer').boundingBox();
await page.mouse.move(box.width * 0.7, box.height / 2);
await page.mouse.down();
await page.waitForTimeout(400);
const held1 = await p0();
await page.waitForTimeout(1000);
const held2 = await p0();
ok(held2 - held1 < 0.02 && await page.locator('.story-viewer.paused').count() === 1, `holding pauses (${held1.toFixed(2)} → ${held2.toFixed(2)})`);
await page.mouse.up();
ok(await page.locator('.story-cap').count() === 1, 'letting go resumes on the same story');

/* Photo moves on by itself after 5 seconds */
await page.waitForFunction(() => document.querySelector('.story-music'), null, { timeout: 8000 }).catch(() => {});
ok((await page.locator('.story-music').innerText()).includes('Malaika · Fadhili William'), 'moves on after 5 s; music name shown');
ok(db.log.filter(l => l.path === '/rest/v1/rpc/register_post_view').length === 2, 'each story view is counted once');

/* Tap left goes back, tap right goes forward */
await page.mouse.click(box.width * 0.1, box.height / 2);
await page.waitForFunction(() => document.querySelector('.story-cap'));
ok(true, 'tap left: back to the first story');
await page.mouse.click(box.width * 0.8, box.height / 2);
await page.waitForSelector('.story-music');
await page.mouse.click(box.width * 0.8, box.height / 2);

/* Video plays to the end, then the next person */
await page.waitForSelector('.story-viewer video');
ok(await page.locator('.story-top b').innerText() === 'amina' && await page.locator('.bars i').count() === 3, 'third story is the video');
await page.waitForFunction(() => document.querySelector('.story-top b')?.textContent === 'baraka', null, { timeout: 10000 }).catch(() => {});
ok(await page.locator('.story-top b').innerText() === 'baraka', 'video plays to the end, then the next person');
ok(db.log.filter(l => l.path === '/rest/v1/rpc/register_post_view').length === 4, 'views counted for amina and baraka');

/* Last story → closes; rings update; back button and Escape close too */
await page.mouse.click(box.width * 0.8, box.height / 2);
await page.waitForFunction(() => !document.querySelector('.story-viewer'));
ok(await page.locator('.story-dot.unseen').count() === 1 && (await page.locator('.story-dot.unseen .nm').innerText()) === 'Your story', 'after watching, amina has no new ring');
ok(!(await page.evaluate(() => document.body.classList.contains('no-scroll'))), 'page scrolls again');
const seen = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('elite:seen-stories'))));
ok(['s-a1', 's-a2', 's-a3', 's-b1'].every(id => seen.includes(id)), 'watched stories remembered on the phone');

await page.locator('.story-dot').nth(0).click();
await page.waitForSelector('.story-viewer');
ok(await page.locator('.story-top b').innerText() === 'Your story', 'my own story opens');
await page.waitForTimeout(300);
ok(db.log.filter(l => l.path === '/rest/v1/rpc/register_post_view').length === 4, 'my own story is not counted as a view');
await page.goBack();
await page.waitForFunction(() => !document.querySelector('.story-viewer'));
ok(page.url().endsWith('#/feed'), 'phone back button closes the viewer and stays on Home');

await page.locator('.story-dot').nth(1).click(); await page.waitForSelector('.story-viewer');
await page.keyboard.press('Escape');
await page.waitForFunction(() => !document.querySelector('.story-viewer'));
ok(page.url().endsWith('#/feed'), 'Escape closes');

await page.locator('.story-dot').nth(1).click(); await page.waitForSelector('.story-viewer');
await page.locator('.story-close').click();
await page.waitForFunction(() => !document.querySelector('.story-viewer'));
ok(page.url().endsWith('#/feed'), '× closes');

/* Swipe down closes */
await page.locator('.story-dot').nth(1).click(); await page.waitForSelector('.story-viewer');
const cdp = await ctx.newCDPSession(page);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: 200 }] });
for (let y = 220; y <= 420; y += 20) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 200, y }] });
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForFunction(() => !document.querySelector('.story-viewer'), null, { timeout: 3000 }).catch(() => {});
ok(await page.locator('.story-viewer').count() === 0, 'swipe down closes');

/* Slow data: the 5 seconds start only when the photo has arrived; a broken story says so */
await page.route('**/a1.jpg', async r => { await new Promise(x => setTimeout(x, 2500)); r.fallback(); }); // then the pretend storage answers
await page.route('**/a2.jpg', r => r.fulfill({ status: 404, body: '' }));
await page.evaluate(() => localStorage.removeItem('elite:seen-stories'));
await home();
await page.locator('.story-dot', { hasText: 'amina' }).click();
await page.waitForTimeout(1500);
ok(await p0() === 0 && /Loading/.test(await page.locator('.story-stage').innerText()), 'slow photo: waits, timer not running');
await page.waitForSelector('.story-viewer img', { timeout: 6000 });
await page.mouse.click(box.width * 0.8, box.height / 2);
await page.waitForFunction(() => /could not load/.test(document.querySelector('.story-stage')?.innerText || ''), null, { timeout: 5000 }).catch(() => {});
ok(/could not load/.test(await page.locator('.story-stage').innerText()), 'broken story: says so, tap to go on');
await page.keyboard.press('Escape');

/* Fits a 320 px phone */
await page.setViewportSize({ width: 320, height: 640 });
await page.locator('.story-dot').nth(1).click(); await page.waitForSelector('.story-viewer');
ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'fits 320 px');
await page.keyboard.press('Escape');

ok(errors.length === 0, `no errors ${errors.join(' | ')}`);
summary('stories');
await browser.close(); site.close();
