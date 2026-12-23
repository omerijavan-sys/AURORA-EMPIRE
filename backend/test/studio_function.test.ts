/**
 * astria-studio edge function tests: the real function, the real database functions on a local Postgres (studio_fn.sh sets
 * it up), storage in memory, and aurora-ai-create and Google's model list faked at fetch(). Run with studio_fn.sh.
 */
import nodeAssert from "node:assert/strict";
const assert = (v: unknown, msg?: string) => nodeAssert.ok(v, msg);
const assertEquals = (a: unknown, b: unknown, msg?: string) => nodeAssert.deepEqual(a, b, msg);
const assertMatch = (s: string, re: RegExp) => nodeAssert.match(s, re);
import { objects, sql } from "./studio_mock_supabase.ts";

const FREE = "00000000-0000-4000-8000-000000000001", LITE = "00000000-0000-4000-8000-000000000002";
const PRO = "00000000-0000-4000-8000-000000000003", PRO2 = "00000000-0000-4000-8000-000000000004";

Deno.env.set("SUPABASE_URL", "https://project.test");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "service");
Deno.env.set("SUPABASE_ANON_KEY", "anon-key");
Deno.env.set("GEMINI_API_KEY", "AIzaFAKEKEYFORTESTS000000000000");

// ---------------------------------------------------------------- fakes for the network
const created: { auth: string; body: Record<string, unknown> }[] = [];
let createReply: (body: Record<string, unknown>, auth: string) => Promise<Response> = async (body, auth) => {
  const uid = auth.replace("Bearer user:", "");
  const id = crypto.randomUUID();
  await sql(`insert into public.ai_media_jobs (id, user_id, model, kind, prompt, credits) values ('${id}', '${uid}', '${body.model}', 'music', 'p', 150)`);
  return Response.json({ job: { id, model: body.model, kind: "music", prompt: body.prompt, status: "running", url: null, mime: null, lyrics: null, credits: 150, error: null, created_at: new Date().toISOString() }, account: { available: 9850 } });
};
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("https://project.test/functions/v1/aurora-ai-create")) {
    const body = JSON.parse(String(init?.body ?? "{}"));
    const auth = new Headers(init?.headers).get("Authorization") ?? "";
    created.push({ auth, body });
    if (body.action === "status") return Response.json({ job: { id: body.id, status: "done", url: "https://signed.test/x" } });
    return createReply(body, auth);
  }
  if (url.startsWith("https://generativelanguage.googleapis.com/v1beta/models")) {
    return Response.json({ models: [{ name: "models/lyria-3-clip-preview" }, { name: "models/lyria-3-pro-preview" }, { name: "models/lyria-3.5" }] });
  }
  throw new Error(`unexpected fetch ${url}`);
}) as typeof fetch;

// ---------------------------------------------------------------- the function
let handler: (r: Request) => Promise<Response> = () => { throw new Error("not served"); };
(Deno as unknown as { serve: (h: typeof handler) => void }).serve = (h) => { handler = h; };
await import("../functions/astria-studio/index.ts");

async function call(token: string | null, body: unknown) {
  const r = await handler(new Request("https://project.test/functions/v1/astria-studio", { method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: typeof body === "string" ? body : JSON.stringify(body) }));
  return { status: r.status, body: await r.json() };
}
const as = (uid: string) => (body: unknown) => call(`user:${uid}`, body);
const free = as(FREE), lite = as(LITE), pro = as(PRO), pro2 = as(PRO2);

const doc = (tracks = [{ id: "v1", name: "Vocal", type: "vocal", instrument: "none", color: "#f472b6", mute: false, solo: false, arm: true, volume: 0.8, pan: 0, eq: { low: 0, mid: 0, high: 0 }, reverb: 0.2, delay: 0, comp: 0.4, gain: 1 }]) =>
  ({ v: 1, tracks, clips: [], markers: [], loop: { on: false, start: 0, end: 16 }, master: { volume: 0.9 }, metronome: false, snap: 0.25 });
