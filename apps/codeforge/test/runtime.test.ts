// Runs the in-sandbox web loader in a Node VM with the real Babel standalone, to check module resolution,
// JSX/TS compilation, CSS/JSON imports and the esm.sh URLs, without a browser or the network.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import vm from "node:vm";
import { BRIDGE_JS } from "../src/lib/runtime/bridge.ts";
import { PINS } from "../src/lib/runtime/cdn.ts";
import { buildPythonDocument, buildWebDocument, jsonForScript, scriptSafe } from "../src/lib/runtime/document.ts";
import { PYTHON_PAGE_JS, PYTHON_WORKER_JS } from "../src/lib/runtime/python-runtime.ts";
import { WEB_RUNTIME_JS } from "../src/lib/runtime/web-runtime.ts";
import { TEMPLATES } from "../src/lib/templates/index.ts";
import { reactGlass } from "../src/lib/templates/react-glass.ts";

const Babel = createRequire(import.meta.url)("@babel/standalone");

function sandbox(files: Record<string, string>) {
  const styles: string[] = [];
  const reported: unknown[] = [];
  const document = {
    readyState: "complete",
    head: { appendChild: (el: { textContent: string }) => styles.push(el.textContent) },
    createElement: () => ({ setAttribute() {}, textContent: "" }),
    addEventListener() {},
  };
  const out: unknown[] = [];
  const window: Record<string, unknown> = {
    Babel,
    __CF__: { config: { files, esm: "https://esm.sh/", pins: PINS, babelUrl: "x", overlay: false }, report: (e: unknown) => reported.push(e) },
  };
  const ctx = vm.createContext({ window, document, out, Promise, JSON, Object, Error });
  vm.runInContext(WEB_RUNTIME_JS, ctx);
  (ctx as unknown as { out: unknown[] }).out = out;
  return { CF: window.__CF__ as Record<string, (...a: never[]) => unknown>, styles, out, reported, ctx };
}

