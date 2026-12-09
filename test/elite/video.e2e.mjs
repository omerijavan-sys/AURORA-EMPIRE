import fs from 'node:fs';
import path from 'node:path';
import { chromium, devices, serve, ok, summary, SHOTS, FIXTURES } from './harness.mjs';
const site = await serve();
const ME = '11111111-1111-1111-1111-111111111111';
const b = await chromium.launch(); const ctx = await b.newContext({ ...devices['Pixel 5'] }); const page = await ctx.newPage();
let uploads = [], posts = [], patches = [], errs = [], dialogs = [], patchFail = false;
page.on('pageerror', e => errs.push(e.message));
page.on('dialog', d => { dialogs.push(d.message()); d.accept(); });
await page.route('**/*.supabase.co/**', r => {
  const u = new URL(r.request().url()), m = r.request().method();
  if (u.pathname.startsWith('/storage/v1/object/media/')) { uploads.push({ path: u.pathname, size: r.request().postDataBuffer()?.length, type: r.request().headers()['content-type'] }); return r.fulfill({ status: 200, body: '{}' }); }
  if (u.pathname === '/rest/v1/posts' && m === 'POST') { posts.push({ body: JSON.parse(r.request().postData()), url: r.request().url(), prefer: r.request().headers().prefer }); return r.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify([{ id: 'p-' + posts.length }]) }); }
  if (u.pathname === '/rest/v1/reels' && m === 'PATCH') { patches.push({ q: u.search, body: JSON.parse(r.request().postData()) }); return patchFail ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"boom"}' }) : r.fulfill({ status: 204, body: '' }); }
  if (m === 'HEAD') return r.fulfill({ status: 200, headers: { 'content-range': '0-0/0' } });
  return r.fulfill({ contentType: 'application/json', body: '[]' });
});
await page.addInitScript(id => localStorage.setItem('elite:session', JSON.stringify({ access_token: 't', refresh_token: 'r', expires_at: Date.now() / 1000 + 3600, user: { id, email: 'a@b.c' } })), ME);
const open = async () => { await page.goto(`${site.url}/elite/#/feed`); await page.goto(`${site.url}/elite/#/create`); await page.waitForSelector('#share'); };
const ready = () => page.waitForFunction(() => !document.getElementById('share').disabled);
const file = (name, mimeType) => ({ name, mimeType, buffer: name === 'big.mp4' ? Buffer.alloc(32000000) : fs.readFileSync(path.join(FIXTURES, name)) });

