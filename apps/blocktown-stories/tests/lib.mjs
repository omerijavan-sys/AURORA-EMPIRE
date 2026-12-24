// Shared by the browser tests: starts the app, fakes the paid services and takes finished videos apart.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
export const out = process.env.OUT || 'test-output';
mkdirSync(out, { recursive: true });

export const results = { failed: false };
export const check = (ok, message) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${message}`); results.failed ||= !ok; };
/** Opens a setting (reader, voice, speed, caption, size) and picks from its list. */
export async function pick(page, id, name) {
  const row = page.locator(`#set-${id}`);
  if (!(await row.locator('.choices').count())) await row.locator('.line').click();
  if (name) await row.locator('.name').filter({ hasText: name }).first().click();
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const GPU = ['--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

export const ACCOUNTS = 'https://nrtvvddlnreqskzqksss.supabase.co/functions/v1/video-app';
/** Somebody on the Creator plan, for tests about everything else. */
export const creator = { plan: 'creator', admin: false, expires_at: new Date(Date.now() + 20 * 864e5).toISOString(), limit: 30, used: 1, left: 29, resets_at: new Date(Date.now() + 9 * 36e5).toISOString(), width: 1080, watermark: false, series: true, all_places: true, banned: false, profile: { name: 'Test Person', username: 'test', avatar: null }, subscription: null };
export const ticket = { id: '00000000-0000-4000-8000-000000000001', width: 1080, watermark: false, account: creator };
export const session = (token, name = 'Test Person') => JSON.stringify({ token, expires_at: new Date(Date.now() + 9 * 864e5).toISOString(), profile: { display_name: name, username: 'test' } });

/** accounts: the address of a real accounts server (see account.mjs). Without it, one that says yes to everything, and somebody is signed in. */
export async function start({ port, live = false, accounts = '' }) {
  let yes;
  if (!accounts) {
    yes = createServer((req, res) => { req.resume(); req.on('end', () => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ...ticket, receipt: 'r', all_places: true }))); }).listen(0, '127.0.0.1');
    await new Promise((r) => yes.once('listening', r));
  }
  const address = accounts || `http://127.0.0.1:${yes.address().port}`;
  const server = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], { env: { ...process.env, PORT: String(port), VIDEO_ACCOUNTS_URL: address }, stdio: 'inherit' });
  const browser = await chromium.launch({ args: GPU });
  for (let i = 0; i < 60; i++) {
    if (await fetch(`http://127.0.0.1:${port}/api/health`).then((r) => r.ok, () => false)) break;
    await sleep(250);
  }
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true });
  // The page asks the accounts server directly for some things.
  await context.route(ACCOUNTS, async (r) => r.fulfill({ response: await r.fetch({ url: address }) }));
  if (!accounts) await context.addInitScript((s) => localStorage.setItem('ae:account', s), session('k'.repeat(43)));
  const page = await context.newPage();
  const errors = [], log = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => log.push(m.text()));
  const calls = { episode: 0, direct: 0, tts: 0, script: 0 };
  page.on('request', (r) => { const name = r.url().split('/').pop(); if (name in calls) calls[name]++; });
  if (!live) await page.route('**/api/direct', (r) => r.fulfill({ status: 502, json: { error: 'Not in this test.' } }));
  const stop = async () => { await browser.close(); server.kill(); yes?.close(); };
  return { page, context, browser, errors, log, calls, url: `http://127.0.0.1:${port}/`, stop };
}

/** A voice made of beeps that start on every half second, each at its own pitch, so sync can be measured anywhere. */
export function makeVoice(seconds) {
  const file = `${out}/voice-${Math.round(seconds * 10)}.mp3`;
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `aevalsrc='0.5*sin(2*PI*(300+47*mod(floor(t*2)\\,29))*t)*lt(mod(t\\,0.5)\\,0.12)':d=${seconds}:s=24000`, '-b:a', '48k', file]);
  return file;
}

export async function fakeVoice(page, seconds) {
  const file = makeVoice(seconds);
  await page.route('**/api/tts', (r) => r.fulfill({ json: { audio: readFileSync(file).toString('base64'), words: [], duration: seconds, estimated: true, voice: r.request().postDataJSON().voice, ticket } }));
  return file;
}

