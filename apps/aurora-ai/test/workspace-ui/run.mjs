// Aurora Workspace in a simulated browser (jsdom): makes a project, edits and saves a file, asks Aurora (a stand-in
// answers), reviews and accepts her changes, opens every side tab, switches to Ask Always and answers the permission
// popups. Supabase, the chat function and Monaco are stood in for; nothing real is called.
// Run: JSDOM=/path/to/node_modules/jsdom node apps/aurora-ai/test/workspace-ui/run.mjs [narrow]
import path from "node:path"; import os from "node:os"; import fs from "node:fs"; import { createRequire } from "node:module"; import { pathToFileURL } from "node:url";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const APP = path.join(HERE, "../..");
const OUT = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ws-ui-")), "out.mjs");
const { build } = await import(pathToFileURL(`${APP}/node_modules/esbuild/lib/main.js`).href);
const { JSDOM } = createRequire(import.meta.url)(process.env.JSDOM || "jsdom");

await build({ entryPoints: [`${HERE}/entry.tsx`], bundle: true, format: "esm", platform: "browser", outfile: OUT, logLevel: "error", jsx: "automatic",
  define: { "import.meta.env.VITE_SUPABASE_URL": '"https://example.supabase.co"', "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": '"k"', "import.meta.env.BASE_URL": '"/ai/"', "import.meta.env.DEV": "true", "import.meta.env.PROD": "false", "import.meta.env.MODE": '"test"', "process.env.NODE_ENV": '"development"' },
  tsconfig: `${APP}/tsconfig.app.json`, nodePaths: [`${APP}/node_modules`], loader: { ".svg": "text" },
  plugins: [{ name: "alias", setup(b) {
    b.onResolve({ filter: /^@\/integrations\/supabase\/client$/ }, () => ({ path: `${HERE}/stubs/supabase.ts` }));
    b.onResolve({ filter: /^@\/app\/chatApi$/ }, () => ({ path: `${HERE}/stubs/chatApi.ts` }));
    b.onResolve({ filter: /^@monaco-editor\/react$/ }, () => ({ path: `${HERE}/stubs/monaco.tsx` }));
    b.onResolve({ filter: /^(@\/app|\.)\/(plans|connectors)$/ }, (a) => ({ path: `${APP}/src/app/${a.path.split("/").pop()}.ts` }));
    b.onResolve({ filter: /^\.\/stubs\/chatApi$/ }, () => ({ path: `${HERE}/stubs/chatApi.ts` }));

  } }] });



