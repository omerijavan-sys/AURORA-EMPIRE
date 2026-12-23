// Tests the Workspace's run, test, debug and fix loop (test_program and the automatic check in aurora-ws-agent.ts,
// aurora-ws-checks.ts). The sandbox here is a real one on this computer: every check command really runs (npm, node,
// python3, pytest, go), in a temporary folder, with the same shell commands Daytona gets. The model is a stand-in.
// Run: node --experimental-strip-types backend/test/ws-agent/check.test.mjs
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { runAgent, newState, MAX_FIX_ROUNDS } from "../../functions/_shared/aurora-ws-agent.ts";
import { detectChecks, verdict } from "../../functions/_shared/aurora-ws-checks.ts";

let passed = 0;
const test = async (name, f) => { await f(); passed++; console.log("ok -", name); };

// ---------------------------------------------------------------- stand-ins
function provider(script) {
  const sent = [];
  const fetch = async (_url, init) => {
    const body = JSON.parse(init.body); sent.push(body);
    const next = script.shift();
    if (!next) throw new Error("no more scripted replies");
    const message = typeof next === "string" ? { role: "assistant", content: next } : next;
    return new Response(JSON.stringify({ choices: [{ message }] }), { status: 200 });
  };
  return { fetch, sent };
}
const tc = (name, args, id = `id_${name}_${Math.random().toString(36).slice(2, 7)}`) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const calls = (...c) => ({ role: "assistant", content: "", tool_calls: c });

/** A sandbox that really runs commands, in a temporary folder (like ~/project in Daytona). */
function realSandbox({ ready = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "aurora-check-"));
  const ran = [];
  const api = {
    dir, ran,
    ready: async () => ready,
    sync: async (files) => { for (const f of files) { const p = join(dir, f.path); if (f.content === null) rmSync(p, { force: true }); else { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, f.content); } } },
    run: (command, wait = 110) => new Promise((resolve) => {
      ran.push(command);
      const child = spawn("sh", ["-c", command], { cwd: dir, env: { ...process.env, npm_config_update_notifier: "false" } });
      let out = "";
      child.stdout.on("data", (b) => { out += b; }); child.stderr.on("data", (b) => { out += b; });
      const timer = setTimeout(() => { resolve({ ok: true, output: out, running: true }); }, wait * 1000);
      child.on("close", (code) => { clearTimeout(timer); resolve({ ok: code === 0, output: out, exit_code: code ?? 1 }); });
    }),
    startPreview: async () => ({ ok: false, output: "n/a" }),
    logs: async () => ({ ok: true, output: "" }),
    browserOpen: async () => ({ ok: false, text: "" }), browserRead: async () => ({ ok: false, text: "" }),
  };
  return api;
}

function deps(fetch, o = {}) {
  const events = [], saved = new Map(o.files ?? []);
  let charges = 0;
  return {
    events, saved, charges: () => charges,
    d: {
      fetch, cands: [{ url: "https://example.test/v1/chat/completions", headers: {}, model: "m", label: "test:model" }],
      project: "Calc", mode: o.mode ?? "auto", rules: new Set(o.rules ?? []), context: "", files: new Map(o.files ?? []),
      store: { save: async (p, c) => { saved.set(p, c); }, remove: async (p) => { saved.delete(p); } },
      sandbox: o.sandbox ?? null, emit: (e) => events.push(e), signal: new AbortController().signal,
      charge: async () => { charges++; return true; }, ...o.extra,
    },
  };
}
const notes = (ev) => ev.filter((e) => e.t === "note").map((e) => e.text);
const history = (q) => [{ role: "user", text: q }];

// a small Node program with a real bug, and tests that catch it
const PKG = JSON.stringify({ name: "calc", version: "1.0.0", type: "module", scripts: { test: "node --test", start: "node index.js" } }, null, 2) + "\n";
const CALC_BUG = "export const add = (a, b) => a - b;\nexport const mul = (a, b) => a * b;\n";
const CALC_OK = "export const add = (a, b) => a + b;\nexport const mul = (a, b) => a * b;\n";
const CALC_TEST = "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { add, mul } from './calc.js';\ntest('add', () => assert.equal(add(2, 3), 5));\ntest('mul', () => assert.equal(mul(2, 3), 6));\n";
const INDEX = "import { add } from './calc.js';\nconsole.log('2 + 3 =', add(2, 3));\n";
const buildCalc = [tc("create_file", { path: "package.json", content: PKG }), tc("create_file", { path: "calc.js", content: CALC_BUG }), tc("create_file", { path: "calc.test.js", content: CALC_TEST }), tc("create_file", { path: "index.js", content: INDEX })];
const fixCalc = tc("edit_file", { path: "calc.js", old_text: "(a, b) => a - b", new_text: "(a, b) => a + b" });

