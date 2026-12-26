// Tests the Workspace agent loop (backend/functions/_shared/aurora-ws-agent.ts) with stand-in models.
// Run: node --experimental-strip-types backend/test/ws-agent/agent.test.mjs
import assert from "node:assert/strict";
import { runAgent, newState, interceptCode, parseTextCalls, decide, checkArgs, applyEdit, toAnthropic } from "../../functions/_shared/aurora-ws-agent.ts";
import { sandboxClient } from "../../functions/_shared/aurora-ws-sandbox-client.ts";
import { INDEX, STYLE, APP } from "./fixtures.mjs";

let passed = 0;
const test = async (name, f) => { await f(); passed++; console.log("ok -", name); };

// A stand-in OpenAI-style provider: each call takes the next scripted reply. Records what it was sent.
function provider(script, { refuseTools = false } = {}) {
  const sent = [];
  const fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    sent.push(body);
    if (refuseTools && body.tools) return new Response(JSON.stringify({ error: { message: "tools are not supported for this model" } }), { status: 400 });
    const next = script.shift();
    if (!next) throw new Error("no more scripted replies");
    const message = typeof next === "string" ? { role: "assistant", content: next } : next;
    return new Response(JSON.stringify({ choices: [{ message }] }), { status: 200 });
  };
  return { fetch, sent };
}
const tc = (name, args, id = `id_${name}_${Math.random().toString(36).slice(2, 7)}`) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const cand = (label = "test:model", extra = {}) => ({ url: "https://example.test/v1/chat/completions", headers: {}, model: "m", label, ...extra });

function deps(fetch, o = {}) {
  const events = [], saved = new Map(o.files ?? []);
  return {
    events, saved,
    d: {
      fetch, cands: o.cands ?? [cand()], project: "Feed", mode: o.mode ?? "auto", rules: new Set(), context: "FILES: (none)",
      files: new Map(o.files ?? []),
      store: { save: async (p, c) => { saved.set(p, c); }, remove: async (p) => { saved.delete(p); } },
      sandbox: null, emit: (e) => events.push(e), signal: new AbortController().signal, charge: async () => true,
      ...o.extra,
    },
  };
}
const history = (q) => [{ role: "user", text: q }];
const textOf = (events) => events.filter((e) => e.t === "text").map((e) => e.text).join("\n");
const fenceLines = (t) => Math.max(0, ...[...t.matchAll(/```[^\n]*\n([\s\S]*?)```/g)].map((m) => m[1].split("\n").length));

await test("Plan mode: reads run, every change and command is refused, code in the reply isn't written, and no check runs", async () => {
  const big = Array.from({ length: 14 }, (_, i) => `console.log(${i});`).join("\n");
  const { fetch, sent } = provider([
    { role: "assistant", content: "Let me look first.", tool_calls: [tc("read_file", { path: "index.html" }), tc("write_file", { path: "app.js", content: "x" }), tc("run_command", { command: "npm test" }), tc("delete_file", { path: "index.html" })] },
    "Plan:\n1. index.html: add a like button.\n2. app.js: count likes.\n```js\n" + big + "\n```\nTap Build it to go ahead.",
  ]);
  const { d, events, saved } = deps(fetch, { mode: "auto", files: [["index.html", INDEX]], extra: { planOnly: true } });
  await runAgent(d, newState(history("Add likes")));
  assert.match(sent[0].messages[0].content, /PLAN MODE IS ON/);
  assert.equal(saved.get("index.html"), INDEX, "nothing deleted"); assert.ok(!saved.has("app.js"), "nothing written");
  const results = events.filter((e) => e.t === "result");
  assert.equal(results.find((e) => e.status === "denied" && /Plan mode/.test(e.text)) !== undefined, true);
  assert.equal(results.filter((e) => e.status === "denied").length, 3, "write, command and delete refused");
  assert.ok(!events.some((e) => e.t === "ask"), "no permission question for a refused step");
  assert.ok(sent[1].messages.some((m) => m.role === "tool" && /PLAN MODE is on/.test(m.content)), "Aurora is told why");
  assert.ok(sent[1].messages.some((m) => m.role === "tool" && /<!doctype html>/i.test(m.content)), "the read ran");
  assert.ok(!events.some((e) => e.t === "intercepted"), "code in the plan isn't written to a file");
  assert.ok(events.at(-1).t === "done" && events.at(-1).changed.length === 0);
  assert.equal(sent.length, 2, "no check or extra round");
});

