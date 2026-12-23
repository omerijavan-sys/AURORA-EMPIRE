/**
 * Astria Studio in a real (headless) Chromium with a fake microphone: a Pro member makes a project, adds a track, draws
 * piano notes, makes a drum pattern, generates a Lyria clip (faked: no paid call), records from the microphone, mixes,
 * saves, reloads, and exports a WAV, which is checked; then a Free member gets the locked preview. The app is the built
 * /ai/ (served from SITE), Supabase is answered here, and the studio function runs for real on localhost:8790
 * (studio_e2e_server.ts). Run with studio_e2e.sh. Needs CHROMIUM (path to a Chromium) and playwright-core (or PLAYWRIGHT_CORE).
 */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, extname } from "node:path";
import assert from "node:assert/strict";
// playwright-core from PLAYWRIGHT_CORE (a path to its index.mjs) when it isn't installed beside this file
const { chromium } = await import(process.env.PLAYWRIGHT_CORE ?? "playwright-core");

const SITE = process.env.SITE, FN = "http://localhost:8790", SB = "https://nrtvvddlnreqskzqksss.supabase.co";
const PRO = "00000000-0000-4000-8000-000000000003", FREE = "00000000-0000-4000-8000-000000000001";
const log = (m) => console.log(`ok  ${m}`);

// ---------------------------------------------------------------- the built app, with /ai/studio/* going to /ai/index.html (as vercel.json does)
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".webmanifest": "application/json" };
const server = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (/^\/ai\/studio(\/|$)/.test(p) || p === "/ai/" || p === "/ai") p = "/ai/index.html";
  try { const d = await readFile(join(SITE, p)); res.writeHead(200, { "Content-Type": types[extname(p)] ?? "application/octet-stream" }); res.end(d); }
  catch { res.writeHead(404); res.end("missing"); }
}).listen(4173);

const b64u = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (sub) => `${b64u({ alg: "none", typ: "JWT" })}.${b64u({ sub, role: "authenticated", exp: 4102444800, aud: "authenticated" })}.sig`;
const userOf = (sub) => ({ id: sub, aud: "authenticated", role: "authenticated", email: `${sub.slice(-1)}@test`, user_metadata: { full_name: "Test" }, app_metadata: {}, created_at: "2026-01-01T00:00:00Z", is_anonymous: false });
const account = (plan) => ({ plan, name: plan === "pro" ? "Pro" : "Free", price_kes: 0, features: [], admin: false, subscription_status: plan === "pro" ? "active" : "none",
  subscription_end_date: null, next_credit_reset: null, credits_balance: 9940, topup_credits: 0, daily_credits: 50, daily_credits_used: 0, period_credits: 10000, plan_left: 9940, available: 9940 });