export async function download(page, link) {
  const [file] = await Promise.all([page.waitForEvent('download'), link.click()]);
  const path = `${out}/${file.suggestedFilename()}`;
  await file.saveAs(path);
  return path;
}

const run = (cmd, args) => execFileSync(cmd, args, { maxBuffer: 1 << 28 });
const samples = (file, seconds) => { const b = run('ffmpeg', ['-loglevel', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '16000', '-t', String(seconds), '-f', 'f32le', '-']); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };

/** How late the sound in the video is, in milliseconds, around a moment. */
export function lateness(video, voice, at) {
  const rate = 16_000, a = samples(video, at + 4), b = samples(voice, at + 4), from = Math.round(at * rate), n = rate * 1.6, reach = 3200;
  let best = -Infinity, late = 0;
  for (let shift = -reach; shift <= reach; shift += 4) {
    let sum = 0;
    for (let i = 0; i < n; i += 3) sum += (a[from + i + shift] ?? 0) * (b[from + i] ?? 0);
    if (sum > best) { best = sum; late = shift; }
  }
  return (late / rate) * 1000;
}

/** Everything that can be wrong with a finished file. */
export function inspect(file, { width, voice, name = 'video' }) {
  const probe = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]).toString());
  const video = probe.streams.find((s) => s.codec_type === 'video'), audio = probe.streams.find((s) => s.codec_type === 'audio');
  const seconds = Number(probe.format.duration);
  check(video?.width === width && video?.height === (width / 9) * 16 && !!audio, `${name}: ${video?.width}x${video?.height} ${video?.codec_name} with ${audio?.codec_name} sound, ${seconds.toFixed(1)}s, ${(probe.format.size / 1e6).toFixed(1)} MB`);
  const stamps = run('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', file]).toString().trim().split(/[\s,]+/).map(Number).sort((a, b) => a - b);
  const gap = Math.max(...stamps.slice(1).map((x, i) => x - stamps[i]));
  check(Math.abs(stamps.length - seconds * 30) <= 2 && gap < 0.036, `${name}: ${stamps.length} frames at 30 fps, longest gap between two ${(gap * 1000).toFixed(1)} ms`);
  const decoded = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'null', '-']).stderr.toString().trim();
  check(!decoded, `${name}: every frame decodes ${decoded.slice(0, 200)}`);
  // A blurred picture: neighbouring points hardly differ. Drawn films score 3 to 8, a stretched blur below 0.5.
  const [w, h] = [180, 320], raw = run('ffmpeg', ['-v', 'error', '-i', file, '-vf', `fps=2,scale=${w}:${h},format=gray`, '-f', 'rawvideo', '-']);
  const detail = Array.from({ length: raw.length / (w * h) }, (_, n) => {
    let sum = 0, count = 0;
    // The upper half, without the caption.
    for (let y = 0; y < h * 0.45; y++) for (let x = 1; x < w; x++) { const i = n * w * h + y * w + x; sum += Math.abs(raw[i] - raw[i - 1]); count++; }
    return sum / count;
  }).sort((a, b) => a - b);
  const middle = detail[Math.floor(detail.length / 2)];
  check(middle > 2 && detail[Math.floor(detail.length / 10)] > 1, `${name}: the picture is sharp (detail ${middle.toFixed(1)}, a blur is below 0.5)`);
  // A frozen picture: nothing moves for longer than a third of a second.
  const still = [...spawnSync('ffmpeg', ['-hide_banner', '-i', file, '-an', '-vf', 'freezedetect=n=0.0003:d=0.34', '-f', 'null', '-']).stderr.toString().matchAll(/freeze_start: ([\d.]+)/g)].map((m) => m[1]);
  check(!still.length, `${name}: no frozen picture ${still.length ? `(${still.join(', ')} s)` : ''}`);
  if (voice) {
    const spots = [0, seconds / 2, seconds - 4].map((at) => lateness(file, voice, at));
    check(spots.every((ms) => Math.abs(ms) < 25), `${name}: sound is ${spots.map((ms) => ms.toFixed(1)).join(' / ')} ms off at the start, middle and end`);
  }
  return { seconds, frames: stamps.length, size: Number(probe.format.size) };
}