await test("without Plan mode the same steps aren't refused", async () => {
  const { fetch, sent } = provider([{ role: "assistant", content: "", tool_calls: [tc("write_file", { path: "app.js", content: "x" })] }, "Done."]);
  const { d, saved } = deps(fetch, { mode: "auto" });
  await runAgent(d, newState(history("Write app.js")));
  assert.equal(saved.get("app.js"), "x"); assert.doesNotMatch(sent[0].messages[0].content, /PLAN MODE/);
});

await test("native tools: builds index.html, style.css and app.js, chat shows only a plan, cards and a short summary", async () => {
  const { fetch, sent } = provider([
    { role: "assistant", content: "I'll build it.", tool_calls: [tc("plan", { steps: ["Write the page", "Style it dark", "Add posting and likes"] }), tc("create_file", { path: "index.html", content: INDEX }), tc("create_file", { path: "style.css", content: STYLE }), tc("create_file", { path: "app.js", content: APP })] },
    "Built Pulse, a dark social feed: index.html, style.css and app.js. You can post and like posts in the Preview tab.",
  ]);
  const { d, events, saved } = deps(fetch, { mode: "auto" });
  await runAgent(d, newState(history("Build a social feed app with posts, like button, dark UI")));
  assert.equal(saved.get("index.html"), INDEX); assert.equal(saved.get("style.css"), STYLE); assert.equal(saved.get("app.js"), APP);
  assert.ok(sent[0].tools.some((t) => t.function.name === "create_file" && t.function.parameters.additionalProperties === false), "native tools with strict schemas were sent");
  assert.equal(fenceLines(textOf(events)), 0, "no code in chat");
  const calls = events.filter((e) => e.t === "call").map((e) => e.summary);
  assert.deepEqual(calls, ["Planning", "Creating index.html", "Creating style.css", "Creating app.js"]);
  assert.equal(events.filter((e) => e.t === "result" && e.status === "applied").length, 3);
  assert.ok(events.at(-1).t === "done" && events.at(-1).changed.length === 3);
  // the tool results went back to the model
  assert.ok(sent[1].messages.some((m) => m.role === "tool" && /Created app\.js/.test(m.content)));
});

await test("a model that dumps code in its reply: the code is written to files and hidden from the chat", async () => {
  const dump = `Here is the complete code for your social feed. Copy and paste these into your project.\n\n**index.html**\n\`\`\`html\n${INDEX}\`\`\`\n\n**style.css**\n\`\`\`css\n${STYLE}\`\`\`\n\n**app.js**\n\`\`\`javascript\n${APP}\`\`\`\nEnjoy!`;
  const { fetch } = provider([dump]);
  const { d, events, saved } = deps(fetch, { mode: "auto" });
  await runAgent(d, newState(history("Build a social feed app with posts, like button, dark UI")));
  assert.equal(saved.get("index.html"), INDEX); assert.equal(saved.get("style.css"), STYLE); assert.equal(saved.get("app.js"), APP);
  const t = textOf(events);
  assert.equal(fenceLines(t), 0, "no code left in chat");
  assert.match(t, /Wrote index\.html \(\d+ lines\)/); assert.match(t, /Wrote app\.js \(\d+ lines\)/);
  assert.equal(events.filter((e) => e.t === "intercepted").length, 3);
});

await test("Auto Safe: Aurora's files wait for review (staged), the next step sees them, nothing is saved yet", async () => {
  const { fetch, sent } = provider([
    { role: "assistant", content: "", tool_calls: [tc("create_file", { path: "style.css", content: STYLE })] },
    { role: "assistant", content: "", tool_calls: [tc("read_file", { path: "style.css" })] },
    "Done.",
  ]);
  const { d, events, saved } = deps(fetch, { mode: "safe" });
  const st = await runAgent(d, newState(history("style it")));
  assert.equal(saved.size, 0);
  assert.equal(st.staged["style.css"], STYLE);
  assert.ok(events.some((e) => e.t === "result" && e.status === "review" && e.file.path === "style.css" && e.file.after === STYLE));
  assert.ok(sent[2].messages.some((m) => m.role === "tool" && m.content.includes("#0b0b12")), "read_file saw the staged file");
});

