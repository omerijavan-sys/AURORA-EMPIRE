// The phone's photos and videos inside Elite (gallery.js): in the Elite Android app (1.3+), + Photos, + Video and
// New story show the phone's own photos and videos in Elite instead of opening the Files app.
// The Android side (window.EliteGallery, MainActivity.Gallery) is pretended here with a phone holding 5 photos and
// 2 videos; its files are real test files, handed over in base64 pieces as the app does.
import fs from 'node:fs';
import path from 'node:path';
import { chromium, serve, login, fakeSupabase, watchErrors, ok, summary, SHOTS, FIXTURES, PNG } from './harness.mjs';

const CLIP = fs.readFileSync(path.join(FIXTURES, 'clip.mp4'));
const phone = {
  photo: PNG.toString('base64'), video: CLIP.toString('base64'), photoSize: PNG.length, videoSize: CLIP.length,
};

/** The Android app's bridge, pretended. `deny`: Android's answer to "Allow access" is no. */
function bridge({ photo, video, photoSize, videoSize, deny }) {
  // Android remembers the answer, so the pretend phone keeps it across page loads too.
  if (location.protocol === 'about:') return; // the blank page between screens
  let allowed = sessionStorage.getItem('g-allowed') === '1';
  const items = [
    ...[1, 2, 3, 4, 5].map(n => ({ k: `i${n}`, t: 'photo', m: 'image/png', n: `IMG_${n}.png`, s: photoSize, w: 1, h: 1 })),
    { k: 'v1', t: 'video', m: 'video/mp4', n: 'VID_1.mp4', s: videoSize, w: 320, h: 240, d: 3.2 },
    { k: 'v2', t: 'video', m: 'video/mp4', n: 'VID_2.mp4', s: videoSize, w: 320, h: 240, d: 75 },
  ];
  const bytes = k => (k[0] === 'v' ? video : photo);
  window.__galleryCalls = [];
  window.EliteGallery = {
    allowed: () => allowed,
    ask() { window.__galleryCalls.push('ask'); setTimeout(() => { allowed = !deny; if (allowed) sessionStorage.setItem('g-allowed', '1'); window.dispatchEvent(new Event('elite-gallery-access')); }, 50); },
    list(kind, offset, limit) {
      if (!allowed) return '[]';
      const pick = items.filter(i => kind === 'all' || (kind === 'photos' ? i.t === 'photo' : i.t === 'video'));
      return JSON.stringify(pick.slice(offset, offset + limit));
    },
    thumb: k => (allowed ? `data:image/png;base64,${photo}` : ''),
    read(k, offset, length) {
      window.__galleryCalls.push(`read ${k} ${offset}`);
      const all = atob(bytes(k)), part = all.slice(offset, offset + Math.min(length, 4096)); // small pieces: exercises the loop
      return btoa(part);
    },
    done() { window.__galleryCalls.push('done'); },
  };
}

const site = await serve();
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
let page = await ctx.newPage();
let errors = watchErrors(page);
await login(page);
await page.addInitScript(bridge, phone);
await fakeSupabase(page);

/* ---------- New post: photos ---------- */
await page.goto(`${site.url}/elite/#/create`);
await page.waitForSelector('#pickBtn');
await page.click('#pickBtn');
await page.waitForSelector('.gallery');
ok(await page.isVisible('.g-allow'), 'first time: the gallery asks to be allowed to show photos and videos');
await page.screenshot({ path: path.join(SHOTS, 'gallery-ask.png') });
await page.click('.g-allow');
await page.waitForSelector('.g-item');
ok(await page.locator('.g-item').count() === 5, 'allowed: the phone\'s 5 photos show inside Elite');
ok(await page.getAttribute('.g-tabs [aria-selected=true]', 'data-t') === 'photos', '+ Photos starts on Photos');
await page.waitForFunction(() => document.querySelectorAll('.g-item img[src^="data:"]').length === 5);
ok(true, 'thumbnails drawn');
await page.click('.g-item[data-k=i1]');
await page.click('.g-item[data-k=i3]');
await page.click('.g-item[data-k=i2]');
ok(await page.textContent('.g-item[data-k=i3] .g-n') === '2' && await page.textContent('.g-next') === 'Next (3)', 'photos are numbered in the order picked');
await page.click('.g-item[data-k=i3]');
ok(await page.textContent('.g-item[data-k=i2] .g-n') === '2' && await page.textContent('.g-next') === 'Next (2)', 'tap again to unpick');
await page.click('.g-item[data-k=i3]');
await page.screenshot({ path: path.join(SHOTS, 'gallery-photos.png') });
await page.click('.g-next');
await page.waitForFunction(() => !document.querySelector('.gallery') && document.querySelectorAll('.pick-item').length === 3);
ok(await page.locator('.pick-item').count() === 3, 'Next: the 3 photos are in the post');
ok(await page.evaluate(() => window.__galleryCalls.filter(c => c === 'done').length >= 3), 'each file is closed after reading');
ok(await page.evaluate(() => location.hash) === '#/create', 'still on New post');