await open();
ok((await page.textContent('#size')).includes('one video up to 30 MB'), 'hint mentions video');
// wrong type, too big, broken
await page.setInputFiles('#videoFile', { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') });
ok((await page.textContent('#postErr')).includes('MP4, WebM or MOV'), 'non-video rejected');
await page.setInputFiles('#videoFile', file('big.mp4', 'video/mp4'));
ok((await page.textContent('#postErr')).includes('30.5 MB') , 'too big rejected: ' + await page.textContent('#postErr'));
await page.setInputFiles('#videoFile', file('broken.mp4', 'video/mp4')); await ready();
ok(/can't be played|could not be read/.test(await page.textContent('#postErr')), 'broken video rejected: ' + await page.textContent('#postErr'));
ok(uploads.length === 0, 'nothing uploaded for rejected files');
// good video
await page.setInputFiles('#videoFile', file('clip.webm', 'video/webm'));
await page.waitForSelector('#videoBox video'); await ready();
ok((await page.textContent('#size')).startsWith('Video · 0:03 · 0.1 MB'), 'shows length and size: ' + await page.textContent('#size'));
ok(await page.locator('#videoBox video').getAttribute('poster') !== null, 'cover made on the phone');
ok(await page.locator('#pickBtn').isHidden() && await page.locator('#videoBtn').isHidden(), 'no more picking with a video');
await page.screenshot({ path: path.join(SHOTS, 'video-create.png') });
await page.fill('#caption', 'my clip');
await page.click('#share'); await page.waitForFunction(() => location.hash === '#/feed');
ok(uploads.length === 2 && uploads[0].type === 'image/jpeg' && uploads[1].type === 'video/webm' && uploads[1].path.endsWith('.webm') && uploads[1].size === 55255, 'cover then video uploaded: ' + JSON.stringify(uploads.map(u => [u.type, u.size])));
ok(uploads.every(u => u.path.startsWith(`/storage/v1/object/media/${ME}/`)), 'own folder');
const v = posts[0].body;
ok(v.media_type === 'video' && v.media_url.endsWith('.webm') && v.thumbnail_url.endsWith('.jpg') && v.media_items === null && v.caption === 'my clip', 'video post row like PrimeGram X');
ok(posts[0].prefer === 'return=representation', 'asks for the new post id');
ok(patches.length === 0, 'default settings: reel left alone');
// followers-only video → reel gets settings
await open();
await page.setInputFiles('#videoFile', file('clip.webm', 'video/webm')); await page.waitForSelector('#videoBox video'); await ready();
await page.click('.settings summary'); await page.check('input[value=followers]'); await page.check('[name=nocom]'); await page.fill('[name=loc]', 'Kisumu');
await page.click('#share'); await page.waitForFunction(() => location.hash === '#/feed');
ok(patches.length === 1 && patches[0].q === '?source_post_id=eq.p-2', 'reel of this post updated');
const pb = patches[0].body;
ok(pb.visibility === 'followers' && pb.allow_comments === false && pb.location === 'Kisumu' && pb.hide_likes === false && pb.allow_download === true, 'reel gets the same settings: ' + JSON.stringify(pb));
// reel update fails → person is told
patchFail = true; patches = [];
await open();
await page.setInputFiles('#videoFile', file('clip.webm', 'video/webm')); await page.waitForSelector('#videoBox video'); await ready();
await page.click('.settings summary'); await page.check('input[value=followers]');
await page.click('#share'); await page.waitForFunction(() => location.hash === '#/feed', null, { timeout: 15000 });
ok(patches.length === 3 && dialogs.some(d => d.includes('could not be copied to Reels')), 'retries 3 times, then tells the person');
patchFail = false;
// remove video brings buttons back; photos hide the video button
await open();
await page.setInputFiles('#videoFile', file('clip.webm', 'video/webm')); await page.waitForSelector('#videoBox video'); await ready();
await page.click('#removeVideo');
ok(await page.locator('#videoBox').isHidden() && !(await page.locator('#videoBtn').isHidden()), 'remove video');
const png = await page.evaluate(async () => { const c = document.createElement('canvas'); c.width = c.height = 50; const bl = await new Promise(o => c.toBlob(o, 'image/png')); return [...new Uint8Array(await bl.arrayBuffer())]; });
await page.setInputFiles('#files', { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(png) });
await page.waitForSelector('.pick-item'); await ready();
ok(await page.locator('#videoBtn').isHidden() && !(await page.locator('#pickBtn').isHidden()), 'photos chosen: video button hidden');
// mp4 (H.264 is not in this test browser, so only check it is accepted or explained)
await open();
await page.setInputFiles('#videoFile', file('clip.mp4', 'video/mp4')); await page.waitForFunction(() => document.querySelector('#videoBox video') || document.getElementById('postErr').textContent, null, { timeout: 20000 });
const mp4ok = await page.locator('#videoBox video').count() === 1;
ok(mp4ok && (await page.textContent('#size')).startsWith('Video · 0:02'), 'MP4 (H.264) read: ' + await page.textContent('#size'));
const cover = await page.locator('#videoBox video').getAttribute('poster');
const lit = await page.evaluate(async u => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let s = 0; for (let k = 0; k < d.length; k += 4) s += d[k] + d[k+1] + d[k+2]; return { w: i.width, h: i.height, avg: s / (d.length / 4) / 3 }; }, cover);
ok(lit.w === 360 && lit.h === 640 && lit.avg > 20, 'cover is a real frame, upright: ' + JSON.stringify(lit));
ok(errs.length === 0, 'no page errors ' + errs.join('|'));
await b.close(); site.close();
summary('video');
