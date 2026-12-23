/**
 * The Workspace's terminal: talks to the aurora-ws-sandbox Edge Function (Daytona), which holds the key. Nothing here
 * sees a key; requests carry the person's Supabase session. One store per project keeps the terminal's output, the
 * command running in the foreground and the running app's preview address, so the Terminal and Preview tabs (and Aurora's
 * tools) share them.
 *
 * Server actions (see backend/functions/aurora-ws-sandbox): status, test, ensure, sync, exec, logs (streamed), output,
 * run, kill, preview, stop, delete.
 */
import { useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";

const BASE = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export class ApiError extends Error { constructor(public status: number, msg: string, public body: Record<string, unknown> = {}) { super(msg); } }
const token = async () => { try { return (await supabase.auth.getSession()).data.session?.access_token ?? null; } catch { return null; } };

/** POST one action to a Workspace function. Throws ApiError with the server's own words (never a made-up success). */
export async function wsCall<T = Record<string, unknown>>(fn: "aurora-ws-sandbox" | "aurora-ws-browser", action: string, body: Record<string, unknown> = {}, signal?: AbortSignal): Promise<T> {
  const t = await token();
  let r: Response;
  try {
    r = await fetch(`${BASE}/functions/v1/${fn}`, { method: "POST", signal, headers: { "Content-Type": "application/json", apikey: KEY, ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: JSON.stringify({ action, ...body }) });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new ApiError(0, `Couldn't reach ${fn} (${e instanceof Error ? e.message : String(e)}). Is the function deployed?`);
  }
  const j = await r.json().catch(() => ({})) as Record<string, unknown>;
  if (!r.ok) throw new ApiError(r.status, String(j.error ?? (r.status === 404 ? `${fn} isn't deployed on Supabase yet.` : `${fn} answered ${r.status}`)), j);
  return j as T;
}

export type Keys = Record<string, boolean>;
export type TestStep = { name: string; ok: boolean; ms: number; detail: string };
export type SandboxStatus = { provider: string; keys: Keys; configured: boolean; signedIn: boolean; allowed?: boolean; reason?: string;
  sandbox?: { id: string; state?: string } | null; runs?: { session: string; cmd: string; command: string }[]; last_command?: string | null; last_error?: string | null };

/** A short fingerprint of a file's text, to copy only what changed. */
export function hashOf(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return `${(h >>> 0).toString(16)}-${s.length}`;
}
/** Where a dev server says it is listening ("Local: http://localhost:5173/"). */
export function portIn(text: string): number | null {
  const m = text.match(/https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\]|[\w.-]+\.local):(\d{2,5})/i) ?? text.match(/\b(?:listening|running|started|ready)\b[^\n]{0,40}?\bport\s*:?\s*(\d{2,5})/i);
  const n = m ? Number(m[1]) : NaN;
  return n >= 80 && n <= 65535 ? n : null;
}
/**
 * The command as it should run in the sandbox. A Vite dev server only listens on localhost unless told otherwise, so
 * `npm run dev` (or yarn / pnpm) on a Vite project gets `--host 0.0.0.0` (the terminal shows the command as it ran).
 */
export function prepareCommand(command: string, files: Map<string, string>): string {
  const c = command.trim();
  const m = c.match(/^(npm run|yarn|pnpm(?: run)?)\s+(dev|start)\s*$/);
  if (!m) return c;
  try {
    const script = JSON.parse(files.get("package.json") ?? "{}")?.scripts?.[m[2]] as string | undefined;
    if (script && /\bvite\b/.test(script) && !/--host\b/.test(script)) return m[1] === "npm run" ? `${c} -- --host 0.0.0.0` : `${c} --host 0.0.0.0`;
  } catch { /* not JSON */ }
  return c;
}

export type Line = { kind: "cmd" | "out" | "err" | "info" | "error"; text: string };
export type TerminalState = {
  status: SandboxStatus | null; statusError: string | null;
  lines: Line[]; busy: string | null; running: { session: string; cmd: string; command: string } | null;
  lastCommand: string | null; lastError: string | null; sandboxId: string | null;
  port: number | null; previewUrl: string | null; previewError: string | null;
  test: TestStep[] | null; testing: boolean;
};
const MAX_CHARS = 300_000;

export class Terminal {
  state: TerminalState = { status: null, statusError: null, lines: [], busy: null, running: null, lastCommand: null, lastError: null, sandboxId: null, port: null, previewUrl: null, previewError: null, test: null, testing: false };
  private subs = new Set<() => void>();
  private synced: Record<string, string> | null = null;
  private stream: AbortController | null = null;
  private allowedHosts: string | null = null;
  constructor(public project: string) {}
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  get = () => this.state;
  private set(p: Partial<TerminalState>) { this.state = { ...this.state, ...p }; for (const f of this.subs) f(); }
  private print(kind: Line["kind"], text: string) {
    if (!text) return;
    const lines = [...this.state.lines];
    const last = lines[lines.length - 1];
    if (last && last.kind === kind && (kind === "out" || kind === "err")) lines[lines.length - 1] = { kind, text: last.text + text };
    else lines.push({ kind, text });
    let total = lines.reduce((n, l) => n + l.text.length, 0);
    while (total > MAX_CHARS && lines.length > 1) total -= lines.shift()!.text.length;
    this.set({ lines });
  }
  private fail(e: unknown, what: string) {
    const msg = e instanceof Error ? e.message : String(e);
    this.print("error", `${what}: ${msg}`);
    this.set({ lastError: msg, busy: null });
  }
  private call<T = Record<string, unknown>>(action: string, body: Record<string, unknown> = {}, signal?: AbortSignal) { return wsCall<T>("aurora-ws-sandbox", action, { project: this.project, ...body }, signal); }

