// The sign-in page (/ai/signin/) and opening the app after it, with the website's own files. Google and the accounts server are stubbed.
// Build the website version first (build-web.sh). node tests/opening.mjs
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { check, results } from './lib.mjs';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const root = process.env.ROOT ?? fileURLToPath(new URL('../../..', import.meta.url)), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const site = createServer((q, r) => {
  const path = q.url.split('?')[0];
  if (path.startsWith('/api/')) return r.writeHead(200, { 'content-type': 'application/json' }).end('{"groq":true}');
  let file = join(root, path);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) return r.writeHead(404).end();
  const type = TYPES[extname(file)];
  r.writeHead(200, { 'content-type': type ?? 'application/octet-stream', ...(type ? { 'content-encoding': 'gzip' } : {}) }).end(type ? gzipSync(readFileSync(file)) : readFileSync(file));
}).listen(0);
await new Promise((r) => site.once('listening', r));
const base = `http://localhost:${site.address().port}`, H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
const key = { token: 'k'.repeat(40), profile: { username: 'amina', display_name: 'Amina 😀' }, expires_at: new Date(Date.now() + 9e8).toISOString() };
const account = { plan: 'free', admin: false, expires_at: null, limit: 2, used: 0, left: 2, resets_at: new Date(Date.now() + 9e6).toISOString(), width: 720, watermark: true, series: false, all_places: false, banned: false, profile: { name: 'Amina', username: 'amina', avatar: null }, subscription: null };
const browser = await chromium.launch();

/** A phone of its own. drop: how many answers of the accounts server get lost. */
async function phone({ drop = 0, pending = true, slow = false, refuse = false } = {}) {
  const context = await browser.newContext({ ...devices['Pixel 7'] }), page = await context.newPage(), asked = [], got = [], errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => got.push(r.url()));
  await context.route('**/auth/v1/authorize**', (r) => { asked.push(r.request().url()); return r.fulfill({ contentType: 'text/html', body: '<h1>Google</h1>' }); });
  await context.route(/supabase\.co\/(rest|functions|auth\/v1\/token)/, async (r) => {
    const q = r.request(), u = q.url(), json = (body, status = 200) => r.fulfill({ status, headers: H, json: body });
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    if (u.includes('video-app')) return json({ account });
    asked.push(u.split('/').pop());
    if (slow) await new Promise((f) => setTimeout(f, slow === true ? 700 : slow));
    if (u.includes('/rpc/') && drop-- > 0) return r.abort('connectionreset');
    if (refuse) return json({ message: 'JWT expired' }, 401);
    if (u.includes('token?')) return q.postDataJSON().password === 'right-one' ? json({ access_token: 'jwt' }) : json({ msg: 'Invalid login credentials' }, 400);
    if (u.includes('connect_exchange')) return json(q.postDataJSON().p_verifier ? key : null);
    return json('one-time-code');
  });
  await page.goto(`${base}/terms.html`);
  if (pending) await page.evaluate(() => localStorage.setItem('ai:signin', JSON.stringify({ verifier: 'v', challenge: 'c', state: 's', at: Date.now(), back: 'blocktown', from: location.origin, google: true })));
  got.length = 0;
  return { context, page, asked, got, errors, say: () => page.locator('#go').innerText(), done: () => context.close() };
}
const BACK = '/ai/signin/?return=blocktown', ANSWER = '#access_token=jwt&token_type=bearer&sb=';