const meta = { name: "Test song", bpm: 96, key_root: "A", scale: "minor", time_sig: "4/4" };

Deno.test("signed out and guest sessions are refused", async () => {
  assertEquals((await call(null, { action: "list" })).status, 401);
  assertEquals((await call("anon:00000000-0000-4000-8000-000000000007", { action: "list" })).status, 401);
  assertEquals((await call("nonsense", { action: "list" })).status, 401);
});

Deno.test("Free and Lite are refused on every studio action, on the server", async () => {
  const id = crypto.randomUUID();
  const actions = [{ action: "access" }, { action: "list" }, { action: "get", id }, { action: "create", project: { ...meta, doc: doc(), lyrics: "" } },
    { action: "save", id, version: 1, project: { ...meta, doc: doc(), lyrics: "" } }, { action: "rename", id, name: "x" }, { action: "duplicate", id, name: "x" },
    { action: "delete", id }, { action: "upload", project_id: id, mime: "audio/webm" }, { action: "sign", project_id: id, rec: [], gen: [] }, { action: "models" },
    { action: "generate", project_id: id, model: "lyria-clip", prompt: "song" }, { action: "status", id }, { action: "jobs", project_id: id }, { action: "placed", id }];
  for (const who of [free, lite]) {
    for (const a of actions) {
      const r = await who(a);
      assertEquals(r.status, 403, `${a.action} should be refused`);
      assertEquals(r.body.upgrade, true); assertEquals(r.body.needs, "pro");
    }
  }
  assertEquals(created.length, 0, "nothing was sent to aurora-ai-create");
});

Deno.test("Pro: create, save, reload, rename, conflict", async () => {
  const c = await pro({ action: "create", project: { ...meta, doc: doc(), lyrics: "[Chorus]\nNakupenda" } });
  assertEquals(c.status, 200);
  const id = c.body.project.id;
  assertEquals(c.body.project.version, 1);
  const withClip = { ...doc(), clips: [{ id: "a1", track: "v1", kind: "audio", name: "Take", start: 0, length: 8, offset: 0, loop: false, fadeIn: 0, fadeOut: 0, gain: 1,
    audio: { src: "rec", ref: `${PRO}/${id}/take1.webm`, duration: 4, offset: 0.02 } }] };
  objects.set("astria-studio", new Map([[`${PRO}/${id}/take1.webm`, 1000]]));
  const s = await pro({ action: "save", id, version: 1, project: { ...meta, bpm: 100, doc: withClip, lyrics: "[Chorus]\nNakupenda sana" } });
  assertEquals(s.status, 200); assertEquals(s.body.version, 2);
  const g = await pro({ action: "get", id });
  assertEquals(g.status, 200);
  assertEquals(Number(g.body.project.bpm), 100); assertEquals(g.body.project.doc.clips.length, 1); assertEquals(g.body.project.lyrics, "[Chorus]\nNakupenda sana");
  assertEquals(g.body.urls[`${PRO}/${id}/take1.webm`], `https://signed.test/astria-studio/${PRO}/${id}/take1.webm`);
  // an old tab saving
  const old = await pro({ action: "save", id, version: 1, project: { ...meta, doc: doc(), lyrics: "" } });
  assertEquals(old.status, 409); assertEquals(old.body.conflict, true); assertEquals(old.body.version, 2);
  assertEquals((await pro({ action: "rename", id, name: "  Renamed  " })).body.project.name, "Renamed");
  const list = await pro({ action: "list" });
  assert(list.body.projects.some((p: { id: string }) => p.id === id));
  assert(!list.body.projects[0].doc, "the list has no documents");
});