  async refresh() {
    try {
      const s = await this.call<SandboxStatus>("status");
      this.set({ status: s, statusError: null, sandboxId: s.sandbox?.id ?? this.state.sandboxId, lastError: this.state.lastError ?? s.last_error ?? null, lastCommand: this.state.lastCommand ?? s.last_command ?? null });
    } catch (e) { this.set({ statusError: e instanceof Error ? e.message : String(e) }); }
  }
  async runTest() {
    this.set({ testing: true, test: null });
    try { const r = await this.call<{ ok: boolean; steps: TestStep[] }>("test"); this.set({ test: r.steps }); }
    catch (e) { this.set({ test: [{ name: "Ask the server", ok: false, ms: 0, detail: e instanceof Error ? e.message : String(e) }] }); }
    finally { this.set({ testing: false }); void this.refresh(); }
  }

  /** Copies the project's files into the sandbox: only those that changed since the last copy. */
  async sync(files: Map<string, string>) {
    if (!this.synced) { const r = await this.call<{ synced: Record<string, string>; sandbox: { id: string } }>("ensure"); this.synced = r.synced ?? {}; this.set({ sandboxId: r.sandbox.id }); }
    const changed = [...files].filter(([p, c]) => this.synced![p] !== hashOf(c)).map(([path, content]) => ({ path, content, hash: hashOf(content) }));
    const remove = Object.keys(this.synced).filter((p) => !files.has(p));
    if (!changed.length && !remove.length) return 0;
    this.set({ busy: `Copying ${changed.length} file${changed.length === 1 ? "" : "s"} into the sandbox…` });
    let batch: typeof changed = [], size = 0;
    const send = async (rm: string[]) => { const r = await this.call<{ synced: Record<string, string> }>("sync", { files: batch, remove: rm }); this.synced = r.synced; batch = []; size = 0; };
    for (const f of changed) { if (size + f.content.length > 3_000_000 && batch.length) await send([]); batch.push(f); size += f.content.length; }
    await send(remove);
    return changed.length;
  }

