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

type J = Record<string, unknown>;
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
    startPreview: async (port) => {
      // install when needed and start the dev server in the background, then ask for the address of its port
      const start = await api.run("(test -d node_modules || npm install) && (nohup npm run dev -- --host 0.0.0.0 > .aurora-dev.log 2>&1 &) && sleep 10 && tail -n 40 .aurora-dev.log");
      const found = Number(/(?:localhost|0\.0\.0\.0|127\.0\.0\.1|\[::\]):(\d{2,5})/.exec(start.output)?.[1]) || port || 5173;
      const { status, j } = await sandbox("preview", { port: found }, 30_000);
      const url = status === 200 && typeof j.url === "string" ? j.url : undefined;
      return { ok: !!url, url, port: found, output: `${start.output}\n${url ? `(port ${found})` : `Couldn't open port ${found}: ${errorOf(status, j)}`}` };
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
    browserRead: (url) => readPage(url),
  };
  return api;
}
