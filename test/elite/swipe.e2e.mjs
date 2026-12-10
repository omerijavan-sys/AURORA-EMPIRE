import fs from 'node:fs';
import path from 'node:path';
import { chromium, devices, serve, ok, summary, SHOTS, FIXTURES } from './harness.mjs';
const site = await serve();
const ME = '11111111-1111-1111-1111-111111111111', U2 = '22222222-2222-2222-2222-222222222222';
const IMG = n => `https://nrtvvddlnreqskzqksss.supabase.co/storage/v1/object/public/media/x/${n}.jpg`;
const posts = [
  { id: 'a0000000-0000-0000-0000-000000000001', user_id: U2, caption: 'three', media_url: IMG(1), media_type: 'image', media_items: [1,2,3].map(n => ({ url: IMG(n), type: 'image', thumb: null })), thumbnail_url: null, likes_count: 1, hide_likes: false, allow_comments: true, created_at: new Date().toISOString() },
  { id: 'a0000000-0000-0000-0000-000000000002', user_id: U2, caption: 'vids', media_url: IMG(9), media_type: 'video', media_items: [{ url: 'https://x.test/v1.webm', type: 'video', thumb: IMG(7) }, { url: 'https://x.test/v2.webm', type: 'video', thumb: IMG(8) }], thumbnail_url: IMG(7), likes_count: 0, hide_likes: false, allow_comments: true, created_at: new Date(Date.now()-1000).toISOString() },
  { id: 'a0000000-0000-0000-0000-000000000003', user_id: U2, caption: 'one', media_url: IMG(5), media_type: 'image', media_items: null, thumbnail_url: null, likes_count: 0, hide_likes: false, allow_comments: true, created_at: new Date(Date.now()-2000).toISOString() },
];
async function run(ctxOpts, label) {
  const b = await chromium.launch(); const ctx = await b.newContext(ctxOpts); const page = await ctx.newPage();
  const errs = [], imgs = [];
  page.on('pageerror', e => errs.push(e.message));
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await page.route('**/storage/v1/object/public/**', r => { imgs.push(r.request().url().split('/').pop()); r.fulfill({ status: 200, contentType: 'image/png', body: png }); });
  await page.route('https://x.test/**', r => r.fulfill({ status: 200, contentType: 'video/webm', body: fs.readFileSync(path.join(FIXTURES, 'clip.webm')) }));
  await page.route('**/*.supabase.co/rest/**', r => {
    const u = r.request().url();
    if (r.request().method() === 'HEAD') return r.fulfill({ status: 200, headers: { 'content-range': '0-0/0' } });
    if (u.includes('/posts?')) return r.fulfill({ contentType: 'application/json', body: JSON.stringify(u.includes('id=eq.') ? [posts[0]] : u.includes('user_id=eq.') ? posts : posts) });
    if (u.includes('/profiles?')) return r.fulfill({ contentType: 'application/json', body: JSON.stringify([{ user_id: U2, username: 'amina' }]) });
    return r.fulfill({ contentType: 'application/json', body: '[]' });
  });
  await page.addInitScript(id => localStorage.setItem('elite:session', JSON.stringify({ access_token: 't', refresh_token: 'r', expires_at: Date.now() / 1000 + 3600, user: { id, email: 'a@b.c' } })), ME);
  await page.goto(`${site.url}/elite/#/feed`);
  await page.waitForSelector('.carousel');
  await page.waitForTimeout(300);
  const c = page.locator('.post').first().locator('.carousel');
  ok(await c.locator('.slide').count() === 3, `${label}: 3 slides`);
  ok(await c.locator('.count').textContent() === '1/3', `${label}: counter 1/3`);
  ok(!imgs.includes('2.jpg') && !imgs.includes('3.jpg'), `${label}: unseen photos not downloaded (${imgs.join(',')})`);
  ok(!imgs.includes('8.jpg'), `${label}: unseen video cover not downloaded`);
  ok(await page.locator('.post').nth(2).locator('.carousel').count() === 0, `${label}: single photo has no carousel`);
  // swipe: scroll the track by one width (what a finger swipe does)
  await c.locator('.track').evaluate(t => { t.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); });
  await page.waitForTimeout(100);
  ok(imgs.includes('2.jpg') && !imgs.includes('3.jpg'), `${label}: touch preloads only photo 2`);
  if (ctxOpts.hasTouch) {
    const box = await c.boundingBox();
    const cdp = await ctx.newCDPSession(page);
    const y = Math.round(box.y + 120);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: Math.round(box.x + box.width * 0.85), y }] });
    for (let f = 0.8; f >= 0.2; f -= 0.05) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: Math.round(box.x + box.width * f), y }] }); await page.waitForTimeout(16); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await c.hover(); await c.locator('.next').click();
  }
  await page.waitForFunction(() => document.querySelector('.carousel .count').textContent === '2/3', null, { timeout: 4000 }).catch(() => {});
  ok(await c.locator('.count').textContent() === '2/3', `${label}: swipe → 2/3`);
  ok(await c.locator('.dots i.on').count() === 1 && await c.locator('.dots i').nth(1).getAttribute('class') === 'on', `${label}: dot 2 on`);
  await page.waitForTimeout(900);
  ok(imgs.includes('3.jpg'), `${label}: photo 3 loads one ahead`);
  const sl = await c.locator('.track').evaluate(t => t.scrollLeft / t.clientWidth);
  ok(Math.abs(sl - 1) < 0.02, `${label}: snapped exactly to photo 2 (${sl.toFixed(3)})`);
  if (!ctxOpts.hasTouch) {
    ok(!(await c.locator('.prev').isHidden()), `${label}: prev arrow shows`);
    await c.locator('.next').click(); await page.waitForTimeout(600);
    ok(await c.locator('.count').textContent() === '3/3' && await c.locator('.next').isHidden(), `${label}: last photo hides next arrow`);
    await c.locator('.track').focus(); await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(600);
    ok(await c.locator('.count').textContent() === '2/3', `${label}: keyboard arrows`);
  } else {
    ok(await c.locator('.next').isHidden(), `${label}: no arrows on touch phones`);
  }
  // video carousel: tap plays inside slide, only that one
  const v = page.locator('.post').nth(1).locator('.carousel');
  await v.locator('.video-in').first().click();
  ok(await v.locator('video').count() === 1 && await v.locator('.slide').count() === 2, `${label}: video plays in its slide`);
  // like still works with carousel (click handler intact)
  await page.locator('.post').first().locator('.like').click();
  ok(await page.locator('.post').first().locator('.like').getAttribute('data-on') === '1', `${label}: like still works`);
  await page.screenshot({ path: path.join(SHOTS, `swipe-${label}.png`) });
  // single post view + profile grid
  await page.goto(`${site.url}/elite/#/p/${posts[0].id}`);
  await page.waitForSelector('.carousel');
  ok(await page.locator('.carousel .slide').count() === 3, `${label}: single-post view swipes`);
  await page.goto(`${site.url}/elite/#/u/${U2}`);
  await page.waitForSelector('.tile');
  ok(await page.locator('.tile i').first().textContent() === '❐', `${label}: profile grid marks multi-photo`);
  await page.screenshot({ path: path.join(SHOTS, `grid-${label}.png`) });
  ok(errs.length === 0, `${label}: no page errors ${errs.join('|')}`);
  await b.close();
}
await run({ ...devices['Pixel 5'] }, 'phone');
await run({ viewport: { width: 1000, height: 800 } }, 'desktop');
site.close();
summary('swipe');