  /** Runs a command (after copying the project's files in) and streams its output here. */
  async run(command: string, files: Map<string, string>) {
    const typed = command.trim(); if (!typed || this.state.busy) return;
    this.detach();
    this.print("cmd", `$ ${typed}`);
    this.set({ busy: "Starting the sandbox…", lastCommand: typed, lastError: null });
    try {
      await this.sync(files);
      const full = prepareCommand(typed, files);
      if (full !== typed) this.print("info", `Running as: ${full}`);
      const env: Record<string, string> = {};
      if (full !== typed) { const h = await this.previewHosts(); if (h) env.__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS = h; }
      this.set({ busy: "Running…" });
      const r = await this.call<{ session: string; cmd: string; sandbox_id: string }>("exec", { command: full, env });
      this.set({ running: { session: r.session, cmd: r.cmd, command: typed }, sandboxId: r.sandbox_id, busy: null });
      void this.follow(r.session, r.cmd);
    } catch (e) { this.synced = null; this.fail(e, "Couldn't run it"); }
  }
  /** Vite refuses requests for host names it doesn't know: tell it the sandbox's preview domain. */
  private async previewHosts() {
    if (this.allowedHosts !== null) return this.allowedHosts;
    try { const p = await this.call<{ url: string }>("preview", { port: 5173 }); const h = new URL(p.url).hostname; this.allowedHosts = `.${h.split(".").slice(1).join(".")}`; }
    catch { this.allowedHosts = ""; }
    return this.allowedHosts;
  }
  /** Reads the command's output as it comes (server-sent events), carrying on where it left off when a request ends. */
  private async follow(session: string, cmd: string) {
    const ctrl = new AbortController(); this.stream = ctrl;
    let offset = 0, failures = 0;
    while (!ctrl.signal.aborted) {
      let next: "more" | "done" | "retry" = "retry";
      try {
        const t = await token();
        const r = await fetch(`${BASE}/functions/v1/aurora-ws-sandbox`, { method: "POST", signal: ctrl.signal, headers: { "Content-Type": "application/json", apikey: KEY, ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: JSON.stringify({ action: "logs", project: this.project, session, cmd, offset }) });
        if (!r.ok || !r.body) { const j = await r.json().catch(() => ({})); throw new ApiError(r.status, String((j as { error?: string }).error ?? `logs answered ${r.status}`)); }
        const rd = r.body.getReader(), dec = new TextDecoder();
        let buf = "";
        for (;;) {
          const { done, value } = await rd.read(); if (done) break;
          buf += dec.decode(value, { stream: true });
          let i: number;
          while ((i = buf.indexOf("\n\n")) >= 0) {
            const line = buf.slice(0, i); buf = buf.slice(i + 2);
            if (!line.startsWith("data: ")) continue;
            const ev = JSON.parse(line.slice(6)) as { t: string; x?: string; code?: number; offset?: number };
            failures = 0;
            if (ev.t === "out" || ev.t === "err") {
              offset += ev.x!.length; this.print(ev.t, ev.x!);
              if (!this.state.port) { const port = portIn(ev.x!); if (port) { this.set({ port }); void this.openPreview(port); } }
            } else if (ev.t === "info" && ev.x !== "live") this.print("info", ev.x!);
            else if (ev.t === "error") { this.print("error", ev.x!); this.set({ lastError: ev.x! }); }
            else if (ev.t === "exit") { this.print(ev.code === 0 ? "info" : "error", `Exited with code ${ev.code}`); next = "done"; }
            else if (ev.t === "more") { offset = Math.max(offset, ev.offset ?? offset); next = "more"; }
          }
        }
        if (next === "retry" && !ctrl.signal.aborted) next = "more"; // the stream just ended: ask again from the offset
      } catch (e) {
        if (ctrl.signal.aborted) return;
        if (e instanceof ApiError && e.status >= 400 && e.status < 500) { this.fail(e, "Lost the output"); next = "done"; }
        else if (++failures > 3) { this.fail(e, "Lost the output after 3 tries"); next = "done"; }
        else await new Promise((res) => setTimeout(res, 1000 * failures));
      }
      if (next === "done") break;
    }
    if (this.stream === ctrl) { this.stream = null; this.set({ running: null }); }
  }
  private detach() { this.stream?.abort(); this.stream = null; }

  async stop() {
    const r = this.state.running; this.detach();
    try { await this.call("kill", r ? { session: r.session } : {}); this.print("info", r ? `Stopped ${r.command}` : "Stopped every command"); this.set({ running: null }); }
    catch (e) { this.fail(e, "Couldn't stop it"); }
  }
  async restart(files: Map<string, string>) {
    const cmd = this.state.running?.command ?? this.state.lastCommand; if (!cmd) return;
    if (this.state.running) await this.stop();
    this.set({ port: null, previewUrl: null });
    await this.run(cmd, files);
  }
  /**
   * Daytona shows its "Preview URL Warning" page the first time a browser opens a preview address, and each signed
   * address is new. So the same address is reused while it's valid (the server signs it for an hour), and the warning
   * comes up once per address instead of on every open.
   */
  private previewKey(port: number) { return `aurora_ws_preview:${this.project}:${port}`; }
  private forgetPreviews() { try { for (const k of Object.keys(localStorage)) if (k.startsWith(`aurora_ws_preview:${this.project}:`)) localStorage.removeItem(k); } catch { /* storage off */ } }
  async openPreview(port: number) {
    this.set({ previewError: null, port });
    try {
      const saved = (() => { try { const j = JSON.parse(localStorage.getItem(this.previewKey(port)) ?? "null") as { url: string; until: number; sandbox: string | null } | null; return j && j.until > Date.now() && j.sandbox === (this.state.sandboxId ?? this.state.status?.sandbox?.id ?? null) ? j.url : null; } catch { return null; } })();
      const url = saved ?? (await this.call<{ url: string }>("preview", { port })).url;
      if (!saved) try { localStorage.setItem(this.previewKey(port), JSON.stringify({ url, until: Date.now() + 50 * 60_000, sandbox: this.state.sandboxId ?? this.state.status?.sandbox?.id ?? null })); } catch { /* storage off */ }
      this.set({ previewUrl: url }); this.print("info", `Preview ready on port ${port}: open the Preview tab.`);
    }
    catch (e) { this.set({ previewError: e instanceof Error ? e.message : String(e) }); }
  }
  async stopSandbox() { this.detach(); try { await this.call("stop"); this.synced = null; this.set({ running: null, previewUrl: null, port: null }); this.print("info", "Sandbox stopped. Its files stay; the next command starts it again."); } catch (e) { this.fail(e, "Couldn't stop the sandbox"); } void this.refresh(); }
  async deleteSandbox() { this.detach(); try { await this.call("delete"); this.synced = null; this.forgetPreviews(); this.set({ running: null, previewUrl: null, port: null, sandboxId: null }); this.print("info", "Sandbox deleted."); } catch (e) { this.fail(e, "Couldn't delete the sandbox"); } void this.refresh(); }
  clear() { this.set({ lines: [] }); }
}

const terminals = new Map<string, Terminal>();
export const terminalFor = (project: string) => { let t = terminals.get(project); if (!t) { t = new Terminal(project); terminals.set(project, t); } return t; };
export function useTerminal(project: string): [TerminalState, Terminal] {
  const t = terminalFor(project);
  return [useSyncExternalStore(t.subscribe, t.get), t];
}
