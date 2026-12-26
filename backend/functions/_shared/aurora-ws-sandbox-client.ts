/**
 * How the Workspace agent (aurora-ws-agent.ts) reaches the Workspace's terminal sandbox and browser: the functions
 * aurora-ws-sandbox (Daytona) and aurora-ws-browser (Browserbase), called with the person's own session so they only touch
 * that person's sandbox and browser (both check the plan: Pro and up, or an admin). This is the one place that knows their
 * requests (see the comments at the top of those functions):
 *   aurora-ws-sandbox  status -> { configured, allowed } · sync {files:[{path, content}], remove} · run {command, wait}
 *                      -> { session, cmd, exit, running, output } · output {session, cmd} · preview {port} -> { url }
 *   aurora-ws-browser  open -> { live } · act {do: "navigate", url} · act {do: "read"} -> { text, url, title, handoff }
 * When a function isn't set up for the person (no key, not their plan, not deployed), the agent says so and runs nothing.
 * Reading a page falls back to Aurora Browser's page service (aurora-browser-page), which reads public pages as text.
 */
import type { SandboxApi } from "./aurora-ws-agent.ts";
import { LAUNCHER, LAUNCHER_PATH, STATIC, launchCommand, parseLaunch, type PreviewPlan } from "./aurora-ws-preview.ts";

type J = Record<string, unknown>;
const shq = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
const MAX_SYNC = 3_500_000; // under aurora-ws-sandbox's 4 MB a request

