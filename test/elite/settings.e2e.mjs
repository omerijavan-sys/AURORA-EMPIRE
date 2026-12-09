import fs from 'node:fs';
import path from 'node:path';
import { chromium, devices, serve, ok, summary, SHOTS, FIXTURES } from './harness.mjs';
const site = await serve();
const ME = '11111111-1111-1111-1111-111111111111', U2 = '22222222-2222-2222-2222-222222222222';
const b = await chromium.launch(); const ctx = await b.newContext({ ...devices['Pixel 5'] }); const page = await ctx.newPage();
const posts = [], errs = []; let feedUrl = '';
page.on('pageerror', e => errs.push(e.message));
const base = { caption: 'c', media_url: null, media_type: 'text', media_items: null, thumbnail_url: null, likes_count: 7, allow_comments: true, created_at: new Date().toISOString() };
const feed = [
  { ...base, id: 'a1', user_id: U2, hide_likes: true, visibility: 'followers', location: 'Nairobi, Kenya', allow_comments: false },
  { ...base, id: 'a2', user_id: ME, hide_likes: true, visibility: 'public', location: null },
];
await page.route('**/*.supabase.co/**', r => {
  const u = r.request().url(), m = r.request().method();
  if (m === 'HEAD') return r.fulfill({ status: 200, headers: { 'content-range': '0-0/0' } });
  if (u.includes('/rest/v1/posts') && m === 'POST') { posts.push(JSON.parse(r.request().postData())); return r.fulfill({ status: 201, contentType: 'application/json', body: '[{"id":"n1"}]' }); }
  if (u.includes('/rest/v1/posts?')) { feedUrl = u; return r.fulfill({ contentType: 'application/json', body: JSON.stringify(feed) }); }
  if (u.includes('/profiles?')) return r.fulfill({ contentType: 'application/json', body: JSON.stringify([{ user_id: U2, username: 'amina' }, { user_id: ME, username: 'me' }]) });
  return r.fulfill({ contentType: 'application/json', body: '[]' });
});
await page.addInitScript(id => localStorage.setItem('elite:session', JSON.stringify({ access_token: 't', refresh_token: 'r', expires_at: Date.now() / 1000 + 3600, user: { id, email: 'a@b.c' } })), ME);
// defaults
await page.goto(`${site.url}/elite/#/create`); await page.waitForSelector('#share');
ok(await page.textContent('.set-sum') === 'Everyone', 'summary default: Everyone');
ok(!(await page.locator('.who').isVisible()), 'settings folded by default');
await page.fill('#caption', 'plain'); await page.click('#share'); await page.waitForFunction(() => location.hash === '#/feed');
const d = posts[0];
ok(d.visibility === 'public' && d.hide_likes === false && d.allow_comments === true && d.allow_download === true && d.location === null, 'defaults match PrimeGram X: ' + JSON.stringify(d));
ok(feedUrl.includes('visibility') && feedUrl.includes('location'), 'feed asks for visibility and location');
// feed rendering
await page.waitForSelector('.post');
const p1 = page.locator('.post').nth(0), p2 = page.locator('.post').nth(1);
ok(await p1.locator('.where').textContent() === 'Nairobi, Kenya', 'location under name');
ok((await p1.locator('.post-head').textContent()).includes('Followers'), 'followers-only label');
ok((await p1.locator('.likes').textContent()) === '', 'hidden likes hidden from others');
ok((await p2.locator('.likes').textContent()) === '7 likes', 'owner still sees own like count');
ok(await p1.locator('.comments').count() === 0, 'comments off: no comment button');
await page.screenshot({ path: path.join(SHOTS, 'settings-feed.png') });
// all settings changed
await page.goto(`${site.url}/elite/#/create`); await page.waitForSelector('#share');
await page.fill('#caption', 'set'); await page.fill('[name=loc]', '  Mombasa   Old Town ');
await page.click('.settings summary');
await page.check('input[value=followers]'); await page.check('[name=hide]'); await page.check('[name=nocom]'); await page.uncheck('[name=dl]');
ok(await page.textContent('.set-sum') === 'Followers only · likes hidden · no comments · no downloads', 'summary: ' + await page.textContent('.set-sum'));
await page.screenshot({ path: path.join(SHOTS, 'settings-create.png'), fullPage: true });
await page.click('#share'); await page.waitForFunction(() => location.hash === '#/feed');
const s = posts[1];
ok(s.visibility === 'followers' && s.hide_likes === true && s.allow_comments === false && s.allow_download === false && s.location === 'Mombasa Old Town', 'all settings saved: ' + JSON.stringify(s));
ok(errs.length === 0, 'no page errors ' + errs.join('|'));
await b.close(); site.close();
summary('settings');