await test("change background to purple: one edit_file on style.css with a diff, no code in chat", async () => {
  const { fetch } = provider([
    { role: "assistant", content: "", tool_calls: [tc("edit_file", { path: "style.css", old_text: "  background: #0b0b12;", new_text: "  background: #6b21a8;" })] },
    "Changed the background to purple in style.css.",
  ]);
  const { d, events, saved } = deps(fetch, { mode: "auto", files: [["index.html", INDEX], ["style.css", STYLE], ["app.js", APP]] });
  await runAgent(d, newState(history("change background to purple")));
  assert.match(saved.get("style.css"), /background: #6b21a8;/);
  assert.equal(saved.get("app.js"), APP); assert.equal(saved.get("index.html"), INDEX);
  const r = events.find((e) => e.t === "result" && e.file);
  assert.deepEqual([r.file.added, r.file.removed], [1, 1]);
  assert.deepEqual(events.filter((e) => e.t === "call").map((e) => e.name), ["edit_file"]);
  assert.equal(fenceLines(textOf(events)), 0);
});

await test("a provider that refuses tools: the same tools work as text tags", async () => {
  const { fetch, sent } = provider([
    `Building it.\n<tool name="create_file" path="index.html">\n${INDEX}</tool>\n<tool name="create_file" path="style.css">\n${STYLE}</tool>`,
    "Made the page and its styles.",
  ], { refuseTools: true });
  const { d, events, saved } = deps(fetch, { mode: "auto" });
  await runAgent(d, newState(history("build a page")));
  assert.equal(saved.get("index.html"), INDEX); assert.equal(saved.get("style.css"), STYLE);
  assert.ok(sent.some((b) => !b.tools && /HOW TO CALL TOOLS/.test(b.messages[0].content)));
  assert.ok(!textOf(events).includes("<tool"));
});

await test("bad arguments are refused with an error the model can fix (strict schema)", async () => {
  assert.match(checkArgs("create_file", { path: "a.js" }), /needs "content"/);
  assert.match(checkArgs("edit_file", { path: "a", old_text: "x", new_text: "y", extra: 1 }), /no argument "extra"/);
  assert.equal(checkArgs("list_files", {}), null);
  const { fetch } = provider([
    { role: "assistant", content: "", tool_calls: [tc("create_file", { file: "a.js" })] },
    { role: "assistant", content: "", tool_calls: [tc("create_file", { path: "a.js", content: "x\n" })] },
    "ok",
  ]);
  const { d, events, saved } = deps(fetch);
  await runAgent(d, newState(history("x")));
  assert.ok(events.some((e) => e.t === "result" && e.status === "error"));
  assert.equal(saved.get("a.js"), "x\n");
});

await test("deleting asks first, even in Full Auto; the run pauses and carries on after Allow", async () => {
  const { fetch } = provider([
    { role: "assistant", content: "", tool_calls: [tc("delete_file", { path: "old.js" }, "del1"), tc("create_file", { path: "new.js", content: "n\n" }, "new1")] },
    "Removed old.js and added new.js.",
  ]);
  const { d, events, saved } = deps(fetch, { mode: "auto", files: [["old.js", "o\n"]] });
  saved.set("old.js", "o\n");
  const st = await runAgent(d, newState(history("replace old.js")));
  const ask = events.find((e) => e.t === "ask");
  assert.equal(ask.id, "del1"); assert.ok(saved.has("old.js"), "nothing deleted before the answer");
  const again = JSON.parse(JSON.stringify(ask.state));
  const { d: d2, events: ev2 } = deps(fetch, { mode: "auto", files: [["old.js", "o\n"]] });
  d2.store = d.store;
  await runAgent(d2, again, "allow");
  assert.ok(!saved.has("old.js")); assert.equal(saved.get("new.js"), "n\n");
  assert.equal(ev2.at(-1).t, "done");
});

await test("Ask Always: a denied read is reported to the model, not run", async () => {
  const { fetch, sent } = provider([
    { role: "assistant", content: "", tool_calls: [tc("read_file", { path: "a.js" }, "r1")] },
    "OK, I won't read it.",
  ]);
  const { d, events } = deps(fetch, { mode: "ask", files: [["a.js", "secret\n"]] });
  await runAgent(d, newState(history("read a.js")));
  const ask = events.find((e) => e.t === "ask");
  const { d: d2 } = deps(fetch, { mode: "ask", files: [["a.js", "secret\n"]] });
  await runAgent(d2, JSON.parse(JSON.stringify(ask.state)), "deny");
  const toolMsg = sent[1].messages.find((m) => m.role === "tool");
  assert.match(toolMsg.content, /said no/); assert.ok(!toolMsg.content.includes("secret"));
});

await test("out of time: the run hands back its state and the next request carries on", async () => {
  let clock = 0;
  const { fetch } = provider([
    { role: "assistant", content: "", tool_calls: [tc("create_file", { path: "a.js", content: "a\n" })] },
    "Done.",
  ]);
  const { d, events, saved } = deps(fetch, { extra: { now: () => clock, started: 0, budgetMs: 1000 } });
  const real = d.fetch; d.fetch = async (u, i) => { clock += 2000; return real(u, i); };
  await runAgent(d, newState(history("x")));
  const cont = events.find((e) => e.t === "continue");
  assert.ok(cont, "continue event"); assert.equal(saved.get("a.js"), "a\n");
  const { d: d2, events: ev2 } = deps(d.fetch, { files: [["a.js", "a\n"]] });
  await runAgent(d2, JSON.parse(JSON.stringify(cont.state)));
  assert.equal(ev2.at(-1).t, "done");
});

await test("step limit and credits: stops at 25 steps; stops when credits run out", async () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ role: "assistant", content: "", tool_calls: [tc("list_files", { folder: "" }, `l${i}`)] }));
  const { fetch } = provider(many);
  const { d, events } = deps(fetch);
  const st = await runAgent(d, newState(history("loop")));
  assert.equal(st.steps, 25); assert.ok(events.some((e) => e.t === "note" && /25 steps/.test(e.text)));
  const { fetch: f2 } = provider(Array.from({ length: 5 }, (_, i) => ({ role: "assistant", content: "", tool_calls: [tc("list_files", { folder: "" }, `m${i}`)] })));
  let credits = 2;
  const { d: d2, events: e2 } = deps(f2, { extra: { charge: async () => credits-- > 0 } });
  const st2 = await runAgent(d2, newState(history("loop")));
  assert.equal(st2.steps, 3); assert.ok(e2.some((e) => e.t === "note" && /out of credits/.test(e.text)));
});