// ---------------------------------------------------------------- detecting a project's check
await test("detect: Node with tests and start; Vite builds; Python with pytest and main.py; Go; a static site has none", async () => {
  const node = detectChecks(new Map([["package.json", PKG], ["calc.js", CALC_OK]]));
  assert.deepEqual(node.steps.map((s) => s.step), ["install", "test", "start"]);
  assert.match(node.steps[1].command, /CI=true npm test/);
  const vite = detectChecks(new Map([["package.json", JSON.stringify({ scripts: { dev: "vite", build: "vite build", test: "echo \"Error: no test specified\" && exit 1" } })], ["index.html", "<!doctype html>"]]));
  assert.deepEqual(vite.steps.map((s) => s.step), ["install", "build"], "the npm placeholder test and the dev server aren't run; the build is the check");
  const py = detectChecks(new Map([["main.py", "print(1)\n"], ["test_main.py", "def test_x(): pass\n"], ["requirements.txt", "requests\n"]]));
  assert.deepEqual(py.steps.map((s) => s.step), ["install", "build", "test", "start"]);
  assert.match(py.steps[3].command, /python3 'main\.py'.*< \/dev\/null/);
  assert.deepEqual(detectChecks(new Map([["go.mod", "module x\n"], ["main_test.go", ""]])).steps.map((s) => s.step), ["build", "test"]);
  const site = detectChecks(new Map([["index.html", "<!doctype html>"], ["app.js", "document.body.textContent = 'hi';\n"]]));
  assert.equal(site.steps.length, 0); assert.match(site.note, /Preview/);
  assert.deepEqual(detectChecks(new Map([["bot.js", "console.log('hi')\n"]])).steps.map((s) => s.step), [], "a lone file not named like an entry isn't guessed");
  assert.deepEqual(detectChecks(new Map([["index.js", "console.log('hi')\n"]])).steps.map((s) => s.step), ["build", "start"]);
});

await test("verdict: exit codes, servers that keep running, missing tools, still running, waiting for input", async () => {
  const start = { step: "start", label: "Starting the program", command: "x", wait: 35 }, build = { step: "build", label: "Building", command: "x", wait: 110 };
  assert.equal(verdict(build, 0, false, "").status, "passed");
  assert.equal(verdict(build, 2, false, "TS2304").status, "failed");
  assert.equal(verdict(start, 124, false, "listening on 4719").status, "passed");
  assert.equal(verdict(start, 1, false, "Traceback\n  x = input('> ')\nEOFError: EOF when reading a line").status, "passed");
  assert.equal(verdict(start, 1, false, "Error: listen EADDRINUSE").status, "failed");
  assert.equal(verdict(build, 127, false, "sh: 1: go: not found").status, "unavailable");
  assert.equal(verdict(build, undefined, true, "…").status, "unfinished");
});

// ---------------------------------------------------------------- the loop, with commands really running
await test("Full Auto: Aurora writes a buggy program, the automatic check runs its tests for real, she fixes the bug, the check passes", async () => {
  const sb = realSandbox();
  const { fetch, sent } = provider([
    calls(...buildCalc),
    "Built a calculator with add and mul, and tests.",
    calls(fixCalc),
    "Fixed add: it subtracted instead of adding.",
  ]);
  const { d, events, saved } = deps(fetch, { mode: "auto", sandbox: sb });
  await runAgent(d, newState(history("build a calculator module with tests")));
  assert.equal(saved.get("calc.js"), CALC_OK);
  assert.equal(sent.length, 4, "no extra model call once the check passed");
  const ns = notes(events);
  assert.ok(ns.includes("Checking that it works before handing it over."));
  assert.match(ns.find((n) => n.startsWith("The check found a problem")), /running the tests failed\)\. Aurora is fixing it: round 1 of 5/);
  assert.match(ns.at(-1), /^Tested in the sandbox and working: installing packages ✓, running the tests ✓, starting the program ✓ \(it ran and finished without an error\)\.$/);
  // the failing test output went back to Aurora, with the instruction to fix the code, not the tests
  const back = sent[2].messages.filter((m) => m.role === "tool").map((m) => m.content).join("\n");
  assert.match(back, /CHECK TEST \(CI=true npm test\): FAILED/); assert.match(back, /expected|5/); assert.match(back, /Never delete, skip or weaken a test/);
  // one card per step, the start step skipped in the failing round
  const firstRound = events.filter((e) => e.t === "result" && e.text.startsWith("CHECK") || (e.t === "result" && /^Skipped/.test(e.text))).slice(0, 3);
  assert.deepEqual(firstRound.map((e) => e.status), ["done", "error", "skipped"]);
  assert.ok(sb.ran.filter((c) => c.includes("npm test")).length === 2, "the tests ran twice, for real");
  rmSync(sb.dir, { recursive: true, force: true });
});