export function sandboxClient(o: { base: string; anon: string; session: string; project: string; fetch?: typeof fetch }): SandboxApi {
  const f = o.fetch ?? fetch;
  const call = async (fn: string, body: J, ms = 60_000): Promise<{ status: number; j: J }> => {
    const r = await f(`${o.base}/functions/v1/${fn}`, { method: "POST", signal: AbortSignal.timeout(ms), headers: { "Content-Type": "application/json", apikey: o.anon, Authorization: o.session }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({})) as J;
    return { status: r.status, j };
  };
  const sandbox = (action: string, extra: J = {}, ms?: number) => call("aurora-ws-sandbox", { action, project: o.project, ...extra }, ms);
  const browser = (action: string, extra: J = {}, ms = 45_000) => call("aurora-ws-browser", { action, project: o.project, ...extra }, ms);
  let ready: boolean | null = null;
  let last: { session: string; cmd: string } | null = null;
  const errorOf = (s: number, j: J) => typeof j.error === "string" ? j.error : `the sandbox answered ${s}`;

  const readPage = async (url: string) => {
    const { status, j } = await call("aurora-browser-page", { action: "info", url }, 20_000);
    if (status !== 200 || j.ok === false) return { ok: false, text: String(j.error ?? `The page service said ${status}`) };
    const blocks = Array.isArray(j.blocks) ? (j.blocks as { t: string; x: string }[]).map((b) => b.t.startsWith("h") ? `\n## ${b.x}` : b.t === "li" ? `- ${b.x}` : b.x).join("\n") : String(j.text ?? "");
    return { ok: true, text: `Title: ${j.title ?? "(none)"}\nAddress: ${j.url ?? url}\n\n${blocks}` };
  };
  /** A page of the app running in the sandbox (localhost:PORT): fetched inside the sandbox, since no browser outside can reach it. */
  const localHost = (url: string) => { try { return /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\])$/i.test(new URL(url).hostname); } catch { return false; } };
  const readLocal = async (url: string) => {
    const u = new URL(url); if (u.hostname !== "localhost") u.hostname = "127.0.0.1";
    const code = "require('http').get(process.argv[1],r=>{let b='';r.setEncoding('utf8');r.on('data',c=>b+=c);r.on('end',()=>{console.log('HTTP '+r.statusCode);console.log(b.slice(0,300000))})}).on('error',e=>{console.log('ERROR '+e.message);process.exit(1)})";
    const r = await api.run(`node -e ${shq(code)} ${shq(u.toString())}`, 30);
    if (!r.ok) return { ok: false, text: `Nothing answered at ${url} in the sandbox (${r.output.trim().slice(-300) || "no output"}). Start the app with start_preview first.` };
    const [, status = "", body = ""] = /^HTTP (\d+)\n([\s\S]*)$/.exec(r.output.trim()) ?? [];
    const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(body)?.[1]?.trim() ?? "(none)";
    const text = body.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<br\s*\/?>|<\/(p|div|h\d|li|tr|section|header|footer|nav|button|a)>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
    return { ok: status.startsWith("2") || status.startsWith("3"), text: `Title: ${title}\nAddress: ${url} (inside the sandbox, HTTP ${status})\n\n${text}` };
  };
  const pageText = (j: J, url: string) => `Title: ${j.title ?? "(none)"}\nAddress: ${j.url ?? url}${j.handoff ? `\n(The page wants the person to ${j.handoff === "signin" ? "sign in" : "pass a check"} in the Browser tab; ask them to, and never ask for their password.)` : ""}\n\n${String(j.text ?? "")}`;

  const api: SandboxApi = {
    ready: async () => {
      if (ready !== null) return ready;
      try { const { status, j } = await sandbox("status", {}, 10_000); ready = status === 200 && j.configured === true && j.allowed !== false; }
      catch { ready = false; }
      return ready;
    },
    run: async (command, wait = 110) => {
      const w = Math.max(5, Math.min(115, Math.round(wait)));
      const { status, j } = await sandbox("run", { command, wait: w }, (w + 45) * 1000);
      if (status !== 200) return { ok: false, output: errorOf(status, j) };
      if (typeof j.session === "string" && typeof j.cmd === "string") last = { session: j.session, cmd: j.cmd };
      const exit = typeof j.exit === "number" ? j.exit : undefined;
      const running = j.running === true || (exit === undefined && j.exit === null);
      const output = `${String(j.output ?? "")}${running ? "\n(still running in the sandbox; read_terminal_logs shows more)" : ""}`;
      return { ok: running || exit === 0, output, exit_code: exit, running };
    },
    startPreview: async (plan) => {
      // copy the launcher in, then start the app in its folder and wait until its port answers (aurora-ws-preview.ts)
      const p: PreviewPlan = plan ?? { folder: "", command: "npm run dev", port: 5173, kind: "npm" };
      const put = await sandbox("sync", { files: [{ path: LAUNCHER_PATH, content: LAUNCHER }], remove: [] }, 60_000);
      if (put.status !== 200) return { ok: false, port: p.port, output: `Couldn't copy the preview launcher into the sandbox: ${errorOf(put.status, put.j)}` };
      const start = await api.run(launchCommand(p, 95), 115);
      const l = parseLaunch(start.output);
      const what = p.command === STATIC ? `the static files in ${p.folder || "the project's root"}` : `${p.command}${p.folder ? ` in ${p.folder}` : ""}`;
      if (!l.ok) return { ok: false, port: l.port ?? p.port, output: `The preview did NOT start: ${l.why}. It ran ${what}.\n${l.log}` };
      const port = l.port ?? p.port;
      const { status, j } = await sandbox("preview", { port }, 30_000);
      const url = status === 200 && typeof j.url === "string" ? j.url : undefined;
      return { ok: !!url, url, port, output: url ? `The app answered on port ${port} (${what}); it shows in the Preview tab.\n${l.log}` : `The app runs on port ${port}, but Daytona gave no preview address: ${errorOf(status, j)}\n${l.log}` };
    },
    logs: async () => {
      // the dev server's log, and the last command's output
      const dev = await sandbox("run", { command: "tail -n 120 .aurora-dev.log 2>/dev/null || true", wait: 15 }, 30_000);
      let out = dev.status === 200 ? String(dev.j.output ?? "") : "";
      if (last) { const { status, j } = await sandbox("output", last, 20_000); if (status === 200) out += `\n--- last command (exit ${j.exit ?? "still running"}) ---\n${String(j.output ?? "")}`; }
      return { ok: true, output: out.trim() || "(nothing in the terminal yet)" };
    },
    sync: async (files) => {
      const put = files.filter((x) => x.content !== null) as { path: string; content: string }[];
      const remove = files.filter((x) => x.content === null).map((x) => x.path);
      let batch: { path: string; content: string }[] = [], size = 0;
      const flush = async () => { if (batch.length || remove.length) await sandbox("sync", { files: batch, remove: remove.splice(0) }, 60_000); batch = []; size = 0; };
      for (const x of put) { if (size + x.content.length > MAX_SYNC) await flush(); batch.push(x); size += x.content.length; }
      await flush();
    },
    browserOpen: async (url) => {
      if (localHost(url)) return readLocal(url);
      try {
        const o1 = await browser("open");
        if (o1.status === 200) {
          const nav = await browser("act", { do: "navigate", url });
          const rd = nav.status === 200 ? await browser("act", { do: "read" }) : nav;
          if (rd.status === 200) return { ok: true, text: pageText(rd.j, url) };
        }
      } catch { /* the browser isn't set up for this person: read the page as text instead */ }
      return readPage(url);
    },
    browserRead: (url) => localHost(url) ? readLocal(url) : readPage(url),
  };
  return api;
}
