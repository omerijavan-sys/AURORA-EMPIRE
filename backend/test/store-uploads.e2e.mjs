import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'node:fs';
const ROOT = process.argv[2], OUT = process.argv[3]; fs.mkdirSync(OUT, { recursive: true });
const SITE = 'https://aurora-empire.vercel.app', BASE = 'https://nrtvvddlnreqskzqksss.supabase.co';
let passed = 0, failed = 0;
const check = (l, ok, x = '') => { if (ok) passed++; else { failed++; console.log('FAIL', l, x); } };
const types = { html: 'text/html', css: 'text/css', js: 'text/javascript', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2', webmanifest: 'application/manifest+json', json: 'application/json', svg: 'image/svg+xml' };
const fileFor = url => { let p = new URL(url).pathname; if (p.endsWith('/')) p += 'index.html'; const f = ROOT + p; if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return null; return { body: fs.readFileSync(f), contentType: types[f.split('.').pop()] || 'application/octet-stream' }; };
const ok = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
const err = (route, message) => ok(route, { code: 'P0001', message }, 400);

const db = { subs: [], dev: 'approved', calls: [], put: null, removed: [], failPut: false };
const card = s => ({ id: s.id, name: s.name, summary: s.summary, category: s.category, version: s.version, status: s.status, note: s.note || null, bytes: s.bytes, created_at: 'x', updated_at: 'x' });

const browser = await chromium.launch();
async function run(viewport, name, fn) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, colorScheme: 'dark' });
  await ctx.addInitScript(() => {
    localStorage.setItem('store:account', JSON.stringify({ token: 'tok-ana', expires_at: new Date(Date.now() + 864e5).toISOString(),
      profile: { username: 'ana', display_name: 'Ana Otieno', avatar_url: null, is_verified: false },
      developer: { name: 'Ana Apps', email: 'ana@example.com', website: null, about: 'We build small friendly apps in Nairobi.', status: 'approved', note: null } }));
  });
  await ctx.route(() => true, async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin === SITE) { const f = fileFor(req.url()); return f ? route.fulfill({ status: 200, ...f }) : route.fulfill({ status: 404, body: 'no' }); }
    if (url.origin === BASE && req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.origin === BASE && url.pathname.includes('/rpc/')) {
      const rpc = url.pathname.split('/').pop(), b = req.postDataJSON(); db.calls.push(rpc);
      if (b.p_token !== 'tok-ana') return ok(route, null);
      if (rpc === 'connect_me') return ok(route, { profile: { username: 'ana', display_name: 'Ana Otieno', avatar_url: null, is_verified: false }, developer: { name: 'Ana Apps', email: 'ana@example.com', website: null, about: 'We build small friendly apps in Nairobi.', status: db.dev, note: null } });
      if (rpc === 'store_submissions_mine') return ok(route, db.subs.filter(s => s.status !== 'draft' && s.status !== 'withdrawn').map(card));
      if (rpc === 'store_submission_start') {
        if (b.p_name === 'Taken') return err(route, 'You already have 3 apps waiting. Withdraw one or wait for Aurora\'s answer.');
        db.started = b; const s = { id: '11111111-1111-4111-8111-111111111111', name: b.p_name, summary: b.p_summary, category: b.p_category, version: b.p_version, status: 'draft', bytes: null };
        db.subs.push(s); return ok(route, { id: s.id });
      }
      if (rpc === 'store_submission_media') { db.media = b; return ok(route, null); }
      if (rpc === 'store_submission_finish') { const s = db.subs.find(x => x.id === b.p_id); if (!db.put) return err(route, 'The file did not arrive. Try sending it again.'); s.status = 'pending'; s.bytes = db.put.size; s.sha = b.p_sha256; return ok(route, card(s)); }
      return ok(route, null);
    }
    if (url.origin === BASE && url.pathname.endsWith('/functions/v1/store-upload')) {
      const b = req.postDataJSON(); db.calls.push('fn:' + b.action);
      if (b.token !== 'tok-ana') return ok(route, { error: 'Sign in with Primegram again, or start the upload again.' }, 401);
      if (b.action === 'sign') return ok(route, { url: `${BASE}/storage/v1/object/upload/sign/store-submissions/u/${b.id}.apk?token=t`, token: 't', path: 'x' });
      if (b.action === 'remove') { const s = db.subs.find(x => x.id === b.id); s.status = 'withdrawn'; db.removed.push(b.id); return ok(route, { ok: true }); }
    }
    if (url.origin === BASE && url.pathname.includes('/storage/v1/object/upload/sign/')) {
      if (db.failPut) return route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, body: 'boom' });
      const ct = req.headers()['content-type'] || ''; const buf = req.postDataBuffer();
      db.put = { size: +req.headers()['content-length'] || buf.length, multipart: ct.startsWith('multipart/form-data'), url: req.url(), upsert: req.headers()['x-upsert'] };
      return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"Key":"ok"}' });
    }
    return route.fulfill({ status: 404, body: 'blocked: ' + req.url() });
  });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await fn(page, name); check(`${name}: no script errors`, errors.length === 0, errors.join(' | ')); await ctx.close();
}
const zip = (n, bytes) => { const b = Buffer.alloc(n, 7); b[0] = 0x50; b[1] = 0x4b; b[2] = 3; b[3] = 4; return b; };
fs.writeFileSync(OUT + '/good.apk', zip(300_000)); fs.writeFileSync(OUT + '/fake.apk', Buffer.from('x'.repeat(20000))); fs.writeFileSync(OUT + '/tiny.apk', zip(500)); fs.writeFileSync(OUT + '/notes.txt', zip(20000));
const fill = async (page, o = {}) => {
  const v = { name: 'Cool Notes', summary: 'Take quick notes and keep them on your phone.', about: 'Cool Notes keeps short notes on your phone, works offline and has a dark theme.', version: '1.0', package: 'com.ana.notes', privacy: 'https://ana.example.com/privacy', data: 'None. Notes stay on the phone.', ...o };
  for (const k of Object.keys(v)) await page.fill(`.send-form [name=${k}]`, v[k]);
  await page.selectOption('.send-form [name=category]', 'Productivity');
  await page.setInputFiles('.send-form [name=icon]', ROOT + '/assets/store-icon-512.png');
  await page.setInputFiles('.send-form [name=shots]', [ROOT + '/assets/shots/store-1.webp', ROOT + '/assets/shots/store-2.webp']);
};

