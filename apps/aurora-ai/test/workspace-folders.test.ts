// Aurora Workspace: projects in their own folders, in the static Preview (which page opens, "/" addresses, which
// package.json counts), and the stand-ins for localStorage, sessionStorage and cookies in the sandboxed frame.
// Run: node --experimental-strip-types apps/aurora-ai/test/workspace-folders.test.ts
import assert from "node:assert/strict";
import { previewEntry, buildPreview, needsSandbox, resolvePath, PREVIEW_BRIDGE } from "../src/workspace/files.ts";

let passed = 0;
const test = (name: string, f: () => void) => { f(); passed++; console.log("ok -", name); };
const M = (o: Record<string, string>) => new Map(Object.entries(o));

test("the Preview opens the project Aurora just worked on", () => {
  const paths = ["index.html", "vibetok/index.html", "vibetok/css/style.css", "vibetok/js/app.js", "shop/public/index.html", "shop/src/main.js", "notes/a.html"];
  assert.equal(previewEntry(paths), "index.html");
  assert.equal(previewEntry(paths, "vibetok/js/app.js"), "vibetok/index.html");
  assert.equal(previewEntry(paths, "vibetok"), "vibetok/index.html");
  assert.equal(previewEntry(paths, "shop/src/main.js"), "shop/public/index.html");
  assert.equal(previewEntry(paths, "notes/b.css"), "notes/a.html");
  assert.equal(previewEntry(paths, "app.js"), "index.html");
  assert.equal(previewEntry(["a/index.html"], null), "a/index.html");
});

test("in a folder project, \"/css/style.css\" and \"js/app.js\" both come from that folder", () => {
  const files = M({ "vibetok/index.html": `<link rel="stylesheet" href="/css/style.css"><link rel="stylesheet" href="css/more.css"><script src="js/app.js"></script>`,
    "vibetok/css/style.css": "h1{color:red}", "vibetok/css/more.css": "p{color:blue}", "vibetok/js/app.js": "console.log('vt')", "css/style.css": "ROOT" });
  const html = buildPreview("vibetok/index.html", files);
  assert.match(html, /h1\{color:red\}/); assert.match(html, /p\{color:blue\}/); assert.match(html, /console\.log\('vt'\)/); assert.doesNotMatch(html, /ROOT/);
  assert.equal(resolvePath("vibetok/index.html", "/about.html", "vibetok"), "vibetok/about.html");
  assert.equal(resolvePath("index.html", "/about.html"), "about.html");
  // and after a preview is built, other callers resolve from the root again
  assert.equal(resolvePath("x/y.html", "/z.html"), "z.html");
});

test("a project's own package.json decides whether it needs the terminal", () => {
  const files = M({ "site/index.html": "", "app/package.json": JSON.stringify({ scripts: { dev: "vite" } }), "app/index.html": "" });
  assert.equal(needsSandbox([...files.keys()], files, "site/index.html"), null);
  assert.equal(needsSandbox([...files.keys()], files, "app/index.html"), "This project runs with npm scripts");
  assert.equal(needsSandbox(["package.json"], M({ "package.json": JSON.stringify({ scripts: { dev: "x" } }) })), "This project runs with npm scripts");
});

test("the preview frame gets stand-ins for localStorage, sessionStorage and cookies, before any page script", () => {
  assert.match(PREVIEW_BRIDGE, /^<base href="about:blank"><script>\(function\(\)\{function mem\(\)/);
  assert.match(PREVIEW_BRIDGE, /'localStorage','sessionStorage'/); assert.match(PREVIEW_BRIDGE, /defineProperty\(document,'cookie'/);
  const html = buildPreview("index.html", M({ "index.html": "<html><head><title>t</title></head><body><script>localStorage.setItem('a','1')</script></body></html>" }));
  assert.ok(html.indexOf("function mem()") < html.indexOf("localStorage.setItem('a'"));
});

console.log(`\n${passed} tests passed`);
