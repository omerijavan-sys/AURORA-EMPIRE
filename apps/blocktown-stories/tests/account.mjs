// Signing in, the free limit, the upgrade window, paying, the account page and the admin panel, in a real browser on a phone's
// screen. The website's server, the video-app function and the database are the real ones; Google, Paystack and the voice are not.
// Start the backend first (see backend/test/video_app.test.mjs, SERVE=8790), then: node tests/account.mjs. PART=person or PART=admin runs one half; PANEL=only leaves out the admin's six videos
import { check, download, inspect, out, results, session, sleep, start, pick } from './lib.mjs';

const BACK = process.env.BACKEND || 'http://127.0.0.1:8790';
const test = (what, body) => fetch(`${BACK}/test/${what}`, { method: 'POST', body: JSON.stringify(body ?? {}) }).then((r) => r.json());
const sql = (q) => test('sql', { q });
const people = await test('people');
const app = await start({ port: Number(process.env.PORT || 8803), live: true, accounts: BACK });
const { page, context } = app;
const button = (name) => page.getByRole('button', { name, exact: true });
const shot = (name, more = {}) => page.screenshot({ path: `${out}/acc-${name}.png`, ...more });
const enter = async (who, name) => { await page.evaluate((s) => localStorage.setItem('ae:account', s), session(who.token, name)); await page.reload(); };
const script = (n) => `Leo: In this town, lying grows your nose!\nMia: Leo! Your nose hit my ball!\nLeo: I never touched that ball number ${n}!\nMia: Then who opened that door?`;
await page.setViewportSize({ width: 390, height: 844 });

// The paid pages of others.
await context.route('https://checkout.paystack.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<h1>Paystack</h1>' }));
await context.route('**/auth/v1/authorize**', (r) => r.fulfill({ contentType: 'text/html', body: '<h1>Google</h1>' }));

/** The voice service. The gate before it is the real one, so the server is asked first with silent: true. */

await page.route('**/api/tts', async (r) => {
  const body = r.request().postDataJSON();
  if (body.silent) return r.fallback();
  const res = await r.fetch({ postData: JSON.stringify({ ...body, silent: true }) });
  if (!res.ok()) return r.fulfill({ response: res });
  const { ticket } = await res.json(), rate = 24000, wav = Buffer.alloc(44 + rate * 2 * 4);
  wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(rate * 8, 40);
  for (let i = 0; i < rate * 4; i++) wav.writeInt16LE(Math.round(Math.sin(i / 12) * 6000), 44 + i * 2);
  await r.fulfill({ json: { audio: wav.toString('base64'), words: [], duration: 4, estimated: true, voice: body.voice, ticket } });
});
const paste = async (n) => {
  await button('Paste whole script').click();
  if (!(await button('Hide the words').isVisible())) await page.locator('.peek').click();
  if (await button('Edit as text').isVisible()) await button('Edit as text').click();
  await page.fill('#script', script(n));
};
/** Presses Export video and waits until the film is being drawn, or for the upgrade window. */
const generate = async () => {
  await page.locator('#export').click();
  const next = page.locator('.exporting, .window, .notice.error').first();
  await next.waitFor({ timeout: 60_000 });
  const trouble = page.locator('.notice.error p').first();
  if (await button('Make it anyway').isVisible()) { await button('Make it anyway').click(); await page.locator('.exporting, .window').first().waitFor({ timeout: 60_000 }); }
  else if (await trouble.isVisible()) throw new Error(`The app says: ${await trouble.textContent()}`);
};
const stopExport = async () => { await page.waitForFunction(() => /Frame [1-9]/.test(document.querySelector('.exporting')?.textContent ?? ''), null, { timeout: 90_000 }); await button('Cancel').click(); await page.locator('.exporting').waitFor({ state: 'detached' }); };
const left = () => page.locator('.who small').textContent();