await run({ width: 393, height: 851 }, 'phone', async (page, n) => {
  await page.goto(SITE + '/store.html#passport'); await page.waitForSelector('.account-box .developer');
  check('approved developer sees Send in an app', await page.locator('.account-box .send .btn').innerText() === 'Send in an app');
  check('no more "isn\'t open yet"', !(await page.locator('.account-box').innerText()).includes('isn’t open yet'));
  await page.screenshot({ path: `${OUT}/${n}-1-approved.png` });
  await page.click('.account-box .send .btn'); await page.waitForSelector('.send-form');
  await page.screenshot({ path: `${OUT}/${n}-2-form.png` });
  // problems found before anything is sent
  await page.click('.send-form button[type=submit]');
  check('no file chosen', /Choose the APK/.test(await page.locator('.send-form .problem').innerText()));
  await page.setInputFiles('.send-form [name=apk]', OUT + '/notes.txt'); await page.click('.send-form button[type=submit]');
  check('not an .apk name', /not an \.apk/.test(await page.locator('.send-form .problem').innerText()));
  await page.setInputFiles('.send-form [name=apk]', OUT + '/tiny.apk'); await page.click('.send-form button[type=submit]');
  check('too small', /between 10 KB and 50 MB/.test(await page.locator('.send-form .problem').innerText()));
  await page.setInputFiles('.send-form [name=apk]', OUT + '/fake.apk'); await fill(page); await page.check('.send-form [name=agree]'); await page.click('.send-form button[type=submit]');
  await page.waitForFunction(() => /not an Android app/.test(document.querySelector('.send-form .problem').textContent));
  check('a text file renamed .apk is refused before sending', !db.calls.includes('store_submission_start'));
  // database refusal is shown in its own words
  await page.setInputFiles('.send-form [name=apk]', OUT + '/good.apk'); await page.fill('.send-form [name=name]', 'Taken'); await page.click('.send-form button[type=submit]');
  await page.waitForFunction(() => /already have 3 apps/.test(document.querySelector('.send-form .problem').textContent));
  check('after a refusal the form can be sent again', await page.locator('.send-form button[type=submit]').isEnabled() && !db.put);
  // storage failure
  await page.fill('.send-form [name=name]', 'Cool Notes'); db.failPut = true; await page.click('.send-form button[type=submit]');
  await page.waitForFunction(() => /did not go through/.test(document.querySelector('.send-form .problem').textContent));
  check('storage failure explained, nothing sent for review', db.subs.every(s => s.status === 'draft') && await page.locator('.send-form button[type=submit]').isEnabled());
  db.failPut = false; db.subs = [];
  // the good one
  await page.click('.send-form button[type=submit]');
  await page.waitForSelector('.account-box .sent li');
  check('details sent as typed', db.started.p_name === 'Cool Notes' && db.started.p_category === 'Productivity' && db.started.p_package === 'com.ana.notes' && db.started.p_bytes === 300000 && db.started.p_agree === true && db.started.p_token === 'tok-ana');
  check('file sent to the signed address as a form upload', db.put.multipart && db.put.upsert === 'true' && db.put.url.includes('/object/upload/sign/store-submissions/'), JSON.stringify(db.put));
  check('icon and screenshots sent small', db.media.p_icon.startsWith('data:image/webp;base64,') && db.media.p_icon.length < 90000 && db.media.p_shots.length === 2 && db.media.p_shots.every(x => x.length <= 280000) && db.media.p_age === '3+');
  check('order: start, sign, finish', db.calls.filter(c => ['store_submission_start', 'fn:sign', 'store_submission_finish'].includes(c)).slice(-3).join() === 'store_submission_start,fn:sign,store_submission_finish', db.calls.join());
  const sha = (await import('node:crypto')).createHash('sha256').update(zip(300_000)).digest('hex');
  check('sha256 of the file was sent', db.subs[0].sha === sha, db.subs[0].sha);
  check('list shows it waiting', /Cool Notes/.test(await page.locator('.sent li').innerText()) && /Waiting for review/.test(await page.locator('.sent li').innerText()));
  await page.screenshot({ path: `${OUT}/${n}-3-sent.png` });
  // withdraw: two taps
  const btn = page.locator('.sent li button').filter({ hasText: 'Withdraw' }); await btn.click();
  check('first tap only asks', !db.removed.length && /Tap again/.test(await page.locator('.sent li button').innerText()));
  await page.locator('.sent li button').click(); await page.waitForFunction(() => !document.querySelector('.sent'));
  check('withdrawn through the upload function', db.removed.length === 1);
  // cancel the form
  await page.click('.account-box .send .btn'); await page.click('.send-form .link'); await page.waitForSelector('.account-box .send .btn');
});

