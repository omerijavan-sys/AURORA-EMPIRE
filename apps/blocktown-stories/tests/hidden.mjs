// Starts an export, goes to another tab for 30 seconds, comes back. In a plain Chrome with nothing emulated,
// because test tools make every tab look visible. Needs: npm run build, ffmpeg, a screen (xvfb-run -a node tests/hidden.mjs).
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { ACCOUNTS, check, inspect, makeVoice, out, results, session, sleep, ticket } from './lib.mjs';

const away = Number(process.env.AWAY || 30), width = Number(process.env.WIDTH || 720);
// Without a graphics chip a second of film takes ten seconds or more, so the story is short.
const seconds = Number(process.env.SECONDS || 7.5);
const voice = makeVoice(seconds);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
let saved = null;
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  const json = (body, status = 200) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  const body = [];
  req.on('data', (d) => body.push(d)).on('end', () => {
    if (path === '/api/health') return json({ groq: true, voice: '' });
    if (path === '/api/tts') return json({ audio: readFileSync(voice).toString('base64'), words: [], duration: seconds, estimated: true, ticket });
    if (path === '/accounts') return json(ticket);
    if (path.startsWith('/api/')) return json({ error: 'Not in this test.' }, 502);
    if (path.startsWith('/save/')) { saved = `${out}/${decodeURIComponent(path.slice(6))}`; writeFileSync(saved, Buffer.concat(body)); return json({}); }
    try { let file = readFileSync(join('dist', path === '/' ? 'index.html' : path));
      // Somebody is signed in, and the accounts server is this one.
      if (path === '/') file = file.toString().replace('<head>', `<head><script>localStorage.setItem('ae:account', ${JSON.stringify(session('k'.repeat(43)))})</script>`);
      if (path.endsWith('.js')) file = file.toString().replaceAll(ACCOUNTS, '/accounts');
      res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'text/html' }); res.end(file); } catch { res.writeHead(404); res.end(); }
  });
}).listen(0);
await new Promise((r) => server.once('listening', r));
const url = `http://127.0.0.1:${server.address().port}/`;

const profile = mkdtempSync(join(tmpdir(), 'blocktown-'));
const chrome = spawn(process.env.CHROME || '/opt/pw-browsers/chromium', ['--no-sandbox', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1280,860', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-proxy-server', '--disable-component-update', '--disable-sync', '--disable-background-networking', url], { stdio: ['ignore', 'ignore', 'pipe'] });
const address = await new Promise((resolve) => { let text = ''; chrome.stderr.on('data', (d) => { text += d; const m = text.match(/DevTools listening on (ws:\S+)/); if (m) resolve(m[1]); }); });
const base = `http://${new URL(address).host}`;

