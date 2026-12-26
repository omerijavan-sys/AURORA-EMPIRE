/**
 * How the Workspace starts a project's app for the Preview tab (the tool start_preview in aurora-ws-agent.ts).
 *
 * previewPlan() reads the project's files and picks the command for the project's folder:
 *   npm scripts   "dev" (or "start"), after npm install. Only servers that need it are told to listen on every address
 *                 (Vite, Astro, Angular, webpack get --host 0.0.0.0, Next.js gets -H 0.0.0.0); every one gets PORT and
 *                 HOST=0.0.0.0 in its environment. (Adding --host to every script broke `serve`, which has no such flag.)
 *   a static site index.html with its CSS and JS, served as files by the launcher's own small server
 *   Python        app.py / main.py / server.py that starts a web server
 *   or the command Aurora gives.
 *
 * LAUNCHER is a Node.js script copied into the sandbox (.aurora/preview.cjs). It stops the server started last time and
 * anything still listening on the port, starts the new one in its own process group (so it outlives the Daytona session
 * that started it), and waits until the port really answers. It ends with one line:
 *   __AURORA_PREVIEW__ {"ok":true,"port":5173} | {"ok":false,"why":"…","port":…}
 * then the server's log. parseLaunch() reads that line: the Preview tab only gets an address when the app answered.
 *
 * Pure TypeScript, no Deno APIs, so it can be tested with Node.
 */

export type PreviewPlan = { folder: string; command: string; port: number; kind: string };
export const LAUNCHER_PATH = ".aurora/preview.cjs";
export const STATIC = "__static__";