// Opening it again: photos only (a post is photos or one video), and only the room left.
await page.click('#pickBtn');
await page.waitForSelector('.g-item');
ok(await page.locator('.g-tabs').count() === 0, 'with photos in the post, only photos are offered');
ok(/Choose up to 7 photos/.test(await page.textContent('.g-hint')), 'it says how many more fit');
// The phone's back button closes the gallery, not the screen.
await page.goBack();
await page.waitForFunction(() => !document.querySelector('.gallery'));
ok(await page.evaluate(() => location.hash) === '#/create' && await page.locator('.pick-item').count() === 3, 'back button: gallery closes, New post stays as it was');

/* ---------- New post: a video ---------- */
await page.goto('about:blank');
await page.goto(`${site.url}/elite/#/create`);
await page.waitForSelector('#videoBtn');
await page.click('#videoBtn');
await page.waitForSelector('.g-item');
ok(await page.getAttribute('.g-tabs [aria-selected=true]', 'data-t') === 'videos' && await page.locator('.g-item').count() === 2, '+ Video starts on Videos');
ok(await page.textContent('.g-item[data-k=v2] .g-dur') === '1:15', 'videos show their length');
await page.click('.g-item[data-k=v1]');
await page.click('.g-item[data-k=v2]');
ok(await page.locator('.g-item.on').count() === 1, 'one video per post: picking another replaces it');
await page.click('.g-item[data-k=v1]');
await page.click('.g-next');
await page.waitForSelector('#videoBox video', { timeout: 15000 });
const size = await page.textContent('#size');
ok(/Video · 0:0\d · /.test(size), `the video is read from the phone and checked as before: ${size}`);
ok(await page.evaluate(() => window.__galleryCalls.filter(c => c.startsWith('read v1')).length) > 2, 'read in pieces');
await page.screenshot({ path: path.join(SHOTS, 'gallery-video-added.png') });

// "Browse other files" falls back to the phone's own picker.
await page.goto('about:blank');
await page.goto(`${site.url}/elite/#/create`);
await page.waitForSelector('#pickBtn');
await page.click('#pickBtn');
await page.waitForSelector('.gallery');
const chooser = page.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null);
await page.click('.g-browse');
ok(!!(await chooser), 'Browse other files opens the phone\'s picker');

/* ---------- New story ---------- */
await page.goto('about:blank');
await page.goto(`${site.url}/elite/#/story/new`);
await page.waitForSelector('#sPick');
await page.click('#sPick');
await page.waitForSelector('.g-item');
ok(await page.textContent('.gallery .g-top b') === 'New story' && await page.locator('.g-item').count() === 7, 'New story: All shows photos and videos');
await page.click('.g-item[data-k=i4]');
await page.click('.g-item[data-k=v1]');
ok(await page.locator('.g-item.on').count() === 1, 'a story is one photo or video');
await page.click('.g-next');
await page.waitForSelector('#sPrev video', { timeout: 15000 });
ok(!(await page.isDisabled('#sShare')), 'the story video is ready to share');
ok(errors.length === 0, `in the app: no errors ${errors.join(' | ')}`);
await page.close();

/* ---------- Android says no ---------- */
page = await ctx.newPage();
errors = watchErrors(page);
await login(page);
await page.addInitScript(bridge, { ...phone, deny: true });
await fakeSupabase(page);
await page.goto(`${site.url}/elite/#/create`);
await page.waitForSelector('#pickBtn');
await page.click('#pickBtn');
await page.click('.g-allow');
await page.waitForFunction(() => /can't see your photos/.test(document.querySelector('.g-more')?.textContent || ''));
ok(await page.isVisible('.g-browse'), 'not allowed: it says how to allow it, and Browse other files is there');
await page.close();

/* ---------- A browser (no app): the phone's own picker, as before ---------- */
page = await ctx.newPage();
errors = watchErrors(page);
await login(page);
await fakeSupabase(page);
await page.goto(`${site.url}/elite/#/create`);
await page.waitForSelector('#pickBtn');
const picker = page.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null);
await page.click('#pickBtn');
ok(!!(await picker) && await page.locator('.gallery').count() === 0, 'in a browser: + Photos opens the phone\'s picker');
ok(errors.length === 0, `browser: no errors ${errors.join(' | ')}`);

summary('gallery');
await browser.close(); site.close();
