import fs from 'node:fs';
import path from 'node:path';
import { chromium, devices, serve, ok, summary, SHOTS, FIXTURES } from './harness.mjs';
const site = await serve();
const b = await chromium.launch(); const page = await b.newPage({ viewport: { width: 360, height: 740 } });
const ME = '11111111-1111-1111-1111-111111111111';
const uploads = [], posts = []; let errs = [];
page.on('pageerror', e => errs.push(e.message));
await page.route('**/*.supabase.co/**', async r => {
  const u = new URL(r.request().url()), m = r.request().method();
  if (u.pathname.startsWith('/storage/v1/object/media/')) { uploads.push({ path: u.pathname, size: r.request().postDataBuffer()?.length, type: r.request().headers()['content-type'] }); return r.fulfill({ status: 200, body: '{"Key":"x"}' }); }
  if (u.pathname === '/rest/v1/posts' && m === 'POST') { posts.push(JSON.parse(r.request().postData())); return r.fulfill({ status: 201, body: '' }); }
  if (m === 'HEAD') return r.fulfill({ status: 200, headers: { 'content-range': '0-0/0' } });
  return r.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
});
await page.addInitScript(id => localStorage.setItem('elite:session', JSON.stringify({ access_token: 't', refresh_token: 'r', expires_at: Date.now() / 1000 + 3600, user: { id, email: 'a@b.c' } })), ME);
// make big test photos in the page
await page.goto(`${site.url}/elite/#/feed`);
ok(await page.locator('#newPost').getAttribute('href') === '#/create', 'feed button opens Create');
await page.click('.nav a[data-v=create]');
await page.waitForSelector('#share');
ok(await page.locator('.nav a.on').getAttribute('data-v') === 'create', 'Create tab highlighted');
const mk = async (n, w, h) => {
  const arr = await page.evaluate(async ([w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
    for (let i = 0; i < 4000; i++) { g.fillStyle = `hsl(${Math.random()*360},80%,50%)`; g.fillRect(Math.random()*w, Math.random()*h, 40, 40); }
    const bl = await new Promise(o => c.toBlob(o, 'image/png')); return [...new Uint8Array(await bl.arrayBuffer())]; }, [w, h]);
  return Array.from({ length: n }, (_, i) => ({ name: `p${i}.png`, mimeType: 'image/png', buffer: Buffer.from(arr) }));
};
// empty share
await page.click('#share'); ok((await page.textContent('#postErr')).includes('Add a photo'), 'empty post blocked');
await page.setInputFiles('#files', await mk(3, 3000, 2000));
await page.waitForFunction(() => document.querySelectorAll('.pick-item').length === 3);
ok(/3 of 10 photos · \d+ KB/.test(await page.textContent('#size')), 'size line: ' + await page.textContent('#size'));
ok(await page.locator('.pick-item .first').count() === 1, 'cover label on first');
// remove second
await page.click('.pick-item:nth-child(2) .remove');
ok(await page.locator('.pick-item').count() === 2, 'remove works');
// add 9 more → only 8 fit
await page.setInputFiles('#files', await mk(9, 800, 600));
await page.waitForFunction(() => document.querySelectorAll('.pick-item').length === 10);
await page.waitForFunction(() => !document.getElementById('share').disabled);
ok((await page.textContent('#postErr')).includes('1 was left out') || (await page.textContent('#postErr')).includes('left out'), 'limit message: ' + await page.textContent('#postErr'));
ok(await page.locator('#pickBtn').isHidden(), 'add button hidden at 10');
await page.fill('#caption', 'Hello @friend');
ok((await page.textContent('#chars')) === '13 / 2200', 'char counter');
await page.screenshot({ path: path.join(SHOTS, 'create.png'), fullPage: true });
await page.click('#share');
await page.waitForFunction(() => location.hash === '#/feed');
ok(uploads.length === 10, 'uploaded 10 photos');
ok(uploads.every(u => u.path.startsWith(`/storage/v1/object/media/${ME}/`) && u.type === 'image/jpeg'), 'own folder, jpeg');
ok(new Set(uploads.map(u => u.path)).size === 10, 'unique names');
ok(Math.max(...uploads.map(u => u.size)) <= 160000, 'each ≤160KB, max ' + Math.max(...uploads.map(u => u.size)));
const p = posts[0];
ok(posts.length === 1 && p.user_id === ME && p.media_type === 'image' && p.caption === 'Hello @friend', 'post row');
ok(p.media_items.length === 10 && p.media_items[0].url === p.media_url && p.media_items.every(i => i.type === 'image' && i.thumb === null), 'media_items match PrimeGram X');
// single photo → no media_items; text-only
await page.goto(`${site.url}/elite/#/create`); await page.waitForSelector('#share');
await page.setInputFiles('#files', await mk(1, 500, 500)); await page.waitForFunction(() => document.querySelectorAll('.pick-item').length === 1 && !document.getElementById('share').disabled);
await page.click('#share'); await page.waitForFunction(() => location.hash === '#/feed');
ok(posts[1].media_items === null && posts[1].media_type === 'image', 'single photo: no media_items');
await page.goto(`${site.url}/elite/#/create`); await page.waitForSelector('#share');
await page.fill('#caption', 'just text'); await page.click('#share'); await page.waitForFunction(() => location.hash === '#/feed');
ok(posts[2].media_type === 'text' && posts[2].media_url === null, 'text-only post');
// failure → try again
await page.unroute('**/*.supabase.co/**');
await page.route('**/*.supabase.co/**', r => r.request().url().includes('/storage/') ? r.fulfill({ status: 500, body: '' }) : r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
await page.goto(`${site.url}/elite/#/create`); await page.waitForSelector('#share');
await page.setInputFiles('#files', await mk(1, 500, 500)); await page.waitForFunction(() => document.querySelectorAll('.pick-item').length === 1 && !document.getElementById('share').disabled);
await page.click('#share'); await page.waitForFunction(() => document.getElementById('share').textContent === 'Try again');
ok((await page.textContent('#postErr')).includes('Upload failed'), 'upload error shown, can retry');
ok(errs.length === 0, 'no page errors ' + errs.join('|'));
await b.close(); site.close();
summary('create');