const narrow = process.argv[2] === "narrow";
const dom = new JSDOM(`<!doctype html><html><body><div id="root"></div></body></html>`, { url: "https://auroraprime.co.ke/ai/", pretendToBeVisual: true });
const w = dom.window;
for (const k of ["window", "document", "navigator", "HTMLElement", "Node", "Element", "localStorage", "getComputedStyle", "MutationObserver", "KeyboardEvent", "MouseEvent", "Event", "CustomEvent", "HTMLTextAreaElement", "HTMLInputElement", "DOMParser", "File", "FileList", "SVGElement", "requestAnimationFrame", "cancelAnimationFrame", "PointerEvent", "InputEvent", "FocusEvent", "HTMLIFrameElement"]) {
  try { Object.defineProperty(globalThis, k, { value: w[k], configurable: true, writable: true }); } catch { /* skip */ }
}
const mm = (q) => ({ matches: narrow ? /max-width/.test(q) : /min-width/.test(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
w.matchMedia = mm; globalThis.matchMedia = mm;
globalThis.ResizeObserver = w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver = w.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
w.HTMLElement.prototype.scrollIntoView = function () {};
w.confirm = () => true; w.alert = () => {}; w.prompt = () => null;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const errors = []; console.error = (...a) => { errors.push(a.map(String).join(" ").slice(0, 300)); };

const mod = await import(pathToFileURL(OUT).href);
const { act } = await import(pathToFileURL(`${APP}/node_modules/react/index.js`).href);
let passed = 0, failed = 0;
const check = (l, ok, x) => { if (ok) passed++; else { failed++; console.log("FAIL", l, x ?? ""); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const settle = async (ms = 60) => { await act(async () => { await sleep(ms); }); };
const $ = (s) => document.querySelector(s); const $$ = (s) => [...document.querySelectorAll(s)];
const byText = (t) => $$("button").find((b) => b.textContent.trim().includes(t));
const exact = (t) => $$("button").find((b) => b.textContent.trim() === t);
const click = async (el, label = "") => { if (!el) { check(`found ${label}`, false); return; } await act(async () => { el.dispatchEvent(new w.MouseEvent("click", { bubbles: true })); }); await settle(); };
const type = async (el, v) => {
  const proto = el.tagName === "TEXTAREA" ? w.HTMLTextAreaElement.prototype : w.HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v); el.dispatchEvent(new w.Event("input", { bubbles: true })); }); await settle();
};
const text = () => document.body.textContent;
const ws = () => JSON.parse(localStorage.getItem("aurora_ws_v1") || "{}");
const files = () => Object.values(ws().files ?? {})[0] ?? [];
const openTab = async (name) => { if (narrow) { const b = $$("button").find((x) => x.textContent.trim().startsWith(name) && x.className.includes("rounded-full")); await click(b, `phone tab ${name}`); } else await click($$("button").find((x) => x.textContent.trim().startsWith(name) && x.className.includes("rounded-t-xl")), `tab ${name}`); };

mod.mount($("#root"));
await settle(300);
check("welcome shows with New project (device mode)", text().includes("Build with Aurora") && !!byText("New project"), text().slice(0, 300));
await click(byText("New project"), "New project");
await type($('input[placeholder="Project name"]'), "Shop");
await click(byText("Static website"), "Static website");
await act(async () => { $("form").dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true })); });
await settle(400);
check("the project opens", text().includes("Shop"), text().slice(0, 400));
check("it is saved on this device with AURORA.md and the starter files", ["AURORA.md", "index.html", "style.css", "app.js"].every((p) => files().some((f) => f.path === p)), files().map((f) => f.path));
check("the device badge shows", text().includes("On this device"));

await openTab("Files");
const treeBtn = (name) => $$("button").find((b) => b.querySelector("span")?.textContent === name);
await click(treeBtn("style.css"), "style.css in the tree");
await settle(200);
const ta = $$("textarea").find((t) => (t.getAttribute("aria-label") ?? "").startsWith("Editing"));
check("the editor opens the file (plain editor when Monaco can't load)", ta && ta.value.includes("body {"), ta?.value);
if (ta) {
  await type(ta, ta.value + "\nh1 { color: gold; }\n");
  check("an unsaved change shows a dot and a Save button", !!byText("Save (Ctrl+S)") && !!$('[aria-label="Close style.css (not saved)"]'));
  await act(async () => { ta.dispatchEvent(new w.KeyboardEvent("keydown", { key: "s", ctrlKey: true, bubbles: true })); }); await settle(200);
  check("Ctrl+S saves it", files().find((x) => x.path === "style.css")?.content.includes("color: gold"));
}
if (narrow) await click($('button[aria-label="Close"]'), "close sheet");

mod.answers.push(
  '<tool name="plan">\n- [ ] Read the page\n- [ ] Add a footer\n</tool><tool name="read_file" path="index.html"/>',
  '<tool name="edit_file" path="index.html">\n<<<<<<< FIND\n  </main>\n=======\n  </main>\n  <footer>Made with Aurora</footer>\n>>>>>>> REPLACE\n</tool><tool name="write_file" path="about.html">\n<h1>About</h1>\n</tool>I added a footer and an About page.',
);
await type($('textarea[placeholder^="Ask Aurora"]'), "Add a footer and an about page, see @index.html");
await click($('button[aria-label="Send"]'), "Send");
await settle(700);
check("Aurora's answer shows", text().includes("I added a footer and an About page."), text().slice(-500));
check("tool cards show with their status", text().includes("Reading index.html") && text().includes("Edited index.html") && text().includes("Created about.html") && text().includes("Waiting for review"), text().slice(-800));
check("the plan shows", text().includes("Read the page") && text().includes("Add a footer"));
check("the @mention reached Aurora as a file", mod.sent[0].messages.some((m) => m.role === "system" && m.content.includes("--- index.html ---")), mod.sent[0]?.messages?.[0]?.content?.slice(-600));
check("no code in the chat: Aurora's file content stays in the files", !text().includes("<h1>About</h1>"));
check("the Aurora read line shows", text().includes("Aurora read:"));
const reviewCard = $$("button").find((b) => b.textContent.includes("Created about.html"));
await click(reviewCard, "the write card");
await click(byText("Review the change"), "Review the change");
await settle(200);
check("the review opens with both files", text().includes("Review Aurora’s changes") && text().includes("about.html"), text().slice(-600));
await click(byText("Accept all"), "Accept all");
await settle(300);
check("Accept all saves both files", files().find((x) => x.path === "index.html")?.content.includes("<footer>") && files().some((x) => x.path === "about.html"));
check("nothing is left to review", !Object.keys(localStorage).some((k) => k.startsWith("aurora_ws_pending")));
if (narrow) await click($('button[aria-label="Close"]'), "close sheet");

