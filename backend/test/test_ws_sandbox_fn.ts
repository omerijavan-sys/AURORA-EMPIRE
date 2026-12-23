// aurora-ws-sandbox end to end against a stand-in Daytona (this file) that runs commands for real, in a temporary
// folder: the API (sandboxes, start, toolbox address, preview addresses) and the toolbox (execute, sessions, async
// commands with 01/02 output markers, the log WebSocket, file uploads). Supabase is stood in for by ws_fakes/supabase.ts.
//
// Run: deno test -A --config backend/test/ws.deno.json backend/test/test_ws_sandbox_fn.ts
import { FAKE } from "./ws_fakes/supabase.ts";

const eq = (a: unknown, b: unknown, what: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`); };
const ok = (v: unknown, what: string) => { if (!v) throw new Error(what); };

const PORT = 8771, HOME = await Deno.makeTempDir({ prefix: "daytona-home-" });
const seen: string[] = [];
type Cmd = { proc: Deno.ChildProcess; out: Uint8Array[]; exit: number | null; listeners: Set<(b: Uint8Array | null) => void> };
const sessions = new Map<string, Map<string, Cmd>>();
const sb = { id: "sb-1", state: "none", polls: 0 };
const auth = (r: Request) => r.headers.get("authorization") === "Bearer dtn_test" || new URL(r.url).searchParams.get("DAYTONA_SANDBOX_AUTH_KEY") === "preview-token";
const J = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json" } });
const enc = new TextEncoder();

function start(command: string): Cmd {
  const proc = new Deno.Command("setsid", { args: ["sh", "-c", command], env: { HOME, PATH: Deno.env.get("PATH") ?? "" }, stdout: "piped", stderr: "piped" }).spawn();
  const c: Cmd = { proc, out: [], exit: null, listeners: new Set() };
  const push = (b: Uint8Array | null) => { if (b) c.out.push(b); for (const l of c.listeners) l(b); };
  const pump = async (s: ReadableStream<Uint8Array>, mark: number) => { for await (const chunk of s) push(new Uint8Array([mark, mark, mark, ...chunk])); };
  Promise.all([pump(proc.stdout, 1), pump(proc.stderr, 2)]).then(async () => { c.exit = (await proc.status).code; push(null); });
  return c;
}
const strip = (c: Cmd) => new TextDecoder().decode(new Uint8Array(c.out.flatMap((b) => [...b]))).replace(/\u0001\u0001\u0001|\u0002\u0002\u0002/g, "");

const ac = new AbortController();
Deno.serve({ port: PORT, hostname: "127.0.0.1", signal: ac.signal, onListen() {} }, async (r) => {
  const u = new URL(r.url), p = u.pathname, m = r.method;
  seen.push(`${m} ${p}`);
  if (!auth(r)) return J({ message: "Unauthorized" }, 401);
  // ---- the API
  if (p === "/api/sandbox" && m === "GET") return J(sb.state === "none" ? [] : [{ id: sb.id }]);
  if (p === "/api/sandbox" && m === "POST") { const b = await r.json(); ok(b.autoStopInterval === 15 && b.public === false && b.labels?.app === "aurora-workspace", "create body"); sb.state = "creating"; return J({ id: sb.id, state: "creating" }); }
  if (p === `/api/sandbox/${sb.id}` && m === "GET") { if (sb.state === "none") return J({ message: "not found" }, 404); if (sb.state === "creating" && ++sb.polls > 1) sb.state = "started"; return J({ id: sb.id, state: sb.state }); }
  if (p === `/api/sandbox/${sb.id}/toolbox-proxy-url`) return J({ url: `http://127.0.0.1:${PORT}/toolbox/` });
  if (p === `/api/sandbox/${sb.id}/stop` && m === "POST") { sb.state = "stopped"; return J({}); }
  if (p === `/api/sandbox/${sb.id}/start` && m === "POST") { sb.state = "creating"; sb.polls = 0; return J({}); }
  if (p === `/api/sandbox/${sb.id}/ports/1/preview-url`) return J({ sandboxId: sb.id, url: "x", token: "preview-token" });
  const pv = p.match(/^\/api\/sandbox\/sb-1\/ports\/(\d+)\/signed-preview-url$/);
  if (pv) { ok(u.searchParams.get("expiresInSeconds"), "signed preview has an expiry"); return J({ sandboxId: sb.id, port: +pv[1], token: "t", url: `http://127.0.0.1:${pv[1]}/` }); }
  // ---- the toolbox
  const t = p.match(/^\/toolbox\/sb-1(\/.*)$/)?.[1];
  if (!t) return J({ message: `no route ${m} ${p}` }, 404);
  if (sb.state !== "started") return J({ message: "sandbox not started" }, 409);
  if (t === "/process/execute") { const b = await r.json(); const o = await new Deno.Command("sh", { args: ["-c", b.command], env: { HOME, PATH: Deno.env.get("PATH") ?? "" } }).output(); return J({ result: new TextDecoder().decode(o.stdout) + new TextDecoder().decode(o.stderr), exitCode: o.code }); }
  if (t === "/process/session" && m === "POST") { const b = await r.json(); sessions.set(b.sessionId, new Map()); return J({}); }
  const s = t.match(/^\/process\/session\/([^/]+)(\/.*)?$/);
  if (s) {
    const sess = sessions.get(s[1]); if (!sess) return J({ message: "session not found" }, 404);
    if (!s[2] && m === "DELETE") { for (const c of sess.values()) { try { Deno.kill(-c.proc.pid, "SIGTERM"); } catch { /* done */ } } /* the whole process group, as deleting a Daytona session does */ sessions.delete(s[1]); return J({}); }
    if (s[2] === "/exec") { const b = await r.json(); ok(b.runAsync === true, "runs async"); const id = `cmd-${sess.size + 1}`; sess.set(id, start(b.command)); return J({ cmdId: id }); }
    const c = s[2]?.match(/^\/command\/([^/]+)(\/logs)?$/);
    const cmd = c && sess.get(decodeURIComponent(c[1]));
    if (!cmd) return J({ message: "command not found" }, 404);
    if (!c![2]) return J({ id: c![1], exitCode: cmd.exit });
    if (u.searchParams.get("follow") === "true") {
      const { socket, response } = Deno.upgradeWebSocket(r);
      socket.onopen = () => {
        for (const b of cmd.out) socket.send(b);
        if (cmd.exit !== null) { socket.close(); return; }
        const l = (b: Uint8Array | null) => { if (b) socket.send(b); else { cmd.listeners.delete(l); socket.close(); } };
        cmd.listeners.add(l);
      };
      return response;
    }
    return J({ output: strip(cmd), stdout: "", stderr: "" });
  }
  if (t === "/files/upload-v2" && m === "POST") {
    const path = u.searchParams.get("path")!; ok(path.startsWith(HOME), `uploads go under the home folder: ${path}`);
    const f = (await r.formData()).get("file") as File;
    await Deno.mkdir(path.replace(/\/[^/]+$/, ""), { recursive: true }); await Deno.writeFile(path, new Uint8Array(await f.arrayBuffer()));
    return J({});
  }
  if (t === "/files" && m === "DELETE") { await Deno.remove(u.searchParams.get("path")!, { recursive: true }).catch(() => {}); return J({}); }
  return J({ message: `no route ${m} ${t}` }, 404);
});

