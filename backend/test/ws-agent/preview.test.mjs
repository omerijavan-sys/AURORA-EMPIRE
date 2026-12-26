// Tests start_preview, project folders and page reads of the running app (aurora-ws-preview.ts, the sandbox client and
// the agent loop). The sandbox is a real folder on this computer: the launcher really starts servers (a static site,
// an npm `serve` app, a crashing script) and really waits for their ports; only Daytona's preview address is made up.
// Run: node --experimental-strip-types backend/test/ws-agent/preview.test.mjs
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { previewPlan, projectFolder, portFromText, parseLaunch, STATIC } from "../../functions/_shared/aurora-ws-preview.ts";
import { sandboxClient } from "../../functions/_shared/aurora-ws-sandbox-client.ts";
import { runAgent, newState, normalizeArgs, systemPrompt } from "../../functions/_shared/aurora-ws-agent.ts";
import { checksIn } from "../../functions/_shared/aurora-ws-checks.ts";

let passed = 0;
const test = async (name, f) => { await f(); passed++; console.log("ok -", name); };
const M = (o) => new Map(Object.entries(o));

// ---------------------------------------------------------------- a real sandbox behind aurora-ws-sandbox's requests
function sandboxServer() {
  const dir = mkdtempSync(join(tmpdir(), "aurora-pv-"));
  const ran = [], kids = [];
  const run = (command, wait) => new Promise((resolve) => {
    ran.push(command);
    const child = spawn("sh", ["-c", `export CI=1; ${command}`], { cwd: dir, env: { ...process.env, npm_config_update_notifier: "false" } });
    kids.push(child);
    let out = ""; child.stdout.on("data", (b) => { out += b; }); child.stderr.on("data", (b) => { out += b; });
    const timer = setTimeout(() => resolve({ session: "s", cmd: "c", exit: null, running: true, output: out }), wait * 1000);
    child.on("close", (code) => { clearTimeout(timer); resolve({ session: "s", cmd: "c", exit: code ?? 1, running: false, output: out }); });
  });
  const fetch = async (url, init) => {
    const fn = url.split("/").pop(), b = JSON.parse(init.body);
    let j = {};
    if (fn === "aurora-ws-sandbox") {
      if (b.action === "status") j = { configured: true, allowed: true };
      else if (b.action === "sync") { for (const f of b.files) { const p = join(dir, f.path); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, f.content); } for (const p of b.remove ?? []) rmSync(join(dir, p), { force: true }); j = { synced: {} }; }
      else if (b.action === "run") j = await run(b.command, b.wait);
      else if (b.action === "preview") j = { url: `https://${b.port}-sbx.proxy.daytona.works/?tkn=x` };
    } else if (fn === "aurora-browser-page") j = { ok: false, error: "That port is not allowed." };
    else if (fn === "aurora-ws-browser") return new Response(JSON.stringify({ error: "Free plan browser minutes limit reached" }), { status: 402 });
    return new Response(JSON.stringify(j), { status: 200 });
  };
  const client = sandboxClient({ base: "https://x.supabase.co", anon: "k", session: "Bearer t", project: "p", fetch });
  const stopAll = () => { try { const pid = Number(readFileSync(join(dir, ".aurora/dev.pid"), "utf8")); process.kill(-pid, "SIGKILL"); } catch { /* none */ } };
  return { dir, ran, client, stopAll };
}

function provider(script) {
  const sent = [];
  const fetch = async (_url, init) => {
    sent.push(JSON.parse(init.body));
    const next = script.shift(); if (!next) throw new Error("no more scripted replies");
    return new Response(JSON.stringify({ choices: [{ message: typeof next === "string" ? { role: "assistant", content: next } : next }] }), { status: 200 });
  };
  return { fetch, sent };
}
const tc = (name, args) => ({ id: `id_${name}_${Math.random().toString(36).slice(2, 7)}`, type: "function", function: { name, arguments: JSON.stringify(args) } });
const calls = (...c) => ({ role: "assistant", content: "", tool_calls: c });
function deps(fetch, sandbox, files = []) {
  const events = [], saved = new Map(files);
  return { events, saved, d: { fetch, cands: [{ url: "https://example.test/v1/chat/completions", headers: {}, model: "m", label: "test:model" }], project: "Demo", mode: "auto", rules: new Set(), context: "",
    files: new Map(files), store: { save: async (p, c) => { saved.set(p, c); }, remove: async (p) => { saved.delete(p); } }, sandbox, emit: (e) => events.push(e), signal: new AbortController().signal, charge: async () => true } };
}
const results = (ev, name) => ev.filter((e) => e.t === "result").filter((r) => !name || ev.find((c) => c.t === "call" && c.id === r.id)?.name === name);