async function person() {
  // ---------------------------------------------------------------- visitors
  await page.goto(app.url);
  await button('Continue with Google').waitFor();
  check(await page.getByRole('heading', { name: 'Prices' }).isVisible() && (await page.locator('.examples video').count()) >= 1 && !(await page.getByRole('button', { name: 'Generate Video' }).count()), 'logged out: the front page with examples and prices, no studio');
  check(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'the front page fits a phone');
  await shot('landing', { fullPage: true });
  await button('Weekly').click(); check(await page.getByText('KES 299').isVisible(), 'weekly prices');
  await button('Monthly').click(); check(await page.getByText('KES 799').isVisible() && await page.getByText('KES 1,499').isVisible(), 'monthly prices');
  const open = await page.evaluate(() => Promise.all(['script', 'episode', 'direct', 'tts'].map((x) => fetch(`/api/${x}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"idea":"x","script":"a b c d"}' }).then((r) => r.status))));
  check(open.every((s) => s === 401), `without signing in every paid route answers 401 (${open})`);
  await page.goto(`${app.url}admin`); check(await button('Continue with Google').isVisible(), '/admin asks visitors to sign in');
  await page.goto(app.url); await button('Continue with Google').click(); await page.waitForURL(/auth\/v1\/authorize/);
  const to = new URL(page.url()); check(to.searchParams.get('provider') === 'google' && to.searchParams.get('redirect_to').includes('/ai/signin/?return=blocktown'), 'one tap goes to Google, and comes back to BlockTown');

  // ---------------------------------------------------------------- a free person
  await page.goto(app.url); await enter(people.free, 'Amina');
  await page.locator('.who').waitFor(); await page.waitForFunction(() => /videos left/.test(document.querySelector('.who small')?.textContent ?? ''));
  check((await left()) === '2/2 free videos left today', `header: ${await left()}`);
  await sleep(2500); await shot('studio');
  await paste(1); await button('Preview only').click();
  await page.locator('.bar.playing, .notice.error').first().waitFor({ timeout: 60_000 });
  if (await button('Make it anyway').isVisible()) { await button('Make it anyway').click(); await page.locator('.bar.playing').waitFor({ timeout: 60_000 }); }
  await sleep(800); await shot('preview'); await button('Stop').click();
  check((await left()) === '2/2 free videos left today', 'a preview is free');
  await generate(); check(/^1\/2/.test(await left()), `a video counts when it starts: ${await left()}`);
  await page.locator('.exports .toast').waitFor({ timeout: 400_000 });
  const file = await download(page, page.locator('a.download')); inspect(file, { width: 720, name: 'free video' });
  await sleep(500); check((await sql(`select status from video_generations where user_id = '${people.free.id}'`))[0].status === 'done', 'the server knows it was finished');
  await page.reload(); await page.locator('.who').waitFor(); await page.waitForFunction(() => /1\/2/.test(document.querySelector('.who small')?.textContent ?? ''));
  check(true, 'refreshing changes nothing: 1/2');

  // Our fault: given back.
  await paste(2);
  await page.route('**/film.worker*.js', (r) => r.fulfill({ contentType: 'text/javascript', body: `onmessage = () => { postMessage({ type: 'progress', done: 3, total: 100 }); postMessage({ type: 'failed', message: 'The encoder broke.', reason: 'other' }); }` }));
  await page.locator('#export').click(); await button('Make it anyway').click();
  await page.getByText('That was our fault. This video does not count.').waitFor({ timeout: 30_000 });
  await page.waitForFunction(() => /1\/2/.test(document.querySelector('.who small')?.textContent ?? '')); check(true, 'a failed export is given back: 1/2 again');
  await shot('failed'); await page.unroute('**/film.worker*.js'); await page.reload(); await page.locator('.who').waitFor();

  await generate(); await stopExport(); check(/^0\/2/.test(await left()), 'the second video: 0/2');
  await generate(); check(!(await page.locator('.window').count()), 'the same script again, after cancelling, is still the same video'); await stopExport();
  await paste(3); await generate();
  const box = page.locator('.window');
  check(await box.isVisible() && /That was all for today/.test(await box.textContent()) && !(await page.locator('.notice.error').count()), 'TEST 1: the third video opens the upgrade window, not an error');
  await sleep(300); await shot('upgrade'); await button('Close').click();
  await pick(page, 'size', '1080p'); check(/1080p comes with Creator/.test(await box.textContent()) && /720p/.test(await page.locator('#set-size .line').textContent()), '1080p is locked'); await button('Close').click();

  // Faking it in the page changes nothing on the server.
  const fake = await page.evaluate(async (token) => {
    const h = { 'content-type': 'application/json', authorization: `Bearer ${token}` }, post = (path, body) => fetch(path, { method: 'POST', headers: h, body: JSON.stringify(body) }).then(async (r) => [r.status, (await r.json()).code]);
    const adminCall = await fetch('https://nrtvvddlnreqskzqksss.supabase.co/functions/v1/video-app', { method: 'POST', body: JSON.stringify({ action: 'admin', what: 'grant', args: { plan: 'studio', days: 99 }, token }) }).then(async (r) => [r.status, (await r.json()).code]);
    return [await post('/api/tts', { script: 'a brand new script for free', plan: 'studio', admin: true, silent: true }), await post('/api/episode', { brief: { mode: 'next', part: 2, rule: 'x y z', cast: [], past: [] } }), adminCall];
  }, people.free.token);
  check(JSON.stringify(fake) === '[[402,"limit"],[402,"plan"],[403,"forbidden"]]' || JSON.stringify(fake) === '[[402,"limit"],[402,"limit"],[403,"forbidden"]]', `TEST 6: asking the server directly: ${JSON.stringify(fake)}`);
  await page.goto(`${app.url}admin`); await page.getByRole('heading', { name: '403: admins only' }).waitFor(); check(true, 'TEST 6: /admin shows 403 to a normal account'); await shot('403');

  // ---------------------------------------------------------------- paying
  await page.goto(`${app.url}pricing`); await button('Get Creator').click(); await shot('pay'); await page.getByRole('button', { name: /M-PESA/ }).click(); await page.waitForURL(/checkout\.paystack/);
  const reference = page.url().split('/').pop();
  await page.goto(`${app.url}payment?reference=${reference}`); await page.getByRole('heading', { name: 'Checking your payment…' }).waitFor();
  await sleep(1500); check((await sql(`select plan from video_profiles where user_id = '${people.free.id}'`))[0].plan === 'free', 'coming back from Paystack turns nothing on by itself'); await shot('checking');
  await test('pay', { reference });
  await page.getByRole('heading', { name: /Your plan is on/ }).waitFor({ timeout: 20_000 }); await shot('paid'); check(true, 'TEST 3: Paystack says paid, the plan is on');
  await button('Make a video').click(); await page.waitForFunction(() => /\/30 videos left/.test(document.querySelector('.who small')?.textContent ?? '')); check(true, `header: ${await left()}`);
  await pick(page, 'size', '1080p'); check(/1080p/.test(await page.locator('#set-size .line').textContent()), '1080p is open now');
  await paste(3); await generate(); check(!(await page.locator('.window').count()), 'the blocked video works now'); await stopExport();
  await page.locator('.face').click(); await button('Account and payments').click(); await page.getByText('KES 799').first().waitFor(); await sleep(500); await shot('account', { fullPage: true });
  check(/until/.test(await page.locator('.plan').textContent()) && (await page.locator('.list li').count()) >= 4, 'account page: plan, end date, payments and videos');
  for (const [status, title] of [['failed', 'The payment did not go through'], ['cancelled', 'Payment cancelled']]) {
    await page.goto(`${app.url}pricing`); await button('Add more time').click(); await page.getByRole('button', { name: /M-PESA/ }).click(); await page.waitForURL(/checkout\.paystack/);
    const ref = page.url().split('/').pop(); if (status === 'failed') await test('pay', { reference: ref, status });
    await page.goto(`${app.url}payment?reference=${ref}${status === 'cancelled' ? '&cancelled=1' : ''}`); await page.getByRole('heading', { name: title }).waitFor(); await shot(status); check(true, `payment page: ${title}`);
  }
  await sql(`update video_profiles set plan_expires_at = now() - interval '1 minute' where user_id = '${people.free.id}'`);
  await page.goto(app.url); await page.waitForFunction(() => /\/2 free/.test(document.querySelector('.who small')?.textContent ?? '')); check(true, `TEST 4: after the end of the plan: ${await left()}`);
  await page.goto(`${app.url}account`); await page.getByText(/Your plan ended on/).waitFor(); check(true, 'the account page says the plan ended');
  await sql(`update video_profiles set banned_at = now() where user_id = '${people.free.id}'`); await page.goto(app.url); await page.getByRole('heading', { name: 'This account cannot make videos' }).waitFor(); check(true, 'a banned account sees why');
  await sql(`update video_profiles set banned_at = null where user_id = '${people.free.id}'`);

}

async function admin() {
  await page.goto(app.url);
  await sql(`insert into video_generations (user_id, title, status, plan, day, content_hash, error, refunded, finished_at) values ('${people.sam.id}', 'Broken one', 'failed', 'free', current_date, 'x', 'The encoder broke.', true, now()) returning id`);
  await enter(people.boss, 'Boss'); await page.waitForFunction(() => /No limits/.test(document.querySelector('.who small')?.textContent ?? ''));
  if (process.env.PANEL !== 'only') {
    await pick(page, 'size', '1080p');
    for (let n = 10; n < 16; n++) { await paste(n); await generate(); if (await page.locator('.window').count()) { check(false, `the admin was blocked at ${n - 9}`); break; } if (n < 15) await stopExport(); }
    await page.locator('.exports .toast').waitFor({ timeout: 600_000 });
    inspect(await download(page, page.locator('a.download')), { width: 1080, name: 'TEST 2: sixth video of the admin' });
  }
  await page.locator('.face').click(); await page.locator('.menu').getByText('Admin').click(); await page.getByRole('heading', { name: 'People', exact: true }).waitFor(); await sleep(600); await shot('admin', { fullPage: true });
  await page.getByLabel('Search people').fill('sam'); await button('Search').click(); await page.locator('.people', { hasText: 'Sam@example.com' }).waitFor(); await page.waitForFunction(() => document.querySelectorAll('.people li').length === 1);
  page.once('dialog', (d) => d.accept('7')); await button('Give Studio').click(); await page.locator('.people .badge.studio').waitFor(); check(true, 'admin: gives somebody Studio for 7 days');
  page.once('dialog', (d) => d.accept()); await button('Take plan away').click(); await page.locator('.people .badge.free').waitFor(); check(true, 'admin: takes it away');
  page.once('dialog', (d) => d.accept('spam')); await button('Ban').click(); await button('Unban').waitFor(); await button('Unban').click(); await button('Ban').waitFor(); check(true, 'admin: bans and unbans');
  await button('Show').click(); await page.getByText('The encoder broke.').first().waitFor(); check(true, 'admin: failed exports with the reason');
  await page.getByRole('button', { name: /BlockTown Stories/ }).click(); await page.locator('.face').click(); await button('Sign out').click(); await button('Continue with Google').waitFor(); check(true, 'signing out leads to the front page');

}

try {
  if (process.env.PART !== 'admin') await person();
  if (process.env.PART !== 'person') await admin();
  check(app.errors.length === 0, `no page errors ${app.errors.join('; ')}`);
} catch (e) {
  check(false, e.stack);
  await shot('stopped').catch(() => undefined);
  console.log(app.log.slice(-15).join('\n'));
} finally { await app.stop(); }
process.exit(results.failed ? 1 : 0);
