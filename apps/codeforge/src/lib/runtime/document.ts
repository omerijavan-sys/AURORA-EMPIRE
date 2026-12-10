// Builds the HTML document a project runs in. The same document is used by the workbench preview, the published
// /s/<id> page and the standalone HTML export; only `bridge` (console forwarding) and `overlay` differ.
// Pure string work, so it runs (and is tested) in Node too.
//
// SECURITY: this HTML must only ever be shown in <iframe sandbox="allow-scripts …"> WITHOUT allow-same-origin
// (see components/runtime/SandboxFrame.tsx), or written to a file for the user. Never inject it into the app's DOM.

import { dirname, extname } from "../project/paths.ts";
import type { ProjectFile, Runtime } from "../project/types.ts";
import { BRIDGE_JS } from "./bridge.ts";
import { BABEL_URL, ESM_CDN, PINS, PYODIDE_INDEX } from "./cdn.ts";
import { PYTHON_PAGE_JS, PYTHON_WORKER_JS } from "./python-runtime.ts";
import { WEB_RUNTIME_JS } from "./web-runtime.ts";

export interface BuildOptions {
  /** Forward console output to the workbench via postMessage. */
  bridge: boolean;
  /** Show runtime errors as a card inside the page. */
  overlay?: boolean;
}

const MODULE_EXT = new Set(["jsx", "tsx", "ts", "mjs"]);
const ENTRY_CANDIDATES = [
  "main.jsx", "main.tsx", "index.jsx", "index.tsx", "src/main.jsx", "src/main.tsx", "src/index.jsx", "src/index.tsx",
  "App.jsx", "App.tsx", "src/App.jsx", "src/App.tsx", "main.js", "index.js", "script.js", "app.js", "src/main.js", "src/index.js",
];

/** Makes text safe inside an inline <script>: no "</script", no HTML comment openers, no line separators. */
export function scriptSafe(js: string): string {
  return js.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");
}
function styleSafe(css: string): string {
  return css.replace(/<\/(style)/gi, "<\\/$1");
}
/** JSON that can sit inside <script> without ending it early. */
export function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}
function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function filesMap(files: ProjectFile[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const f of files) map[f.path] = f.content;
  return map;
}

function isRemote(ref: string): boolean {
  return /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(ref);
}

