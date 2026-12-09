// AuraTunes with the backend on, in a real browser, against a pretend Primegram and a pretend database.
//   BASE_PATH=/auratunes NEXT_PUBLIC_AURATUNES_BACKEND=1 npx next build    (writes out/)
//   node test/backend.e2e.mjs out [screenshots-folder]
// With only the first argument it checks the build in that folder; pass --off to check a build with the backend off.
import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(process.argv[2] ?? 'out');
const SHOTS = process.argv[3] && !process.argv[3].startsWith('--') ? path.resolve(process.argv[3]) : null;
const OFF = process.argv.includes('--off');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

const SITE = 'https://aurora-empire.vercel.app';
const OTHER = 'https://auroraprime.co.ke';
const HOME = `${SITE}/auratunes/`;
const BASE = 'https://nrtvvddlnreqskzqksss.supabase.co';
let passed = 0, failed = 0;
const check = (label, ok, extra = '') => { if (ok) passed++; else { failed++; console.log('FAIL', label, extra); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- the pretend database ----------
const b64 = buf => buf.toString('base64').replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const track = (id, title, more = {}) => ({
  id, title, artist: 'Zuri Kamau', verified: true, genre: 'Afrobeats', bpm: 104, key: 'F♯ min', root: 54, mode: 'min', duration: 188,
  plays: 1000, priceKes: 150, isAi: false, featured: false, blurb: 'From the server.', palette: ['#DC2626', '#F59E0B', '#FDE68A'], art: 'sun', seed: 11, ...more,
});
const db = {
  codes: new Map(), sessions: new Map(), saved: [], calls: [], revoked: false, catalogDown: false, refuseSave: false,
  tracks: [
    track('midnight-matatu', 'Midnight Matatu (Live)', { featured: true, plays: 248100 }),
    track('kilimani-nights', 'Kilimani Nights', { artist: 'Wanjiru', genre: 'R&B', plays: 500, art: 'orbs' }),
    track('chrome-mirage', 'Chrome Mirage', { artist: 'Kali.ai', genre: 'Trap', isAi: true, plays: 311000, art: 'grid' }),
    track('broken', 'Broken', { palette: ['red', 'green'] }), // must be left out by the app
  ],
};
const card = { profile: { username: 'ana', display_name: 'Ana Otieno', avatar_url: null, is_verified: true } };
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'apikey, content-type', 'access-control-allow-methods': 'POST' };
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
const refuse = (route, message) => json(route, { code: 'P0001', message }, 400);

function rpcAnswer(route, name, a) {
  db.calls.push({ name, a });
  const who = db.sessions.get(a.p_token);
  switch (name) {
    case 'auratunes_catalog': return db.catalogDown ? json(route, { message: 'down' }, 503) : json(route, db.tracks);
    case 'connect_exchange': {
      const c = db.codes.get(a.p_code); db.codes.delete(a.p_code);
      const ok = c && a.p_app === 'auratunes' && c.challenge === b64(crypto.createHash('sha256').update(a.p_verifier ?? '').digest());
      check('the code is traded with the secret the sign-in started with', ok, JSON.stringify(a));
      if (!ok) return json(route, null);
      const token = b64(crypto.randomBytes(32)); db.sessions.set(token, 'ana');
      return json(route, { ...card, token, expires_at: new Date(Date.now() + 30 * 864e5).toISOString() });
    }
    case 'auratunes_me': return json(route, who && !db.revoked ? { ...card, saved: [...db.saved] } : null);
    case 'auratunes_save': {
      if (!who) return json(route, null);
      if (db.refuseSave && a.p_saved) return refuse(route, 'Your library is full. Remove a few tracks first.');
      db.saved = db.saved.filter(id => id !== a.p_track); if (a.p_saved) db.saved.unshift(a.p_track);
      return json(route, a.p_saved);
    }
    case 'auratunes_play': {
      if (!who) return json(route, null);
      const t = db.tracks.find(x => x.id === a.p_track); t.plays += 1; return json(route, t.plays);
    }
    case 'auratunes_sign_out': db.sessions.delete(a.p_token); return json(route, null);
    default: check(`no unexpected calls (${name})`, false); return json(route, null, 404);
  }
}

// ---------- serving the build ----------
const types = { html: 'text/html', css: 'text/css', js: 'text/javascript', png: 'image/png', woff2: 'font/woff2', txt: 'text/x-component', webmanifest: 'application/manifest+json' };
const fileFor = url => {
  let p = new URL(url).pathname;
  if (!p.startsWith('/auratunes/')) return null;
  p = p.slice('/auratunes'.length); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) return null;
  return { body: fs.readFileSync(f), contentType: types[f.split('.').pop()] || 'application/octet-stream' };
};