const DEFAULT_PORT: Record<string, number> = { vite: 5173, next: 3000, astro: 4321, nuxt: 3000, cra: 3000, angular: 4200, webpack: 8080, svelte: 5173 };
/** A port written in a command: -l 4719, -p 3000, --port=8080, PORT=5000, tcp://0.0.0.0:4000 */
export function portFromText(s: string): number | null {
  const m = /(?:^|\s)(?:-l|-p|--port|--listen)[ =](?:tcp:\/\/[\w.[\]:-]*?:)?(\d{2,5})\b/.exec(s) ?? /\bPORT=(\d{2,5})\b/.exec(s) ?? /\bhttp\.server\s+(\d{2,5})\b/.exec(s) ?? /\b(?:port|listen)\s*[=(:]\s*(\d{2,5})\b/i.exec(s);
  const n = m ? Number(m[1]) : NaN;
  return n >= 80 && n <= 65535 ? n : null;
}

const join = (folder: string, p: string) => folder ? `${folder}/${p}` : p;
const MARKERS = ["package.json", "index.html", "requirements.txt", "pyproject.toml", "go.mod", "Cargo.toml", "app.py", "main.py"];

/**
 * The folder Aurora is working on: the nearest folder above the files she changed last that holds a project file
 * (package.json, index.html, requirements.txt, …). "" is the Workspace's root. When nothing was changed yet and the root
 * has no project file but exactly one top-level folder has, that folder.
 */
export function projectFolder(files: Map<string, string>, recent: string[] = []): string {
  for (const p of [...recent].reverse()) {
    const parts = p.split("/").slice(0, -1);
    for (let i = parts.length; i >= 0; i--) {
      const dir = parts.slice(0, i).join("/");
      if (MARKERS.some((m) => files.has(join(dir, m)))) return dir;
    }
  }
  if (MARKERS.some((m) => files.has(m))) return "";
  const tops = [...new Set([...files.keys()].filter((p) => p.includes("/")).map((p) => p.split("/")[0]))].filter((t) => MARKERS.some((m) => files.has(`${t}/${m}`)));
  return tops.length === 1 ? tops[0] : "";
}

/** The command that runs the project in `folder` for the Preview tab, or why there's nothing to run. */
export function previewPlan(files: Map<string, string>, folder = "", over: { command?: string; port?: number } = {}): PreviewPlan | { error: string } {
  folder = folder.replace(/^\.?\/+|\/+$/g, "");
  if (over.command?.trim()) {
    const c = over.command.trim();
    return { folder, command: c, port: over.port || portFromText(c) || 3000, kind: "custom" };
  }
  const pkgText = files.get(join(folder, "package.json"));
  if (pkgText !== undefined) {
    // deno-lint-ignore no-explicit-any
    let pkg: any = null;
    try { pkg = JSON.parse(pkgText); } catch { return { error: `${join(folder, "package.json")} isn't valid JSON, so the app can't start. Fix it first` }; }
    const scripts: Record<string, string> = pkg?.scripts && typeof pkg.scripts === "object" ? pkg.scripts : {};
    const name = scripts.dev ? "dev" : scripts.start ? "start" : scripts.serve ? "serve" : scripts.preview ? "preview" : null;
    if (name) {
      const s = String(scripts[name]);
      const tool = /\bvite\b/.test(s) ? "vite" : /\bnext\b/.test(s) ? "next" : /\bastro\b/.test(s) ? "astro" : /\b(nuxt|nuxi)\b/.test(s) ? "nuxt"
        : /react-scripts/.test(s) ? "cra" : /\bng\s+serve\b/.test(s) ? "angular" : /webpack(-dev-server|\s+serve)/.test(s) ? "webpack" : "other";
      const hasHost = /(?:--host|--hostname|\s-H)\b/.test(s);
      const extra = hasHost ? "" : tool === "next" ? " -- -H 0.0.0.0" : ["vite", "astro", "angular", "webpack"].includes(tool) ? " -- --host 0.0.0.0" : "";
      const port = over.port || portFromText(s) || DEFAULT_PORT[tool] || 3000;
      const deps = Object.keys({ ...(pkg?.dependencies ?? {}), ...(pkg?.devDependencies ?? {}) }).length;
      const install = deps ? "npm install --no-audit --no-fund --loglevel=error && " : "";
      return { folder, command: `${install}npm run ${name}${extra}`, port, kind: tool === "other" ? "npm" : tool };
    }
  }
  for (const dir of [folder, join(folder, "public"), join(folder, "src"), join(folder, "dist")]) {
    if (files.has(join(dir, "index.html"))) return { folder: dir, command: STATIC, port: over.port || 4719, kind: "static" };
  }
  const html = [...files.keys()].filter((p) => /\.html?$/i.test(p) && (folder ? p.startsWith(`${folder}/`) : true)).sort((a, b) => a.split("/").length - b.split("/").length)[0];
  if (html) return { folder: html.split("/").slice(0, -1).join("/"), command: STATIC, port: over.port || 4719, kind: "static" };
  for (const py of ["app.py", "main.py", "server.py", "run.py"]) {
    const code = files.get(join(folder, py));
    if (code === undefined || !/\b(flask|fastapi|uvicorn|http\.server|django|streamlit|aiohttp|bottle)\b/i.test(code)) continue;
    const install = files.has(join(folder, "requirements.txt")) ? "(python3 -m pip install -q -r requirements.txt || python3 -m pip install -q --user --break-system-packages -r requirements.txt) && " : "";
    const port = over.port || portFromText(code) || (/streamlit/i.test(code) ? 8501 : /fastapi|uvicorn/i.test(code) ? 8000 : 5000);
    const run = /streamlit/i.test(code) ? `python3 -m streamlit run ${py} --server.address 0.0.0.0 --server.port ${port}` : `python3 ${py}`;
    return { folder, command: `${install}${run}`, port, kind: "python" };
  }
  return { error: `Nothing to preview in ${folder || "the project's root"}: no package.json with a dev or start script, no index.html and no Python web app. Pass the command to run, or the folder of the app` };
}

const b64 = (s: string) => { const bytes = new TextEncoder().encode(s); let bin = ""; for (const x of bytes) bin += String.fromCharCode(x); return btoa(bin); };
const shq = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
/** The shell line that runs the launcher (after LAUNCHER is copied to LAUNCHER_PATH). */
export function launchCommand(plan: PreviewPlan, waitSeconds = 100): string {
  return `node ${LAUNCHER_PATH} start ${shq(plan.folder || ".")} ${plan.port} ${waitSeconds} ${b64(plan.command)}`;
}

export type Launch = { ok: boolean; port: number | null; why: string; log: string };
/** Reads the launcher's last line and the log after it. Without that line the launcher itself didn't run. */
export function parseLaunch(output: string): Launch {
  const i = output.lastIndexOf("__AURORA_PREVIEW__ ");
  if (i < 0) return { ok: false, port: null, why: "the preview launcher didn't run", log: output.slice(-6000) };
  const nl = output.indexOf("\n", i);
  const line = output.slice(i + 19, nl < 0 ? undefined : nl).trim();
  const log = nl < 0 ? "" : output.slice(nl + 1).trim();
  try {
    const j = JSON.parse(line) as { ok?: boolean; port?: number; why?: string };
    return { ok: j.ok === true, port: typeof j.port === "number" ? j.port : null, why: String(j.why ?? (j.ok ? "it answered" : "it didn't answer")), log: log.slice(-6000) };
  } catch { return { ok: false, port: null, why: "the launcher's answer couldn't be read", log: output.slice(-6000) }; }
}

/** The launcher, as it runs in the sandbox: `node .aurora/preview.cjs start <folder> <port> <wait> <command in base64>` or `serve <dir> <port>`. */
export const LAUNCHER = String.raw`"use strict";
// Aurora Workspace preview launcher (copied into the sandbox by the Workspace; see aurora-ws-preview.ts).
const fs = require("fs"), path = require("path"), http = require("http"), cp = require("child_process");
const ROOT = process.cwd();
const DIR = path.join(ROOT, ".aurora"), PID = path.join(DIR, "dev.pid"), LOG = path.join(ROOT, ".aurora-dev.log");
const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
const say = (o, log) => { process.stdout.write("__AURORA_PREVIEW__ " + JSON.stringify(o) + "\n" + (log || "") + "\n"); };
const TYPES = { html: "text/html; charset=utf-8", htm: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8",
  json: "application/json", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", ico: "image/x-icon",
  woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", mp3: "audio/mpeg", mp4: "video/mp4", webm: "video/webm", wav: "audio/wav", txt: "text/plain; charset=utf-8", map: "application/json", wasm: "application/wasm" };

function serve(dir, port) {
  const root = path.resolve(dir);
  http.createServer((q, s) => {
    let p = decodeURIComponent((q.url || "/").split("?")[0].split("#")[0]);
    let f = path.resolve(root, "." + p);
    if (f !== root && !f.startsWith(root + path.sep)) { s.writeHead(403); return s.end("Forbidden"); }
    try { if (fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); } catch (_) {}
    if (!fs.existsSync(f) && fs.existsSync(f + ".html")) f += ".html";
    if (!fs.existsSync(f) && !path.extname(p) && fs.existsSync(path.join(root, "index.html"))) f = path.join(root, "index.html"); // an app's own routes
    fs.readFile(f, (err, data) => {
      if (err) { s.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); return s.end("Not found: " + p); }
      s.writeHead(200, { "Content-Type": TYPES[path.extname(f).slice(1).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-store" });
      s.end(data);
    });
  }).listen(port, "0.0.0.0", () => console.log("Serving " + root + " at http://0.0.0.0:" + port));
}

// What listens on a port (from /proc), so a server left from last time can be stopped.
function listeners(port) {
  const inodes = new Set();
  for (const f of ["/proc/net/tcp", "/proc/net/tcp6"]) {
    let t = ""; try { t = fs.readFileSync(f, "utf8"); } catch (_) { continue; }
    for (const line of t.split("\n").slice(1)) {
      const c = line.trim().split(/\s+/); if (c.length < 10) continue;
      if (c[3] === "0A" && parseInt(c[1].split(":")[1], 16) === port) inodes.add(c[9]);
    }
  }
  const pids = [];
  if (!inodes.size) return pids;
  for (const d of fs.readdirSync("/proc")) {
    if (!/^\d+$/.test(d) || +d === process.pid) continue;
    let fds = []; try { fds = fs.readdirSync("/proc/" + d + "/fd"); } catch (_) { continue; }
    for (const fd of fds) { let l = ""; try { l = fs.readlinkSync("/proc/" + d + "/fd/" + fd); } catch (_) { continue; } const m = /^socket:\[(\d+)\]$/.exec(l); if (m && inodes.has(m[1])) { pids.push(+d); break; } }
  }
  return pids;
}
function stop(pid) {
  if (!(pid > 1)) return;
  for (const sig of ["SIGTERM", "SIGKILL"]) {
    try { process.kill(-pid, sig); } catch (_) {} try { process.kill(pid, sig); } catch (_) {}
    for (let i = 0; i < 30 && alive(pid); i++) nap(100);
    if (!alive(pid)) return;
  }
}
function probe(port, host) {
  return new Promise((res) => {
    const r = http.get({ host, port, path: "/", timeout: 2500 }, (x) => { x.resume(); res(x.statusCode || 0); });
    r.on("timeout", () => { r.destroy(); res(0); }); r.on("error", () => res(0));
  });
}
const portsIn = (text) => { const out = []; const re = /(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\]|[\w-]+(?:\.[\w-]+)*):(\d{2,5})|\bport\s*:?\s*(\d{2,5})\b/gi; let m; while ((m = re.exec(text))) { const n = +(m[1] || m[2]); if (n >= 80 && n <= 65535 && !out.includes(n)) out.push(n); } return out; };
const tail = () => { try { return fs.readFileSync(LOG, "utf8").split("\n").slice(-60).join("\n"); } catch (_) { return ""; } };

async function start(folder, port, wait, command) {
  const dir = path.resolve(ROOT, folder || ".");
  if (dir !== ROOT && !dir.startsWith(ROOT + path.sep)) return say({ ok: false, why: "the folder is outside the project", port });
  if (!fs.existsSync(dir)) return say({ ok: false, why: "there's no folder " + folder + " in the sandbox", port });
  fs.mkdirSync(DIR, { recursive: true });
  try { stop(+fs.readFileSync(PID, "utf8")); } catch (_) {}
  for (const p of listeners(port)) stop(p);
  const fd = fs.openSync(LOG, "w");
  const isStatic = command === "__static__";
  const child = isStatic ? cp.spawn(process.execPath, [__filename, "serve", dir, String(port)], { cwd: dir, detached: true, stdio: ["ignore", fd, fd] })
    : cp.spawn("sh", ["-c", command], { cwd: dir, detached: true, stdio: ["ignore", fd, fd], env: Object.assign({}, process.env, { PORT: String(port), HOST: "0.0.0.0", BROWSER: "none", FORCE_COLOR: "0" }) });
  child.unref();
  fs.writeFileSync(PID, String(child.pid));
  let exited = null; child.on("exit", (c, s) => { exited = s || c; });
  const until = Date.now() + wait * 1000;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 700));
    const ports = [port, ...portsIn(tail()).filter((p) => p !== port)];
    for (const p of ports) {
      for (const h of ["127.0.0.1", "localhost"]) {
        const code = await probe(p, h);
        if (code) return say({ ok: true, port: p, status: code, host: h }, tail());
      }
    }
    if (exited !== null && !alive(child.pid)) return say({ ok: false, why: "the server stopped (exit " + exited + ") before it answered", port }, tail());
  }
  say({ ok: false, why: "nothing answered on port " + port + " after " + wait + " s", port }, tail());
}

const [mode, a, b, c, d] = process.argv.slice(2);
if (mode === "serve") serve(a, +b);
else if (mode === "start") start(a, +b, Math.max(5, Math.min(110, +c || 100)), Buffer.from(d || "", "base64").toString("utf8")).then(() => process.exit(0));
else { console.error("usage: preview.cjs start <folder> <port> <wait> <command-base64> | serve <dir> <port>"); process.exit(2); }
`;