await test("a model that fails is skipped for the next one", async () => {
  const bad = async () => new Response("down", { status: 503 });
  const { fetch: good } = provider(["All set."]);
  const fetch = async (u, i) => u.includes("bad") ? bad() : good(u, i);
  let backup = 0;
  const { d, events } = deps(fetch, { cands: [cand("bad", { url: "https://bad.test" }), cand("good", { backup: true })], extra: { onBackup: async () => { backup++; } } });
  await runAgent(d, newState(history("hi")));
  assert.equal(textOf(events), "All set."); assert.equal(backup, 1);
});

await test("intercept: short snippets stay, commands are folded, names come from the words before a block", async () => {
  const short = "Use this:\n```js\nconst a = 1;\n```";
  assert.equal(interceptCode(short, new Set()).files.length, 0);
  const sh = "Run:\n```bash\n" + Array.from({ length: 12 }, (_, i) => `echo ${i}`).join("\n") + "\n```";
  const r = interceptCode(sh, new Set());
  assert.equal(r.files.length, 0); assert.match(r.text, /12 lines of bash left out/);
  const out = interceptCode("Output:\n```text\n" + "x\n".repeat(20) + "```", new Set());
  assert.equal(out.files.length, 0); assert.match(out.text, /left out of the chat/);
  const named = interceptCode("Update `src/feed.js`:\n```js\n" + "x();\n".repeat(12) + "```", new Set());
  assert.equal(named.files[0].path, "src/feed.js");
  const wrongName = interceptCode("This links from index.html:\n```css\n" + "a{}\n".repeat(12) + "```", new Set());
  assert.equal(wrongName.files[0].path, "style.css");
  const two = interceptCode("```js\n" + "a();\n".repeat(12) + "```\n```js\n" + "b();\n".repeat(12) + "```", new Set());
  assert.deepEqual(two.files.map((f) => f.path), ["app.js", "app-2.js"]);
  const unclosed = interceptCode("```html\n<!doctype html>\n" + "<p>x</p>\n".repeat(15), new Set());
  assert.equal(unclosed.files[0].path, "index.html");
});

await test("tags parser and edit helper", async () => {
  const p = parseTextCalls('a <tool name="edit_file" path="s.css">\n<<<<<<< FIND\nred\n=======\npurple\n>>>>>>> REPLACE\n</tool> b');
  assert.deepEqual(p.calls.map((c) => [c.name, c.args.old_text, c.args.new_text]), [["edit_file", "red", "purple"]]);
  assert.equal(p.prose, "a  b");
  assert.equal(applyEdit("a\nb  \nc", "b\nc", "x").content, "a\nx");
  assert.equal(applyEdit("x x", "x", "y").ok, false);
  assert.equal(decide("delete_file", "auto", new Set(["delete_file"])), "ask");
  assert.equal(decide("run_command", "safe", new Set()), "ask");
  assert.equal(decide("run_command", "auto", new Set()), "run");
  assert.equal(decide("write_file", "safe", new Set()), "review");
  const am = toAnthropic([{ role: "user", text: "q" }, { role: "assistant", text: "", calls: [{ id: "1", name: "read_file", args: { path: "a" } }] }, { role: "tool", results: [{ id: "1", name: "read_file", content: "x" }] }]);
  assert.deepEqual(am.map((m) => m.role), ["user", "assistant", "user"]);
});


