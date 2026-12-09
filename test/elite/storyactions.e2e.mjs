// Stories: posting one, reactions, comments, and your own story (seen count, delete).
import fs from 'node:fs';
import path from 'node:path';
import { chromium, devices, serve, login, fakeSupabase, sampleData, watchErrors, ok, summary, ME, U2, PUBLIC, FIXTURES, SHOTS } from './harness.mjs';

const iso = msAgo => new Date(Date.now() - msAgo).toISOString();
const story = (id, user_id, file, minsAgo, extra = {}) => ({ id, user_id, media_type: 'story', media_url: `${PUBLIC}${user_id}/${file}`, thumbnail_url: null, caption: 'Story', views_count: 0, is_adult: false, visibility: 'public', created_at: iso(minsAgo * 60e3), ...extra });

const site = await serve();
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['Pixel 5'] });
const page = await ctx.newPage();
const errors = watchErrors(page);
const dialogs = [];
page.on('dialog', d => { dialogs.push(d.message()); d.accept(); });
await login(page);
const data = sampleData();
data.story_comments = [];
data.posts.push(story('s-a1', U2, 'a1.jpg', 50), story('s-me1', ME, 'me1.jpg', 40, { views_count: 7 }), story('s-me2', ME, 'me2.jpg', 20, { views_count: 2 }));
const db = await fakeSupabase(page, data);
const home = async () => { await page.goto('about:blank'); await page.goto(`${site.url}/elite/#/feed`); await page.waitForSelector('.story-item'); };
const png = async () => Buffer.from(await page.evaluate(async () => { const c = document.createElement('canvas'); c.width = 1600; c.height = 2400; const g = c.getContext('2d'); for (let i = 0; i < 3000; i++) { g.fillStyle = `hsl(${i % 360},70%,50%)`; g.fillRect(Math.random() * 1600, Math.random() * 2400, 60, 60); } const b = await new Promise(o => c.toBlob(o, 'image/png')); return [...new Uint8Array(await b.arrayBuffer())]; }));

/* ---------- Posting ---------- */
await home();
ok(await page.locator('.add-story').getAttribute('href') === '#/story/new', '"Your story" has a + to add one');
await page.click('.add-story');
await page.waitForSelector('#sShare');
ok(await page.locator('#sShare').isDisabled(), 'Share waits for a photo or video');
await page.setInputFiles('#sFile', { name: 'big.png', mimeType: 'image/png', buffer: await png() });
await page.waitForSelector('#sPrev img');
ok(/Photo · \d+ KB to upload/.test(await page.textContent('#sInfo')), 'photo shrunk on the phone: ' + await page.textContent('#sInfo'));
await page.fill('#sCap', 'Good morning');
await page.check('input[name=svis][value=followers]');
await page.screenshot({ path: path.join(SHOTS, 'story-new.png') });
await page.click('#sShare');
await page.waitForFunction(() => location.hash === '#/feed');
const posted = data.posts.find(p => p.caption === 'Good morning');
ok(posted && posted.media_type === 'story' && posted.user_id === ME && posted.visibility === 'followers' && posted.media_url.startsWith(`${PUBLIC}${ME}/`), 'saved as a PrimeGram X story');
const up = db.log.find(l => l.m === 'POST' && l.path.startsWith(`/storage/v1/object/media/${ME}/`));
ok(up, 'photo uploaded to my own folder');

