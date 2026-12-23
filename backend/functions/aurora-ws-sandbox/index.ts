/**
 * Aurora Workspace's terminal sandbox, on Daytona (https://www.daytona.io). Deploy with verify_jwt = false: the person's
 * Supabase session is checked here with Supabase Auth (as aurora-studio does), and only Aurora AI Pro, Ultra and Max
 * members and Primegram admins may use it (_ai_studio_access), because every sandbox runs on the owner's Daytona bill.
 *
 * One sandbox per person and project (table ai_ws_sandboxes), reused from one command to the next. It stops by itself
 * after 15 minutes without activity (Daytona's autoStopInterval) and is started again on the next command.
 *
 *   status                          which keys the server has (yes or no, never the values), and the project's sandbox
 *   test {project}                  a real end-to-end check, step by step: key, API, sandbox, echo hello, node -v, a file
 *                                   copied in and read back, a small web server reached through its preview address
 *   ensure {project}                creates, starts or reuses the project's sandbox and waits until it is running
 *   sync {project, files:[{path, content, hash}], remove:[path]}
 *                                   copies project files into ~/project (the app sends only those that changed)
 *   exec {project, command, env?}   runs a command in ~/project in its own Daytona session, without waiting for it;
 *                                   answers {session, cmd}
 *   logs {project, session, cmd, offset}
 *                                   streams the command's output as server-sent events while it runs (Daytona's log
 *                                   WebSocket, or reading the log every 0.8 s if that can't be opened). Events:
 *                                   {t:"out"|"err", x}, {t:"info", x}, {t:"error", x}, then {t:"exit", code} or, after
 *                                   about 100 s, {t:"more", offset} (ask again with that offset to carry on)
 *   output {project, session, cmd}  the command's whole output so far and its exit code (null while it runs)
 *   run {project, command, wait?}   exec, then waits up to `wait` seconds (default 60, at most 120) for it to finish:
 *                                   {session, cmd, exit (null if still running), output}. For Aurora's tool calls.
 *   kill {project, session?}        stops one running command (or all of them) by deleting its Daytona session
 *   preview {project, port}         a signed preview address (1 hour) for a port, for the Preview tab
 *   stop {project}                  stops the sandbox (its files stay); delete {project} deletes it
 *
 * Secrets (Supabase, Edge Function secrets; never sent to the app or logged): DAYTONA_API_KEY.
 * Optional: DAYTONA_API_URL (default https://app.daytona.io/api), DAYTONA_TARGET (a region such as "us" or "eu").
 * Calls Daytona's REST API directly (the same endpoints as its TypeScript SDK 0.244), because the SDK pulls in Node
 * packages that the Edge runtime doesn't need.
 */
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Demux, stripMarkers } from "../_shared/aurora-ws-sandbox.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const env = (k: string) => Deno.env.get(k) ?? "";
const API = () => (env("DAYTONA_API_URL") || "https://app.daytona.io/api").replace(/\/+$/, "");
const SDK_VERSION = "0.244.0";
const AUTO_STOP_MINUTES = 15;
const MAX_SANDBOXES = 3;          // a person's sandboxes across projects
const MAX_RUNS = 6;               // commands kept per sandbox (older ones are stopped and forgotten)
const STREAM_SECONDS = 100;       // one logs request; the app reconnects with its offset
const MAX_SYNC_BYTES = 4_000_000; // one sync request
const PROJECT_DIR = "project";

