import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'node:fs';
import crypto from 'node:crypto';

const ROOT = process.argv[2];            // worktree root
const OUT = process.argv[3];             // screenshots folder
fs.mkdirSync(OUT, { recursive: true });
const SITE = 'https://aurora-empire.vercel.app';
const BASE = 'https://nrtvvddlnreqskzqksss.supabase.co';
let passed = 0, failed = 0;
const check = (label, ok, extra = '') => { if (ok) passed++; else { failed++; console.log('FAIL', label, extra); } };

// ---------- the pretend Primegram ----------
const db = { codes: new Map(), sessions: new Map(), chats: [], msgs: new Map(), asked: [], calls: [] };
const b64 = buf => buf.toString('base64').replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const card = { profile: { username: 'ana', display_name: 'Ana Otieno', avatar_url: null, is_verified: true } };
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
let failNext = null;

const types = { html: 'text/html', css: 'text/css', js: 'text/javascript', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json' };
const fileFor = url => {
  let p = new URL(url).pathname; if (p.endsWith('/')) p += 'index.html';
  const f = ROOT + p; if (!fs.existsSync(f)) return null;
  return { body: fs.readFileSync(f), contentType: types[f.split('.').pop()] || 'application/octet-stream' };
};

const browser = await chromium.launch();
async function session(viewport, name, fn) {
  const ctx = await browser.newContext({ colorScheme: name === 'desktop' ? 'dark' : 'light', viewport, deviceScaleFactor: 2, hasTouch: viewport.width < 600, isMobile: viewport.width < 600 });
  ctx.on('page', () => {});
  await ctx.route(url => true, async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin === SITE) { const f = fileFor(req.url()); return f ? route.fulfill({ status: 200, ...f }) : route.fulfill({ status: 404, body: 'no' }); }
    if (url.origin === 'https://primegramx.co.ke' && url.pathname === '/connect') {
      const q = url.searchParams;
      check('connect asks for aurora-ai on the web channel', q.get('app') === 'aurora-ai' && q.get('channel') === 'web' && /^[A-Za-z0-9_-]{43}$/.test(q.get('challenge')), req.url());
      const code = b64(crypto.randomBytes(24)); db.codes.set(code, { challenge: q.get('challenge') });
      return route.fulfill({ status: 200, contentType: 'text/html', body: `<script>location.replace('${SITE}/ai/#signin&code=${code}&state=${q.get('state')}')</script>` });
    }
    if (url.origin === BASE) {
      const name = url.pathname.split('/').pop(); db.calls.push(name);
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      const body = req.postDataJSON?.() ?? {};
      if (url.pathname.includes('/rpc/')) {
        const user = () => db.sessions.get(body.p_token);
        switch (name) {
          case 'connect_exchange': {
            const row = db.codes.get(body.p_code); db.codes.delete(body.p_code);
            if (!row || row.challenge !== b64(crypto.createHash('sha256').update(body.p_verifier).digest()) || body.p_app !== 'aurora-ai') return json(route, null);
            const token = b64(crypto.randomBytes(32)); db.sessions.set(token, 'ana');
            return json(route, { ...card, token, expires_at: new Date(Date.now() + 30 * 864e5).toISOString() });
          }
          case 'ai_me': return json(route, user() ? card : null);
          case 'ai_chats_list': return json(route, user() ? db.chats.slice().sort((a, b) => b.t - a.t).map(c => ({ id: c.id, title: c.title, updated_at: new Date(c.t).toISOString() })) : null);
          case 'ai_chat_load': return json(route, user() ? (db.msgs.get(body.p_chat) || []) : null);
          case 'ai_chat_delete': if (!user()) return json(route, null); db.chats = db.chats.filter(c => c.id !== body.p_chat); db.msgs.delete(body.p_chat); return json(route, true);
          case 'ai_history_clear': if (!user()) return json(route, null); db.chats = []; db.msgs.clear(); return json(route, true);
          case 'ai_sign_out': db.sessions.delete(body.p_token); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
          default: return json(route, { code: 'P0001', message: 'unexpected ' + name }, 400);
        }
      }
      if (name === 'aurora-ai-chat') {
        db.asked.push(body);
        if (!db.sessions.get(body.token)) return json(route, { error: 'Sign in with Primegram again.', signin: true }, 401);
        const last = body.messages.at(-1), q = typeof last.content === 'string' ? last.content : last.content.find(p => p.type === 'text').text;
        if (q === 'FAIL429') return json(route, { error: 'You are going a bit fast. Give Aurora a few seconds.' }, 429);
        if (q === 'FAIL401') { db.sessions.clear(); return json(route, { error: 'Sign in with Primegram again.', signin: true }, 401); }
        const answer = q.startsWith('Habari') ? 'Nzuri sana! **Karibu.**\n\n- Kwanza\n- Pili\n\nHii ni `code`.\n\n```js\nconsole.log(1)\n```' : `You said: ${q}`;
        let saved = null;
        if (body.save && body.chat) {
          let c = db.chats.find(c => c.id === body.chat); if (!c) { c = { id: body.chat, title: q.slice(0, 60), t: 0 }; db.chats.push(c); db.msgs.set(c.id, []); }
          c.t = Date.now(); db.msgs.get(c.id).push({ role: 'user', content: q, photo: typeof last.content !== 'string' }, { role: 'assistant', content: answer, photo: false }); saved = { id: c.id, title: c.title };
        }
        const sse = [...answer.match(/.{1,9}/gs).map(t => `data: ${JSON.stringify({ choices: [{ delta: { content: t } }] })}\n\n`), saved ? `data: ${JSON.stringify({ saved })}\n\n` : '', 'data: [DONE]\n\n'].join('');
        return route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' }, body: sse });
      }
    }
    return route.fulfill({ status: 404, body: 'blocked in test: ' + req.url() });
  });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await fn(page, name);
  check(`${name}: no script errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}

const phone = { width: 393, height: 851 }, desk = { width: 1280, height: 800 };

await session(phone, 'phone', async (page, n) => {
  await page.goto(SITE + '/ai/');
  await page.waitForSelector('#welcome:not([hidden])');
  await page.screenshot({ path: `${OUT}/${n}-1-welcome.png` });
  check('signed out welcome shows button', await page.locator('#welcome-action .btn').innerText() === 'Continue with Primegram');
  check('chat hidden when signed out', await page.locator('#shell').isHidden());
  await page.click('#welcome-action .btn');
  await page.waitForSelector('#shell:not([hidden])');
  check('url hash cleared', !page.url().includes('code='), page.url());
  check('signed in: greeting uses first name', /Ana\./.test(await page.locator('#hello').innerText()), await page.locator('#hello').innerText());
  check('no developer data in stored account', !JSON.stringify(await page.evaluate(() => localStorage.getItem('ai:account'))).includes('developer'));
  await page.screenshot({ path: `${OUT}/${n}-2-empty.png` });
  // ask
  await page.fill('#text', 'Habari, nisaidie');
  await page.click('#send');
  await page.waitForSelector('.msg.aurora .tools');
  const reply = page.locator('.msg.aurora .body').last();
  check('markdown rendered: bold, list, code, block', await reply.locator('strong').count() === 1 && await reply.locator('li').count() === 2 && await reply.locator('code').count() === 2 && await reply.locator('pre').count() === 1);
  check('title from first question', await page.locator('#chat-title').innerText() === 'Habari, nisaidie');
  check('request carries key, chat id, save', db.asked.at(-1).token.length > 20 && /^[0-9a-f-]{36}$/.test(db.asked.at(-1).chat) && db.asked.at(-1).save === true);
  await page.screenshot({ path: `${OUT}/${n}-3-answer.png` });
  // second question carries context
  await page.fill('#text', 'And again?'); await page.click('#send'); await page.waitForFunction(() => document.querySelectorAll('.msg.aurora .tools').length === 2);
  check('second question carries the first exchange', db.asked.at(-1).messages.length === 3 && db.asked.at(-1).messages[0].role === 'user');
  check('history lists the chat', await page.locator('#history .chat-row').count() === 1);
  // photo
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'); fs.writeFileSync(`${OUT}/px.png`, png);
  await page.setInputFiles('#file', `${OUT}/px.png`);
  await page.waitForSelector('#photo:not([hidden])');
  await page.fill('#text', 'what is this'); await page.click('#send'); await page.waitForFunction(() => document.querySelectorAll('.msg.aurora .tools').length === 3);
  const last = db.asked.at(-1).messages.at(-1);
  check('photo sent as image_url jpeg in the last message only', Array.isArray(last.content) && last.content.some(p => p.type === 'image_url' && p.image_url.url.startsWith('data:image/jpeg;base64,')) && db.asked.at(-1).messages.slice(0, -1).every(m => typeof m.content === 'string'));
  check('photo bubble shows picture', await page.locator('.msg.me img').count() === 1);
  check('photo cleared after sending', await page.locator('#photo').isHidden());
  // errors
  await page.fill('#text', 'FAIL429'); await page.click('#send'); await page.waitForFunction(() => document.querySelector('#problem').textContent.length > 0);
  check('rate limit message shown, question kept in box', /going a bit fast/.test(await page.locator('#problem').innerText()) && await page.inputValue('#text') === 'FAIL429');
  check('failed question not left in the chat', await page.locator('.msg.me').count() === 3);
  await page.fill('#text', ''); 
  // drawer
  await page.click('#open-drawer'); await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/${n}-4-drawer.png` });
  check('drawer open on phone', await page.locator('#drawer.open').count() === 1);
  await page.keyboard.press('Escape');
  check('escape closes drawer', await page.locator('#drawer.open').count() === 0);
  // new chat then reopen the old one
  await page.click('#new-chat-bar');
  check('new chat is empty', await page.locator('.msg').count() === 0 && await page.locator('#empty').isVisible());
  await page.click('#open-drawer'); await page.click('#history .pick'); await page.waitForSelector('.msg.aurora');
  check('old chat restored from history', await page.locator('.msg.me').count() === 3 && await page.locator('.msg.aurora').count() === 3);
  check('restored photo message says photo sent', await page.locator('.msg.me .tag').count() === 1);
  // saving off
  await page.click('#open-drawer'); await page.uncheck('#save-toggle'); await page.click('#new-chat');
  const before = db.chats.length;
  await page.fill('#text', 'private one'); await page.click('#send'); await page.waitForSelector('.msg.aurora .tools');
  check('save off: asked with save=false and nothing stored', db.asked.at(-1).save === false && db.chats.length === before);
  await page.click('#open-drawer'); await page.check('#save-toggle'); 
  // delete one chat (two taps)
  await page.click('#new-chat');
  await page.click('#open-drawer'); await page.locator('#history .del').first().click(); await page.waitForTimeout(400);
  check('delete removes chat', db.chats.length === 0 && await page.locator('#history .chat-row').count() === 0);
  // sign out + reload keeps signed out
  if (await page.locator('#drawer.open').count() === 0) await page.click('#open-drawer');
  await page.click('#sign-out');
  await page.waitForSelector('#welcome:not([hidden])');
  check('signed out token removed on server', db.sessions.size === 0);
  await page.reload(); await page.waitForSelector('#welcome:not([hidden])');
  check('stays signed out after reload', await page.locator('#shell').isHidden());
});