const socket = async (ws) => {
  const s = new WebSocket(ws), waiting = new Map(), log = [];
  let id = 0;
  await new Promise((r, e) => { s.onopen = r; s.onerror = e; });
  s.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); } else if (m.method === 'Runtime.consoleAPICalled') log.push(m.params.args.map((a) => a.value ?? a.description).join(' ')); else if (m.method === 'Runtime.exceptionThrown') log.push(`PAGE ERROR ${m.params.exceptionDetails.exception?.description}`); };
  const send = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); s.send(JSON.stringify({ id, method, params })); });
  const run = async (js) => { const m = await send('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true, userGesture: true }); if (m.result?.exceptionDetails) throw new Error(m.result.exceptionDetails.exception?.description); return m.result?.result?.value; };
  return { send, run, log };
};
const until = async (test, what, limit) => { for (const end = Date.now() + limit * 1000; Date.now() < end; await sleep(300)) { const v = await test(); if (v) return v; } throw new Error(`Waited ${limit} s for ${what}`); };

try {
  const tab = await until(async () => (await fetch(`${base}/json`).then((r) => r.json(), () => [])).find((t) => t.url === url), 'the page', 20);
  const page = await socket(tab.webSocketDebuggerUrl);
  await page.send('Runtime.enable');
  const press = (name) => page.run(`[...document.querySelectorAll('button')].find((b) => b.textContent.startsWith(${JSON.stringify(name)})).click()`);
  const fill = (id, value) => page.run(`(() => { const e = document.querySelector(${JSON.stringify(id)}); Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value').set.call(e, ${JSON.stringify(value)}); e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); })()`);
  const frame = () => page.run(`Number(document.querySelector('.exporting .row.small span')?.textContent.match(/Frame ([\\d,]+)/)?.[1].replace(',', '') ?? -1)`);
  await until(() => page.run(`!!document.querySelector('.modes')`), 'the app', 30);
  await sleep(2500);
  await press('Paste whole script');
  await sleep(200);
  await fill('#script', 'My shadow just waved at my mom. I told her I was sick. "Yours looks hungry," said the night guard. Would you follow it?');
  await page.run(`document.querySelector('#set-size .line').click()`);
  await sleep(300);
  await press(`${width}p`);
  await page.run(`document.querySelector('.settings input[type=checkbox]').click()`);
  await sleep(500);
  await press('⬇ Export video');
  await until(async () => (await frame()) >= 5, 'the export to start', 60).catch(async (e) => { throw new Error(`${e.message}. On the page: ${await page.run("[...document.querySelectorAll('.notice, .toast, .exporting')].map((x) => x.textContent).join(' / ')")}`); });
  let t0 = Date.now(), f0 = await frame();
  await sleep(10_000);
  const normal = ((await frame()) - f0) / ((Date.now() - t0) / 1000);

  const from = await frame();
  t0 = Date.now();
  const { targetInfos } = (await page.send('Target.getTargets')).result;
  const { targetId } = (await page.send('Target.createTarget', { url: 'about:blank' })).result;
  await sleep(600);
  check(await page.run('document.hidden'), 'another tab is in front, the app is hidden');
  // Timers, drawing and the like nearly stop in a hidden tab. Measured from here, or the page would be kept awake.
  await page.run(`window.__n = 0; (function go() { window.__n++; setTimeout(go, 0); })(); window.__f = 0; (function f() { window.__f++; requestAnimationFrame(f); })()`);
  await sleep(5000);
  const [timers, drawn] = [await page.run('window.__n'), await page.run('window.__f')];
  check(timers < 60 && drawn <= 1, `the browser holds the hidden tab back: ${timers} timers and ${drawn} screen updates in 5 s (normal: about 1,000 and 300)`);
  await sleep(Math.max(0, away * 1000 - 5600));
  const to = await frame(), name = await page.run(`document.querySelector('a.download')?.download ?? ''`);
  const hidden = (to - from) / ((Date.now() - t0) / 1000);
  check(!!name || hidden > normal * 0.5, name ? `${away} s away: the video was finished in the background` : `${away} s away: the export went on from frame ${from} to ${to}, ${hidden.toFixed(1)} frames a second (${normal.toFixed(1)} with the app in front)`);
  await page.send('Target.closeTarget', { targetId });
  await page.send('Target.activateTarget', { targetId: targetInfos.find((t) => t.url === url).targetId });
  await sleep(800);
  check(!(await page.run('document.hidden')), 'back in the app');
  const back = await frame();
  check(back < 0 || back >= to, back < 0 ? 'the video is waiting' : `it goes on from frame ${back}, not from the start`);
  await until(() => page.run(`!!document.querySelector('a.download')`), 'the video', 300);
  const file = await page.run(`(async () => { const a = document.querySelector('a.download'); const b = await (await fetch(a.href)).blob(); await fetch('/save/' + encodeURIComponent(a.download), { method: 'POST', body: b }); return a.download; })()`);
  inspect(`${out}/${file}`, { width, voice, name: 'after the background' });
  console.log(page.log.filter((l) => /^(EXPORT|Export|PAGE ERROR)/.test(l)).join('\n'));
  check(!page.log.some((l) => l.startsWith('PAGE ERROR')), 'no page errors');
} catch (e) {
  check(false, e.stack);
} finally {
  chrome.kill();
  await sleep(500);
  server.close();
  server.closeAllConnections();
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(results.failed ? 1 : 0);