async function google() {
  const p = await phone();
  await p.page.goto(`${base}/blocktown/`);
  await p.page.getByRole('button', { name: 'Continue with Google' }).first().click();
  await p.page.waitForURL(/authorize/);
  const to = new URL(new URL(p.page.url()).searchParams.get('redirect_to'));
  check(to.pathname === '/ai/signin/' && to.searchParams.get('return') === 'blocktown', `Google returns to the sign-in page: ${to.pathname}${to.search}`);
  p.got.length = 0;
  await p.page.goto(`${base}${BACK}&from=${encodeURIComponent(base)}${ANSWER}`);
  // The page keeps the secret of the sign-in per site; here it was started on this same site.
  await p.page.waitForURL(/\/blocktown\/$/, { timeout: 15_000 });
  await p.page.waitForFunction(() => !!localStorage.getItem('ae:account'));
  await p.page.locator('.settings').waitFor({ timeout: 15_000 });
  await p.page.locator('.who').first().waitFor({ timeout: 15_000 });
  const ai = p.got.filter((u) => new URL(u).pathname.startsWith('/ai/') && !u.includes('/ai/signin/'));
  check(ai.length === 0, `nothing of Aurora AI is loaded on the way (${ai.join(', ') || 'none'})`);
  check(!/access_token|ae-account/.test(p.page.url()) && !(await p.page.evaluate(() => localStorage.getItem('ai:signin') || sessionStorage.getItem('ae:arriving'))), 'neither the answer nor the secret stays behind');
  check((await p.page.evaluate(() => JSON.parse(localStorage.getItem('ae:account')).profile.display_name)) === 'Amina 😀', 'signed in as the right person');
  check(p.errors.length === 0, `no page errors ${p.errors.join('; ')}`);
  await p.done();
}

async function trouble() {
  let p = await phone({ drop: 2 });
  await p.page.goto(`${base}${BACK}${ANSWER}`);
  await p.page.waitForFunction(() => !!localStorage.getItem('ae:account'), null, { timeout: 25_000 });
  check(p.asked.filter((x) => x === 'connect_approve').length === 3, 'two lost connections: it tries again by itself and signs in');
  await p.done();
  p = await phone({ drop: 3 });
  await p.page.goto(`${base}${BACK}${ANSWER}`);
  await p.page.getByRole('heading', { name: 'We cannot reach your account' }).waitFor({ timeout: 25_000 });
  check(/connection dropped/.test(await p.page.locator('body').innerText()), 'no connection at all: it says so');
  await p.page.getByRole('button', { name: 'Try again' }).click(); await p.page.waitForFunction(() => !!localStorage.getItem('ae:account'));
  await p.page.locator('.settings').waitFor();
  check(true, 'and one tap finishes the sign-in, without going back to Google');
  await p.done();
  p = await phone({ refuse: true });
  await p.page.goto(`${base}${BACK}${ANSWER}`);
  await p.page.getByRole('button', { name: 'Continue with Google' }).first().waitFor({ timeout: 15_000 });
  check(p.asked.length === 1 && !(await p.page.evaluate(() => sessionStorage.getItem('ae:arriving'))), 'refused by the server: it asks to sign in again, and does not try in vain');
  await p.done();
  p = await phone();
  await p.page.goto(`${base}${BACK}&error=access_denied#error=access_denied&error_description=x&sb=`);
  check(/cancelled/.test(await p.say()), 'cancelled at Google: it says so');
  await p.done();
  p = await phone({ pending: false });
  await p.page.goto(`${base}${BACK}${ANSWER}`);
  check(/started in another browser/.test(await p.say()) && !p.asked.length, 'an answer nobody here asked for is not used');
  await p.page.goto(`${base}/ai/signin/?return=https://evil.example&from=https://evil.example`);
  check((await p.page.locator('#back').getAttribute('href')) === `${base}/?skip=1`, 'an address in the link is never followed');
  await p.page.goto(`${base}/ai/signin/?return=constructor`);
  check((await p.page.locator('#back').getAttribute('href')) === `${base}/?skip=1`, 'nor a made-up name');
  await p.done();
}