const browser = await chromium.launch();
async function open({ ua } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...(ua && { userAgent: ua }) });
  const seen = { connect: [], errors: [] };
  await ctx.route(() => true, async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin === SITE || url.origin === OTHER) {
      const f = fileFor(req.url());
      return f ? route.fulfill({ status: 200, ...f }) : route.fulfill({ status: 404, body: 'no' });
    }
    if (url.origin === 'https://primegramx.co.ke' && url.pathname === '/connect') {
      const q = url.searchParams; seen.connect.push(q);
      if (q.get('channel') === 'android') return route.fulfill({ status: 200, contentType: 'text/html', body: '<p>Primegram</p>' });
      const code = b64(crypto.randomBytes(32)); db.codes.set(code, { challenge: q.get('challenge') });
      const answer = db.cancel ? `error=cancelled&state=${q.get('state')}` : `code=${code}&state=${q.get('state')}`;
      return route.fulfill({ status: 200, contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(`${HOME}#signin&${answer}`)})</script>` });
    }
    if (url.origin === BASE && url.pathname.startsWith('/rest/v1/rpc/')) {
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      check('every call sends the public key', req.headers().apikey === 'sb_publishable_162c4qCCxAvlUjAXeczauw_ir2m2XwI');
      return rpcAnswer(route, url.pathname.split('/').pop(), JSON.parse(req.postData() || '{}'));
    }
    seen.errors.push(`unexpected request ${req.url()}`);
    return route.abort();
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => seen.errors.push(String(e)));
  return { ctx, page, seen };
}
const shot = async (page, name) => { if (SHOTS) { await sleep(900); await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); } };
const calls = name => db.calls.filter(c => c.name === name);
const heart = (page, title) => page.locator('article', { hasText: title }).getByRole('button', { name: /library/ });

if (OFF) {
  // ---------- backend off: nothing changes from step 1 ----------
  const { page, seen, ctx } = await open();
  await page.goto(HOME);
  await page.getByRole('heading', { level: 1, name: 'Midnight Matatu', exact: true }).waitFor();
  await sleep(500);
  check('no sign-in button', await page.getByRole('button', { name: 'Sign in', exact: true }).count() === 0);
  check('the built-in six tracks', await page.locator('article').count() === 6);
  check('no calls to the database', db.calls.length === 0, db.calls.map(c => c.name).join());
  await heart(page, 'Pwani Sunset').click();
  await page.reload(); await page.locator('article').first().waitFor();
  check('a heart is kept on the device', await heart(page, 'Pwani Sunset').getAttribute('aria-pressed') === 'true');
  check('no page errors', seen.errors.length === 0, seen.errors.join('\n'));
  await ctx.close();
} else {
  // ---------- signed out: the server's catalogue, a library on the device ----------
  {
    const { page, seen, ctx } = await open();
    await page.goto(HOME);
    await page.getByRole('heading', { level: 1, name: 'Midnight Matatu (Live)' }).waitFor();
    check('the catalogue comes from the server', await page.locator('article').count() === 3);
    check('a track with bad data is left out', await page.locator('article', { hasText: 'Broken' }).count() === 0);
    check('signed out, there is a Sign in button', await page.getByRole('button', { name: 'Sign in', exact: true }).isVisible());
    await heart(page, 'Kilimani Nights').click();
    check('a heart while signed out stays on the device',
      (await page.evaluate(() => localStorage.getItem('auratunes:saved'))) === '["kilimani-nights"]' && calls('auratunes_save').length === 0);
    await page.locator('article', { hasText: 'Chrome Mirage' }).click();
    await sleep(400);
    check('a play while signed out is not sent', calls('auratunes_play').length === 0);
    await shot(page, 'signed-out');

    // ---------- signing in ----------
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.getByRole('button', { name: 'Account: Ana Otieno' }).waitFor();
    const q = seen.connect.at(-1);
    check('Primegram is asked for AuraTunes on the web', q.get('app') === 'auratunes' && q.get('channel') === 'web'
      && /^[A-Za-z0-9_-]{43}$/.test(q.get('challenge')) && /^[A-Za-z0-9_-]{16,64}$/.test(q.get('state')), q.toString());
    check('the answer is removed from the address', new URL(page.url()).hash === '', page.url());
    await sleep(300);
    check('the device library moved to the account', db.saved.includes('kilimani-nights')
      && (await page.evaluate(() => localStorage.getItem('auratunes:saved'))) === null);
    const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('auratunes:account')));
    check('the key is kept, with only the profile it needs', stored.token && stored.profile.username === 'ana' && !('developer' in stored));
    await page.getByRole('button', { name: 'Account: Ana Otieno' }).click();
    check('the menu shows the name, username and Primegram', await page.getByRole('menu').getByText('@ana').isVisible()
      && await page.getByRole('menu').getByText('Signed in with Primegram').isVisible());
    await shot(page, 'account-menu');
    await page.keyboard.press('Escape');

    // ---------- the library and plays on the account ----------
    await heart(page, 'Chrome Mirage').click();
    await sleep(300);
    check('saving sends the key and the track', calls('auratunes_save').at(-1).a.p_track === 'chrome-mirage'
      && calls('auratunes_save').at(-1).a.p_saved === true && db.sessions.has(calls('auratunes_save').at(-1).a.p_token));
    const before = db.tracks.find(t => t.id === 'kilimani-nights').plays;
    await page.locator('article', { hasText: 'Kilimani Nights' }).click();
    await sleep(400);
    check('a play is counted on the account', calls('auratunes_play').length === 1 && calls('auratunes_play')[0].a.p_track === 'kilimani-nights');
    check('the new count shows', await page.locator('article', { hasText: 'Kilimani Nights' }).getByText(String(before + 1)).count() === 1);
    await page.locator('[aria-label="Audio player"]').getByRole('button', { name: 'Pause' }).click();
    await page.locator('[aria-label="Audio player"]').getByRole('button', { name: 'Play' }).click();
    await sleep(300);
    check('pausing and playing the same track does not count again', calls('auratunes_play').length === 1);

    db.refuseSave = true;
    await heart(page, 'Midnight Matatu (Live)').click();
    await page.getByRole('status').getByText('Your library is full').waitFor();
    check('a refused save is put back and explained', await heart(page, 'Midnight Matatu (Live)').getAttribute('aria-pressed') === 'false');
    db.refuseSave = false;

    await page.goto(`${HOME}library/`);
    await page.locator('article').first().waitFor();
    const titles = await page.locator('article h3').allTextContents();
    check('My Library shows the account\'s tracks after a reload', titles.length === 2 && titles.includes('Kilimani Nights') && titles.includes('Chrome Mirage'), titles.join());
    check('signed in, no sign-in prompt in the library', await page.getByText('Keep your library on every device').count() === 0);
    await shot(page, 'library');

    // ---------- signing out ----------
    const token = stored.token;
    await page.getByRole('button', { name: 'Account: Ana Otieno' }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await page.getByRole('button', { name: 'Sign in', exact: true }).waitFor();
    await sleep(200);
    check('signing out ends the key on the server', !db.sessions.has(token) && calls('auratunes_sign_out').length === 1);
    check('and forgets it here', (await page.evaluate(() => localStorage.getItem('auratunes:account'))) === null);
    check('signed out, the library asks to sign in', await page.getByText('Keep your library on every device').isVisible());
    check('no page errors', seen.errors.length === 0, seen.errors.join('\n'));
    await ctx.close();
  }

  // ---------- answers that must not sign anyone in ----------
  {
    const { page, seen, ctx } = await open();
    await page.goto(`${HOME}#signin&code=${'a'.repeat(43)}&state=${'b'.repeat(22)}`);
    await page.getByRole('status').getByText('didn’t start here').waitFor();
    check('an answer this browser did not ask for is refused', await page.getByRole('button', { name: 'Sign in', exact: true }).isVisible() && calls('connect_exchange').length === 1);
    db.cancel = true;
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.getByRole('status').getByText('Sign-in cancelled.').waitFor();
    check('cancelling on Primegram is explained', true);
    db.cancel = false;
    check('no page errors', seen.errors.length === 0, seen.errors.join('\n'));
    await ctx.close();
  }

  // ---------- a key that stopped working ----------
  {
    const { page, ctx } = await open();
    await page.goto(HOME);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.getByRole('button', { name: 'Account: Ana Otieno' }).waitFor();
    db.revoked = true;
    await page.reload();
    await page.getByRole('status').getByText('You were signed out').waitFor();
    check('a key that no longer works signs the person out', await page.getByRole('button', { name: 'Sign in', exact: true }).isVisible());
    db.revoked = false;
    await ctx.close();
  }

  // ---------- the server can't be reached ----------
  {
    db.catalogDown = true;
    const { page, seen, ctx } = await open();
    await page.goto(HOME);
    await page.getByRole('heading', { level: 1, name: 'Midnight Matatu', exact: true }).waitFor();
    await sleep(300);
    check('the built-in tracks are used when the catalogue is down', await page.locator('article').count() === 6);
    check('no page errors', seen.errors.length === 0, seen.errors.join('\n'));
    db.catalogDown = false;
    await ctx.close();
  }

  // ---------- signing in from another copy of the site ----------
  {
    const { page, ctx } = await open();
    await page.goto(`${OTHER}/auratunes/trending/`);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.getByRole('button', { name: 'Account: Ana Otieno' }).waitFor();
    check('the sign-in moves to the main address and finishes there', new URL(page.url()).origin === SITE, page.url());
    await ctx.close();
  }

  // ---------- inside the Android app ----------
  {
    const { page, seen, ctx } = await open({ ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 7; wv) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36 AuraTunesAndroid/0.2' });
    await page.goto(HOME);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await sleep(800);
    const q = seen.connect.at(-1);
    check('the Android app asks for the android channel, on the plain Primegram page', q?.get('channel') === 'android' && page.url().startsWith('https://primegramx.co.ke/connect?'), page.url());
    // what MainActivity does with auratunes://signin?code=…&state=…
    const code = b64(crypto.randomBytes(32)); db.codes.set(code, { challenge: q.get('challenge') });
    await page.goto(`${HOME}#signin&state=${q.get('state')}&code=${code}`);
    await page.getByRole('button', { name: 'Account: Ana Otieno' }).waitFor();
    check('and finishes when the app hands back the answer', true);
    await ctx.close();
  }
}

await browser.close();
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