// ---------------------------------------------------------------- plans
await test("plans: serve gets no --host (the flag that crashed it); Vite, Next.js and Astro are told to listen everywhere", async () => {
  const serve = previewPlan(M({ "package.json": JSON.stringify({ scripts: { dev: "npx serve . -l 4719" }, dependencies: { serve: "^14" } }) }));
  assert.equal(serve.command, "npm install --no-audit --no-fund --loglevel=error && npm run dev"); assert.equal(serve.port, 4719);
  assert.equal(previewPlan(M({ "package.json": JSON.stringify({ scripts: { dev: "vite" }, devDependencies: { vite: "^5" } }) })).command.endsWith("npm run dev -- --host 0.0.0.0"), true);
  assert.equal(previewPlan(M({ "package.json": JSON.stringify({ scripts: { dev: "vite" } }) })).port, 5173);
  assert.equal(previewPlan(M({ "package.json": JSON.stringify({ scripts: { dev: "vite --host" } }) })).command, "npm run dev");
  assert.equal(previewPlan(M({ "package.json": JSON.stringify({ scripts: { dev: "next dev" } }) })).command, "npm run dev -- -H 0.0.0.0");
  assert.equal(previewPlan(M({ "package.json": JSON.stringify({ scripts: { start: "node server.js" } }) })).command, "npm run start");
  assert.deepEqual(previewPlan(M({ "index.html": "<h1>x</h1>" })), { folder: "", command: STATIC, port: 4719, kind: "static" });
  assert.equal(previewPlan(M({ "site/public/index.html": "x" }), "site").folder, "site/public");
  assert.equal(previewPlan(M({ "api/app.py": "from flask import Flask\napp.run(port=5050)" }), "api").command, "python3 app.py");
  assert.equal(previewPlan(M({ "api/app.py": "from flask import Flask\napp.run(port=5050)" }), "api").port, 5050);
  assert.ok("error" in previewPlan(M({ "notes.md": "x" })));
  assert.equal(previewPlan(M({}), "", { command: "python3 -m http.server 8000" }).port, 8000);
  assert.equal(portFromText("serve -l tcp://0.0.0.0:4000"), 4000);
});

await test("the project folder follows Aurora's latest files, else the one folder with a project", async () => {
  const files = M({ "vibetok/index.html": "", "vibetok/css/style.css": "", "vibetok/js/app.js": "", "shop/package.json": "{}", "shop/src/main.js": "" });
  assert.equal(projectFolder(files, ["vibetok/js/app.js"]), "vibetok");
  assert.equal(projectFolder(files, ["vibetok/js/app.js", "shop/src/main.js"]), "shop");
  assert.equal(projectFolder(M({ "vibetok/index.html": "", "vibetok/js/app.js": "" })), "vibetok");
  assert.equal(projectFolder(M({ "index.html": "", "a/b.js": "" })), "");
  assert.equal(projectFolder(files), ""); // two projects and nothing changed yet: the root
});

await test("the program check runs inside the project's folder", async () => {
  const c = checksIn(M({ "calc/package.json": JSON.stringify({ scripts: { test: "node --test" } }), "calc/calc.js": "" }), "calc");
  assert.equal(c.folder, "calc"); assert.equal(c.steps[0].command, "cd 'calc' && npm install --no-audit --no-fund --loglevel=error");
  assert.ok(c.steps.some((s) => s.command === "cd 'calc' && CI=true npm test"));
  assert.equal(checksIn(M({ "package.json": "{}" }), "").steps[0].command, "npm install --no-audit --no-fund --loglevel=error");
});

await test("models that call the path file_path or filename still write the file", async () => {
  const a = { file_path: "x.js", content: "1" }; normalizeArgs("write_file", a); assert.deepEqual(a, { path: "x.js", content: "1" });
  const b = { filename: "y.js", code: "2" }; normalizeArgs("create_file", b); assert.deepEqual(b, { path: "y.js", content: "2" });
});

await test("the system prompt asks for one folder per new project, with subfolders and whole files", async () => {
  const p = systemPrompt({ project: "Demo", mode: "auto", native: true, context: "", sandbox: true });
  assert.match(p, /A NEW PROJECT GETS ITS OWN FOLDER/); assert.match(p, /vibetok\/css\/style\.css/); assert.match(p, /no placeholders/);
});