async function open(browser, sub, plan) {
  const ctx = await browser.newContext({ acceptDownloads: true, permissions: ["microphone"] });
  await ctx.addInitScript(([key, session]) => { localStorage.setItem(key, session); }, ["sb-nrtvvddlnreqskzqksss-auth-token", JSON.stringify({
    access_token: jwt(sub), refresh_token: "r", token_type: "bearer", expires_in: 3600 * 24 * 365, expires_at: 4102444800, user: userOf(sub) })]);
  await ctx.route(`${SB}/**`, async (route) => {
    const req = route.request(), url = new URL(req.url());
    if (url.pathname === "/auth/v1/user") return route.fulfill({ json: userOf(sub) });
    if (url.pathname === "/rest/v1/rpc/ai_my_account") return route.fulfill({ json: account(plan) });
    if (url.pathname.startsWith("/rest/v1/")) return route.fulfill({ json: null });
    if (url.pathname === "/functions/v1/astria-studio") {
      const r = await fetch(`${FN}/functions/v1/astria-studio`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: req.headers()["authorization"] ?? "" }, body: req.postData() });
      return route.fulfill({ status: r.status, contentType: "application/json", body: await r.text(), headers: { "Access-Control-Allow-Origin": "*" } });
    }
    const up = /^\/storage\/v1\/object\/upload\/sign\/([^/]+)\/(.+)$/.exec(url.pathname);
    if (up) {
      // supabase-js sends the file as multipart form data: keep the file part, as Supabase Storage does
      let body = req.postDataBuffer();
      const boundary = /boundary=([^;]+)/.exec(req.headers()["content-type"] ?? "")?.[1];
      if (boundary) {
        const parts = body.toString("latin1").split(`--${boundary}`);
        const file = parts.find((p) => /filename=|content-type: audio/i.test(p.slice(0, p.indexOf("\r\n\r\n"))));
        if (file) { const start = file.indexOf("\r\n\r\n") + 4; body = Buffer.from(file.slice(start, file.length - 2), "latin1"); }
      }
      await fetch(`${FN}/__put?bucket=${up[1]}&path=${encodeURIComponent(decodeURIComponent(up[2]))}`, { method: "POST", body });
      return route.fulfill({ json: { Key: `${up[1]}/${up[2]}` }, headers: { "Access-Control-Allow-Origin": "*" } });
    }
    return route.fulfill({ json: {} });
  });
  await ctx.route("https://signed.test/**", async (route) => {
    const m = /^https:\/\/signed\.test\/([^/]+)\/(.+)$/.exec(route.request().url());
    const r = await fetch(`${FN}/__get?bucket=${m[1]}&path=${encodeURIComponent(m[2])}`);
    return route.fulfill({ status: r.status, body: Buffer.from(await r.arrayBuffer()), headers: { "Access-Control-Allow-Origin": "*", "Content-Type": "application/octet-stream" } });
  });
  // nothing else leaves the machine
  await ctx.route(/^https?:\/\/(?!localhost)/, (route) => { const u = route.request().url(); return u.startsWith(SB) || u.startsWith("https://signed.test") ? route.fallback() : route.abort(); });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("page error:", e.message));
  return { ctx, page };
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, headless: true,
  args: ["--no-sandbox", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
try {
  // ---------------------------------------------------------------- Pro
  const { ctx, page } = await open(browser, PRO, "pro");
  await page.goto("http://localhost:4173/ai/studio");
  await page.getByText("No projects yet").waitFor({ timeout: 30000 });
  log("Pro: My Projects is empty (no demo songs)");
  await page.getByRole("button", { name: "New project" }).click();
  await page.waitForURL(/\/ai\/studio\/[0-9a-f-]{36}$/);
  const projectId = page.url().split("/").pop();
  await page.getByText("Channel rack", { exact: true }).waitFor();
  log("creates a project and opens the editor with 6 tracks");
  assert.equal(await page.getByRole("button", { name: /^Delete (Vocal|Drums|Bass|Melody|Chords|FX)$/ }).count(), 6);

  await page.getByRole("button", { name: "Track", exact: true }).click();
  await page.getByRole("menuitem", { name: "Bass", exact: true }).click();
  await page.getByRole("button", { name: "Delete Bass 2" }).waitFor();
  log("adds a track");

  await page.getByRole("button", { name: "Melody", exact: true }).click();
  await page.getByRole("button", { name: /New pattern on Melody/ }).click();
  const grid = page.getByTestId("piano-grid");
  await grid.waitFor();
  const box = await grid.boundingBox();
  for (const [x, row] of [[2, 30], [70, 28], [134, 26], [200, 30]]) await page.mouse.click(box.x + x, box.y + row * 14 + 7);
  assert.equal(await page.getByRole("button", { name: /^Note / }).count(), 4);
  log("draws 4 piano notes");

  await page.getByRole("tab", { name: "Drum Pads" }).click();
  for (const s of ["Kick step 1", "Kick step 9", "Snare step 5", "Snare step 13", "Hi-hat step 3", "Hi-hat step 7"]) await page.getByRole("button", { name: s, exact: true }).click();
  await page.getByRole("button", { name: "Add to timeline" }).click();
  await page.getByText("Pattern added to the timeline.").waitFor();
  log("makes a drum pattern and puts it on the timeline");

  await page.getByRole("tab", { name: "AI Generate" }).click();
  await page.getByRole("radio", { name: /Lyria Clip/ }).click();
  await page.getByLabel("Describe the music").fill("bright afrobeats hook");
  await page.getByRole("button", { name: "Generate · 60 credits" }).click();
  await page.getByRole("button", { name: /Lyria Clip clip on AI · Lyria Clip/ }).waitFor({ timeout: 30000 });
  log("generates a Lyria Clip (faked) that lands on the timeline as audio");

  await page.getByRole("button", { name: "Record into the armed track (R)" }).click();
  await page.getByText("● REC").waitFor();
  await page.waitForTimeout(2500);
  await page.getByRole("button", { name: "Stop recording (R)" }).click();
  await page.getByText("Recording added.").waitFor({ timeout: 20000 });
  await page.getByRole("button", { name: /Take clip on Vocal/ }).waitFor();
  log("records 2.5 s from the (fake) microphone into the armed vocal track");

  await page.getByRole("tab", { name: "Mixer" }).click();
  const verb = page.getByRole("slider", { name: "Verb" }).first();
  assert.ok(await page.getByRole("tabpanel").getByRole("slider", { name: "Volume of Vocal" }).isVisible(), "the vocal fader is on screen");
  await verb.focus(); for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowUp");
  log("turns up the vocal reverb in the mixer");

  await page.getByRole("button", { name: "Play (Space)" }).click();
  await page.waitForTimeout(1500);
  const playing = await page.getByRole("button", { name: "Pause (Space)" }).isVisible();
  assert.ok(playing, "playing");
  const posText = await page.locator("header span.font-mono").textContent();
  assert.doesNotMatch(posText, /0:00\.0/);
  await page.keyboard.press("Space");
  log(`plays all tracks together (playhead at ${posText.trim()}), Space pauses`);

  await page.keyboard.press("Control+s");
  await page.getByText("Saved", { exact: true }).first().waitFor();
  log("saves with Ctrl+S");

  await page.reload();
  await page.getByText("Channel rack", { exact: true }).waitFor();
  const clips = await page.getByRole("button", { name: / clip on / }).count();
  assert.equal(clips, 4, "4 clips after reload");
  await page.waitForFunction(() => !document.body.innerText.includes("Loading audio"), null, { timeout: 20000 });
  assert.equal(await page.getByText("Audio missing").count(), 0, "both audio clips load after a reload");
  const saved = await (await fetch(`${FN}/functions/v1/astria-studio`, { method: "POST", headers: { Authorization: `Bearer user:${PRO}`, "Content-Type": "application/json" }, body: JSON.stringify({ action: "get", id: projectId }) })).json();
  const d = saved.project.doc;
  assert.equal(d.tracks.length, 8, "6 + Bass 2 + AI track");
  assert.equal(d.clips.find((c) => c.kind === "notes").notes.length, 4);
  assert.equal(d.clips.find((c) => c.kind === "drums").steps.flat().filter((v) => v > 0).length, 6);
  assert.ok(d.tracks.find((t) => t.type === "vocal").reverb > 0.2, "reverb change saved");
  assert.ok(d.clips.find((c) => c.audio?.src === "rec"), "recording saved"); assert.ok(d.clips.find((c) => c.audio?.src === "gen"), "generated audio saved");
  log("after a reload: 8 tracks, 4 clips, notes, drum steps, mixer and both audio clips are all there");
  if (process.env.SHOTS) {
    await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(400);
    await page.screenshot({ path: `${process.env.SHOTS}/studio-desktop.png` });
    await page.getByRole("tab", { name: "Mixer" }).click(); await page.waitForTimeout(300);
    await page.screenshot({ path: `${process.env.SHOTS}/studio-mixer.png` });
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(400);
    await page.screenshot({ path: `${process.env.SHOTS}/studio-phone.png` });
    await page.setViewportSize({ width: 1280, height: 720 });
  }

  let silentNote = false;
  page.on("console", () => {});
  const watch = page.getByText(/couldn't be loaded and will be silent/).waitFor({ timeout: 60000 }).then(() => { silentNote = true; }).catch(() => {});
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 60000 }), page.getByRole("button", { name: "Export WAV" }).click()]);
  const wav = await readFile(await download.path());
  assert.equal(wav.toString("ascii", 0, 4), "RIFF"); assert.equal(wav.toString("ascii", 8, 12), "WAVE");
  const ch = wav.readUInt16LE(22), rate = wav.readUInt32LE(24), dataLen = wav.readUInt32LE(40);
  const seconds = dataLen / (ch * 2 * rate);
  let peak = 0; for (let o = 44; o < wav.length; o += 2) peak = Math.max(peak, Math.abs(wav.readInt16LE(o)));
  assert.equal(ch, 2); assert.ok(seconds > 4, `length ${seconds}`); assert.ok(peak > 1000, `peak ${peak}`); assert.ok(peak < 32767, "no clipped samples");
  assert.equal(download.suggestedFilename(), "My song 1.wav");
  void watch; assert.equal(silentNote, false, "every audio clip was in the export");
  log(`exports “${download.suggestedFilename()}”: ${seconds.toFixed(1)} s stereo WAV at ${rate} Hz, peak ${(peak / 327.67).toFixed(0)}%`);
  await ctx.close();

  // ---------------------------------------------------------------- Free
  const f = await open(browser, FREE, "free");
  await f.page.goto("http://localhost:4173/ai/studio");
  await f.page.getByRole("button", { name: "Upgrade to Pro" }).waitFor({ timeout: 30000 });
  if (process.env.SHOTS) await f.page.screenshot({ path: `${process.env.SHOTS}/studio-locked.png` });
  assert.equal(await f.page.getByText("Channel rack", { exact: true }).count(), 0);
  await f.page.goto(`http://localhost:4173/ai/studio/${projectId}`);
  await f.page.getByRole("button", { name: "Upgrade to Pro" }).waitFor();
  log("Free: sees the locked preview with Upgrade to Pro, also at a project's address");
  await f.ctx.close();
  console.log("all browser tests passed");
} finally {
  await browser.close(); server.close();
}