Deno.env.set("DAYTONA_API_KEY", "dtn_test");
Deno.env.set("DAYTONA_API_URL", `http://127.0.0.1:${PORT}/api`);
Deno.env.set("SUPABASE_URL", "http://fake"); Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "x");
await import("../functions/aurora-ws-sandbox/index.ts"); // listens on :8000
const FN = "http://127.0.0.1:8000";
const post = (body: unknown, token = "good.jwt.token") => fetch(FN, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) });
const call = async (body: unknown, token?: string) => { const r = await post(body, token); return { status: r.status, j: await r.json() }; };
async function stream(body: unknown) {
  const r = await post(body); ok(r.headers.get("content-type")?.includes("text/event-stream"), "logs stream as server-sent events");
  const events: { t: string; x?: string; code?: number; offset?: number }[] = [];
  let buf = "";
  for await (const chunk of r.body!.pipeThrough(new TextDecoderStream())) {
    buf += chunk; let i;
    while ((i = buf.indexOf("\n\n")) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 2); if (line.startsWith("data: ")) events.push(JSON.parse(line.slice(6))); }
  }
  return events;
}
const P = "proj-1";

Deno.test({ name: "the terminal sandbox, end to end", sanitizeOps: false, sanitizeResources: false, async fn() {
  // signed out: only yes/no about keys
  let r = await call({ action: "status" }, "nope");
  eq([r.status, r.j.keys.DAYTONA_API_KEY, r.j.signedIn, JSON.stringify(r.j).includes("dtn_test")], [200, true, false, false], "status signed out never shows the key");
  r = await call({ action: "exec", project: P, command: "echo hi" }, "nope");
  eq(r.status, 401, "commands need a signed-in person");
  FAKE.access = { ok: false, reason: "pro" };
  r = await call({ action: "exec", project: P, command: "echo hi" });
  eq([r.status, r.j.upgrade], [403, true], "commands need Pro");
  FAKE.access = { ok: true };

  // sync, then run with live output
  r = await call({ action: "sync", project: P, files: [{ path: "package.json", content: '{"scripts":{"hello":"echo from-npm"}}', hash: "h1" }, { path: "src/a.txt", content: "AAA", hash: "h2" }], remove: [] });
  eq([r.status, r.j.copied, r.j.synced["src/a.txt"]], [200, 2, "h2"], "files are copied in");
  eq(await Deno.readTextFile(`${HOME}/project/src/a.txt`), "AAA", "the file is in ~/project");
  r = await call({ action: "sync", project: P, files: [{ path: "../evil", content: "x" }] });
  eq(r.status, 502, "a path that climbs out is refused"); ok(/not a usable path/.test(r.j.error), r.j.error);

  r = await call({ action: "exec", project: P, command: "cat src/a.txt; echo; echo oops >&2; for i in 1 2 3; do echo line$i; sleep 0.3; done; exit 3" });
  eq(r.status, 200, `exec: ${JSON.stringify(r.j)}`);
  const { session, cmd } = r.j;
  const ev = await stream({ action: "logs", project: P, session, cmd, offset: 0 });
  const out = ev.filter((e) => e.t === "out").map((e) => e.x).join("");
  ok(ev.some((e) => e.t === "info" && e.x === "live"), `the log WebSocket opened: ${JSON.stringify(ev)}`);
  ok(out.includes("AAA") && out.includes("line3"), `stdout streamed: ${out}`);
  ok(ev.some((e) => e.t === "err" && e.x?.includes("oops")), "stderr is marked as such");
  eq(ev[ev.length - 1], { t: "exit", code: 3 }, "ends with the exit code");
  // carrying on from an offset sends only what's new
  const again = await stream({ action: "logs", project: P, session, cmd, offset: out.length + 5 });
  ok(!again.some((e) => (e.t === "out" || e.t === "err") && e.x?.includes("AAA")), "an offset skips what was already shown");

  // run (for Aurora's tool calls) waits and returns the output
  r = await call({ action: "run", project: P, command: "npm run hello --silent", wait: 20 });
  ok(r.j.exit === 0 && r.j.output.includes("from-npm"), `run waits for the result: ${JSON.stringify(r.j)}`);

  // a server, its preview address, and kill
  r = await call({ action: "exec", project: P, command: `node -e "require('http').createServer((q,s)=>s.end('dev ok')).listen(4399,'0.0.0.0',()=>console.log('Local: http://localhost:4399/'))"` });
  const dev = r.j;
  await new Promise((res) => setTimeout(res, 1200));
  r = await call({ action: "output", project: P, session: dev.session, cmd: dev.cmd });
  ok(r.j.exit === null && r.j.output.includes("localhost:4399"), `output while it runs: ${JSON.stringify(r.j)}`);
  r = await call({ action: "preview", project: P, port: 4399 });
  eq(await (await fetch(r.j.url)).text(), "dev ok", "the preview address reaches the dev server");
  r = await call({ action: "kill", project: P, session: dev.session });
  eq(r.j.stopped, 1, "kill stops the server");
  await new Promise((res) => setTimeout(res, 400));
  ok(await fetch("http://127.0.0.1:4399/").then(() => false, () => true), "the server is gone");

  // status for the Debug panel
  r = await call({ action: "status", project: P });
  eq([r.j.sandbox.id, r.j.sandbox.state, r.j.allowed], ["sb-1", "started", true], "status shows the sandbox");
  ok(r.j.last_command?.startsWith("node -e"), "status shows the last command");

  // the sandbox stops on its own; the next command starts it again
  sb.state = "stopped";
  r = await call({ action: "run", project: P, command: "echo back", wait: 10 });
  ok(r.j.output?.includes("back"), `a stopped sandbox is started again: ${JSON.stringify(r.j)}`);
  ok(seen.includes(`POST /api/sandbox/sb-1/start`), "start was called");

  // a failing API shows Daytona's own words
  Deno.env.set("DAYTONA_API_KEY", "wrong");
  r = await call({ action: "ensure", project: P });
  ok(r.status === 401 && /answered 401: Unauthorized/.test(r.j.error), `the real error is shown: ${JSON.stringify(r.j)}`);
  r = await call({ action: "status", project: P });
  ok(/401/.test(r.j.last_error ?? ""), "and kept as the last error");
  Deno.env.set("DAYTONA_API_KEY", "dtn_test");

  // Test connection
  r = await call({ action: "test", project: P });
  for (const s of r.j.steps) console.log(`  ${s.ok ? "pass" : "FAIL"}  ${s.name}: ${s.detail}`);
  ok(r.j.ok, "every test step passes against the stand-in");
  eq(sessions.size <= 6, true, "old sessions are cleaned up");
  ac.abort();
} });
