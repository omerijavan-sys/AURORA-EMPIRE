// The verification test from the task, as far as it runs without a real model: "Build a social feed app with posts, like
// button, dark UI", then "change background to purple". A stand-in model answers (once with real tool calls, once by
// dumping code in its reply, as the live models did), the real agent loop writes the files, and the real preview builder
// runs them in a simulated browser (jsdom): the CSS applies, posting works, the like button works, and it still works when
// the page is built again from the saved files (a refresh).
// Run: JSDOM=/path/to/node_modules/jsdom node --experimental-strip-types backend/test/ws-agent/feed.e2e.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { runAgent, newState } from "../../functions/_shared/aurora-ws-agent.ts";
import { buildPreview, previewEntry } from "../../../apps/aurora-ai/src/workspace/files.ts";
import { INDEX, STYLE, APP } from "./fixtures.mjs";
const { JSDOM, VirtualConsole } = createRequire(import.meta.url)(process.env.JSDOM || "jsdom");

const reply = (m) => new Response(JSON.stringify({ choices: [{ message: typeof m === "string" ? { role: "assistant", content: m } : m } ] }), { status: 200 });
const call = (name, args) => ({ id: `c_${name}_${args.path ?? ""}`, type: "function", function: { name, arguments: JSON.stringify(args) } });
async function run(script, saved, question, mode = "auto") {
  const events = [];
  await runAgent({
    fetch: async () => reply(script.shift()), cands: [{ url: "https://model.test", headers: {}, model: "m", label: "m" }],
    project: "Feed", mode, rules: new Set(), context: "", files: new Map(saved),
    store: { save: async (p, c) => { saved.set(p, c); }, remove: async (p) => { saved.delete(p); } },
    sandbox: null, emit: (e) => events.push(e), signal: new AbortController().signal, charge: async () => true,
  }, newState([{ role: "user", text: question }]));
  return events;
}
async function open(saved) {
  const errors = [];
  const vc = new VirtualConsole(); vc.on("jsdomError", (e) => errors.push(String(e.message ?? e))); vc.on("error", (e) => errors.push(String(e)));
  const html = buildPreview(previewEntry([...saved.keys()]), saved).replace(/parent\.postMessage/g, "(function(){})");
  const dom = new JSDOM(html, { runScripts: "dangerously", virtualConsole: vc, pretendToBeVisual: true });
  await new Promise((r) => setTimeout(r, 50));
  return { w: dom.window, d: dom.window.document, errors };
}
const chatText = (events) => events.filter((e) => e.t === "text").map((e) => e.text).join("\n");
const steps = [];
const step = (s) => { steps.push(s); console.log("ok -", s); };

for (const variant of ["native tool calls", "a model that dumps code in its reply"]) {
  const saved = new Map([["AURORA.md", "# Feed\n"]]);
  const script = variant === "native tool calls"
    ? [{ role: "assistant", content: "Plan: page, styles, posting and likes.", tool_calls: [call("plan", { steps: ["Page", "Dark styles", "Posting and likes"] }), call("create_file", { path: "index.html", content: INDEX }), call("create_file", { path: "style.css", content: STYLE }), call("create_file", { path: "app.js", content: APP })] }, "Built Pulse: index.html, style.css and app.js."]
    : [`Here's the whole app.\n\n### index.html\n\`\`\`html\n${INDEX}\`\`\`\n### style.css\n\`\`\`css\n${STYLE}\`\`\`\n### app.js\n\`\`\`js\n${APP}\`\`\``];
  const ev = await run(script, saved, "Build a social feed app with posts, like button, dark UI");
  const text = chatText(ev);
  assert.ok(!/```/.test(text) && !text.includes("addEventListener"), "no code in chat");
  assert.deepEqual(["index.html", "style.css", "app.js"].map((p) => saved.get(p)), [INDEX, STYLE, APP]);
  step(`${variant}: chat shows ${ev.filter((e) => e.t === "call").map((e) => `"${e.summary}"`).join(", ")} and "${text.split("\n").pop()}", with zero code`);

  const { w, d, errors } = await open(saved);
  assert.equal(w.getComputedStyle(d.body).backgroundColor, "rgb(11, 11, 18)", "dark background from style.css");
  assert.equal(d.querySelectorAll("#posts .post").length, 1, "app.js ran (deferred script after the page)");
  d.getElementById("text").value = "Hello from the test";
  d.getElementById("composer").dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true }));
  assert.equal(d.querySelectorAll("#posts .post").length, 2); assert.equal(d.querySelector("#posts .post p").textContent, "Hello from the test");
  d.querySelector("#posts .post .like").click();
  assert.equal(d.querySelector("#posts .post .like").textContent, "♥ 1"); assert.ok(d.querySelector("#posts .post .like").classList.contains("liked"));
  assert.deepEqual(errors, []);
  step(`${variant}: Preview runs it: dark CSS applied, posting adds a post, the like button counts, no errors`);

  const again = await open(new Map(saved));
  assert.equal(again.d.querySelectorAll("#posts .post").length, 1); assert.equal(again.w.getComputedStyle(again.d.body).backgroundColor, "rgb(11, 11, 18)");
  step(`${variant}: built again from the saved files (a refresh), it still runs`);

  const ev2 = await run([{ role: "assistant", content: "", tool_calls: [call("edit_file", { path: "style.css", old_text: "  background: #0b0b12;", new_text: "  background: #6b21a8;" })] }, "Changed the background to purple in style.css."], saved, "change background to purple");
  const calls = ev2.filter((e) => e.t === "call");
  const res = ev2.find((e) => e.t === "result" && e.file);
  assert.deepEqual(calls.map((c) => c.name), ["edit_file"]); assert.equal(res.file.path, "style.css"); assert.deepEqual([res.file.added, res.file.removed], [1, 1]);
  assert.ok(!/```/.test(chatText(ev2)));
  const after = await open(saved);
  assert.equal(after.w.getComputedStyle(after.d.body).backgroundColor, "rgb(107, 33, 168)");
  assert.equal(saved.get("app.js"), APP); assert.equal(saved.get("index.html"), INDEX);
  step(`${variant}: "change background to purple" is one edit_file on style.css (+1 −1), no code in chat, Preview turns purple`);
}
console.log(`\n${steps.length} steps passed`);