/** Resolves an href/src from an HTML file to a project path (or null when it isn't a project file). */
function resolveRef(fromHtml: string, ref: string, files: Record<string, string>): string | null {
  if (!ref || isRemote(ref)) return null;
  const clean = ref.split(/[?#]/)[0];
  const parts: string[] = [];
  const joined = clean.startsWith("/") ? clean : `${dirname(fromHtml)}/${clean}`;
  for (const p of joined.split("/")) {
    if (!p || p === ".") continue;
    if (p === "..") parts.pop();
    else parts.push(p);
  }
  const path = parts.join("/");
  return path in files ? path : null;
}

function attr(tag: string, name: string): string | null {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  return m ? (m[2] ?? m[3] ?? m[4] ?? "") : null;
}

export function pickWebEntry(files: ProjectFile[]): { html?: string; script?: string } {
  const paths = files.map((f) => f.path);
  const html = paths.includes("index.html") ? "index.html" : paths.find((p) => extname(p) === "html");
  if (html) return { html };
  return { script: ENTRY_CANDIDATES.find((c) => paths.includes(c)) ?? paths.find((p) => /\.(jsx|tsx|ts|js|mjs)$/.test(p)) };
}

function head(config: Record<string, unknown>, runtimes: string[]): string {
  return [
    `<script>window.__CF__ = { config: ${jsonForScript(config)} };</script>`,
    ...runtimes.map((js) => `<script>${scriptSafe(js)}</script>`),
  ].join("\n");
}

function injectHead(html: string, injection: string): string {
  const m = /<head(\s[^>]*)?>/i.exec(html);
  if (m) return html.slice(0, m.index + m[0].length) + "\n" + injection + html.slice(m.index + m[0].length);
  const h = /<html(\s[^>]*)?>/i.exec(html);
  if (h) return html.slice(0, h.index + h[0].length) + "\n<head>\n" + injection + "\n</head>" + html.slice(h.index + h[0].length);
  return `<!doctype html>\n<head>\n${injection}\n</head>\n${html}`;
}

/** Inlines local stylesheets and scripts; turns module/JSX/TS scripts into loader calls. */
function rewriteHtml(htmlPath: string, html: string, files: Record<string, string>): string {
  let out = html.replace(/<link\b[^>]*>/gi, (tag) => {
    const rel = (attr(tag, "rel") ?? "").toLowerCase();
    const path = rel.split(/\s+/).includes("stylesheet") ? resolveRef(htmlPath, attr(tag, "href") ?? "", files) : null;
    return path ? `<style data-file="${escapeHtml(path)}">\n${styleSafe(files[path])}\n</style>` : tag;
  });
  out = out.replace(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi, (whole, attrs: string, body: string) => {
    const tag = `<script${attrs}>`;
    const src = attr(tag, "src");
    const type = (attr(tag, "type") ?? "").toLowerCase();
    if (src !== null) {
      const path = resolveRef(htmlPath, src, files);
      if (!path) return whole;
      if (type === "module" || type === "text/babel" || MODULE_EXT.has(extname(path))) return `<script>window.__CF__.boot(${jsonForScript(path)});</script>`;
      return `<script data-file="${escapeHtml(path)}">\n${scriptSafe(files[path])}\n//# sourceURL=codeforge:///${path}\n</script>`;
    }
    // Inline modules and text/babel blocks go through the loader as a virtual file, so imports and JSX work there too.
    if (type === "module" || type === "text/babel") {
      const virtual = `${htmlPath}.inline-${Object.keys(files).length}.jsx`;
      files[virtual] = body;
      return `<script>window.__CF__.boot(${jsonForScript(virtual)});</script>`;
    }
    return whole;
  });
  return out;
}

export function buildWebDocument(fileList: ProjectFile[], opts: BuildOptions): string {
  const files = filesMap(fileList);
  const entry = pickWebEntry(fileList);
  let body: string;
  if (entry.html) {
    body = rewriteHtml(entry.html, files[entry.html], files);
  } else {
    const css = fileList.filter((f) => extname(f.path) === "css" && !f.path.includes("/"));
    body = [
      "<!doctype html>",
      '<html lang="en">',
      "<head>",
      '<meta charset="utf-8">',
      '<meta name="viewport" content="width=device-width, initial-scale=1">',
      ...css.map((f) => `<style data-file="${escapeHtml(f.path)}">\n${styleSafe(f.content)}\n</style>`),
      "</head>",
      "<body>",
      '<div id="root"></div>',
      entry.script ? `<script>window.__CF__.boot(${jsonForScript(entry.script)});</script>` : "<p>Add an index.html or a main.jsx to run this project.</p>",
      "</body>",
      "</html>",
    ].join("\n");
  }
  const config = { files, bridge: opts.bridge, overlay: opts.overlay ?? true, babelUrl: BABEL_URL, esm: ESM_CDN, pins: PINS };
  return injectHead(body, head(config, [BRIDGE_JS, WEB_RUNTIME_JS]));
}

export function pickPythonEntry(files: ProjectFile[]): string | undefined {
  const paths = files.map((f) => f.path);
  return ["main.py", "app.py", "__main__.py"].find((p) => paths.includes(p)) ?? paths.find((p) => p.endsWith(".py"));
}

export function buildPythonDocument(fileList: ProjectFile[], opts: BuildOptions & { title?: string }): string {
  const config = {
    files: filesMap(fileList),
    entry: pickPythonEntry(fileList) ?? "main.py",
    bridge: opts.bridge,
    overlay: false,
    indexURL: PYODIDE_INDEX,
    worker: PYTHON_WORKER_JS,
  };
  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(opts.title ?? "Python")}</title>`,
    head(config, [BRIDGE_JS]),
    "<style>",
    PYTHON_PAGE_CSS,
    "</style>",
    "</head>",
    "<body>",
    '<header><span class="dot"></span><b>Python</b><span id="state">Starting…</span></header>',
    '<main id="out" aria-live="polite"></main>',
    `<script>${scriptSafe(PYTHON_PAGE_JS)}</script>`,
    "</body>",
    "</html>",
  ].join("\n");
}

export function buildDocument(runtime: Runtime, files: ProjectFile[], opts: BuildOptions & { title?: string }): string {
  return runtime === "python" ? buildPythonDocument(files, opts) : buildWebDocument(files, opts);
}

const PYTHON_PAGE_CSS = `
:root{color-scheme:dark}
*{box-sizing:border-box}
html,body{margin:0;background:#050505;color:#e7e7ea;font:13px/1.55 ui-monospace,"SF Mono","JetBrains Mono",Menlo,Consolas,monospace}
header{position:sticky;top:0;display:flex;align-items:center;gap:8px;padding:10px 14px;background:rgba(13,13,16,.85);backdrop-filter:blur(16px);border-bottom:1px solid rgba(255,255,255,.08);font-family:system-ui,sans-serif;font-size:12px;z-index:2}
header b{color:#f5f5f7}
#state{margin-left:auto;color:#a1a1aa}
.dot{width:8px;height:8px;border-radius:50%;background:linear-gradient(135deg,#ef4444,#f59e0b);box-shadow:0 0 12px #f59e0b}
main{padding:14px;display:flex;flex-direction:column;gap:2px}
.line{white-space:pre-wrap;word-break:break-word}
.err{color:#fca5a5}
.sys{color:#71717a;font-style:italic}
.res{color:#fcd34d}
figure{margin:10px 0;padding:10px;border-radius:12px;background:#fff;align-self:flex-start;max-width:100%}
figure img{display:block;max-width:100%;height:auto}
.html{margin:8px 0;padding:10px;border-radius:12px;border:1px solid rgba(255,255,255,.1);background:#0d0d10;font-family:system-ui,sans-serif}
`;
