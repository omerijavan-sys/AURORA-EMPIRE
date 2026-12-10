// Google sign-in, forgot password, new password from the email link, Settings, data saver, share and Explore.
import path from 'node:path';
import { chromium, serve, login, fakeSupabase, watchErrors, ok, summary, ME, SHOTS, SUPABASE } from './harness.mjs';

const site = await serve();
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: site.url });
let page = await ctx.newPage();
let errors = watchErrors(page);
let db = await fakeSupabase(page);

/* ---------- Logged out: Google and forgot password ---------- */
await page.goto(`${site.url}/elite/`);
await page.waitForSelector('#authForm');
const href = await page.getAttribute('#google', 'href');
const g = new URL(href);
ok(g.origin === SUPABASE && g.pathname === '/auth/v1/authorize' && g.searchParams.get('provider') === 'google', `Google button goes to Google sign-in: ${href.slice(0, 80)}`);
ok(new URL(g.searchParams.get('redirect_to')).pathname === '/elite/', 'Google comes back to Elite');
ok(await page.isVisible('#google') && /Continue with Google/.test(await page.textContent('#google')), 'Google button shows on the login screen');
await page.screenshot({ path: path.join(SHOTS, 'account-login.png') });

await page.click('#forgot');
await page.click('#forgotForm button');
ok(/valid email/.test(await page.textContent('#fErr')), 'forgot: checks the email');
await page.fill('#forgotForm input', 'someone@example.com');
await page.click('#forgotForm button');
await page.waitForSelector('#toLogin');
const rec = db.log.find(l => l.path === '/auth/v1/recover');
ok(rec && JSON.parse(rec.body).email === 'someone@example.com' && /redirect_to=.*\/elite\//.test(rec.q), 'forgot: asks for the reset email, coming back to Elite');
await page.click('#toLogin');
await page.waitForSelector('#authForm');

// Cancelled Google sign-in shows a message
await page.goto(`${site.url}/elite/#error=access_denied&error_description=User+cancelled`);
await page.waitForSelector('#authForm');
ok(/cancelled/.test(await page.textContent('#authErr')), 'cancelled Google sign-in is explained');

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = `x.${b64({ sub: ME, email: 'me@example.com', exp: Math.floor(Date.now() / 1000) + 3600 })}.y`;

// The Android app brings Google back into the page that is already open: only the hash changes, with no reload
await page.goto(`${site.url}/elite/`);
await page.waitForSelector('#authForm');
await page.evaluate(t => { location.hash = `access_token=${t}&refresh_token=r&expires_in=3600&token_type=bearer`; }, jwt);
await page.waitForSelector('body.in');
ok(await page.evaluate(() => !!JSON.parse(localStorage.getItem('elite:session'))?.access_token), 'Google sign-in handed back to the open page signs in');
ok(!/access_token/.test(await page.evaluate(() => location.href)), 'Google sign-in: the token is removed from the address bar');
await page.evaluate(() => { localStorage.removeItem('elite:session'); });
await page.goto('about:blank');

// The email link signs in and opens "New password"
await page.goto('about:blank');
await page.goto(`${site.url}/elite/#access_token=${jwt}&refresh_token=r&expires_in=3600&type=recovery`);
await page.waitForSelector('#pwForm');
ok(!/access_token/.test(await page.evaluate(() => location.href)), 'the token is removed from the address bar');
await page.fill('#pwForm input[name=pw]', 'abc');
await page.click('#pwForm button');
ok(/at least 6/.test(await page.textContent('#pwErr')), 'new password: too short');
await page.fill('#pwForm input[name=pw]', 'secret123');
await page.fill('#pwForm input[name=pw2]', 'secret124');
await page.click('#pwForm button');
ok(/different/.test(await page.textContent('#pwErr')), 'new password: must match');
await page.fill('#pwForm input[name=pw2]', 'secret123');
await page.click('#pwForm button');
await page.waitForFunction(() => /Password saved/.test(document.getElementById('main').innerText));
const put = db.log.find(l => l.m === 'PUT' && l.path === '/auth/v1/user');
ok(put && JSON.parse(put.body).password === 'secret123', 'new password saved');
ok(errors.length === 0, `logged out: no errors ${errors.join(' | ')}`);
await page.close();

/* ---------- Signed in: Settings, data saver, share, Explore ---------- */
page = await ctx.newPage();
errors = watchErrors(page);
await login(page);
db = await fakeSupabase(page);
await page.goto(`${site.url}/elite/#/profile`);
await page.click('#main a[href="#/settings"]');
await page.waitForSelector('.prefs');
ok(/me@example.com/.test(await page.textContent('.prefs')), 'settings: shows the email');
const more = await page.locator('.prefs a[target=_blank]').evaluateAll(as => as.map(a => a.href));
ok(['/live/new', '/movies', '/meet', '/bots'].every(p => more.some(h => h.endsWith(p))), 'settings: links to the rest of PrimeGram X');
ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'settings fits 320 px');
await page.screenshot({ path: path.join(SHOTS, 'account-settings.png'), fullPage: true });

// Data saver on: photos wait for a tap
await page.check('#saver');
ok(await page.evaluate(() => localStorage.getItem('elite:data-saver')) === '1', 'data saver remembered');
const photoGets = () => db.log.filter(l => l.path.startsWith('/storage/v1/object/public/') && l.path.endsWith('.jpg')).length;
const before = photoGets();
await page.goto('about:blank');
await page.goto(`${site.url}/elite/#/feed`);
await page.waitForSelector('.post[data-id=post-multi]');
await page.waitForTimeout(500);
ok(photoGets() === before, `data saver: no photos downloaded by themselves (${photoGets() - before})`);
ok(await page.locator('.post[data-id=post-video] .media.video img').count() === 0, 'data saver: no video cover');
await page.click('.post[data-id=post-multi] .tapall');
await page.waitForFunction(() => document.querySelector('.post[data-id=post-multi] .slide img')?.complete);
ok(photoGets() > before, 'data saver: a tap loads the photos');
await page.screenshot({ path: path.join(SHOTS, 'account-saver.png') });

// Share copies the link (no share sheet here)
await page.evaluate(() => { delete Navigator.prototype.share; });
await page.click('.post[data-id=post-multi] .share');
await page.waitForSelector('#toast:not([hidden])');
ok(await page.textContent('#toast') === 'Link copied', 'share: says the link was copied');
ok((await page.evaluate(() => navigator.clipboard.readText())).endsWith('/elite/#/p/post-multi'), 'share: copies the post link');

// Data saver off again
await page.evaluate(() => localStorage.removeItem('elite:data-saver'));

// Explore before typing in Search
await page.goto(`${site.url}/elite/#/search`);
await page.waitForFunction(() => document.getElementById('results') && !/Loading…/.test(document.getElementById('results').innerText));
const text = await page.textContent('#results');
ok(/Explore/.test(text) && (await page.locator('#results .grid .tile').count()) === 2, 'search: Explore shows recent photos and videos');
ok(!/Suggested/.test(text), 'search: people I already follow are not suggested');
await page.screenshot({ path: path.join(SHOTS, 'account-explore.png') });

ok(db.unknown.length === 0, `only asks the database for things it has ${db.unknown.join(' | ')}`);
ok(errors.length === 0, `signed in: no errors ${errors.join(' | ')}`);
summary('account');
await browser.close(); site.close();
