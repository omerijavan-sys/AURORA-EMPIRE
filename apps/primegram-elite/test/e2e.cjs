// Drives the built app in a phone-sized browser against a pretend Primegram X backend (no real data is touched).
// Run: npm run build:app && npx vite preview --outDir build/assets --port 4173, then: node test/e2e.cjs http://localhost:4173/
const { chromium, devices } = require('playwright');
const SB = 'https://nrtvvddlnreqskzqksss.supabase.co';
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 3600;
const JWT = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', exp, role: 'authenticated', aud: 'authenticated', email: 'me@x.co' })}.sig`;
const user = { id: 'u1', email: 'me@x.co', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const now = Date.now();
let posts = Array.from({ length: 23 }, (_, i) => ({ id: `p${i}`, user_id: i % 2 ? 'u2' : 'u1', caption: i === 0 ? 'Hello from Primegram X ' + 'long text '.repeat(30) : `Post ${i}`, media_url: i % 3 === 2 ? null : (i % 5 === 1 ? 'https://cdn.test/v.mp4' : `https://cdn.test/img${i}.png`), media_type: i % 3 === 2 ? 'text' : (i % 5 === 1 ? 'video' : 'image'), media_items: null, thumbnail_url: i % 5 === 1 ? 'https://cdn.test/thumb.png' : null, likes_count: i * 3, views_count: 0, created_at: new Date(now - i * 3600e3).toISOString(), allow_comments: true, hide_likes: false }));
posts.push({ ...posts[3], id: 'dead', media_url: 'https://kfvoqwbfgptqrrkyhorj.supabase.co/x.png', created_at: new Date(now - 1000).toISOString() });
const profiles = [{ user_id: 'u1', display_name: 'Java Prime', username: 'javaprime', avatar_url: null, is_verified: true, is_official: false, bio: 'Founder' }, { user_id: 'u2', display_name: 'Amani', username: 'amani', avatar_url: 'https://cdn.test/a.png', is_verified: false, is_official: false, bio: null }];
let likes = [{ post_id: 'p1', user_id: 'u1' }], comments = [{ id: 'c1', post_id: 'p0', user_id: 'u2', content: 'Nice one', created_at: new Date(now - 60e3).toISOString() }], follows = [];
const log = [];
(async () => {
  const br = await chromium.launch();
  const ctx = await br.newContext({ ...devices['Galaxy S5'] });
  await ctx.route('https://cdn.test/**', r => r.fulfill({ body: PNG, contentType: 'image/png' }));
  await ctx.route('https://primegramx.co.ke/**', r => r.abort('failed')); // no cross-site access, like the real server
  await ctx.route(SB + '/**', async r => {
    const req = r.request(), u = new URL(req.url()), m = req.method(), path = u.pathname, q = u.searchParams;
    log.push(`${m} ${path}${u.search}`);
    const json = (b, s = 200, h = {}) => r.fulfill({ status: s, body: JSON.stringify(b), contentType: 'application/json', headers: h });
    const single = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
    const out = rows => single ? (rows[0] ? json(rows[0]) : json({ message: 'none' }, 406)) : json(rows);
    if (path === '/auth/v1/token') { const body = req.postDataJSON(); if (body.password !== 'Secret#123') return json({ error: 'invalid_grant', error_description: 'Invalid login credentials', msg: 'Invalid login credentials', code: 'invalid_credentials' }, 400); return json({ access_token: JWT, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r', user }); }
    if (path === '/auth/v1/logout') return r.fulfill({ status: 204 });
    if (path === '/auth/v1/user') return json(user);
    if (path === '/rest/v1/rpc/my_blocked_ids') return json([]);
    if (path.startsWith('/storage/v1/object/media/')) return json({ Key: 'media/x', Id: '1' });
    const t = path.split('/').pop();
    const ins = (list, row) => { list.push(row); return json(single ? row : [row], 201); };
    const inList = (k) => { const v = q.get(k); return v && v.startsWith('in.(') ? v.slice(4, -1).split(',').map(s => s.replace(/"/g, '')) : null; };
    const eq = (k) => { const v = q.get(k); return v && v.startsWith('eq.') ? v.slice(3) : null; };
    if (m === 'HEAD') { const list = { posts, follows }[t] || []; const n = list.filter(x => Object.keys(x).every(k => !eq(k) || String(x[k]) === eq(k))).length; return r.fulfill({ status: 200, headers: { 'content-range': `*/${n}`, 'access-control-expose-headers': 'Content-Range', 'access-control-allow-origin': '*' } }); }
    if (t === 'posts') {
      if (m === 'POST') { const b = req.postDataJSON(); const row = { ...b, id: 'new' + posts.length, created_at: new Date().toISOString(), likes_count: 0, views_count: 0, media_items: null, thumbnail_url: null, allow_comments: true, hide_likes: false }; posts.unshift(row); return json(row, 201); }
      if (m === 'DELETE') { posts = posts.filter(p => p.id !== eq('id')); return r.fulfill({ status: 204 }); }
      let rows = posts.filter(p => (!eq('id') || p.id === eq('id')) && (!eq('user_id') || p.user_id === eq('user_id')));
      const range = (req.headers()['range'] || '').split('-').map(Number);
      const off = Number(q.get('offset') || 0), lim = Number(q.get('limit') || 1000);
      rows = rows.slice(off, off + lim);
      return out(rows);
    }
    if (t === 'profiles') { const ids = inList('user_id') || [eq('user_id')]; return out(profiles.filter(p => ids.includes(p.user_id))); }
    if (t === 'post_likes') { if (m === 'POST') return ins(likes, req.postDataJSON()); if (m === 'DELETE') { likes = likes.filter(l => !(l.post_id === eq('post_id') && l.user_id === eq('user_id'))); return r.fulfill({ status: 204 }); } const ids = inList('post_id'); return out(likes.filter(l => l.user_id === eq('user_id') && (!ids || ids.includes(l.post_id)))); }
    if (t === 'post_comments') { if (m === 'POST') { const row = { ...req.postDataJSON(), id: 'c' + (comments.length + 1), created_at: new Date().toISOString() }; return ins(comments, row); } const ids = inList('post_id') || [eq('post_id')]; return out(comments.filter(c => ids.includes(c.post_id))); }
    if (t === 'follows') { if (m === 'POST') return ins(follows, req.postDataJSON()); if (m === 'DELETE') { follows = follows.filter(f => !(f.follower_id === eq('follower_id') && f.following_id === eq('following_id'))); return r.fulfill({ status: 204 }); } return out(follows.filter(f => f.follower_id === eq('follower_id') && f.following_id === eq('following_id'))); }
    return json({ message: 'unmocked ' + t }, 404);
  });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  const shot = n => p.screenshot({ path: `${process.env.SHOTS || require('os').tmpdir()}/${n}.png` });
  const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) process.exitCode = 1; };
  const BASE = process.argv[2];
  await p.goto(BASE); await p.waitForSelector('.auth'); await shot('1-signin');
  ok(await p.isVisible('text=Use your Primegram X account'), 'signed-out visitor sees sign-in');
  await p.fill('input[type=email]', 'me@x.co'); await p.fill('input[type=password]', 'wrong'); await p.click('button:has-text("Sign in")');
  await p.waitForSelector('#toast.show'); ok((await p.textContent('#toast')).includes('Wrong email'), 'wrong password shows friendly error');
  await p.fill('input[type=password]', 'Secret#123'); await p.click('button:has-text("Sign in")');
  await p.waitForSelector('.post'); await p.waitForTimeout(500); await shot('2-feed');
  ok(await p.locator('.post').count() === 10, 'feed shows first page of 10 posts');
  ok(!(await p.content()).includes('kfvoqwbfgptqrrkyhorj'), 'dead old-storage post is hidden');
  ok(await p.isVisible('.post >> nth=1 >> .on-like'), 'my existing like is shown');
  ok(!log.some(l => l.includes('v.mp4')), 'video file is not downloaded before tapping play');
  const feedReqs = log.filter(l => l.includes('/rest/v1/') && !l.includes('/messages?')).length;
  ok(feedReqs <= 5, `feed page used ${feedReqs} data requests (batched)`);
  ok(log.some(l => l.includes('select=id%2Cuser_id%2Ccaption') || l.includes('select=id,user_id,caption')), 'posts asked for only needed columns');
  await p.evaluate(() => scrollTo(0, document.body.scrollHeight)); await p.waitForFunction(() => document.querySelectorAll('.post').length > 10); 
  ok(true, 'scrolling loads the next page: ' + await p.locator('.post').count() + ' posts');
  // like toggle
  const first = p.locator('.post').first(); const before = await first.locator('.actions button').first().textContent();
  await first.locator('.actions button').first().click(); await p.waitForTimeout(300);
  ok(likes.some(l => l.post_id === 'p0'), `like saved (${before} → ${await first.locator('.actions button').first().textContent()})`);
  // post detail + comment
  await first.locator('.actions button').nth(1).click(); await p.waitForSelector('.comment');
  ok(await p.isVisible('text=Nice one'), 'post page shows comments');
  await p.fill('.say input', 'Elite comment'); await p.click('.say button'); await p.waitForSelector('text=Elite comment');
  ok(comments.some(c => c.content === 'Elite comment'), 'comment saved'); await shot('3-post');
  // other profile + follow
  await p.goBack(); await p.waitForSelector('.post');
  const n0 = log.length; ok(true, 'back to feed'); await p.waitForTimeout(300);
  ok(!log.slice(n0).some(l => l.includes('/rest/v1/posts?')), 'returning to Home reuses loaded feed (no refetch)');
  await p.locator('.post >> nth=1 >> .who').click(); await p.waitForSelector('.profile');
  ok(await p.isVisible('text=@amani'), 'opens other person profile');
  await p.click('.profile button:has-text("Follow")'); await p.waitForSelector('.profile button:has-text("Following")');
  await p.waitForFunction(() => true); for (let i = 0; i < 20 && follows.length !== 1; i++) await p.waitForTimeout(100); ok(follows.length === 1, 'follow saved'); await shot('4-profile');
  ok(/^\d+$/.test(await p.locator('.stats b').first().textContent()) && (await p.locator('.stats b').first().textContent()) !== '0', 'post count shows: ' + await p.locator('.stats b').first().textContent());
  // own profile
  await p.click('nav button[aria-label=Profile]'); await p.waitForSelector('text=Sign out'); ok(await p.isVisible('text=@javaprime'), 'own profile shows');
  // create
  await p.click('nav button[aria-label=Post]'); await p.waitForSelector('.picker');
  await p.setInputFiles('input[type=file]', { name: 'a.png', mimeType: 'image/png', buffer: PNG });
  await p.fill('textarea', 'My first Elite post'); await shot('5-create');
  await p.click('button:has-text("Share")'); await p.waitForSelector('text=My first Elite post', { timeout: 8000 });
  ok(log.some(l => l.startsWith('POST /storage/v1/object/media/u1/')), 'photo uploaded to fallback storage when X upload server is unreachable');
  ok(posts[0].caption === 'My first Elite post' && posts[0].media_url.includes('/storage/v1/object/public/media/u1/'), 'post saved with photo link');
  // sign out -> guest
  await p.click('nav button[aria-label=Profile]'); await p.click('text=Sign out'); await p.waitForSelector('.auth');
  await p.click('text=Look around without signing in'); await p.waitForSelector('.post');
  await p.locator('.post').first().locator('.actions button').first().click(); await p.waitForSelector('#toast.show');
  ok((await p.textContent('#toast')).includes('Sign in to like'), 'guest can browse and is asked to sign in to like');
  const real = errs.filter(e => !/status of (400|404)|ERR_FAILED/.test(e)); ok(real.length === 0, 'no page errors (expected: wrong-password 400, blocked upload server, pretend storage 404) ' + JSON.stringify(real));
  await br.close();
})().catch(e => { console.error(e); process.exit(1); });
