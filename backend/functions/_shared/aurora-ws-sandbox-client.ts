/**
 * How the Workspace agent (aurora-ws-agent.ts) reaches the Workspace's terminal sandbox and browser: the functions
 * aurora-ws-sandbox (Daytona) and aurora-ws-browser (Browserbase), called with the person's own session so they only touch
 * that person's sandbox. Those functions are built separately; this is the one place that knows their requests, so the
 * agent doesn't change if they do.
 *
 * Expected requests (POST, JSON, Authorization: the person's session):
 *   aurora-ws-sandbox  { action: "status", project }                      -> { configured|ready: boolean, ... }
 *                      { action: "run", project, command }               -> waits up to 120 s: { ok, output, exit_code }
 *                      { action: "preview", project, port }              -> { ok, url } (a signed address for the port)
 *                      { action: "output", project, lines }              -> { ok, output } (the terminal so far)
 *                      { action: "sync", project, files: [{ path, content|null }] } -> { ok }
 *   aurora-ws-browser  { action: "open", project, url }                  -> { ok, live_url, ... }
 *                      { action: "act", project, step: { kind: "read" } } -> { ok, text, title, url }
 * (As described by the Daytona and Browserbase work, not merged yet: check its pull request for the exact shapes.)
 * When aurora-ws-sandbox isn't deployed (404) or answers that it isn't set up, the agent says so and runs nothing. Reading a
 * page falls back to Aurora Browser's page service (aurora-browser-page, live), which reads public pages as text.
 */
import type { SandboxApi } from "./aurora-ws-agent.ts";

type J = Record<string, unknown>;
const textOf = (j: J): string => {
  const parts = [j.output, j.stdout, j.stderr, j.logs, j.text].filter((v) => typeof v === "string" && v) as string[];
  if (parts.length) return parts.join("\n");
  if (Array.isArray(j.logs)) return (j.logs as unknown[]).map(String).join("\n");
  if (typeof j.error === "string") return j.error;
  return JSON.stringify(j).slice(0, 2000);
};

export function sandboxClient(o: { base: string; anon: string; session: string; project: string; fetch?: typeof fetch }): SandboxApi {
  const f = o.fetch ?? fetch;
  const call = async (fn: string, body: J, ms = 60_000): Promise<{ status: number; j: J }> => {
    const r = await f(`${o.base}/functions/v1/${fn}`, { method: "POST", signal: AbortSignal.timeout(ms), headers: { "Content-Type": "application/json", apikey: o.anon, Authorization: o.session }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({})) as J;
    return { status: r.status, j };
  };
  let ready: boolean | null = null;
  const sandbox = (action: string, extra: J = {}, ms?: number) => call("aurora-ws-sandbox", { action, project: o.project, ...extra }, ms);
  const readPage = async (url: string) => {
    const { status, j } = await call("aurora-browser-page", { action: "info", url }, 20_000);
    if (status !== 200 || j.ok === false) return { ok: false, text: String(j.error ?? `The page service said ${status}`) };
    const blocks = Array.isArray(j.blocks) ? (j.blocks as { t: string; x: string }[]).map((b) => b.t.startsWith("h") ? `\n## ${b.x}` : b.t === "li" ? `- ${b.x}` : b.x).join("\n") : String(j.text ?? "");
    return { ok: true, text: `Title: ${j.title ?? "(none)"}\nAddress: ${j.url ?? url}\n\n${blocks}` };
  };
  const browser = async (action: "open" | "read", url: string) => {
    if (action === "open") {
      try {
        const { status, j } = await call("aurora-ws-browser", { action: "open", url, project: o.project }, 45_000);
        if (status === 200 && j.ok !== false) {
          const r = await call("aurora-ws-browser", { action: "act", project: o.project, step: { kind: "read" } }, 45_000);
          if (r.status === 200 && r.j.ok !== false && typeof r.j.text === "string") return { ok: true, text: `Title: ${r.j.title ?? "(none)"}\nAddress: ${r.j.url ?? url}\n\n${r.j.text}` };
        }
      } catch { /* the browser isn't set up: read the page as text instead */ }
    }
    return readPage(url);
  };
  return {
    ready: async () => {
      if (ready !== null) return ready;
      try { const { status, j } = await sandbox("status", {}, 10_000); ready = status === 200 && (j.configured === true || j.ready === true); }
      catch { ready = false; }
      return ready;
    },
    run: async (command) => { const { status, j } = await sandbox("run", { command }, 135_000); return { ok: status === 200 && j.ok !== false && (j.exit_code === undefined || j.exit_code === 0), output: textOf(j), exit_code: typeof j.exit_code === "number" ? j.exit_code : undefined }; },
    startPreview: async (port) => {
      // install when needed and start the dev server in the background, then ask for the address of its port
      const start = await sandbox("run", { command: "(test -d node_modules || npm install) && (nohup npm run dev -- --host 0.0.0.0 > .aurora-dev.log 2>&1 &) && sleep 8 && tail -n 40 .aurora-dev.log" }, 135_000);
      const log = textOf(start.j);
      const found = Number(/(?:localhost|0\.0\.0\.0|127\.0\.0\.1):(\d{2,5})/.exec(log)?.[1]) || port || 5173;
      const { status, j } = await sandbox("preview", { port: found }, 30_000);
      return { ok: status === 200 && j.ok !== false && typeof j.url === "string", url: typeof j.url === "string" ? j.url : undefined, output: `${log}\n(port ${found})` };
    },
    logs: async (lines) => { const { status, j } = await sandbox("output", { lines }, 20_000); return { ok: status === 200 && j.ok !== false, output: textOf(j) }; },
    sync: async (files) => { await sandbox("sync", { files }, 20_000); },
    browserOpen: (url) => browser("open", url),
    browserRead: (url) => browser("read", url),
  };
}