await openTab("Preview");
const fr = $('iframe[title="Preview"]');
check("the preview runs the site in a sandboxed frame with the CSS inline", fr && fr.getAttribute("sandbox") === "allow-scripts allow-forms allow-modals" && (fr.getAttribute("srcdoc") ?? "").includes("color: gold"), fr?.outerHTML?.slice(0, 200));
if (narrow) await click($('button[aria-label="Close"]'), "close sheet");
await openTab("Terminal");
await settle(300);
check("the terminal says it isn't set up, with no made-up output", text().includes("Nothing has run") && $('button[aria-label="Run"]')?.disabled);
if (narrow) await click($('button[aria-label="Close"]'), "close sheet");
await openTab("Connectors");
check("connector cards show", ["Supabase", "Vercel", "Netlify", "Firebase", "Google Search Console", "Google Drive", "Notion", "Stripe", "GitHub"].every((n) => text().includes(n)));
if (narrow) await click($('button[aria-label="Close"]'), "close sheet");
await openTab("Context");
check("the context meter shows", /of 60k tokens/.test(text()), text().slice(-800));
check("the activity timeline shows", text().includes("Accepted Aurora's change"));
if (narrow) await click($('button[aria-label="Close"]'), "close sheet");
await openTab("Browser");
check("the browser tab has an address bar", !!$('input[aria-label="Address"]') && !!$('button[aria-label="Back"]'));
if (narrow) await click($('button[aria-label="Close"]'), "close sheet");

await click($('button[aria-label="Workspace settings"]'), "settings");
await settle(200);
check("the permission history lists earlier steps", text().includes("Permission history") && text().includes("Read index.html"));
await act(async () => { $$('input[name="ws-mode"]')[0].click(); }); await settle(100);
await click($('aside button[aria-label="Close"]'), "close settings");
check("Ask Always is on", $$("button").some((b) => b.title === "Permission mode" && b.textContent.includes("Ask Always")));
mod.answers.push('<tool name="read_file" path="AURORA.md"/>', "AURORA.md says it's a shop.");
await type($('textarea[placeholder^="Ask Aurora"]'), "What does AURORA.md say?");
await click($('button[aria-label="Send"]'), "Send");
await settle(300);
check("a popup asks before the read", text().includes("Aurora wants to: Read AURORA.md") && !!byText("Always allow for this project"));
await click(exact("Allow"), "Allow");
await settle(400);
check("after Allow, Aurora answers", text().includes("AURORA.md says it's a shop."));

mod.answers.push('<tool name="delete_file" path="about.html"/>', "OK, I left it.");
await type($('textarea[placeholder^="Ask Aurora"]'), "delete the about page");
await click($('button[aria-label="Send"]'), "Send");
await settle(300);
check("a delete asks and offers no Always allow", text().includes("Aurora wants to: Delete about.html") && !byText("Always allow for this project"));
await click(exact("Deny"), "Deny");
await settle(400);
check("a denied delete keeps the file", files().some((x) => x.path === "about.html") && text().includes("Not allowed"));
check("the chat is saved with a title", (Object.values(ws().chats ?? {})[0] ?? []).some((c) => c.title.startsWith("Add a footer")));
const bad = errors.filter((e) => !/act\(|not wrapped in act|no monaco/i.test(e));
check("no React errors", !bad.length, bad.slice(0, 5));
console.log(`${passed} passed, ${failed} failed${narrow ? " (phone layout)" : ""}`);
process.exit(failed ? 1 : 0);
