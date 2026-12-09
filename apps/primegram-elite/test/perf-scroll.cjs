// Smoothness on a cheap phone: signed in, a 60-post feed, processor slowed 6x, pretend backend (mock.cjs).
// Run with the preview server up: node test/perf-scroll.cjs http://localhost:4173/
const { chromium, devices } = require('playwright');
const { install, data } = require('./mock.cjs');
(async () => {
  const d = data();
  for (let i = 0; i < 60; i++) d.posts.push({ ...d.posts[0], id: 'x' + i, user_id: i % 2 ? 'u2' : 'u3', caption: `Post number ${i} with some words about Nairobi and the weekend`, media_url: i % 3 ? `https://cdn.test/p${i}.png` : null, media_type: i % 3 ? 'image' : 'text', created_at: d.ago(100 + i * 60) });
  d.posts.sort((a, b) => b.created_at.localeCompare(a.created_at));
  const log = []; const br = await chromium.launch({ args: ['--enable-precise-memory-info'] });
  const ctx = await br.newContext({ ...devices['Galaxy S5'] }); await install(ctx, d, log);
  const p = await ctx.newPage();
  await p.goto(process.argv[2]); await p.fill('input[type=email]', 'me@x.co'); await p.fill('input[type=password]', 'Secret#123'); await p.click('button:has-text("Sign in")'); await p.waitForSelector('.post');
  const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  const r = await p.evaluate(async () => {
    let lt = 0, frames = [], last = performance.now(), run = true;
    new PerformanceObserver(l => l.getEntries().forEach(e => lt += e.duration)).observe({ type: 'longtask' });
    const tick = t => { frames.push(t - last); last = t; if (run) requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    for (let i = 0; i < 60; i++) { scrollBy(0, 250); await new Promise(r => setTimeout(r, 50)); }
    run = false; await new Promise(r => setTimeout(r, 300));
    frames.sort((a, b) => a - b);
    return { posts: document.querySelectorAll('.post').length, longTasks: Math.round(lt), medianFrame: frames[frames.length >> 1].toFixed(1), slowFrames: frames.filter(f => f > 50).length, frames: frames.length, heap: (performance.memory.usedJSHeapSize / 1048576).toFixed(1) };
  });
  console.log('Scroll on a 6x slower processor:', JSON.stringify(r));
  const ok = r.slowFrames <= 3 && Number(r.medianFrame) < 20; console.log(ok ? 'PASS smooth scrolling' : 'FAIL scrolling stutters'); if (!ok) process.exitCode = 1;
  await br.close();
})();
