// Videos play by themselves (muted, one at a time, taken out when scrolled away, not with Data saver),
// and PrimeGram X's verification badges.
import path from 'node:path';
import { chromium, serve, login, fakeSupabase, sampleData, watchErrors, ok, summary, SHOTS, U2, PUBLIC } from './harness.mjs';

const site = await serve();
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });
let page = await ctx.newPage();
let errors = watchErrors(page);
await login(page);
// One story from someone else, to check that opening it stops the post videos behind it.
const withStory = sampleData();
withStory.posts.push({ id: 's-a1', user_id: U2, media_type: 'story', media_url: `${PUBLIC}${U2}/a1.jpg`, thumbnail_url: null, caption: 'Story', music_title: null, music_artist: null, is_adult: false, visibility: 'public', created_at: new Date(Date.now() - 60e3).toISOString() });
let db = await fakeSupabase(page, withStory);

const autos = () => page.locator('video.auto').count();
await page.goto(`${site.url}/elite/#/feed`);
await page.waitForSelector('.post[data-id=post-video]');
ok(await autos() === 0, 'a video off screen does not load');
await page.locator('.post[data-id=post-video] .media.video').scrollIntoViewIfNeeded();
await page.evaluate(() => document.querySelector('.post[data-id=post-video] .media.video').scrollIntoView({ block: 'center' }));
await page.waitForSelector('.post[data-id=post-video] .autoplaying.live video.auto', { timeout: 15000 }).catch(() => {});
const state = () => page.evaluate(() => { const v = document.querySelector('.post[data-id=post-video] video.auto'); return v && { paused: v.paused, muted: v.muted }; });
let s = await state();
ok(s && !s.paused && s.muted, `video on screen plays by itself, muted ${JSON.stringify(s)}`);
ok(await autos() === 1, 'only one video plays');
await page.screenshot({ path: path.join(SHOTS, 'autoplay-feed.png') });

await page.click('.post[data-id=post-video] .autoplaying');
s = await state();
ok(s && !s.muted && await page.textContent('.post[data-id=post-video] .mute') === '🔊', 'tap turns the sound on');
ok(await page.locator('.post[data-id=post-video] video:not(.auto)').count() === 0, 'tap does not start a second video');
await page.click('.post[data-id=post-video] .autoplaying');
ok((await state()).muted, 'tap again turns the sound off');

// Opening a story stops the post's video behind it; closing the story lets it play again.
const feedPlaying = () => page.evaluate(() => [...document.querySelectorAll('video')].filter(v => !v.closest('.story-viewer') && !v.paused).length);
await page.evaluate(() => document.querySelector('button.story-dot[data-i]:not([aria-label="Your story"])').click());
await page.waitForSelector('.story-viewer');
await page.waitForTimeout(1500);
ok(await autos() === 0 && await feedPlaying() === 0, 'story open: no post video plays behind it');
await page.click('.story-close');
await page.waitForSelector('.post[data-id=post-video] .autoplaying video.auto', { timeout: 15000 }).catch(() => {});
ok(await autos() === 1, 'story closed: the post on screen plays again');

await page.evaluate(() => window.scrollTo(0, 0));
await page.waitForFunction(() => !document.querySelector('video.auto'), null, { timeout: 5000 }).catch(() => {});
ok(await autos() === 0, 'scrolled away: the video is taken out');

// Reels: the reel on screen plays
await page.goto(`${site.url}/elite/#/reels`);
await page.waitForSelector('.reel');
await page.evaluate(() => document.querySelector('.reel-cover').scrollIntoView({ block: 'center' }));
await page.waitForSelector('.reel .autoplaying video.auto', { timeout: 15000 }).catch(() => {});
ok(await autos() === 1, 'reels: the reel on screen plays by itself');
await page.goto(`${site.url}/elite/#/feed`);
await page.waitForSelector('.post');
ok(await page.evaluate(() => [...document.querySelectorAll('video')].every(v => v.paused || !v.isConnected)), 'leaving reels stops the reel');