Deno.test("Pro: bad input is refused with a reason", async () => {
  const id = (await pro({ action: "create", project: { ...meta, doc: doc(), lyrics: "" } })).body.project.id;
  const bad = async (project: unknown) => (await pro({ action: "save", id, version: null, project })).status;
  assertEquals(await bad({ ...meta, bpm: 1000, doc: doc() }), 400);
  assertEquals(await bad({ ...meta, name: "", doc: doc() }), 400);
  assertEquals(await bad({ ...meta, doc: { ...doc(), clips: [{ id: "a", track: "v1", kind: "audio", name: "x", start: 0, length: 1, offset: 0, loop: false, fadeIn: 0, fadeOut: 0, gain: 1,
    audio: { src: "rec", ref: `${PRO2}/${id}/x.webm`, duration: 1, offset: 0 } }] } }), 400);
  const r = await pro({ action: "save", id, version: null, project: { ...meta, doc: { ...doc(), clips: [{ id: "n", track: "nope", kind: "notes", name: "x", start: 0, length: 1, offset: 0, loop: false, fadeIn: 0, fadeOut: 0, gain: 1, notes: [] }] } } });
  assertEquals(r.status, 400); assertMatch(r.body.error, /track that doesn't exist/);
  assertEquals((await call(`user:${PRO}`, "{not json")).status, 400);
  assertEquals((await pro({ action: "save", id, version: null, project: { ...meta, doc: doc(), lyrics: "x".repeat(2_600_000) } })).status, 413);
  assertEquals((await pro({ action: "nope" })).status, 400);
});

Deno.test("people only reach their own projects", async () => {
  const id = (await pro({ action: "create", project: { ...meta, doc: doc(), lyrics: "" } })).body.project.id;
  for (const a of [{ action: "get", id }, { action: "rename", id, name: "x" }, { action: "duplicate", id, name: "x" }, { action: "delete", id },
    { action: "upload", project_id: id, mime: "audio/webm" }, { action: "save", id, version: null, project: { ...meta, doc: doc(), lyrics: "" } }]) {
    assertEquals((await pro2(a)).status, 404, `${a.action} on someone else's project`);
  }
  // signing only gives links to your own files
  objects.get("astria-studio")!.set(`${PRO}/${id}/mine.webm`, 1);
  const s = await pro2({ action: "sign", project_id: id, rec: [`${PRO}/${id}/mine.webm`], gen: [] });
  assertEquals(s.status, 404);
});

Deno.test("Pro: recordings upload into the project's own folder, copy with duplicates and go with deletes", async () => {
  const id = (await pro({ action: "create", project: { ...meta, doc: doc(), lyrics: "" } })).body.project.id;
  const u = await pro({ action: "upload", project_id: id, mime: "audio/webm;codecs=opus" });
  assertEquals(u.status, 200); assertEquals(u.body.bucket, "astria-studio"); assertEquals(u.body.mime, "audio/webm");
  assertMatch(u.body.path, new RegExp(`^${PRO}/${id}/[0-9a-f-]{36}\\.webm$`));
  assertEquals((await pro({ action: "upload", project_id: id, mime: "text/html" })).status, 400);
  objects.get("astria-studio")!.set(u.body.path, 500);
  await pro({ action: "save", id, version: null, project: { ...meta, doc: { ...doc(), clips: [{ id: "a1", track: "v1", kind: "audio", name: "Take", start: 0, length: 4, offset: 0, loop: false, fadeIn: 0, fadeOut: 0, gain: 1, audio: { src: "rec", ref: u.body.path, duration: 2, offset: 0 } }] }, lyrics: "" } });
  const d = await pro({ action: "duplicate", id, name: "Copy" });
  assertEquals(d.status, 200); assertEquals(d.body.missing, 0);
  const copy = d.body.project.id;
  const copied = u.body.path.replace(`/${id}/`, `/${copy}/`);
  assert(objects.get("astria-studio")!.has(copied), "the recording was copied");
  const g = await pro({ action: "get", id: copy });
  assertEquals(g.body.project.doc.clips[0].audio.ref, copied); assert(g.body.urls[copied]);
  assertEquals((await pro({ action: "delete", id })).status, 200);
  assert(!objects.get("astria-studio")!.has(u.body.path), "the original's recording was removed");
  assert(objects.get("astria-studio")!.has(copied), "the copy's recording stays");
  assertEquals((await pro({ action: "get", id })).status, 404);
});

Deno.test("models: Google's list decides which can be used; Clip is 30 seconds", async () => {
  const r = await pro({ action: "models" });
  assertEquals(r.status, 200);
  const by = Object.fromEntries(r.body.models.map((m: { id: string }) => [m.id, m]));
  assertEquals(by["lyria-clip"].available, true); assertEquals(by["lyria-clip"].fixed_seconds, 30); assertEquals(by["lyria-clip"].credits, 60);
  assertEquals(by["lyria-3-5"].available, true);
  assertEquals(by["lyria-4"].available, false); assertMatch(by["lyria-4"].note, /Google isn't offering/);
  assertEquals(by["astria-music"].available, false);
  assertEquals(r.body.models.map((m: { id: string }) => m.id), ["lyria-clip", "lyria-pro", "lyria-3-5", "lyria-4", "astria-music"]);
  assert(!JSON.stringify(r.body).includes("AIza"), "the key never reaches the app");
});

Deno.test("generate: prompt from the project, sent with the person's own session, linked to the project", async () => {
  const id = (await pro({ action: "create", project: { ...meta, doc: doc(), lyrics: "[Verse]\nNakupenda sana" } })).body.project.id;
  created.length = 0;
  const r = await pro({ action: "generate", project_id: id, model: "lyria-3-5", prompt: "love song", style: "Afrobeats", mood: "Romantic", seconds: 120, target: "song", use_lyrics: true });
  assertEquals(r.status, 200);
  assertEquals(created.length, 1);
  assertEquals(created[0].auth, `Bearer user:${PRO}`);
  assertEquals(created[0].body.action, "create"); assertEquals(created[0].body.model, "lyria-3-5");
  const prompt = String(created[0].body.prompt);
  assertMatch(prompt, /^love song Genre: Afrobeats\. Mood: Romantic\. Tempo: 96 BPM, 4\/4 time, key of A minor\. Length: about 2 minutes\.\nLyrics:\n\[Verse\]\nNakupenda sana$/);
  assertEquals(r.body.account.available, 9850);
  const jobs = await pro({ action: "jobs", project_id: id });
  assertEquals(jobs.body.jobs.length, 1); assertEquals(jobs.body.jobs[0].id, r.body.job.id); assertEquals(jobs.body.jobs[0].target, "song");
  // a part for one track: no vocals, no lyrics
  created.length = 0;
  await pro({ action: "generate", project_id: id, model: "lyria-clip", prompt: "", style: "Amapiano", target: "track", track_id: "v1", track_type: "drums", use_lyrics: true });
  assertMatch(String(created[0].body.prompt), /drums and percussion only.*Instrumental only/s);
  // status goes to aurora-ai-create too
  assertEquals((await pro({ action: "status", id: r.body.job.id })).body.job.status, "done");
  // into someone else's project: refused before anything is charged
  created.length = 0;
  assertEquals((await pro2({ action: "generate", project_id: id, model: "lyria-clip", prompt: "x" })).status, 404);
  assertEquals(created.length, 0);
});

Deno.test("generate: out of credits comes back as it does in Create music", async () => {
  const id = (await pro({ action: "create", project: { ...meta, doc: doc(), lyrics: "" } })).body.project.id;
  const keep = createReply;
  createReply = () => Promise.resolve(Response.json({ error: "Out of credits, upgrade or top up", credits: true, cost: 150, plan: "pro", available: 20 }, { status: 402 }));
  const r = await pro({ action: "generate", project_id: id, model: "lyria-4", prompt: "x" });
  createReply = keep;
  assertEquals(r.status, 402); assertEquals(r.body.credits, true);
  assertEquals((await pro({ action: "jobs", project_id: id })).body.jobs.length, 0);
});