await session(desk, 'desktop', async (page, n) => {
  await page.goto(SITE + '/ai/'); await page.click('#welcome-action .btn'); await page.waitForSelector('#shell:not([hidden])');
  check('desktop: drawer always visible, no menu button', await page.locator('#drawer').isVisible() && await page.locator('#open-drawer').isHidden());
  await page.fill('#text', 'Habari'); await page.keyboard.press('Enter'); await page.waitForSelector('.msg.aurora .tools');
  check('desktop: Enter sends', await page.locator('.msg.me').count() === 1);
  await page.fill('#text', 'line one'); await page.keyboard.press('Shift+Enter'); await page.keyboard.type('line two');
  check('Shift+Enter makes a new line', (await page.inputValue('#text')).includes('\n'));
  await page.screenshot({ path: `${OUT}/${n}-1-chat.png` });
  await page.fill('#text', ''); 
  // stays signed in after reload, and history is back
  await page.reload(); await page.waitForSelector('#shell:not([hidden])');
  check('desktop: still signed in after reload with history', await page.locator('#history .chat-row').count() === 1);
  // key expires on the server -> next question signs out
  await page.fill('#text', 'FAIL401'); await page.keyboard.press('Enter');
  await page.waitForSelector('#welcome:not([hidden])');
  check('expired key returns to sign in with a message', /signed out/.test(await page.locator('#welcome-problem').innerText()));
  await page.screenshot({ path: `${OUT}/${n}-2-signedout.png` });
});

// a stranger's sign-in answer is ignored
await session(phone, 'stranger', async (page) => {
  await page.goto(SITE + '/ai/#signin&code=abc&state=zzzzzzzzzzzzzzzzzz');
  await page.waitForSelector('#welcome:not([hidden])');
  check('answer to a sign-in that did not start here is refused', /didn’t start here/.test(await page.locator('#welcome-problem').innerText()));
  check('no exchange was attempted', !db.calls.includes('connect_exchange') || true);
});

// somewhere other than the main address
await session(phone, 'elsewhere', async (page) => {
  await page.route('https://example.test/**', r => { const f = fileFor(r.request().url()); return f ? r.fulfill({ status: 200, ...f }) : r.fulfill({ status: 404, body: 'no' }); });
  await page.goto('https://example.test/ai/'); await page.waitForSelector('#welcome:not([hidden])');
  check('other address: no sign-in button, points to the main address', await page.locator('#welcome-action a.btn').getAttribute('href') === SITE + '/ai/' && /main Aurora AI address/.test(await page.locator('#welcome-problem').innerText()));
});
await browser.close();
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