// ---------------------------------------------------------------- the launcher, for real
await test("a static site in its own folder: served, the port answers, the Preview gets its address", async () => {
  const s = sandboxServer();
  try {
    await s.client.sync([{ path: "vibetok/index.html", content: "<title>VibeTok</title><h1>Hello VibeTok</h1>" }, { path: "vibetok/css/style.css", content: "h1{color:red}" }]);
    const r = await s.client.startPreview(previewPlan(M({ "vibetok/index.html": "", "vibetok/css/style.css": "" }), "vibetok"));
    assert.equal(r.ok, true, r.output); assert.equal(r.port, 4719); assert.equal(r.url, "https://4719-sbx.proxy.daytona.works/?tkn=x");
    const page = await s.client.browserOpen("http://localhost:4719/");
    assert.ok(page.ok, page.text); assert.match(page.text, /Title: VibeTok/); assert.match(page.text, /Hello VibeTok/);
    const css = await s.client.browserRead("http://0.0.0.0:4719/css/style.css");
    assert.match(css.text, /color:red/);
  } finally { s.stopAll(); }
});

await test("a server that crashes: start_preview says it did NOT start, with the log, and gives no address", async () => {
  const s = sandboxServer();
  try {
    await s.client.sync([{ path: "package.json", content: JSON.stringify({ scripts: { dev: "node -e \"console.error('ArgError: unknown or unexpected option: --host'); process.exit(1)\"" } }) }]);
    const r = await s.client.startPreview(previewPlan(M({ "package.json": JSON.stringify({ scripts: { dev: "node -e x" } }) })));
    assert.equal(r.ok, false); assert.equal(r.url, undefined);
    assert.match(r.output, /did NOT start: the server stopped \(exit 1\)/); assert.match(r.output, /unknown or unexpected option/);
  } finally { s.stopAll(); }
});

await test("the agent: Aurora builds VibeTok in its folder, start_preview finds that folder by itself, a second start replaces the first", async () => {
  const s = sandboxServer();
  try {
    const { fetch } = provider([
      calls(tc("write_file", { path: "vibetok/index.html", content: "<link rel=\"stylesheet\" href=\"css/style.css\"><h1>VibeTok</h1><script src=\"js/app.js\" defer></script>" }),
        tc("write_file", { path: "vibetok/css/style.css", content: "h1{}" }), tc("write_file", { file_path: "vibetok/js/app.js", content: "console.log(1)" })),
      calls(tc("start_preview", { folder: "", command: "", port: 0 })),
      calls(tc("start_preview", {})),
      calls(tc("browser_open", { url: "http://localhost:4719/" })),
      "Built VibeTok in vibetok/ and it's running in the Preview tab.",
    ]);
    const { d, events, saved } = deps(fetch, s.client);
    await runAgent(d, newState([{ role: "user", text: "create a tiktok clone called vibetok" }]));
    assert.deepEqual([...saved.keys()].sort(), ["vibetok/css/style.css", "vibetok/index.html", "vibetok/js/app.js"]);
    const pv = results(events, "start_preview");
    assert.equal(pv.length, 2); assert.ok(pv.every((r) => r.status === "done" && r.preview === "https://4719-sbx.proxy.daytona.works/?tkn=x"), JSON.stringify(pv));
    assert.match(pv[0].text, /static files in vibetok/);
    const page = results(events, "browser_open")[0];
    assert.equal(page.status, "done"); assert.match(page.text, /VibeTok/);
  } finally { s.stopAll(); }
});

await test("the user's own project (npm `serve` on port 4719): installs, starts and answers", async () => {
  const s = sandboxServer();
  const files = { "package.json": JSON.stringify({ name: "auraa", private: true, scripts: { dev: "npx serve . -l 4719" }, dependencies: { serve: "^14.2.4" } }), "index.html": "<title>VibeTok</title><h1>served</h1>" };
  try {
    await s.client.sync(Object.entries(files).map(([path, content]) => ({ path, content })));
    const r = await s.client.startPreview(previewPlan(M(files)));
    assert.equal(r.ok, true, r.output); assert.equal(r.port, 4719); assert.match(r.output, /Accepting connections/);
  } finally { s.stopAll(); }
});

console.log(`\n${passed} tests passed`);
process.exit(0);