await run({ width: 393, height: 851 }, 'pending developer', async (page, n) => {
  db.dev = 'pending';
  await page.goto(SITE + '/store.html#passport'); await page.waitForSelector('.account-box .developer');
  await page.waitForTimeout(800);
  check('pending developer cannot send', await page.locator('.account-box .send').count() === 0 && /once you are approved/.test(await page.locator('.account-box').innerText()));
  db.dev = 'approved';
});

// inside the Prime Store phone app there is no file picker
await run({ width: 393, height: 851 }, 'in the app', async (page, n) => {
  await page.addInitScript(() => { window.PrimeStore = { canSignIn: () => true, status: () => '{"installed":-1,"state":"idle","percent":0}', sdk: () => 34, self: () => 'ke.co.primegramx.store', install() {}, open() {} }; });
  await page.goto(SITE + '/store.html#passport');
  await page.waitForTimeout(800);
  await page.waitForTimeout(500); 
  await page.waitForSelector('.account-box .developer');
  check('in the Android app: says to use the browser, no form', await page.locator('.account-box .send .btn').count() === 0 && /browser/.test(await page.locator('.account-box').innerText()));
});
// the public store: a listed app from another developer
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpBCwAAAABJRU5ErkJggg==';
const ID = '22222222-2222-4222-8222-222222222222';
const APK = fs.readFileSync(ROOT + '/downloads/snapdoc.apk');
const { createHash } = await import('node:crypto');
const APK_SHA = createHash('sha256').update(APK).digest('hex');
const store = { published: null, reported: null, got: 0 };
async function open(address, admin) {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 851 }, acceptDownloads: true });
  await ctx.route(() => true, async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin === SITE) { const f = fileFor(req.url()); return f ? route.fulfill({ status: 200, ...f }) : route.fulfill({ status: 404, body: 'no' }); }
    if (url.origin !== BASE) return route.abort();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (url.pathname === '/file.apk') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-disposition': 'attachment; filename="x.apk"' }, contentType: 'application/vnd.android.package-archive', body: APK });
    const b = req.postDataJSON();
    if (url.pathname.endsWith('/store-upload')) {
      if (b.action === 'get') { store.got += 1; return ok(route, { url: `${BASE}/file.apk` }); }
      if (b.action === 'download') return ok(route, { url: `${BASE}/file.apk` });
      if (b.action === 'publish') { store.published = b; return ok(route, { ok: true }); }
    }
    const rpc = url.pathname.split('/').pop();
    if (rpc === 'store_listings') return ok(route, [{ id: ID, name: '<img src=x onerror=alert(1)> Notes', summary: 'Quick notes', category: 'Productivity', developer: 'Ana Apps', version: '1.0', version_code: 1, package: 'com.ana.notes', sha256: APK_SHA, min_sdk: 24, bytes: APK.length, icon: PIXEL, age: '3+', downloads: 7 }]);
    if (rpc === 'store_listing') return ok(route, { about: 'Keeps <b>notes</b>.', whats_new: 'First', shots: [PIXEL, PIXEL], privacy_url: 'https://ana.example.com/p', data_note: 'None', permissions: ['android.permission.INTERNET'], website: 'javascript:alert(1)' });
    if (rpc === 'store_app_report') { store.reported = b; return ok(route, null); }
    if (admin && req.headers().authorization !== 'Bearer admin-jwt') return ok(route, { message: 'Admins only' }, 403);
    if (rpc === 'store_developers_admin') return ok(route, [{ user_id: ID, developer_name: 'Ana Apps', contact_email: 'ana@example.com', about: 'x', status: 'pending', updated_at: 't', username: 'ana', website: null }]);
    if (rpc === 'store_publish_queue') return ok(route, [{ id: ID, developer_name: 'Ana Apps', developer_status: 'approved', app_name: 'Notes', version: '1.0', status: 'pending', claimed_sha256: APK_SHA, icon: PIXEL, shots: [PIXEL, PIXEL], about: 'x', summary: 'y', listed: false, downloads: 0, reports: [], updated_at: 't', package_name: null, privacy_url: 'https://ana.example.com/p' }]);
    return ok(route, null);
  });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => { errors.push('dialog ' + d.message()); d.dismiss(); });
  await page.goto(SITE + address);
  return { ctx, page, errors };
}
{
  const { ctx, page, errors } = await open('/store.html#apps');
  await page.waitForSelector('.view[data-view=apps] .community li');
  check('listed app shows on Apps, its name as plain text', (await page.locator('.view[data-view=apps] .community .app-name').innerText()).startsWith('<img'));
  await page.screenshot({ path: `${OUT}/community-1.png` });
  await page.click('.view[data-view=apps] .community li a');
  await page.waitForSelector('.listing .shots img');
  check('detail page: text stays text, unsafe link left out', (await page.locator('.listing').innerText()).includes('Keeps <b>notes</b>.') && await page.locator('.listing a[href^="javascript"]').count() === 0);
  await page.screenshot({ path: `${OUT}/community-2.png` });
  const download = page.waitForEvent('download');
  await page.click('.listing .primary .btn'); await download;
  check('download asked for through the function', store.got === 1);
  await page.click('.listing details summary >> text=Report this app'); await page.fill('.listing textarea', 'It crashes'); await page.click('.listing form button');
  await page.waitForSelector('.listing >> text=Aurora will look at it');
  check('report sent', store.reported.p_reason === 'It crashes' && /^[0-9a-f-]{36}$/.test(store.reported.p_visitor));
  await page.click('.listing .close');
  check('closing returns to Apps', await page.evaluate(() => location.hash === '#apps' && !document.querySelector('.listing').open));
  await page.click('.dock a[data-tab=search]'); await page.fill('.search input', 'notes');
  check('found by search', await page.locator('.view[data-view=search] .community li').count() === 1);
  check('public store: no script errors', !errors.length, errors.join());
  await ctx.close();
}
{
  const session = Buffer.from(JSON.stringify({ access_token: 'admin-jwt', refresh_token: 'r' })).toString('base64url');
  const { ctx, page, errors } = await open(`/admin/store.html#hub-session=${session}`, true);
  await page.waitForSelector('#apps .card');
  check('the session is taken out of the address', !page.url().includes('hub-session'));
  const approve = page.locator('#apps button', { hasText: 'Approve and publish' });
  check('cannot publish before the file is checked', await approve.isDisabled());
  await page.click('#apps button >> text=Check the file');
  await page.waitForSelector('#apps .checked dl');
  check('file read in the browser', (await page.locator('#apps .checked').innerText()).includes(APK_SHA));
  await page.screenshot({ path: `${OUT}/admin.png`, fullPage: true });
  await approve.click();
  await page.waitForTimeout(500);
  check('publish carries what was read', store.published?.sha256 === APK_SHA && store.published.package && store.published.versionCode === 1, JSON.stringify(store.published));
  check('review page: no script errors', !errors.length, errors.join());
  await ctx.close();
}
await browser.close(); console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
