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
await browser.close(); console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