class Fail extends Error { constructor(public status: number, msg: string, public extra: Record<string, unknown> = {}) { super(msg); } }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- Daytona REST
type Sandbox = { id: string; state?: string; errorReason?: string; toolboxProxyUrl?: string };
type Init = RequestInit & { timeoutMs?: number; retry?: number };
async function call(url: string, init: Init = {}): Promise<unknown> {
  const method = init.method ?? "GET";
  const tries = 1 + (init.retry ?? (method === "GET" ? 2 : 0));
  let last: Fail | null = null;
  for (let i = 0; i < tries; i++) {
    if (i) await sleep(600 * i);
    let r: Response;
    try {
      r = await fetch(url, { ...init, signal: AbortSignal.timeout(init.timeoutMs ?? 30000),
        headers: { Authorization: `Bearer ${env("DAYTONA_API_KEY")}`, "X-Daytona-Source": "aurora-workspace", "X-Daytona-SDK-Version": SDK_VERSION,
          ...(init.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json" } : {}), ...(init.headers ?? {}) } });
    } catch (e) {
      last = new Fail(502, `Couldn't reach Daytona (${method} ${shortUrl(url)}): ${e instanceof Error ? e.message : String(e)}`);
      continue;
    }
    const text = await r.text();
    let body: unknown = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = text; }
    if (r.ok) return body;
    const b = body as { message?: unknown; error?: unknown } | null;
    const why = typeof b === "object" && b ? String(Array.isArray(b.message) ? b.message.join("; ") : b.message ?? b.error ?? text) : String(text);
    last = new Fail(r.status, `Daytona ${method} ${shortUrl(url)} answered ${r.status}: ${why.slice(0, 600) || r.statusText}`, { upstream: r.status });
    if (r.status < 500 && r.status !== 429) break;
  }
  throw last!;
}
const shortUrl = (u: string) => u.replace(/^https?:\/\/[^/]+/, "").replace(/\?.*$/, "");
const api = (path: string, init?: Init) => call(`${API()}${path}`, init);
const is404 = (e: unknown) => e instanceof Fail && e.extra.upstream === 404;

async function getSandbox(id: string): Promise<Sandbox | null> {
  try { return await api(`/sandbox/${encodeURIComponent(id)}`) as Sandbox; }
  catch (e) { if (is404(e)) return null; throw e; }
}
async function toolboxBase(sb: Sandbox): Promise<string> {
  let base = sb.toolboxProxyUrl;
  if (!base) base = (await api(`/sandbox/${encodeURIComponent(sb.id)}/toolbox-proxy-url`) as { url: string }).url;
  // https only (plain http is accepted only when the API itself is a local stand-in, in the tests)
  if (!/^https:\/\//.test(base ?? "") && !(/^http:\/\/127\.0\.0\.1[:/]/.test(base ?? "") && API().startsWith("http://127.0.0.1"))) throw new Fail(502, `Daytona gave no usable toolbox address for sandbox ${sb.id}.`);
  return `${base!.replace(/\/+$/, "")}/${sb.id}`;
}
const tb = (base: string, path: string, init?: Init) => call(`${base}${path}`, init);
const cmdPath = (sid: string, cmd: string) => `/process/session/${sid}/command/${encodeURIComponent(cmd)}`;

// ---------------------------------------------------------------- rows
type Run = { session: string; cmd: string; command: string; at: string };
type Row = { user_id: string; project_key: string; sandbox_id: string | null; state: string; home: string | null; runs: Run[]; synced: Record<string, string>; last_command: string | null; last_error: string | null; updated_at?: string };
async function rowOf(db: SupabaseClient, uid: string, key: string): Promise<Row> {
  const { data, error } = await db.from("ai_ws_sandboxes").select("*").eq("user_id", uid).eq("project_key", key).maybeSingle();
  if (error) throw new Fail(500, /does not exist|schema cache|42P01/i.test(`${error.code} ${error.message}`) ? "The sandbox table isn't there yet: apply the migration aurora_ai_workspace_runtime." : `Database: ${error.message}`);
  return (data as Row | null) ?? { user_id: uid, project_key: key, sandbox_id: null, state: "none", home: null, runs: [], synced: {}, last_command: null, last_error: null };
}
async function save(db: SupabaseClient, row: Row, patch: Partial<Row>) {
  Object.assign(row, patch);
  const { updated_at: _u, ...rest } = row;
  const { error } = await db.from("ai_ws_sandboxes").upsert({ ...rest, updated_at: new Date().toISOString() }, { onConflict: "user_id,project_key" });
  if (error) console.error("ai_ws_sandboxes save", error.message);
}
const noteError = (db: SupabaseClient, row: Row, e: unknown) => save(db, row, { last_error: (e instanceof Error ? e.message : String(e)).slice(0, 2000) });

// ---------------------------------------------------------------- the project's sandbox
const DEAD = new Set(["destroyed", "destroying", "error", "build_failed"]);
async function ensure(db: SupabaseClient, uid: string, row: Row, waitSeconds = 75): Promise<Sandbox> {
  let sb = row.sandbox_id ? await getSandbox(row.sandbox_id) : null;
  if (sb && DEAD.has(sb.state ?? "")) {
    if (sb.state === "error" || sb.state === "build_failed") await api(`/sandbox/${encodeURIComponent(sb.id)}`, { method: "DELETE" }).catch(() => {});
    sb = null;
  }
  if (!sb) {
    const { count } = await db.from("ai_ws_sandboxes").select("project_key", { count: "exact", head: true }).eq("user_id", uid).not("sandbox_id", "is", null).neq("project_key", row.project_key);
    if ((count ?? 0) >= MAX_SANDBOXES) throw new Fail(409, `You already have ${MAX_SANDBOXES} project sandboxes. Open another project's Terminal, then Debug, Delete sandbox, to make room.`);
    const target = env("DAYTONA_TARGET");
    sb = await api(`/sandbox`, { method: "POST", timeoutMs: 60000, body: JSON.stringify({
      labels: { app: "aurora-workspace", user: uid.slice(0, 8), project: row.project_key.slice(0, 40) },
      public: false, autoStopInterval: AUTO_STOP_MINUTES, env: {}, ...(target ? { target } : {}),
    }) }) as Sandbox;
    await save(db, row, { sandbox_id: sb.id, state: sb.state ?? "creating", runs: [], synced: {}, home: null, last_error: null });
  }
  if (["stopped", "archived"].includes(sb.state ?? "")) {
    await api(`/sandbox/${encodeURIComponent(sb.id)}/start`, { method: "POST", timeoutMs: 60000 });
    sb.state = "starting";
    await save(db, row, { runs: [] }); // commands don't survive a stop
  }
  const until = Date.now() + waitSeconds * 1000;
  while (sb.state !== "started") {
    if (DEAD.has(sb.state ?? "")) throw new Fail(502, `The sandbox went into the state "${sb.state}"${sb.errorReason ? `: ${sb.errorReason}` : ""}.`);
    if (Date.now() > until) throw new Fail(504, `The sandbox is still "${sb.state}" after ${waitSeconds} s. Try again in a moment.`);
    await sleep(1500);
    sb = (await getSandbox(sb.id)) ?? sb;
  }
  if (row.state !== "started") await save(db, row, { state: "started" });
  if (!row.home) {
    const base = await toolboxBase(sb);
    const r = await tb(base, `/process/execute`, { method: "POST", body: JSON.stringify({ command: `sh -c 'mkdir -p "$HOME/${PROJECT_DIR}" && echo "$HOME"'`, timeout: 20 }) }) as { result?: string; exitCode?: number };
    const home = (r.result ?? "").trim().split("\n").pop()?.trim();
    if (!home || !home.startsWith("/")) throw new Fail(502, `Couldn't find the sandbox's home folder (exit ${r.exitCode}): ${(r.result ?? "").slice(0, 300)}`);
    await save(db, row, { home });
  }
  return sb;
}

const shq = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
const safePath = (p: unknown): p is string => typeof p === "string" && p.length > 0 && p.length <= 300 && !p.startsWith("/") && !p.split("/").some((s) => s === ".." || s === "" || s === ".git");

async function startCommand(db: SupabaseClient, uid: string, row: Row, command: string, extraEnv: unknown) {
  if (!command || command.length > 2000) throw new Fail(400, "Type a command (up to 2,000 characters).");
  const sb = await ensure(db, uid, row);
  const base = await toolboxBase(sb);
  const sid = `aurora-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  await tb(base, `/process/session`, { method: "POST", body: JSON.stringify({ sessionId: sid }) });
  const extra = extraEnv && typeof extraEnv === "object" ? Object.entries(extraEnv as Record<string, unknown>).filter(([k]) => /^[A-Za-z_][A-Za-z0-9_]{0,60}$/.test(k)).slice(0, 20).map(([k, v]) => `${k}=${shq(String(v).slice(0, 500))}`) : [];
  const full = `cd "$HOME/${PROJECT_DIR}" && export CI=1 ${extra.join(" ")}; ${command}`;
  const r = await tb(base, `/process/session/${sid}/exec`, { method: "POST", timeoutMs: 30000, body: JSON.stringify({ command: full, runAsync: true }) }) as { cmdId?: string };
  if (!r?.cmdId) throw new Fail(502, "Daytona started the command but sent back no command id.");
  const runs = [...row.runs, { session: sid, cmd: r.cmdId, command, at: new Date().toISOString() }];
  while (runs.length > MAX_RUNS) { const old = runs.shift()!; tb(base, `/process/session/${old.session}`, { method: "DELETE" }).catch(() => {}); }
  await save(db, row, { runs, last_command: command, last_error: null });
  return { sb, base, session: sid, cmd: r.cmdId };
}
async function outputOf(base: string, sid: string, cmd: string) {
  const l = await tb(base, `${cmdPath(sid, cmd)}/logs`, { retry: 1 }) as { output?: string } | string | null;
  const c = await tb(base, cmdPath(sid, cmd)).catch(() => null) as { exitCode?: number | null } | null;
  return { output: stripMarkers(typeof l === "string" ? l : l?.output ?? ""), exit: c?.exitCode ?? null };
}

// ---------------------------------------------------------------- the server
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Send a request from Aurora Workspace." }, 405);
  // deno-lint-ignore no-explicit-any
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "That request didn't arrive whole." }, 400); }
  const action = String(body?.action ?? "");
  const keys = { DAYTONA_API_KEY: !!env("DAYTONA_API_KEY"), DAYTONA_API_URL: !!env("DAYTONA_API_URL"), DAYTONA_TARGET: !!env("DAYTONA_TARGET") };

  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  const session = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  let uid: string | null = null;
  if (session.split(".").length === 3) {
    const { data: who } = await db.auth.getUser(session);
    const u = who?.user as { id: string; is_anonymous?: boolean } | undefined;
    if (u && !u.is_anonymous) uid = u.id;
  }
  // status answers anyone, with yes/no only, so the Debug panel works before signing in
  if (action === "status" && !uid) return json({ provider: "daytona", keys, configured: keys.DAYTONA_API_KEY, signedIn: false });
  if (!uid) return json({ error: "Sign in with your Primegram X account to use the terminal.", signin: true }, 401);
  const { data: access, error: accErr } = await db.rpc("_ai_studio_access", { p_uid: uid });
  if (accErr) return json({ error: `Couldn't check your plan: ${accErr.message}` }, 500);
  if (!access?.ok) {
    if (action === "status") return json({ provider: "daytona", keys, configured: keys.DAYTONA_API_KEY, signedIn: true, allowed: false, reason: access?.reason });
    return json({ error: access?.reason === "pro" ? "The terminal sandbox comes with Aurora AI Pro, like asking Aurora in the Workspace." : "Your account can't use the terminal right now.", upgrade: access?.reason === "pro" }, 403);
  }
  const key = String(body.project ?? "").slice(0, 80);
  if (action !== "status" && !key) return json({ error: "Which project? (project is missing)" }, 400);
  if (action !== "status" && !keys.DAYTONA_API_KEY) return json({ error: "The server has no DAYTONA_API_KEY. Add it in Supabase (Edge Functions, Secrets), not in Vercel, then try again.", keys }, 503);

  let row: Row | null = null;
  try {
    row = key ? await rowOf(db, uid, key) : null;
    switch (action) {
      case "status": {
        let sandbox: { id: string; state?: string } | null = null;
        if (row?.sandbox_id && keys.DAYTONA_API_KEY) sandbox = await getSandbox(row.sandbox_id).then((s) => s ? { id: s.id, state: s.state } : { id: row!.sandbox_id!, state: "gone" }).catch((e) => ({ id: row!.sandbox_id!, state: `unknown: ${e.message}` }));
        return json({ provider: "daytona", keys, configured: keys.DAYTONA_API_KEY, signedIn: true, allowed: true, sandbox,
          runs: row?.runs ?? [], last_command: row?.last_command ?? null, last_error: row?.last_error ?? null, updated_at: row?.updated_at ?? null });
      }
      case "ensure": {
        const sb = await ensure(db, uid, row!);
        return json({ sandbox: { id: sb.id, state: "started" }, runs: row!.runs, synced: row!.synced });
      }
      case "sync": {
        const sb = await ensure(db, uid, row!);
        const base = await toolboxBase(sb);
        const files = (Array.isArray(body.files) ? body.files : []) as { path: string; content: string; hash?: string }[];
        const remove = (Array.isArray(body.remove) ? body.remove : []) as string[];
        let bytes = 0; for (const f of files) bytes += String(f?.content ?? "").length;
        if (bytes > MAX_SYNC_BYTES) throw new Fail(413, "Send the files in smaller batches (4 MB at most).");
        const root = `${row!.home}/${PROJECT_DIR}`;
        const synced = { ...row!.synced };
        const failed: string[] = [];
        let next = 0;
        const worker = async () => {
          while (next < files.length) {
            const f = files[next++];
            if (!safePath(f?.path)) { failed.push(`${f?.path}: not a usable path`); continue; }
            const form = new FormData();
            form.append("file", new Blob([String(f.content ?? "")]), f.path.split("/").pop() || "file");
            try { await tb(base, `/files/upload-v2?path=${encodeURIComponent(`${root}/${f.path}`)}`, { method: "POST", body: form, retry: 1 }); synced[f.path] = String(f.hash ?? ""); }
            catch (e) { failed.push(`${f.path}: ${e instanceof Error ? e.message : String(e)}`); }
          }
        };
        await Promise.all(Array.from({ length: Math.min(6, files.length) }, worker));
        for (const p of remove.filter(safePath)) {
          await tb(base, `/files?path=${encodeURIComponent(`${root}/${p}`)}&recursive=true`, { method: "DELETE", retry: 0 }).catch(() => {});
          delete synced[p];
        }
        await save(db, row!, { synced, ...(failed.length ? { last_error: `Copying files: ${failed[0]}`.slice(0, 2000) } : {}) });
        if (failed.length) return json({ error: `${failed.length} file${failed.length === 1 ? "" : "s"} couldn't be copied into the sandbox. First: ${failed[0]}`, failed, synced }, 502);
        return json({ ok: true, copied: files.length, removed: remove.length, synced });
      }
      case "exec": {
        const s = await startCommand(db, uid, row!, String(body.command ?? "").trim(), body.env);
        return json({ session: s.session, cmd: s.cmd, sandbox_id: s.sb.id });
      }
      case "run": {
        const s = await startCommand(db, uid, row!, String(body.command ?? "").trim(), body.env);
        const until = Date.now() + Math.min(120, Math.max(1, Number(body.wait) || 60)) * 1000;
        let o = { output: "", exit: null as number | null };
        while (Date.now() < until) { await sleep(1000); o = await outputOf(s.base, s.session, s.cmd); if (o.exit !== null) break; }
        return json({ session: s.session, cmd: s.cmd, exit: o.exit, running: o.exit === null, output: o.output.slice(-20000) });
      }
      case "output": {
        const sb = row!.sandbox_id ? await getSandbox(row!.sandbox_id) : null;
        if (!sb || sb.state !== "started") throw new Fail(409, `The sandbox isn't running (${sb?.state ?? "none"}).`);
        const o = await outputOf(await toolboxBase(sb), String(body.session ?? ""), String(body.cmd ?? ""));
        return json({ ...o, output: o.output.slice(-50000) });
      }
      case "logs": return logs(db, row!, String(body.session ?? ""), String(body.cmd ?? ""), Math.max(0, Number(body.offset) || 0));
      case "kill": {
        const which = body.session ? row!.runs.filter((r) => r.session === body.session) : row!.runs;
        const sb = row!.sandbox_id ? await getSandbox(row!.sandbox_id) : null;
        if (sb?.state === "started") {
          const base = await toolboxBase(sb);
          for (const r of which) await tb(base, `/process/session/${r.session}`, { method: "DELETE" }).catch((e) => { if (!is404(e)) throw e; });
        }
        await save(db, row!, { runs: row!.runs.filter((r) => !which.includes(r)) });
        return json({ ok: true, stopped: which.length });
      }
      case "preview": {
        const port = Math.floor(Number(body.port));
        if (!(port >= 1 && port <= 65535)) throw new Fail(400, "Give the port the app listens on (for example 3000 or 5173).");
        const sb = await ensure(db, uid, row!, 30);
        const p = await api(`/sandbox/${encodeURIComponent(sb.id)}/ports/${port}/signed-preview-url?expiresInSeconds=3600`) as { url?: string };
        if (!p?.url) throw new Fail(502, "Daytona sent back no preview address.");
        return json({ url: p.url, port, expires_in: 3600 });
      }
      case "stop": {
        if (row!.sandbox_id) await api(`/sandbox/${encodeURIComponent(row!.sandbox_id)}/stop`, { method: "POST", timeoutMs: 60000 }).catch((e) => { if (!(e instanceof Fail && [400, 404, 409].includes(Number(e.extra.upstream)))) throw e; });
        await save(db, row!, { state: "stopped", runs: [] });
        return json({ ok: true });
      }
      case "delete": {
        if (row!.sandbox_id) await api(`/sandbox/${encodeURIComponent(row!.sandbox_id)}`, { method: "DELETE" }).catch((e) => { if (!is404(e)) throw e; });
        await db.from("ai_ws_sandboxes").delete().eq("user_id", uid).eq("project_key", key);
        row = null;
        return json({ ok: true });
      }
      case "test": return json(await test(db, uid, row!));
      default: return json({ error: `Unknown action "${action}".` }, 400);
    }
  } catch (e) {
    if (row) await noteError(db, row, e);
    const status = e instanceof Fail ? e.status : 500;
    console.error(`aurora-ws-sandbox ${action}:`, e instanceof Error ? e.message : e);
    return json({ error: e instanceof Error ? e.message : String(e), ...(e instanceof Fail ? e.extra : {}) }, status >= 400 && status < 600 ? status : 500);
  }
});

// ---------------------------------------------------------------- output, as it comes
function logs(db: SupabaseClient, row: Row, sid: string, cmd: string, offset: number): Response {
  if (!/^aurora-[a-z0-9]+$/.test(sid) || !cmd || cmd.length > 200) return json({ error: "Which command? (session or cmd is missing)" }, 400);
  const enc = new TextEncoder();
  let closed = false;
  const stream = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      const send = (o: unknown) => { if (!closed) ctrl.enqueue(enc.encode(`data: ${JSON.stringify(o)}\n\n`)); };
      let total = 0; // characters of output seen in this request, counted from the command's first output
      const emit = (kind: "out" | "err", text: string) => {
        const from = Math.max(0, offset - total); total += text.length;
        if (from < text.length) send({ t: kind, x: text.slice(from) });
      };
      const deadline = Date.now() + STREAM_SECONDS * 1000;
      const heartbeat = setInterval(() => { if (!closed) ctrl.enqueue(enc.encode(`: keep-alive\n\n`)); }, 15000);
      try {
        const sb = row.sandbox_id ? await getSandbox(row.sandbox_id) : null;
        if (!sb || sb.state !== "started") { send({ t: "error", x: `The sandbox isn't running (${sb?.state ?? "none"}). Run the command again.` }); return; }
        const base = await toolboxBase(sb);
        const exitOf = async () => (await tb(base, cmdPath(sid, cmd)).catch(() => null) as { exitCode?: number | null } | null)?.exitCode ?? null;
        let viaSocket = false;
        try {
          // as Daytona's SDK does in Deno: a WebSocket can't carry headers, so the sandbox's preview token goes in the address
          const tok = (await api(`/sandbox/${encodeURIComponent(sb.id)}/ports/1/preview-url`) as { token?: string }).token;
          if (!tok) throw new Error("Daytona sent no token for the log stream");
          const url = `${base.replace(/^http/, "ws")}${cmdPath(sid, cmd)}/logs?follow=true&DAYTONA_SANDBOX_AUTH_KEY=${encodeURIComponent(tok)}`;
          const ws = new WebSocket(url, [`X-Daytona-SDK-Version~${SDK_VERSION}`]);
          ws.binaryType = "arraybuffer";
          const demux = new Demux();
          viaSocket = await new Promise<boolean>((resolve) => {
            let opened = false;
            const t = setTimeout(() => { try { ws.close(); } catch { /* closed */ } }, Math.max(1000, deadline - Date.now()));
            const openT = setTimeout(() => { if (!opened) { try { ws.close(); } catch { /* closed */ } } }, 10000);
            ws.onopen = () => { opened = true; clearTimeout(openT); send({ t: "info", x: "live" }); };
            ws.onmessage = (m) => { demux.push(typeof m.data === "string" ? enc.encode(m.data) : new Uint8Array(m.data as ArrayBuffer), emit); };
            ws.onclose = () => { clearTimeout(t); clearTimeout(openT); resolve(opened); };
          });
          if (!viaSocket) send({ t: "info", x: "The live log stream didn't open, so the log is read every 0.8 s instead." });
        } catch (e) {
          send({ t: "info", x: `The live log stream didn't open (${e instanceof Error ? e.message : String(e)}), so the log is read every 0.8 s instead.` });
        }
        if (!viaSocket) {
          let seen = 0;
          while (Date.now() < deadline && !closed) {
            const o = await outputOf(base, sid, cmd).catch((e) => { send({ t: "error", x: e.message }); return null; });
            if (o && o.output.length > seen) { emit("out", o.output.slice(seen)); seen = o.output.length; }
            if (o && o.exit !== null) { send({ t: "exit", code: o.exit }); return; }
            await sleep(800);
          }
          send({ t: "more", offset: Math.max(offset, total) }); return;
        }
        const code = await exitOf();
        if (code !== null) send({ t: "exit", code });
        else send({ t: "more", offset: Math.max(offset, total) });
      } catch (e) {
        send({ t: "error", x: e instanceof Error ? e.message : String(e) });
        await noteError(db, row, e);
      } finally {
        clearInterval(heartbeat);
        if (!closed) { closed = true; try { ctrl.close(); } catch { /* closed */ } }
      }
    },
    cancel() { closed = true; },
  });
  return new Response(stream, { headers: { ...corsHeaders, "Content-Type": "text/event-stream", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}

// ---------------------------------------------------------------- Test connection
type Step = { name: string; ok: boolean; ms: number; detail: string };
async function test(db: SupabaseClient, uid: string, row: Row): Promise<{ ok: boolean; steps: Step[] }> {
  const steps: Step[] = [];
  const step = async (name: string, fn: () => Promise<string>): Promise<boolean> => {
    const t = Date.now();
    try { steps.push({ name, ok: true, ms: Date.now() - t, detail: (await fn()).slice(0, 500) }); return true; }
    catch (e) { const d = e instanceof Error ? e.message : String(e); steps.push({ name, ok: false, ms: Date.now() - t, detail: d.slice(0, 800) }); await noteError(db, row, e); return false; }
  };
  const all = () => ({ ok: steps.every((s) => s.ok), steps });
  if (!await step("DAYTONA_API_KEY is set on the server", async () => { if (!env("DAYTONA_API_KEY")) throw new Error("Missing. Add it in Supabase, Edge Functions, Secrets."); return "yes"; })) return all();
  if (!await step(`Daytona API answers (${API()})`, async () => { const l = await api(`/sandbox`); return `ok (${Array.isArray(l) ? `${l.length} sandboxes on the account` : "answered"})`; })) return all();
  let sb: Sandbox | null = null;
  if (!await step("Create, start or reuse this project's sandbox", async () => { const was = row.sandbox_id; sb = await ensure(db, uid, row); return `${sb.id} is started${was === sb.id ? " (reused)" : " (new)"}, home ${row.home}`; })) return all();
  let base = "";
  if (!await step("Reach the sandbox's toolbox", async () => { base = await toolboxBase(sb!); return new URL(base).host; })) return all();
  const exec = async (command: string) => await tb(base, `/process/execute`, { method: "POST", timeoutMs: 40000, body: JSON.stringify({ command, timeout: 30 }) }) as { result?: string; exitCode?: number };
  await step("echo hello", async () => { const r = await exec("echo hello"); if (r.exitCode !== 0 || !(r.result ?? "").includes("hello")) throw new Error(`exit ${r.exitCode}: ${r.result}`); return (r.result ?? "").trim(); });
  await step("node -v", async () => { const r = await exec("node -v"); if (r.exitCode !== 0 || !/v\d+/.test(r.result ?? "")) throw new Error(`exit ${r.exitCode}: ${r.result || "node isn't installed in this sandbox's image"}`); return (r.result ?? "").trim(); });
  await step("npm -v", async () => { const r = await exec("npm -v"); if (r.exitCode !== 0) throw new Error(`exit ${r.exitCode}: ${r.result}`); return (r.result ?? "").trim(); });
  await step("Copy a file in and read it back", async () => {
    const path = `${row.home}/${PROJECT_DIR}/.aurora-test.txt`, stamp = `aurora ${Date.now()}`;
    const form = new FormData(); form.append("file", new Blob([stamp]), ".aurora-test.txt");
    await tb(base, `/files/upload-v2?path=${encodeURIComponent(path)}`, { method: "POST", body: form });
    const r = await exec(`cat ${shq(path)}`);
    await exec(`rm -f ${shq(path)}`);
    if (!(r.result ?? "").includes(stamp)) throw new Error(`read back "${(r.result ?? "").slice(0, 100)}"`);
    return "ok";
  });
  await step("Run a command in a session and stream its output", async () => {
    const s = await startCommand(db, uid, row, "echo streamed-ok", null);
    for (let i = 0; i < 10; i++) { await sleep(700); const o = await outputOf(s.base, s.session, s.cmd); if (o.exit !== null) { await tb(s.base, `/process/session/${s.session}`, { method: "DELETE" }).catch(() => {}); if (!o.output.includes("streamed-ok")) throw new Error(`exit ${o.exit}, output "${o.output.slice(0, 200)}"`); return `exit ${o.exit}`; } }
    throw new Error("The command didn't finish within 7 s.");
  });
  await step("Start a web server and open it through its preview address", async () => {
    const sid = `aurora-test${Date.now().toString(36)}`;
    await tb(base, `/process/session`, { method: "POST", body: JSON.stringify({ sessionId: sid }) });
    try {
      await tb(base, `/process/session/${sid}/exec`, { method: "POST", body: JSON.stringify({ runAsync: true, command: `node -e "require('http').createServer((q,s)=>s.end('aurora preview ok')).listen(4321,'0.0.0.0')"` }) });
      await sleep(2500);
      const p = await api(`/sandbox/${encodeURIComponent(sb!.id)}/ports/4321/signed-preview-url?expiresInSeconds=120`) as { url: string };
      let last = "";
      for (let i = 0; i < 4; i++) {
        const r = await fetch(p.url, { headers: { "X-Daytona-Skip-Preview-Warning": "true" }, signal: AbortSignal.timeout(15000) }).catch((e) => { last = e.message; return null; });
        if (r) { const t = await r.text(); if (t.includes("aurora preview ok")) return `${new URL(p.url).host} answered`; last = `${r.status}: ${t.slice(0, 200)}`; }
        await sleep(1500);
      }
      throw new Error(`The preview address didn't reach the server: ${last}`);
    } finally { await tb(base, `/process/session/${sid}`, { method: "DELETE" }).catch(() => {}); }
  });
  return all();
}
