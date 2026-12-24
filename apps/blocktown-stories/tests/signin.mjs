// The whole way through Google and back, on the built website (../../blocktown, /signin.js, /ai/signin/): in a browser, and from the
// Android app, which gets its key by a link. Google and Primegram's sign-in are stood in for. Run ./build-web.sh first.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { ACCOUNTS, check, results, ticket } from './lib.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('../../../', import.meta.url).pathname, SITE = 'https://auroraprime.co.ke';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const file = (path) => { const p = path.replace(/^\/blocktown\/(pricing|account|payment|admin)$/, '/blocktown/'); return readFileSync(join(root, normalize(p.endsWith('/') ? `${p}index.html` : p))); };
const browser = await chromium.launch();
const key = { token: 't'.repeat(43), expires_at: new Date(Date.now() + 9e8).toISOString(), profile: { username: 'wanjiru', display_name: 'Wanjirũ 🎉', avatar_url: null } };

async function visit(userAgent) {
  const context = await browser.newContext(userAgent ? { userAgent } : {}), seen = { google: '' };
  await context.route('**/*', async (r) => {
    const url = new URL(r.request().url()), json = (body) => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, json: body });
    if (r.request().url() === ACCOUNTS) return json({ account: ticket.account });
    if (url.pathname === '/auth/v1/authorize') { seen.google = url.searchParams.get('redirect_to'); return r.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(`${seen.google}#access_token=jwt&token_type=bearer&sb=`)})</script>` }); /* not a 302: that would leave these files for the live site */ }
    if (url.pathname === '/rest/v1/rpc/connect_approve') return json('code');
    if (url.pathname === '/rest/v1/rpc/connect_exchange') return json(key);
    if (url.origin !== SITE) return r.abort();
    try { await r.fulfill({ body: file(url.pathname), contentType: TYPES[extname(url.pathname)] ?? (url.pathname.includes('.') ? 'application/octet-stream' : 'text/html') }); } catch { await r.fulfill({ status: 404, body: '' }); }
  });
  return { page: await context.newPage(), seen };
}

try {
  const { page, seen } = await visit();
  await page.goto(`${SITE}/blocktown/pricing`);
  await page.getByRole('button', { name: 'Get Creator' }).click();
  await page.waitForFunction(() => !!localStorage.getItem('ae:account') && location.pathname.startsWith('/blocktown'), null, { timeout: 20_000 });
  await page.getByRole('heading', { name: 'Plans', exact: true }).waitFor();
  check(new URL(page.url()).pathname === '/blocktown/pricing' && !page.url().includes('ae-account'), `in a browser: signed in, back on the page it started from, and no key in the address (${page.url()})`);
  check(new URL(seen.google).pathname === '/ai/signin/', 'Google returns to the address Supabase allows');

  // The other pages that share the sign-in window.
  for (const place of ['/?skip=1', '/bar/']) {
    const other = await visit();
    await other.page.goto(SITE + place);
    await other.page.evaluate((back) => window.AuroraAccount.signIn(back), place === '/bar/' ? 'bar' : 'home');
    await other.page.getByRole('button', { name: /Continue with Google/ }).click();
    await other.page.waitForFunction(() => !!localStorage.getItem('ae:account'), null, { timeout: 20_000 });
    check(new URL(other.page.url()).pathname === new URL(SITE + place).pathname && /return=(home|bar)/.test(other.seen.google), `${place} still signs in and comes back`);
  }

  // The Android app: opens the phone's browser, which hands the key over by a link only this app receives.
  const app = await visit('Mozilla/5.0 (Linux; Android 14) BlockTownAndroid/1.2');
  await app.page.goto(`${SITE}/blocktown/`);
  const asked = app.page.waitForRequest((q) => q.url().startsWith(`${SITE}/ai/signin/?return=blocktown-app`));
  await app.page.getByRole('button', { name: 'Continue with Google' }).click();
  const address = (await asked).url();
  const phone = await visit();
  await phone.page.goto(address).catch(() => undefined); // it goes on to Google by itself
  const link = phone.page.getByRole('link', { name: 'Open BlockTown Stories' });
  await link.waitFor({ timeout: 20_000 });
  const href = await link.getAttribute('href');
  const [, host, account, scheme, pack] = href.match(/^intent:\/\/(\w+)\?account=([\w-]+)#Intent;scheme=(\w+);package=([\w.]+);end$/) ?? [];
  const manifest = readFileSync(join(root, 'apps/webview-apps/build.py'), 'utf8'), settings = JSON.parse(readFileSync(join(root, 'apps/webview-apps/apps.json'), 'utf8')).blocktown;
  check(manifest.includes(`android:host="${host}"`) && scheme === settings.scheme && pack === settings.package, `the link fits what the app listens to: ${scheme}://${host} for ${pack}`);
  // What MainActivity.signIn does with it, on the page that is already open.
  await app.page.goto(`${SITE}/blocktown/`);
  await app.page.evaluate((a) => { location.hash = `ae-account=${a}`; }, account);
  await app.page.waitForFunction(() => !!localStorage.getItem('ae:account'));
  await app.page.locator('.who').waitFor({ timeout: 30_000 });
  check((await app.page.evaluate(() => JSON.parse(localStorage.getItem('ae:account')).profile.display_name)) === key.profile.display_name && !app.page.url().includes('ae-account'), 'the open app is signed in without loading again');
} catch (e) { check(false, e.stack); }
await browser.close();
process.exit(results.failed ? 1 : 0);