// Data saver: nothing plays by itself
await page.evaluate(() => localStorage.setItem('elite:data-saver', '1'));
await page.goto('about:blank');
await page.goto(`${site.url}/elite/#/feed`);
await page.waitForSelector('.post[data-id=post-video]');
await page.evaluate(() => document.querySelector('.post[data-id=post-video] .media.video').scrollIntoView({ block: 'center' }));
await page.waitForTimeout(1200);
ok(await autos() === 0, 'data saver: videos wait for a tap');
ok(errors.length === 0, `autoplay: no errors ${errors.join(' | ')}`);
await page.close();

/* ---------- Videos that can't play: no grey screen with sound ---------- */
for (const [file, label, text] of [['hevc.mp4', 'no picture (HEVC)', /can’t play here/], ['gone.mp4', 'download fails', /didn’t load/]]) {
  const data = sampleData();
  const post = data.posts.find(p => p.id === 'post-video');
  post.media_url = post.media_url.replace(/[^/]+$/, file);
  page = await ctx.newPage();
  errors = watchErrors(page);
  await login(page);
  db = await fakeSupabase(page, data);
  await page.addInitScript(() => localStorage.removeItem('elite:data-saver'));
  await page.goto(`${site.url}/elite/#/feed`);
  await page.waitForSelector('.post[data-id=post-video]');
  await page.evaluate(() => document.querySelector('.post[data-id=post-video] .media.video').scrollIntoView({ block: 'center' }));
  await page.waitForSelector('.post[data-id=post-video] .cant', { timeout: 10000 }).catch(() => {});
  const cant = await page.locator('.post[data-id=post-video] .cant').textContent().catch(() => '');
  ok(text.test(cant), `${label}: the cover says so instead of a grey screen: ${cant.trim().replace(/\s+/g, ' ')}`);
  ok(await page.locator('.post[data-id=post-video] video').count() === 0, `${label}: the video is taken out, so no sound plays`);
  ok(await page.getAttribute('.post[data-id=post-video] .cant a', 'href').catch(() => '') === post.media_url, `${label}: link opens the video in the phone's player`);
  if (file === 'hevc.mp4') await page.screenshot({ path: path.join(SHOTS, 'video-cant-play.png') });
  await page.close();
}

/* ---------- Badges ---------- */
const badgeFor = async (change, label) => {
  const data = sampleData();
  Object.assign(data.profiles.find(p => p.user_id === U2), { is_verified: false, is_official: false, badge: null }, change);
  page = await ctx.newPage();
  errors = watchErrors(page);
  await login(page);
  db = await fakeSupabase(page, data);
  await page.goto(`${site.url}/elite/#/u/${U2}`);
  await page.waitForSelector('.profile-head, .big');
  const html = await page.locator('#main').innerHTML();
  const b = await page.locator('#main .vbadge').first().evaluate(n => ({ cls: n.className, title: n.title, color: getComputedStyle(n).color })).catch(() => null);
  await page.screenshot({ path: path.join(SHOTS, `badge-${label}.png`), clip: { x: 0, y: 40, width: 360, height: 140 } });
  ok(errors.length === 0, `${label}: no errors ${errors.join(' | ')}`);
  await page.close();
  return { b, html };
};
let r = await badgeFor({ is_verified: true }, 'verified');
ok(r.b?.title === 'Verified' && r.b.color === 'rgb(29, 155, 240)', `verified: blue tick ${JSON.stringify(r.b)}`);
r = await badgeFor({ badge: 'gold' }, 'gold');
ok(r.b?.title === 'Prime Gold' && r.b.color === 'rgb(245, 184, 0)', `Prime Gold: gold tick ${JSON.stringify(r.b)}`);
r = await badgeFor({ badge: 'black' }, 'black');
ok(r.b?.title === 'Founder Black' && r.b.color === 'rgb(0, 0, 0)', `Founder Black ${JSON.stringify(r.b)}`);
r = await badgeFor({ badge: 'all_access' }, 'all-access');
ok(r.b?.title === 'Prime All Access' && /M2 9h20/.test(r.html), `Prime All Access: gem ${JSON.stringify(r.b)}`);
r = await badgeFor({ is_official: true, is_verified: true }, 'official');
ok(r.b?.title === 'Official Primegram account' && /M20 13c0 5/.test(r.html), `Official: gold shield wins ${JSON.stringify(r.b)}`);
r = await badgeFor({}, 'none');
ok(r.b === null, 'no badge when not verified');

summary('autoplay');
await browser.close(); site.close();