test("all runtime strings are valid JavaScript", () => {
  for (const js of [BRIDGE_JS, WEB_RUNTIME_JS, PYTHON_PAGE_JS, PYTHON_WORKER_JS]) assert.doesNotThrow(() => new vm.Script(js));
  assert.match(PYTHON_WORKER_JS, /var SETUP = "\\nimport sys, os/);
});

test("resolves relative, absolute, extensionless and index imports", () => {
  const { CF } = sandbox({ "src/App.jsx": "", "src/lib/index.ts": "", "data.json": "{}", "main.jsx": "" });
  const resolve = CF.resolve as unknown as (from: string, spec: string) => string | null;
  assert.equal(resolve("main.jsx", "./src/App"), "src/App.jsx");
  assert.equal(resolve("src/App.jsx", "./lib"), "src/lib/index.ts");
  assert.equal(resolve("src/App.jsx", "../data.json"), "data.json");
  assert.equal(resolve("src/App.jsx", "/main"), "main.jsx");
  assert.equal(resolve("main.jsx", "./missing"), null);
});

test("npm specifiers map to esm.sh with one pinned React", () => {
  const { CF } = sandbox({});
  const url = CF.esmUrl as unknown as (s: string) => string;
  assert.equal(url("react"), `https://esm.sh/react@${PINS.react}`);
  assert.equal(url("react/jsx-runtime"), `https://esm.sh/react@${PINS.react}/jsx-runtime`);
  assert.equal(url("react-dom/client"), `https://esm.sh/react-dom@${PINS["react-dom"]}/client?deps=react@${PINS.react}`);
  assert.equal(url("lucide-react"), `https://esm.sh/lucide-react?deps=react@${PINS.react},react-dom@${PINS["react-dom"]}`);
  assert.equal(url("@scope/pkg@2/sub"), `https://esm.sh/@scope/pkg@2/sub?deps=react@${PINS.react},react-dom@${PINS["react-dom"]}`);
  assert.equal(url("https://cdn.example/x.js"), "https://cdn.example/x.js");
});

test("compiles the React template graph and finds its packages", () => {
  const files = Object.fromEntries(reactGlass.files.map((f) => [f.path, f.content]));
  const { CF } = sandbox(files);
  const t = CF.transpile as unknown as (p: string) => { deps: string[] };
  assert.deepEqual([...t("main.jsx").deps].sort(), ["./App", "react-dom/client", "react/jsx-runtime"].sort());
  assert.ok(t("App.jsx").deps.includes("lucide-react"));
  assert.ok(t("App.jsx").deps.includes("./components/GlassCard"));
});

test("runs a local module graph with TSX, CSS and JSON imports", async () => {
  const files = {
    "main.tsx": `import { greet } from "./util";\nimport cfg from "./cfg.json";\nimport "./style.css";\nconst n: number = 2;\nout.push(greet(cfg.name) + n);`,
    "util.ts": `export const greet = (who: string): string => "hi " + who;`,
    "cfg.json": `{ "name": "forge" }`,
    "style.css": `body { color: red }`,
  };
  const { CF, styles, out, reported } = sandbox(files);
  await (CF.boot as unknown as (e: string) => Promise<void>)("main.tsx");
  assert.deepEqual(reported, []);
  assert.deepEqual(out, ["hi forge2"]);
  assert.deepEqual(styles, ["body { color: red }"]);
});

test("reports missing files and syntax errors instead of throwing", async () => {
  const { CF, reported } = sandbox({ "main.jsx": `import x from "./nope";`, "bad.jsx": "const = ;" });
  await (CF.boot as unknown as (e: string) => Promise<void>)("main.jsx");
  await (CF.boot as unknown as (e: string) => Promise<void>)("bad.jsx");
  assert.equal(reported.length, 2);
  assert.match(String((reported[0] as Error).message), /Cannot find "\.\/nope"/);
});

test("HTML documents inline local files, route modules through the loader and stay script-safe", () => {
  const html = buildWebDocument(
    [
      { path: "index.html", content: `<html><head><link rel="stylesheet" href="./css/a.css"><link rel="icon" href="x.png"></head><body><script src="app.js"></script><script type="module" src="main.jsx"></script><script src="https://cdn.example/lib.js"></script></body></html>` },
      { path: "css/a.css", content: "p{color:red}</style><script>alert(1)</script>" },
      { path: "app.js", content: `console.log("</script><b>")` },
      { path: "main.jsx", content: "" },
    ],
    { bridge: true },
  );
  assert.match(html, /<style data-file="css\/a.css">\np\{color:red\}<\\\/style>/);
  assert.match(html, /console\.log\("<\\\/script><b>"\)/);
  assert.match(html, /window\.__CF__\.boot\("main\.jsx"\)/);
  assert.match(html, /<script src="https:\/\/cdn\.example\/lib\.js"><\/script>/);
  assert.match(html, /<link rel="icon" href="x.png">/);
  // The head injection comes before any user code.
  assert.ok(html.indexOf("window.__CF__ = {") < html.indexOf("data-file"));
  // The embedded config can't close the script it lives in.
  const config = html.slice(html.indexOf("window.__CF__ = {"), html.indexOf("};</script>"));
  assert.doesNotMatch(config, /<\/script/i);
});

test("projects without index.html get a generated page", () => {
  const html = buildWebDocument([{ path: "App.jsx", content: "export default 1" }, { path: "style.css", content: "body{}" }], { bridge: false });
  assert.match(html, /<div id="root"><\/div>/);
  assert.match(html, /boot\("App\.jsx"\)/);
  assert.match(html, /"bridge":false/);
});

test("python documents carry the files, entry and worker", () => {
  const html = buildPythonDocument([{ path: "lib.py", content: "x=1" }, { path: "main.py", content: 'print("</script>")' }], { bridge: true, title: "<T>" });
  assert.match(html, /"entry":"main\.py"/);
  assert.match(html, /<title>&lt;T&gt;<\/title>/);
  assert.doesNotMatch(html.slice(html.indexOf("window.__CF__"), html.indexOf("</script>")), /print\("<\/script>/);
});

test("escaping helpers", () => {
  assert.equal(scriptSafe("a</SCRIPT>b<!--c"), "a<\\/SCRIPT>b<\\!--c");
  assert.equal(jsonForScript({ a: "</script>\u2028" }), '{"a":"\\u003c/script>\\u2028"}');
});

test("every web template builds", () => {
  for (const t of TEMPLATES.filter((x) => x.runtime === "web")) {
    const html = buildWebDocument(t.files, { bridge: true });
    assert.ok(html.length > 1000, t.id);
  }
});