async function others() {
  const p = await phone({ pending: false });
  await p.page.goto(`${base}/ai/signin/?return=blocktown`);
  await p.page.fill('#email', 'a@example.com'); await p.page.fill('#pass', 'wrong-one'); await p.page.locator('#enter').click();
  await p.page.getByText('don’t match an account').waitFor();
  await p.page.fill('#pass', 'right-one'); await p.page.locator('#enter').click();
  await p.page.waitForURL(/\/blocktown\//);
  check(true, 'email works there too, after a wrong password');
  // The Android app: straight to Google, then back to the app only.
  await p.page.goto(`${base}/ai/signin/?return=blocktown-app&go=google`);
  await p.page.waitForURL(/authorize/);
  check(/return%3Dblocktown-app|return=blocktown-app/.test(decodeURIComponent(p.page.url())), 'the Android app goes straight to Google');
  await p.page.goto(`${base}/ai/signin/?return=blocktown-app${ANSWER}`);
  await p.page.locator('#open').waitFor();
  const link = await p.page.locator('#open').getAttribute('href');
  check(link.startsWith('intent://auth?account=') && link.endsWith('#Intent;scheme=blocktown;package=ke.co.primegramx.blocktown;end'), 'and the key goes back to that app only');
  await p.done();
}

/** Signing in by email on a slow phone: 700 kbit/s, 300 ms away, a processor four times slower. */
async function speed() {
  const p = await phone({ pending: false, slow: true }), cdp = await p.context.newCDPSession(p.page);
  await p.page.goto(`${base}/blocktown/`);
  await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 300, downloadThroughput: 87_500, uploadThroughput: 40_000 }); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await p.page.getByRole('button', { name: 'Use email instead' }).first().click();
  await p.page.fill('#ae-signin input[type=email]', 'a@example.com'); await p.page.fill('#ae-signin input[type=password]', 'right-one');
  await p.page.waitForTimeout(6000); // typing
  const began = Date.now();
  await p.page.locator('#ae-signin button[type=submit]').click();
  check(await p.page.getByRole('button', { name: 'Signing in…' }).isVisible(), 'the button says that it is signing in');
  await p.page.locator('.settings').waitFor({ timeout: 40_000 });
  const took = (Date.now() - began) / 1000;
  check(took < 6, `the app is open ${took.toFixed(1)} s after signing in on a slow phone (was 22 s)`);
  const wait = await p.page.evaluate(() => new Promise((r) => { const t = performance.now(); setTimeout(() => r(performance.now() - t), 0); }));
  check(wait < 500, `and answers at once (${wait.toFixed(0)} ms)`);
  await p.page.screenshot({ path: `${process.env.OUT || 'test-output'}/signed-in.png` });
  await p.done();
}

/** Coming back from Google on a bad connection: 250 kbit/s, every answer more than half a second away, nothing kept from before. */
async function back() {
  const p = await phone({ slow: 1500 }), cdp = await p.context.newCDPSession(p.page);
  await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 600, downloadThroughput: 31_000, uploadThroughput: 15_000 });
  const began = Date.now(), took = () => (Date.now() - began) / 1000;
  await p.page.goto(`${base}${BACK}${ANSWER}`, { waitUntil: 'commit' });
  await p.page.waitForURL(/\/blocktown\//, { timeout: 60_000, waitUntil: 'commit' });
  const left = took();
  await p.page.locator('.settings').waitFor({ timeout: 60_000 }); const open = took();
  await p.page.locator('.who, .badge').first().waitFor({ timeout: 40_000 }).catch(async (e) => { console.log(p.asked, p.got.slice(-14), p.errors, (await p.page.locator('body').innerText()).slice(0, 300)); throw e; }); const known = took();
  const engine = p.got.findIndex((u) => /engine-/.test(u)), account = p.got.findIndex((u) => /video-app/.test(u));
  console.log(`  "Signing you in" page gone after ${left.toFixed(1)} s, interface after ${open.toFixed(1)} s, account after ${known.toFixed(1)} s`);
  check(left < 4, 'the spinner page is gone within 4 s on a bad connection');
  check(open < 12, 'and the interface is there within 12 s, with nothing kept from before');
  check(account >= 0 && (engine < 0 || engine > account), 'the account is asked for before the big files');
  await p.done();
}

const parts = { google, trouble, others, speed, back }, part = process.env.PART;
try { if (part) await parts[part](); else { await Promise.all([google(), trouble(), others()]); await speed(); await back(); } } catch (e) { check(false, e.stack); }
await browser.close(); site.close();
process.exit(results.failed ? 1 : 0);
