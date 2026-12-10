// One sound setting for every video (feed, tapped videos, Reels, stories), kept on the phone;
// and videos that only report their size once they play are not called "can't play".
import path from 'node:path';
import { chromium, serve, login, fakeSupabase, sampleData, watchErrors, ok, summary, SHOTS, PUBLIC } from './harness.mjs';

const U3 = '33333333-3333-3333-3333-333333333333';
const data = () => {
  const d = sampleData();
  d.profiles.push({ user_id: U3, username: 'baraka', display_name: 'Baraka', avatar_url: null, bio: '', is_verified: false });
  d.posts.push({ id: 's-v', user_id: U3, media_type: 'story', media_url: `${PUBLIC}${U3}/sv.mp4`, thumbnail_url: null, caption: 'Story', music_title: null, music_artist: null, is_adult: false, visibility: 'public', created_at: new Date(Date.now() - 60e3).toISOString() });
  return d;
};

const site = await serve();
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });
let page = await ctx.newPage();
let errors = watchErrors(page);
await login(page);
await fakeSupabase(page, data());
await page.addInitScript(() => { if (location.protocol === 'about:') return; if (!sessionStorage.getItem('started')) { sessionStorage.setItem('started', '1'); localStorage.removeItem('elite:sound'); localStorage.removeItem('elite:data-saver'); } });

const feedVideo = async () => {
  await page.waitForSelector('.post[data-id=post-video]');
  await page.evaluate(() => document.querySelector('.post[data-id=post-video] .media.video, .post[data-id=post-video] .autoplaying')?.scrollIntoView({ block: 'center' }));
  await page.waitForSelector('.post[data-id=post-video] .autoplaying.live video.auto', { timeout: 15000 }).catch(() => {});
  return page.evaluate(() => { const v = document.querySelector('.post[data-id=post-video] video.auto'); return v && { muted: v.muted, paused: v.paused, icon: document.querySelector('.post[data-id=post-video] .mute')?.textContent }; });
};

/* ---------- Feed: starts muted; a tap turns sound on for every video, and it is kept ---------- */
await page.goto(`${site.url}/elite/#/feed`);
let s = await feedVideo();
ok(s?.muted && s.icon === '🔇', `feed video starts muted ${JSON.stringify(s)}`);
await page.click('.post[data-id=post-video] .autoplaying');
s = await feedVideo();
ok(s && !s.muted && s.icon === '🔊', `tap: sound on ${JSON.stringify(s)}`);
ok(await page.evaluate(() => localStorage.getItem('elite:sound')) === '1', 'the choice is saved on the phone');

/* ---------- Reels follow it ---------- */
await page.goto(`${site.url}/elite/#/reels`);
await page.waitForSelector('.reel .autoplaying video.auto', { timeout: 15000 }).catch(() => {});
let r = await page.evaluate(() => { const v = document.querySelector('.reel video.auto'); return v && { muted: v.muted, icon: v.parentElement.querySelector('.mute')?.textContent }; });
ok(r && !r.muted && r.icon === '🔊', `reel plays with sound too ${JSON.stringify(r)}`);
await page.click('.reel .autoplaying');
r = await page.evaluate(() => ({ muted: document.querySelector('.reel video.auto')?.muted, saved: localStorage.getItem('elite:sound') }));
ok(r.muted && r.saved === '0', `tapping a reel mutes, for every video ${JSON.stringify(r)}`);

/* ---------- Stories: a mute button, the same setting ---------- */
await page.goto(`${site.url}/elite/#/feed`);
await page.waitForSelector('.story-dot');
await page.locator('.story-dot').nth(1).click();
await page.waitForSelector('.story-viewer video');
let st = await page.evaluate(() => ({ muted: document.querySelector('.story-viewer video').muted, btn: document.querySelector('.s-mute')?.textContent, label: document.querySelector('.s-mute')?.getAttribute('aria-label') }));
ok(st.muted && st.btn === '🔇' && st.label === 'Turn sound on', `video story starts muted, with a sound button ${JSON.stringify(st)}`);
const before = await page.evaluate(() => document.querySelector('.story-viewer b')?.textContent);
await page.click('.s-mute');
st = await page.evaluate(() => ({ muted: document.querySelector('.story-viewer video')?.muted, btn: document.querySelector('.s-mute')?.textContent, saved: localStorage.getItem('elite:sound'), who: document.querySelector('.story-viewer b')?.textContent }));
ok(!st.muted && st.btn === '🔊' && st.saved === '1', `the story's button turns sound on ${JSON.stringify(st)}`);
ok(st.who === before, 'tapping the sound button does not skip the story');
await page.screenshot({ path: path.join(SHOTS, 'sound-story.png') });
await page.locator('.story-close').click();

/* ---------- A tapped video's own mute button changes the setting for every video ---------- */
await page.addInitScript(() => { if (location.protocol !== 'about:') localStorage.setItem('elite:data-saver', '1'); });
await page.goto('about:blank');
await page.goto(`${site.url}/elite/#/feed`);
await page.waitForSelector('.post[data-id=post-video] .media.video');
await page.click('.post[data-id=post-video] .media.video');
await page.waitForSelector('.post[data-id=post-video] video[controls]');
let t = await page.evaluate(() => document.querySelector('.post[data-id=post-video] video').muted);
ok(t === false, 'a tapped video follows the setting (sound on)');
await page.evaluate(() => { document.querySelector('.post[data-id=post-video] video').muted = true; }); // its own mute button
await page.waitForFunction(() => localStorage.getItem('elite:sound') === '0', null, { timeout: 3000 }).catch(() => {});
ok(await page.evaluate(() => localStorage.getItem('elite:sound')) === '0', 'its mute button turns sound off for every video');
ok(errors.length === 0, `no errors ${errors.join(' | ')}`);
await page.close();

/* ---------- A phone that reports a video's size only once it plays: not "can't play" ---------- */
page = await ctx.newPage();
errors = watchErrors(page);
await login(page);
await fakeSupabase(page, data());
await page.addInitScript(() => {
  localStorage.removeItem('elite:data-saver');
  const real = Object.getOwnPropertyDescriptor(HTMLVideoElement.prototype, 'videoWidth').get;
  Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', { get() { return this.currentTime > 0 ? real.call(this) : 0; } });
});
await page.goto(`${site.url}/elite/#/feed`);
s = await feedVideo();
await page.waitForTimeout(4000); // past the picture check
const shown = await page.evaluate(() => ({ cant: !!document.querySelector('.post[data-id=post-video] .cant'), playing: !!document.querySelector('.post[data-id=post-video] video.auto') }));
ok(s && !shown.cant && shown.playing, `size known only once playing: the video plays ${JSON.stringify(shown)}`);
ok(errors.length === 0, `no errors ${errors.join(' | ')}`);
await page.close();

summary('sound');
await browser.close(); site.close();