// no caption → 'Story', like PrimeGram X; video stories get a cover
await page.goto(`${site.url}/elite/#/story/new`); await page.waitForSelector('#sShare');
await page.setInputFiles('#sFile', { name: 'clip.webm', mimeType: 'video/webm', buffer: fs.readFileSync(path.join(FIXTURES, 'clip.webm')) });
await page.waitForSelector('#sPrev video');
ok(/Video · 3 s/.test(await page.textContent('#sInfo')), 'video length shown');
await page.click('#sShare');
await page.waitForFunction(() => location.hash === '#/feed');
const vid = data.posts.filter(p => p.media_type === 'story' && p.user_id === ME).at(-1);
ok(vid.caption === 'Story' && vid.media_url.endsWith('.webm') && vid.thumbnail_url?.endsWith('.jpg') && vid.visibility === 'public', 'video story: caption "Story", cover saved, everyone');
await page.goto(`${site.url}/elite/#/story/new`); await page.waitForSelector('#sShare');
await page.setInputFiles('#sFile', { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
await page.waitForTimeout(300);
ok(await page.locator('#sShare').isDisabled() && (await page.textContent('#sErr')).length > 0, 'a file that is not a photo or video is refused');

/* ---------- Someone else's story: react and comment ---------- */
await home();
await page.locator('.story-dot', { hasText: 'amina' }).click();
await page.waitForSelector('.story-viewer .react');
ok(await page.locator('.react').count() === 5, 'five reactions, like PrimeGram X');
await page.locator('.react[data-r="🔥"]').click();
await page.waitForFunction(() => /Sent/.test(document.querySelector('.story-note')?.textContent || ''));
ok(data.messages.some(m => m.sender_id === ME && m.receiver_id === U2 && m.content === 'Reacted to your story: 🔥'), 'reaction sent as a message');
ok(await page.locator('.story-viewer').count() === 1 && await page.locator('.story-top b').innerText() === 'amina', 'tapping a reaction does not skip the story');
await page.click('.story-reply input');
await page.waitForTimeout(5600);
ok(await page.locator('.story-top b').innerText() === 'amina', 'typing pauses the story');
await page.fill('.story-reply input', 'Beautiful!');
await page.click('.s-send');
await page.waitForFunction(() => /Comment sent/.test(document.querySelector('.story-note')?.textContent || ''));
ok(data.story_comments.some(c => c.story_id === 's-a1' && c.user_id === ME && c.content === 'Beautiful!'), 'comment saved');
ok(data.messages.some(m => m.content === 'Commented on your story: Beautiful!' && m.receiver_id === U2), 'owner gets a message too');
await page.click('.s-com');
await page.waitForSelector('.panel-list .comment');
ok((await page.locator('.panel-list').innerText()).includes('Beautiful!'), 'comments panel lists it');
ok(await page.locator('.c-del').count() === 1, 'I can delete my own comment');
await page.screenshot({ path: path.join(SHOTS, 'story-comments.png') });
await page.click('.c-del');
await page.waitForFunction(() => !document.querySelector('.panel-list .comment'));
ok(!data.story_comments.some(c => c.content === 'Beautiful!'), 'comment deleted');
await page.click('.panel-close');
ok(await page.locator('.story-panel').count() === 0, 'panel closes');
await page.keyboard.press('Escape');

/* ---------- My own stories: seen count, comments, delete ---------- */
await home();
await page.evaluate(() => localStorage.removeItem('elite:seen-stories'));
await home();
await page.locator('.story-dot', { hasText: 'Your story' }).click();
await page.waitForSelector('.story-own');
ok(await page.locator('.react').count() === 0 && await page.locator('.story-reply').count() === 0, 'no reactions on my own story');
ok((await page.locator('.seen').innerText()).includes('Seen by 7'), 'seen count on my story');
await page.screenshot({ path: path.join(SHOTS, 'story-own.png') });
await page.click('.s-del');
await page.waitForFunction(() => (document.querySelector('.seen')?.textContent || '').includes('Seen by 2'), null, { timeout: 5000 }).catch(() => {});
ok(dialogs.some(d => d.includes('Delete this story')), 'asks before deleting');
ok(!data.posts.some(p => p.id === 's-me1'), 'story deleted');
const del = db.log.find(l => l.m === 'DELETE' && l.path === '/storage/v1/object/media');
ok(del && JSON.parse(del.body).prefixes.join() === `${ME}/me1.jpg`, 'its file removed from my folder');
ok((await page.locator('.seen').innerText()).includes('Seen by 2'), 'goes on to my next story');
await page.keyboard.press('Escape');
await page.waitForFunction(() => !document.querySelector('.story-viewer'));

ok(errors.length === 0, `no errors ${errors.join(' | ')}`);
summary('storyactions');
await browser.close(); site.close();