await test("Aurora runs test_program herself, fixes the failure and re-runs it: the finish check isn't repeated", async () => {
  const sb = realSandbox();
  const { fetch, sent } = provider([
    calls(...buildCalc, tc("test_program", { step: "all" })),
    calls(fixCalc, tc("test_program", { step: "all" })),
    "Built and tested the calculator; all tests pass.",
  ]);
  const { d, events } = deps(fetch, { mode: "auto", sandbox: sb });
  await runAgent(d, newState(history("build a calculator with tests and make sure it works")));
  assert.equal(sent.length, 3);
  assert.ok(!notes(events).includes("Checking that it works before handing it over."), "already checked after the last change");
  assert.match(notes(events).at(-1), /^Tested in the sandbox and working/);
  assert.ok(sent[0].tools.some((t) => t.function.name === "test_program"));
  assert.match(sent[0].messages[0].content, /DELIVER WORKING PROGRAMS/); assert.match(sent[1].messages[0].content, /This project's check: install: npm install/);
  rmSync(sb.dir, { recursive: true, force: true });
});

await test(`a bug Aurora can't fix: she gets ${MAX_FIX_ROUNDS} fix rounds, then says plainly what still fails`, async () => {
  const sb = realSandbox();
  const tries = Array.from({ length: MAX_FIX_ROUNDS }, (_, i) => [calls(tc("edit_file", { path: "calc.js", old_text: i === 0 ? "a - b" : `a - b - ${i - 1}`, new_text: `a - b - ${i}` })), `Tried fix ${i + 1}.`]).flat();
  const { fetch, sent } = provider([calls(...buildCalc), "Built it.", ...tries]);
  const { d, events } = deps(fetch, { mode: "auto", sandbox: sb });
  await runAgent(d, newState(history("build a calculator with tests")));
  const last = notes(events).at(-1);
  assert.match(last, new RegExp(`^Not working yet: after ${MAX_FIX_ROUNDS} rounds of fixes, running the tests still fails`));
  assert.ok(!notes(events).some((n) => n.startsWith("Tested in the sandbox")), "never claims it works");
  assert.equal(sent.length, 2 + 2 * MAX_FIX_ROUNDS);
  rmSync(sb.dir, { recursive: true, force: true });
});

await test("Python: a syntax error is caught by the compile check and pytest runs for real after the fix", async () => {
  const sb = realSandbox();
  const MAIN = "def area(w, h):\n    return w * h\n\nif __name__ == '__main__':\n    print(area(2, 3))\n";
  const { fetch } = provider([
    calls(tc("create_file", { path: "main.py", content: MAIN.replace("return w * h", "return w * h)") }), tc("create_file", { path: "test_main.py", content: "from main import area\n\ndef test_area():\n    assert area(2, 3) == 6\n" })),
    "Wrote main.py and a test.",
    calls(tc("edit_file", { path: "main.py", old_text: "return w * h)", new_text: "return w * h" })),
    "Fixed the stray bracket.",
  ]);
  const { d, events } = deps(fetch, { mode: "auto", sandbox: sb });
  await runAgent(d, newState(history("area calculator in python with a test")));
  assert.match(notes(events).find((n) => n.startsWith("The check found")), /checking the code compiles failed/);
  assert.match(notes(events).at(-1), /^Tested in the sandbox and working: checking the code compiles ✓, running the tests ✓, starting the program ✓/);
  rmSync(sb.dir, { recursive: true, force: true });
});

await test("Auto Safe: one ask covers the whole check, the tests run on the changes waiting for review, nothing is saved", async () => {
  const sb = realSandbox();
  const { fetch } = provider([calls(...buildCalc.slice(0, 3)), "Built it."]);
  const files = [];
  const { d, events, saved } = deps(fetch, { mode: "safe", sandbox: sb });
  const st = await runAgent(d, newState(history("calculator")));
  const asks = events.filter((e) => e.t === "ask");
  assert.equal(asks.length, 1); assert.equal(asks[0].name, "test_program");
  assert.equal(saved.size, 0, "Auto Safe: nothing saved");
  // the person allows; the run carries on in a new request
  const more = deps(fetch, { mode: "safe", sandbox: sb }); files.push(...more.events);
  await runAgent(more.d, JSON.parse(JSON.stringify(st)), "allow");
  assert.equal(more.events.filter((e) => e.t === "ask").length, 0, "the check's other steps didn't ask again");
  assert.match(notes(more.events).find((n) => n.startsWith("The check found")), /running the tests failed/, "the staged (unsaved) buggy code was tested");
  rmSync(sb.dir, { recursive: true, force: true });
});

await test("the person says no to running it: nothing runs and Aurora doesn't claim it works", async () => {
  const sb = realSandbox();
  const { fetch } = provider([calls(...buildCalc.slice(0, 3)), "Built it."]);
  const { d } = deps(fetch, { mode: "safe", sandbox: sb });
  const st = await runAgent(d, newState(history("calculator")));
  const more = deps(fetch, { mode: "safe", sandbox: sb });
  await runAgent(more.d, JSON.parse(JSON.stringify(st)), "deny");
  assert.equal(sb.ran.length, 0);
  assert.match(notes(more.events).at(-1), /^Not tested: you said no to running the program/);
  rmSync(sb.dir, { recursive: true, force: true });
});

await test("no terminal sandbox: Aurora says it wasn't run or tested", async () => {
  const sb = realSandbox({ ready: false });
  const { fetch } = provider([calls(...buildCalc), "Built it."]);
  const { d, events } = deps(fetch, { mode: "auto", sandbox: sb });
  await runAgent(d, newState(history("calculator")));
  assert.match(notes(events).at(-1), /^Not run or tested: the Workspace terminal isn't available/);
  rmSync(sb.dir, { recursive: true, force: true });
});

await test("a static site gets no sandbox check (the preview checks it), and a question with no changes isn't checked", async () => {
  const sb = realSandbox();
  const { fetch } = provider([calls(tc("create_file", { path: "index.html", content: "<!doctype html><title>x</title>\n" })), "Made the page.", "It's a page."]);
  const a = deps(fetch, { mode: "auto", sandbox: sb });
  await runAgent(a.d, newState(history("make a page")));
  assert.equal(sb.ran.length, 0); assert.ok(!notes(a.events).length);
  const b = deps(fetch, { mode: "auto", sandbox: sb, files: [["package.json", PKG]] });
  await runAgent(b.d, newState(history("what does this project do?")));
  assert.equal(sb.ran.length, 0, "answering a question runs nothing");
  rmSync(sb.dir, { recursive: true, force: true });
});

await test("near the request's time limit a check step waits for the next request instead of starting", async () => {
  const sb = realSandbox();
  let t = 0;
  const { fetch } = provider([calls(...buildCalc), "Built it."]);
  const { d, events } = deps(fetch, { mode: "auto", sandbox: sb, extra: { now: () => t, started: 0, budgetMs: 95_000 } });
  // the model's second answer ("Built it.") comes back at 100 s
  let n = 0; const f0 = d.fetch; d.fetch = async (...x) => { const r = await f0(...x); if (++n === 2) t = 100_000; return r; };
  const st = await runAgent(d, newState(history("calculator")));
  assert.equal(events.at(-1).t, "continue"); assert.equal(sb.ran.length, 0);
  assert.equal(st.pending[0].name, "test_program");
  // next request: fresh time, the check runs and finds the bug
  t = 0;
  const more = deps(provider([calls(fixCalc), "Fixed."]).fetch, { mode: "auto", sandbox: sb, extra: { now: () => 0, started: 0 } });
  await runAgent(more.d, JSON.parse(JSON.stringify(st)));
  assert.match(notes(more.events).at(-1), /^Tested in the sandbox and working/);
  rmSync(sb.dir, { recursive: true, force: true });
});

console.log(`\n${passed} tests passed`);