await test("the sandbox client speaks aurora-ws-sandbox's and aurora-ws-browser's requests", async () => {
  const calls = [];
  const fetch = async (url, init) => {
    const b = JSON.parse(init.body); calls.push([url.split("/").pop(), b]);
    const fn = url.split("/").pop();
    const j = fn === "aurora-ws-sandbox" ? (b.action === "status" ? { configured: true, allowed: true } : b.action === "run" ? { session: "s1", cmd: "c1", exit: 0, running: false, output: b.command.startsWith("node .aurora/preview.cjs start") ? '__AURORA_PREVIEW__ {"ok":true,"port":5174}\n  Local: http://localhost:5174/' : "  Local: http://localhost:5174/" } : b.action === "preview" ? { url: "https://5174-x.proxy.daytona.works/?t=1" } : { ok: true })
      : fn === "aurora-ws-browser" ? (b.action === "act" && b.do === "read" ? { text: "Example Domain", title: "Example", url: "https://example.com/" } : { live: "x" }) : {};
    return new Response(JSON.stringify(j), { status: 200 });
  };
  const sb = sandboxClient({ base: "https://x.supabase.co", anon: "k", session: "Bearer t", project: "p1", fetch });
  assert.equal(await sb.ready(), true);
  const r = await sb.run("npm test");
  assert.equal(r.ok, true); assert.deepEqual(calls.at(-1)[1], { action: "run", project: "p1", command: "npm test", wait: 110 });
  const pv = await sb.startPreview({ folder: "", command: "npm run dev -- --host 0.0.0.0", port: 5173, kind: "vite" });
  assert.ok(calls.some(([f, b]) => f === "aurora-ws-sandbox" && b.action === "sync" && b.files[0].path === ".aurora/preview.cjs"), "the launcher is copied in first");
  assert.equal(pv.port, 5174); assert.equal(pv.url, "https://5174-x.proxy.daytona.works/?t=1"); assert.deepEqual(calls.at(-1)[1], { action: "preview", project: "p1", port: 5174 });
  await sb.sync([{ path: "a.js", content: "x" }, { path: "old.js", content: null }]);
  assert.deepEqual(calls.at(-1)[1], { action: "sync", project: "p1", files: [{ path: "a.js", content: "x" }], remove: ["old.js"] });
  const page = await sb.browserOpen("https://example.com");
  assert.ok(page.ok && page.text.includes("Example Domain")); assert.ok(calls.some(([f, b]) => f === "aurora-ws-browser" && b.do === "navigate" && b.url === "https://example.com"));
  await sb.logs(50);
  assert.deepEqual(calls.at(-1)[1], { action: "output", project: "p1", session: "s1", cmd: "c1" });
});

await test("commands copy the whole project into the sandbox first, then run", async () => {
  const synced = [], ran = [];
  const sandbox = { ready: async () => true, run: async (c) => { ran.push(c); return { ok: true, output: "ok", exit_code: 0 }; }, startPreview: async () => ({ ok: true, output: "" }), logs: async () => ({ ok: true, output: "" }), sync: async (f) => { synced.push(...f.map((x) => x.path)); }, browserOpen: async () => ({ ok: true, text: "" }), browserRead: async () => ({ ok: true, text: "" }) };
  const { fetch } = provider([{ role: "assistant", content: "", tool_calls: [tc("run_command", { command: "npm test" })] }, "Tests pass."]);
  const { d } = deps(fetch, { mode: "auto", files: [["package.json", "{}"], ["src/a.js", "x"]], extra: { sandbox } });
  await runAgent(d, newState(history("run the tests")));
  assert.deepEqual(synced.sort(), ["package.json", "src/a.js"]); assert.deepEqual(ran, ["npm test"]);
});


await test("the browser can read the agent's headers (CORS exposes X-Aurora-Agent)", async () => {
  const fs = await import("node:fs");
  const src = fs.readFileSync(new URL("../../functions/aurora-ai-chat/index.ts", import.meta.url), "utf8");
  assert.match(src, /Access-Control-Expose-Headers": "[^"]*X-Aurora-Agent/);
});

console.log(`\n${passed} tests passed`);
