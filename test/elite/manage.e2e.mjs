import fs from 'node:fs';
import path from 'node:path';
import { chromium, devices, serve, ok, summary, SHOTS, FIXTURES } from './harness.mjs';
const site = await serve();
const ME = '11111111-1111-1111-1111-111111111111', U2 = '22222222-2222-2222-2222-222222222222';
const S = 'https://nrtvvddlnreqskzqksss.supabase.co/storage/v1/object/public/media/';
const now = Date.now();
const base = { caption: 'old caption', thumbnail_url: null, likes_count: 3, hide_likes: false, allow_comments: true, allow_download: true, visibility: 'public', location: null, media_items: null };
let db = [
  { ...base, id: 'p-photo', user_id: ME, media_type: 'image', media_url: S + ME + '/a.jpg', media_items: [{ url: S + ME + '/a.jpg', type: 'image', thumb: null }, { url: S + ME + '/b.jpg', type: 'image', thumb: null }, { url: S + U2 + '/theirs.jpg', type: 'image', thumb: null }], created_at: new Date(now).toISOString() },
  { ...base, id: 'p-video', user_id: ME, media_type: 'video', media_url: S + ME + '/v.mp4', thumbnail_url: S + ME + '/v.jpg', caption: 'clip', created_at: new Date(now - 1000).toISOString() },
  { ...base, id: 'p-other', user_id: U2, media_type: 'text', media_url: null, caption: 'not mine', created_at: new Date(now - 2000).toISOString() },
  { ...base, id: 'p-text', user_id: ME, media_type: 'text', media_url: null, caption: 'just words', created_at: new Date(now - 3000).toISOString() },
];
let log = [], failNext = null;
const b = await chromium.launch(); const ctx = await b.newContext({ ...devices['Pixel 5'] }); const page = await ctx.newPage();
const errs = [], dialogs = []; let confirmAnswer = true;
page.on('pageerror', e => errs.push(e.message));
page.on('dialog', d => { dialogs.push(d.message()); d.type() === 'confirm' ? (confirmAnswer ? d.accept() : d.dismiss()) : d.accept(); });
await page.route('**/*.supabase.co/**', async r => {
  const u = new URL(r.request().url()), m = r.request().method(), q = decodeURIComponent(u.search);
  const body = r.request().postData();
  if (m !== 'GET' && m !== 'HEAD') log.push({ m, path: u.pathname, q, body: body && JSON.parse(body) });
  if (failNext && m === failNext.m && u.pathname.includes(failNext.path)) { failNext = null; return r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"server down"}' }); }
  if (m === 'HEAD') return r.fulfill({ status: 200, headers: { 'content-range': '0-0/0' } });
  if (u.pathname === '/rest/v1/posts') {
    const id = (q.match(/id=eq\.([\w-]+)/) || [])[1];
    if (m === 'PATCH') { const row = db.find(x => x.id === id && q.includes(`user_id=eq.${x.user_id}`)); if (row) Object.assign(row, JSON.parse(body)); return r.fulfill({ contentType: 'application/json', body: JSON.stringify(row ? [{ id }] : []) }); }
    if (m === 'DELETE') { const n = db.length; db = db.filter(x => !(x.id === id && q.includes(`user_id=eq.${x.user_id}`))); return r.fulfill({ contentType: 'application/json', body: JSON.stringify(db.length < n ? [{ id }] : []) }); }
    return r.fulfill({ contentType: 'application/json', body: JSON.stringify(id ? db.filter(x => x.id === id) : db) });
  }
  if (u.pathname === '/rest/v1/reels') return r.fulfill({ status: 204, body: '' });
  if (u.pathname === '/storage/v1/object/media' && m === 'DELETE') return r.fulfill({ contentType: 'application/json', body: '[]' });
  if (u.pathname.startsWith('/storage/v1/object/public/')) return r.fulfill({ status: 404, body: '' });
  if (u.pathname === '/rest/v1/profiles') return r.fulfill({ contentType: 'application/json', body: JSON.stringify([{ user_id: ME, username: 'me' }, { user_id: U2, username: 'amina' }]) });
  return r.fulfill({ contentType: 'application/json', body: '[]' });
});
await page.addInitScript(id => localStorage.setItem('elite:session', JSON.stringify({ access_token: 't', refresh_token: 'r', expires_at: Date.now() / 1000 + 3600, user: { id, email: 'a@b.c' } })), ME);
await page.goto(`${site.url}/elite/#/feed`); await page.waitForSelector('.post');
const post = id => page.locator(`.post[data-id="${id}"]`);
ok(await post('p-photo').locator('.more').count() === 1 && await post('p-video').locator('.more').count() === 1, '⋯ on my posts');
ok(await post('p-other').locator('.more').count() === 0, 'no ⋯ on other people\'s posts');
// menu open/close
await post('p-photo').locator('.more').click();
ok(await post('p-photo').locator('.menu button').count() === 3 && await post('p-photo').locator('.more').getAttribute('aria-expanded') === 'true', 'menu opens');
await page.screenshot({ path: path.join(SHOTS, 'manage-menu.png') });
await post('p-photo').locator('[data-do=close]').click();
ok(await post('p-photo').locator('.menu').count() === 0, 'cancel closes menu');
// edit photo post
await post('p-photo').locator('.more').click(); await post('p-photo').locator('[data-do=edit]').click();
const box = post('p-photo').locator('.edit-box');
ok(await box.locator('[name=cap]').inputValue() === 'old caption', 'edit starts with current caption');
ok(await box.locator('[name=dl]').isChecked() && !(await box.locator('[name=hide]').isChecked()) && await box.locator('input[value=public]').isChecked(), 'edit starts with current settings');
ok(await post('p-photo').locator('.caption').isHidden(), 'old caption hidden while editing');
await box.locator('[name=cap]').fill('new caption <b>x</b>');
await box.locator('[name=loc]').fill('Nakuru');
await box.locator('input[value=followers]').check(); await box.locator('[name=nocom]').check();
ok(await box.locator('.set-sum').textContent() === 'Followers only · no comments', 'summary updates in edit');
await page.screenshot({ path: path.join(SHOTS, 'manage-edit.png'), fullPage: true });
log = [];
await box.locator('[data-do=save]').click();
await page.waitForFunction(() => !document.querySelector('.edit-box'));
const patch = log.find(l => l.m === 'PATCH' && l.path === '/rest/v1/posts');
ok(patch && patch.q.includes('id=eq.p-photo') && patch.q.includes(`user_id=eq.${ME}`), 'PATCH only my own post');
ok(patch.body.caption === 'new caption <b>x</b>' && patch.body.location === 'Nakuru' && patch.body.visibility === 'followers' && patch.body.allow_comments === false, 'changes saved: ' + JSON.stringify(patch.body));
ok(!log.some(l => l.path === '/rest/v1/reels'), 'photo post: reels untouched');
const p1 = post('p-photo');
ok((await p1.locator('.caption').textContent()).includes('new caption <b>x</b>') && await p1.locator('.caption b').count() === 1, 'card shows new caption as plain text');
ok(await p1.locator('.where').textContent() === 'Nakuru' && (await p1.locator('.post-head').textContent()).includes('Followers'), 'card shows location and Followers');
ok(await p1.locator('.comments').count() === 0, 'comments button gone');
ok(await p1.locator('.carousel .slide').count() === 3, 'photos still there after edit');
// edit video post → reel updated too
await post('p-video').locator('.more').click(); await post('p-video').locator('[data-do=edit]').click();
await post('p-video').locator('[name=hide]').check(); log = [];
await post('p-video').locator('[data-do=save]').click(); await page.waitForFunction(() => !document.querySelector('.edit-box'));
const rp = log.find(l => l.path === '/rest/v1/reels');
ok(rp && rp.m === 'PATCH' && rp.q.includes('source_post_id=eq.p-video') && rp.body.hide_likes === true && rp.body.caption === 'clip', 'video edit updates its reel');
ok((await post('p-video').locator('.likes').textContent()) === '3 likes', 'owner still sees hidden like count');
// text post can't be emptied
await post('p-text').locator('.more').click(); await post('p-text').locator('[data-do=edit]').click();
await post('p-text').locator('[name=cap]').fill('  ');
await post('p-text').locator('[data-do=save]').click();
ok((await post('p-text').locator('.edit-box .error').textContent()).includes('needs some text'), 'text post cannot be emptied');
// save failure shows error and keeps form
failNext = { m: 'PATCH', path: '/rest/v1/posts' };
await post('p-text').locator('[name=cap]').fill('words v2');
await post('p-text').locator('[data-do=save]').click();
await page.waitForFunction(() => document.querySelector('.post[data-id="p-text"] .edit-box .error').textContent.includes('server down'));
ok(await post('p-text').locator('[data-do=save]').isEnabled(), 'save failure: message shown, can retry');
await post('p-text').locator('[data-do=close]').click();
ok((await post('p-text').locator('.caption').textContent()).includes('just words') && await post('p-text').locator('.caption').isVisible(), 'cancel edit restores caption');
// delete: cancel confirm
confirmAnswer = false; log = [];
await post('p-photo').locator('.more').click(); await post('p-photo').locator('[data-do=delete]').click();
ok(!log.some(l => l.m === 'DELETE') && await post('p-photo').count() === 1, 'saying no to confirm keeps the post');
// delete: yes
confirmAnswer = true; log = [];
await post('p-photo').locator('[data-do=delete]').click();
await page.waitForFunction(() => !document.querySelector('.post[data-id="p-photo"]'));
await page.waitForTimeout(300);
const del = log.find(l => l.m === 'DELETE' && l.path === '/rest/v1/posts');
ok(del && del.q.includes('id=eq.p-photo') && del.q.includes(`user_id=eq.${ME}`), 'DELETE only my own post');
const files = log.find(l => l.m === 'DELETE' && l.path === '/storage/v1/object/media');
ok(files && JSON.stringify(files.body.prefixes.sort()) === JSON.stringify([`${ME}/a.jpg`, `${ME}/b.jpg`]), 'deletes only my own files: ' + JSON.stringify(files?.body));
ok(dialogs.some(d => d.includes('likes and comments')), 'confirm explains what goes');
// delete video from single post view → back to profile; files incl. cover
log = [];
await page.goto(`${site.url}/elite/#/p/p-video`); await page.waitForSelector('.post');
await post('p-video').locator('.more').click(); await post('p-video').locator('[data-do=delete]').click();
await page.waitForFunction(() => location.hash === '#/profile');
await page.waitForTimeout(300);
ok(dialogs.at(-1).includes('removes it from Reels'), 'video confirm mentions Reels');
const vf = log.find(l => l.path === '/storage/v1/object/media');
ok(vf && vf.body.prefixes.sort().join() === `${ME}/v.jpg,${ME}/v.mp4`, 'video and cover files deleted');
// delete fails
failNext = { m: 'DELETE', path: '/rest/v1/posts' };
await page.goto(`${site.url}/elite/#/feed`); await page.goto(`${site.url}/elite/#/feed`); await page.waitForSelector('.post[data-id="p-text"]');
await post('p-text').locator('.more').click(); await post('p-text').locator('[data-do=delete]').click();
await page.waitForFunction(() => document.querySelector('.post[data-id="p-text"] [data-do=delete]')?.textContent === 'Delete post');
ok(dialogs.at(-1).includes('server down') && await post('p-text').count() === 1, 'delete failure: told, post stays');
ok(errs.length === 0, 'no page errors ' + errs.join('|'));
await b.close(); site.close();
summary('manage');
