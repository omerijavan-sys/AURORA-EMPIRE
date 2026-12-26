import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowLeft, ArrowRight, Brain, Bug, ExternalLink, Gauge, Globe, Hand, Loader2, Lock, Minimize2, Monitor, MousePointerClick, Pin, PinOff, Play, Plug, Power, RefreshCw, RotateCcw, ShieldCheck, Smartphone, Square, Tablet, TerminalSquare, Trash2 } from "lucide-react";
import { useConnectors } from "@/app/connectors";
import * as G from "@/app/code/github";
import { buildPreview, needsSandbox, previewEntry, resolvePath } from "../files";
import { AUTO_COMPACT_AT, CONTEXT_MAX_TOKENS, WARN_AT, fmtTokens } from "../context";
import { pageInfo, type PageInfo } from "../web";
import { useTerminal, type TestStep } from "../sandbox";
import { useBrowser } from "../browser";
import type { Activity } from "../store";
import { danger, field, ghost, iconBtn, label, panel, primary, timeAgo } from "./kit";

// ---------------------------------------------------------------- Preview
const SIZES = [{ id: "mobile", w: 390, icon: Smartphone, name: "Phone" }, { id: "tablet", w: 768, icon: Tablet, name: "Tablet" }, { id: "desktop", w: 0, icon: Monitor, name: "Desktop" }] as const;

/**
 * Preview: a static site (HTML, CSS, JavaScript) runs right here, in a sandboxed frame that can't reach Aurora AI, your
 * account or other sites' cookies. When the Terminal runs a dev server (`npm run dev`), its preview address from the
 * project's sandbox shows here instead ("Running app"), and "Static files" goes back to the static view.
 */
export function PreviewPanel({ project, saved, view, pendingCount, near }: { project: string; saved: Map<string, string>; view: Map<string, string>; pendingCount: number; near?: string | null }) {
  const [term, terminal] = useTerminal(project);
  const [mode, setMode] = useState<"app" | "static" | null>(null);
  const showApp = !!term.previewUrl && mode !== "static";
  const [port, setPort] = useState("");
  const [withPending, setWithPending] = useState(true);
  const files = withPending ? view : saved;
  const pages = useMemo(() => [...files.keys()].filter((p) => /\.html?$/i.test(p)).sort(), [files]);
  const [page, setPage] = useState<string | null>(null);
  // Aurora worked on another project folder: show that one
  useEffect(() => { setPage(null); }, [near]);
  const entry = page && files.has(page) ? page : previewEntry([...files.keys()], near);
  const root = entry ? entry.split("/").slice(0, -1).filter((x, i, a) => !(i === a.length - 1 && /^(public|src|dist)$/.test(x))).join("/") : "";
  const [size, setSize] = useState<(typeof SIZES)[number]["id"]>("desktop");
  const [n, setN] = useState(0);
  const [logs, setLogs] = useState<{ level: string; message: string }[]>([]);
  const frame = useRef<HTMLIFrameElement>(null);
  const html = useMemo(() => entry ? buildPreview(entry, files) : "", [entry, files, n]); // eslint-disable-line react-hooks/exhaustive-deps
  const sandboxNote = needsSandbox([...files.keys()], files, entry);
  useEffect(() => { setLogs([]); }, [html]);
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || !e.data || typeof e.data !== "object") return;
      const d = e.data as { auroraPreview?: string; href?: string; level?: string; message?: string };
      if (d.auroraPreview === "go" && d.href && entry) {
        // a link, button or form in the page: open that page of the project ("/" is the home page, "/about" may be about.html)
        const to = resolvePath(entry, d.href, root);
        const home = previewEntry([...files.keys()], entry);
        const found = !to ? (/^\.?\/?(?:[?#].*)?$/.test(d.href) ? home : null) : [to, `${to}.html`, `${to}/index.html`].find((x) => files.has(x) && /\.html?$/i.test(x)) ?? null;
        if (found) { setPage(found); setN((x) => x + 1); }
        else setLogs((l) => [...l.slice(-60), { level: "warn", message: `This goes to “${d.href}”, which isn't a page in this project yet, so the preview stays here.` }]);
      }
      if (d.auroraPreview === "console" || d.auroraPreview === "error") setLogs((l) => [...l.slice(-60), { level: d.auroraPreview === "error" ? "error" : d.level ?? "log", message: String(d.message ?? "").slice(0, 500) }]);
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, [entry, files]);
  const openOutside = () => {
    // a new tab that holds the same sandboxed frame, so the page still can't reach Aurora AI
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.title = `Preview · ${entry}`;
    const f = w.document.createElement("iframe");
    f.setAttribute("sandbox", "allow-scripts allow-forms allow-modals allow-popups");
    f.srcdoc = html; f.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:0;background:#fff";
    w.document.body.style.margin = "0"; w.document.body.appendChild(f);
    w.opener = null;
  };
  const width = SIZES.find((s) => s.id === size)!.w;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-white/10 p-2">
        {term.previewUrl && <span className="flex rounded-full bg-white/10 p-0.5 text-[10px]">
          <button onClick={() => setMode("app")} className={`rounded-full px-2 py-0.5 ${showApp ? "bg-white/25 font-semibold" : "text-white/60"}`}>Running app :{term.port}</button>
          <button onClick={() => setMode("static")} className={`rounded-full px-2 py-0.5 ${!showApp ? "bg-white/25 font-semibold" : "text-white/60"}`}>Static files</button>
        </span>}
        {!showApp && <select value={entry ?? ""} onChange={(e) => setPage(e.target.value)} aria-label="Page to preview" className="max-w-[11rem] rounded-full bg-white/10 px-2 py-1 text-xs outline-none">
          {pages.map((x) => <option key={x} value={x} className="bg-[#07061a]">{x}</option>)}
          {!pages.length && <option value="">No HTML page</option>}
        </select>}
        {SIZES.map((s) => <button key={s.id} onClick={() => setSize(s.id)} aria-label={s.name} title={s.name} className={`${iconBtn} ${size === s.id ? "bg-white/25" : ""}`}><s.icon className="h-3.5 w-3.5" /></button>)}
        <button onClick={() => setN((x) => x + 1)} aria-label="Refresh" title="Refresh" className={iconBtn}><RefreshCw className="h-3.5 w-3.5" /></button>
        {showApp ? <a href={term.previewUrl!} target="_blank" rel="noreferrer noopener" aria-label="Open in a new tab" title="Open in a new tab" className={iconBtn}><ExternalLink className="h-3.5 w-3.5" /></a>
          : <button onClick={openOutside} disabled={!html} aria-label="Open in a new tab" title="Open in a new tab" className={iconBtn}><ExternalLink className="h-3.5 w-3.5" /></button>}
        {pendingCount > 0 && <label className="ml-auto flex items-center gap-1 text-[10px] text-white/60"><input type="checkbox" checked={withPending} onChange={(e) => setWithPending(e.target.checked)} />Include {pendingCount} unreviewed change{pendingCount === 1 ? "" : "s"}</label>}
      </div>
      {sandboxNote && !showApp && <div className="mx-2 mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-amber-300/10 px-3 py-2 text-[11px] text-amber-100">
        <span className="min-w-0 flex-1">{sandboxNote}: run <b>npm run dev</b> in the Terminal and the running app shows here. {entry ? "Below is its HTML as a static page." : ""}</span>
        <input value={port} onChange={(e) => setPort(e.target.value.replace(/\D/g, "").slice(0, 5))} placeholder="port" aria-label="Port" className="w-16 rounded-full bg-white/10 px-2 py-0.5 text-center outline-none" />
        <button onClick={() => { const p = Number(port || term.port); if (p) { setMode("app"); void terminal.openPreview(p); } }} disabled={!(port || term.port)} className="underline disabled:opacity-40">Show port</button>
      </div>}
      {showApp && <p className="mx-2 mt-2 rounded-xl bg-white/5 px-3 py-1.5 text-[10px] text-white/55">Daytona, which runs the app, shows a “Preview URL Warning” page the first time this address opens. Scroll down on it and continue, or use Open in a new tab. The address stays the same for about an hour.</p>}
      {term.previewError && <p className="mx-2 mt-2 rounded-xl bg-rose-500/10 px-3 py-2 text-[11px] text-rose-100">Preview of port {term.port}: {term.previewError}</p>}
      <div className="flex min-h-0 flex-1 items-stretch justify-center overflow-auto bg-black/30 p-2">
        {showApp ? <iframe key={`${term.previewUrl}-${n}`} title="Running app" src={term.previewUrl!} sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups"
          style={{ width: width ? `${width}px` : "100%", maxWidth: "100%" }} className="h-full min-h-[300px] rounded-xl bg-white" />
          : html ? <iframe ref={frame} key={`${entry}-${n}`} title="Preview" sandbox="allow-scripts allow-forms allow-modals" srcDoc={html}
          style={{ width: width ? `${width}px` : "100%", maxWidth: "100%" }} className="h-full min-h-[300px] rounded-xl bg-white" />
          : <p className="self-center p-6 text-center text-xs text-white/50">Add an index.html (or ask Aurora to build a page) to preview it here.</p>}
      </div>
      {!showApp && logs.length > 0 && (
        <div className="max-h-28 overflow-y-auto border-t border-white/10 bg-black/40 px-2 py-1 font-mono text-[10px]">
          {logs.map((l, i) => <p key={i} className={l.level === "error" ? "text-rose-300" : l.level === "warn" ? "text-amber-200" : "text-white/70"}>{l.level === "error" ? "✕ " : "› "}{l.message}</p>)}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Browser
/**
 * Browser. With the browser agent set up (Browserbase keys on the server), it is a real hosted Chrome: the frame shows
 * Browserbase's live view of it, and the address bar, Back, Forward, Reload and Aurora's steps drive it through
 * aurora-ws-browser. On a sign-in page or a human check, it hands over: "Your turn", the person uses the live view, then
 * presses Done. Without the agent, pages that allow it show in a frame and the rest as readable text (Aurora Browser's
 * page service, which never passes on cookies or scripts), as before.
 */
/** A page of this very site loses its own origin in the frame, so it can't reach Aurora AI's storage. */
const sameSite = (u: string) => { try { return new URL(u).host === location.host; } catch { return true; } };
const toAddress = (raw: string) => { const u = raw.trim(); if (!u) return ""; return /^https?:\/\//i.test(u) ? u : /\s/.test(u) || !/\.[a-z]{2,}/i.test(u) ? `https://duckduckgo.com/html/?q=${encodeURIComponent(u)}` : `https://${u}`; };
export function BrowserPanel({ project, url, go }: { project: string; url: string; go: (u: string) => void }) {
  const [b, agent] = useBrowser(project);
  useEffect(() => { void agent.refresh(); }, [agent]);
  const agentOn = !!b.status?.configured && !!b.status.signedIn && b.status.allowed !== false && !b.unavailable;
  const [hist, setHist] = useState<string[]>(url ? [url] : []);
  const [at, setAt] = useState(url ? 0 : -1);
  const [input, setInput] = useState(url);
  const [info, setInfo] = useState<PageInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [n, setN] = useState(0);
  const [control, setControl] = useState(false);
  const [debug, setDebug] = useState(false);
  const sent = useRef("");
  const cur = at >= 0 ? hist[at] : "";
  useEffect(() => { if (url && url !== cur) { setHist((h) => [...h.slice(0, at + 1), url]); setAt((a) => a + 1); } }, [url]); // eslint-disable-line react-hooks/exhaustive-deps
  // the agent: an address from the bar or from Aurora's open_url opens in the hosted Chrome
  useEffect(() => { if (agentOn && url && url !== sent.current) { sent.current = url; agent.navigate(url).catch(() => {}); } }, [url, agentOn, agent]);
  useEffect(() => { if (agentOn && b.url) setInput(b.url); }, [agentOn, b.url]);
  // the reader, when there is no agent
  useEffect(() => {
    if (!cur || agentOn) return;
    setInput(cur); setLoading(true); setInfo(null);
    const ctrl = new AbortController();
    pageInfo(cur, ctrl.signal).then(setInfo).catch((e) => { if (!ctrl.signal.aborted) setInfo({ ok: false, url: cur, error: e instanceof Error ? e.message : "Couldn't open it" }); }).finally(() => setLoading(false));
    return () => ctrl.abort();
  }, [cur, n, agentOn]);
  const submit = () => {
    const u = toAddress(input); if (!u) return;
    if (agentOn) { sent.current = u; agent.navigate(u).catch(() => {}); }
    go(u);
  };
  const live = b.live;
  const interactive = control || !!b.handoff;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-1 border-b border-white/10 p-2">
        <button onClick={() => agentOn ? void agent.act("back").catch(() => {}) : setAt((a) => Math.max(0, a - 1))} disabled={agentOn ? !b.sessionId || !!b.busy : at <= 0} aria-label="Back" className={iconBtn}><ArrowLeft className="h-3.5 w-3.5" /></button>
        <button onClick={() => agentOn ? void agent.act("forward").catch(() => {}) : setAt((a) => Math.min(hist.length - 1, a + 1))} disabled={agentOn ? !b.sessionId || !!b.busy : at >= hist.length - 1} aria-label="Forward" className={iconBtn}><ArrowRight className="h-3.5 w-3.5" /></button>
        <button onClick={() => agentOn ? void agent.act("reload").catch(() => {}) : setN((x) => x + 1)} disabled={agentOn ? !b.sessionId || !!b.busy : !cur} aria-label="Reload" className={iconBtn}><RotateCcw className="h-3.5 w-3.5" /></button>
        <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submit(); }} placeholder="Type an address or search" aria-label="Address" className={`${field} py-1.5 text-xs`} />
        {agentOn && <button onClick={() => setControl((c) => !c)} disabled={!live} aria-pressed={control} title={control ? "Let Aurora drive" : "Take control: click and type in the page yourself"} aria-label="Take control" className={`${iconBtn} ${interactive ? "bg-cyan-400/30" : ""}`}><MousePointerClick className="h-3.5 w-3.5" /></button>}
        {agentOn && <button onClick={() => void agent.stop().catch(() => {})} disabled={!b.sessionId} title="Close the browser (sign-ins are saved)" aria-label="Close the browser" className={iconBtn}><Power className="h-3.5 w-3.5" /></button>}
        {!agentOn && cur && <a href={cur} target="_blank" rel="noreferrer noopener" aria-label="Open in a new tab" title="Open in a new tab" className={iconBtn}><ExternalLink className="h-3.5 w-3.5" /></a>}
        <button onClick={() => setDebug((d) => !d)} title="Debug" aria-label="Debug" className={`${iconBtn} ${debug ? "bg-white/25" : ""}`}><Bug className="h-3.5 w-3.5" /></button>
      </div>
      {debug && <DebugPanel title="Browser agent (Browserbase)" keys={b.status?.keys} reachError={b.statusError}
        rows={[["Signed in", b.status ? (b.status.signedIn ? "yes" : "no") : "…"], ["Plan allows it", b.status?.allowed === undefined ? "…" : b.status.allowed ? "yes" : `no (${b.status.reason})`],
          ["Session ID", b.sessionId ?? b.status?.session?.id ?? "none"], ["Session status", b.status?.session?.status ?? (b.sessionId ? "RUNNING" : "none")], ["Context (saved sign-ins)", b.status?.context ?? "none yet"],
          ["Waiting for you", b.handoff ?? "no"], ["Last URL", b.url ?? b.status?.last_url ?? "none"], ["Last step", b.lastAction ?? "none"]]}
        lastError={b.lastError ?? b.status?.last_error ?? null} test={b.test} testing={b.testing} onTest={() => void agent.runTest()} onRefresh={() => void agent.refresh()} />}
      {b.unavailable && <div className="flex items-center gap-2 border-b border-amber-300/30 bg-amber-300/10 px-3 py-1.5 text-[11px] text-amber-100">
        <span className="min-w-0 flex-1">{b.unavailable}</span>
        <button onClick={() => agent.retry()} className="underline">Try again</button>
      </div>}
      {agentOn && b.handoff && (
        <div className="flex items-center gap-2 border-b border-amber-300/30 bg-amber-300/15 px-3 py-2 text-xs text-amber-50" role="alert">
          <Hand className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1">{b.handoff === "captcha" ? "Your turn: finish the check on this page, then click Done." : "Your turn, sign in here then click Done. Aurora never sees what you type."}</span>
          <button onClick={() => void agent.done().catch(() => {})} disabled={!!b.busy} className={primary}>Done</button>
        </div>
      )}
      {agentOn && b.lastError && !b.busy && <p className="border-b border-rose-400/20 bg-rose-500/10 px-3 py-1.5 text-[11px] text-rose-100">{b.lastError}</p>}
      <div className="relative min-h-0 flex-1 overflow-auto">
        {agentOn ? <>
          {!live && <Empty icon={<Globe className="h-6 w-6 text-cyan-300" />} title="Aurora’s browser" text="A real Chrome in the cloud that Aurora can drive: open pages, click, type, read and take screenshots. You can take control at any time, and you sign in to sites yourself."
            action={<button onClick={() => void agent.open().catch(() => {})} disabled={!!b.busy} className={primary}>{b.busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}Start the browser</button>} />}
          {live && <iframe key={live} title="Live browser" src={live} sandbox="allow-same-origin allow-scripts allow-forms allow-popups" allow="clipboard-read; clipboard-write"
            style={{ pointerEvents: interactive ? "auto" : "none" }} className={`h-full min-h-[300px] w-full bg-white ${interactive ? "ring-2 ring-inset ring-cyan-300/70" : ""}`} />}
          {b.busy && <p className="absolute left-2 top-2 flex items-center gap-1.5 rounded-full bg-black/70 px-2.5 py-1 text-[11px] text-white"><Loader2 className="h-3 w-3 animate-spin" />{b.busy}</p>}
        </> : <>
          {!cur && <Empty icon={<Globe className="h-6 w-6 text-cyan-300" />} title="Aurora’s browser" text="Open a page to look at it with Aurora. She can read public pages for you (ask “read example.com”)." />}
          {loading && <div className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin text-white/60" /></div>}
          {info && !info.ok && <p className="m-3 rounded-xl bg-rose-500/10 p-3 text-xs text-rose-100">{info.error}</p>}
          {info?.ok && info.embeddable && <iframe key={`${cur}-${n}`} title={info.title || cur} src={cur} sandbox={sameSite(cur) ? "allow-scripts allow-forms allow-popups" : "allow-scripts allow-same-origin allow-forms allow-popups"} referrerPolicy="no-referrer" className="h-full min-h-[300px] w-full bg-white" />}
          {info?.ok && !info.embeddable && (
            <article className="space-y-2 p-3 text-sm">
              <p className="rounded-xl bg-white/5 px-3 py-2 text-[11px] text-white/60">{info.siteName || new URL(info.url).hostname} doesn’t allow being shown inside other apps, so here is its text.</p>
              <h2 className="text-base font-bold">{info.title}</h2>
              {(info.blocks ?? []).slice(0, 120).map((x, i) => x.t.startsWith("h") ? <h3 key={i} className="pt-2 font-semibold">{x.x}</h3> : x.t === "li" ? <p key={i} className="pl-3 text-white/80">• {x.x}</p> : x.t === "pre" ? <pre key={i} className="overflow-auto rounded-lg bg-black/40 p-2 text-[11px]">{x.x}</pre> : <p key={i} className="text-white/80">{x.x}</p>)}
            </article>
          )}
        </>}
      </div>
      <p className="flex items-start gap-1.5 border-t border-white/10 bg-white/[0.03] px-3 py-2 text-[10px] text-white/50"><ShieldCheck className="mt-0.5 h-3 w-3 shrink-0" /><span>{agentOn
        ? "Aurora drives this Chrome and stops on sign-in pages and human checks, so you type passwords yourself (she never sees them). Sign-ins are kept for next time. Close the browser when you're done to save them."
        : b.status?.signedIn && b.status.allowed !== false && !b.status.configured ? "Reading mode. The browser agent (clicking, typing, signing in) needs BROWSERBASE_API_KEY and BROWSERBASE_PROJECT_ID in Supabase, Edge Functions, Secrets."
        : b.status?.allowed === false ? "Reading mode. The browser agent comes with Aurora AI Pro." : "Reading mode: public pages only."}</span></p>
    </div>
  );
}

// ---------------------------------------------------------------- Terminal
/**
 * Terminal: runs commands in the project's Daytona sandbox (aurora-ws-sandbox). The project's files are copied in first
 * (only those that changed), the output streams in as it comes, and a dev server's port opens in the Preview tab.
 * Nothing here is made up: every line comes from the sandbox, and every failure shows the server's own error.
 */
export function TerminalPanel({ project, files, onPreview }: { project: string; files: Map<string, string>; onPreview?: () => void }) {
  const [s, t] = useTerminal(project);
  const [cmd, setCmd] = useState("");
  const [hist, setHist] = useState<string[]>([]);
  const [hi, setHi] = useState(-1);
  const [debug, setDebug] = useState(false);
  const out = useRef<HTMLDivElement>(null);
  useEffect(() => { void t.refresh(); }, [t]);
  useEffect(() => { const el = out.current; if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 120) el.scrollTop = el.scrollHeight; }, [s.lines]);
  const keysOk = s.status?.configured;
  const state = s.running ? "Running" : s.busy ? "Working" : s.statusError ? "Unreachable" : !s.status ? "Checking" : !s.status.signedIn ? "Sign in" : s.status.allowed === false ? "Pro" : !keysOk ? "No key" : s.status.sandbox?.state === "started" || s.sandboxId ? "Ready" : "Idle";
  const run = (c: string) => { const x = c.trim(); if (!x) return; setHist((h) => [x, ...h.filter((y) => y !== x)].slice(0, 50)); setHi(-1); setCmd(""); void t.run(x, files); };
  const blocked = !!s.busy || !s.status?.signedIn || s.status?.allowed === false;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-1.5 border-b border-white/10 p-2">
        <TerminalSquare className="h-4 w-4 text-cyan-300" /><span className="text-xs font-semibold">Terminal</span>
        <span className={`ml-1 rounded-full px-2 py-0.5 text-[10px] ${state === "Running" || state === "Ready" ? "bg-emerald-400/15 text-emerald-100" : state === "Unreachable" || state === "No key" ? "bg-rose-500/15 text-rose-100" : "bg-white/10 text-white/60"}`}>{state}</span>
        {s.busy && <span className="flex items-center gap-1 truncate text-[10px] text-white/50"><Loader2 className="h-3 w-3 animate-spin" />{s.busy}</span>}
        <span className="ml-auto flex gap-1">
          <button onClick={() => run(cmd || s.lastCommand || "")} disabled={blocked || !(cmd.trim() || s.lastCommand)} title="Run" aria-label="Run" className={iconBtn}><Play className="h-3.5 w-3.5" /></button>
          <button onClick={() => void t.stop()} disabled={!s.running} title="Stop" aria-label="Stop" className={iconBtn}><Square className="h-3.5 w-3.5" /></button>
          <button onClick={() => void t.restart(files)} disabled={blocked || !(s.running || s.lastCommand)} title="Restart" aria-label="Restart" className={iconBtn}><RotateCcw className="h-3.5 w-3.5" /></button>
          <button onClick={() => setDebug((d) => !d)} title="Debug" aria-label="Debug" className={`${iconBtn} ${debug ? "bg-white/25" : ""}`}><Bug className="h-3.5 w-3.5" /></button>
        </span>
      </div>
      {debug && <DebugPanel title="Terminal sandbox (Daytona)" keys={s.status?.keys} reachError={s.statusError}
        rows={[["Signed in", s.status ? (s.status.signedIn ? "yes" : "no") : "…"], ["Plan allows it", s.status?.allowed === undefined ? "…" : s.status.allowed ? "yes" : `no (${s.status.reason})`],
          ["Sandbox ID", s.sandboxId ?? s.status?.sandbox?.id ?? "none yet"], ["Sandbox status", s.status?.sandbox?.state ?? "none"], ["Command running", s.running ? `${s.running.command} (${s.running.session})` : "none"],
          ["Last command", s.lastCommand ?? "none"], ["Preview", s.previewUrl ? `port ${s.port}` : s.previewError ? `failed: ${s.previewError}` : "none"]]}
        lastError={s.lastError ?? s.status?.last_error ?? null} test={s.test} testing={s.testing} onTest={() => void t.runTest()} onRefresh={() => void t.refresh()}
        actions={<><button onClick={() => void t.stopSandbox()} className={ghost}>Stop sandbox</button><button onClick={() => { if (window.confirm("Delete this project's sandbox? Its copy of the files and anything installed (node_modules) go; your project files stay.")) void t.deleteSandbox(); }} className={danger}>Delete sandbox</button></>} />}
      <div ref={out} className="min-h-0 flex-1 overflow-auto bg-black/50 p-3 font-mono text-[11px] leading-relaxed text-white/80" aria-label="Terminal output" role="log">
        {!s.lines.length && <>
          <p className="text-white/50">Nothing has run yet. Commands run in this project's own sandbox (Daytona), in ~/project, with your files copied in first. Output shows here live.</p>
          {s.status && !s.status.signedIn && <p className="mt-2 text-amber-200">● Sign in to use the terminal.</p>}
          {s.status?.allowed === false && <p className="mt-2 text-amber-200">● The terminal comes with Aurora AI Pro.</p>}
          {s.status?.signedIn && !keysOk && <p className="mt-2 text-amber-200">● The server has no DAYTONA_API_KEY. Add it in Supabase, Edge Functions, Secrets (not in Vercel).</p>}
          {s.statusError && <p className="mt-2 text-rose-300">● {s.statusError}</p>}
        </>}
        {s.lines.map((l, i) => <pre key={i} className={`whitespace-pre-wrap break-words ${l.kind === "cmd" ? "mt-1 text-cyan-200" : l.kind === "err" ? "text-amber-200" : l.kind === "error" ? "text-rose-300" : l.kind === "info" ? "text-white/45" : ""}`}>{l.text}</pre>)}
      </div>
      {s.previewUrl && <div className="flex items-center gap-2 border-t border-white/10 bg-emerald-400/10 px-2 py-1.5 text-[11px] text-emerald-100">
        <Globe className="h-3.5 w-3.5" />Your app is running on port {s.port}.
        {onPreview && <button onClick={onPreview} className="ml-auto underline">Open Preview</button>}
        <a href={s.previewUrl} target="_blank" rel="noreferrer noopener" className={onPreview ? "underline" : "ml-auto underline"}>New tab</a>
      </div>}
      <div className="flex flex-wrap gap-1 border-t border-white/10 p-2">
        {["npm install", "npm run dev", "npm run build", "python main.py", "pip install -r requirements.txt"].map((c) => <button key={c} onClick={() => run(c)} disabled={blocked} className="rounded-full bg-white/10 px-2 py-1 font-mono text-[10px] text-white/70 hover:bg-white/15 disabled:opacity-40">{c}</button>)}
        <input value={cmd} onChange={(e) => setCmd(e.target.value)} disabled={blocked}
          onKeyDown={(e) => {
            if (e.key === "Enter") run(cmd);
            else if (e.key === "ArrowUp" && hist.length) { e.preventDefault(); const n = Math.min(hist.length - 1, hi + 1); setHi(n); setCmd(hist[n]); }
            else if (e.key === "ArrowDown") { e.preventDefault(); const n = hi - 1; setHi(Math.max(-1, n)); setCmd(n >= 0 ? hist[n] : ""); }
            else if (e.key === "c" && e.ctrlKey && s.running) { e.preventDefault(); void t.stop(); }
          }}
          placeholder={s.running ? "Type another command (Ctrl+C stops the running one)" : "Type a command, then Enter"} aria-label="Command" className={`${field} mt-1 py-1.5 font-mono text-xs`} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Debug (hidden behind the bug button)
/** What the server has and what it last did: keys present yes/no (never their values), ids, status, the last error, and
 * Test connection, which runs a real check on the server and shows each step. */
export function DebugPanel({ title, keys, reachError, rows, lastError, test, testing, onTest, onRefresh, actions }: {
  title: string; keys?: Record<string, boolean>; reachError: string | null; rows: [string, string][]; lastError: string | null;
  test: TestStep[] | null; testing: boolean; onTest: () => void; onRefresh: () => void; actions?: ReactNode;
}) {
  return (
    <div className="max-h-[55%] overflow-y-auto border-b border-white/10 bg-black/40 p-2 font-mono text-[10.5px]" aria-label="Debug">
      <div className="flex items-center gap-1.5"><Bug className="h-3.5 w-3.5 text-fuchsia-300" /><span className="font-sans text-xs font-semibold">Debug: {title}</span>
        <button onClick={onRefresh} className="ml-auto text-cyan-300 underline">Refresh</button></div>
      <table className="mt-1.5 w-full"><tbody>
        {keys ? Object.entries(keys).map(([k, v]) => <tr key={k}><td className="pr-2 text-white/50">{k}</td><td className={v ? "text-emerald-300" : "text-rose-300"}>{v ? "present" : "missing"}</td></tr>)
          : <tr><td className="pr-2 text-white/50">Keys</td><td className="text-rose-300">{reachError ? `can't tell: ${reachError}` : "checking…"}</td></tr>}
        {rows.map(([k, v]) => <tr key={k}><td className="pr-2 align-top text-white/50">{k}</td><td className="break-all text-white/85">{v}</td></tr>)}
        <tr><td className="pr-2 align-top text-white/50">Last API error</td><td className={`break-words ${lastError ? "text-rose-300" : "text-white/50"}`}>{lastError ?? "none"}</td></tr>
      </tbody></table>
      <div className="mt-2 flex flex-wrap gap-1.5 font-sans">
        <button onClick={onTest} disabled={testing} className={primary}>{testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plug className="h-3.5 w-3.5" />}Test connection</button>
        {actions}
      </div>
      {test && <ol className="mt-2 space-y-0.5">{test.map((x, i) => <li key={i} className="flex gap-1.5"><span className={x.ok ? "text-emerald-300" : "text-rose-300"}>{x.ok ? "PASS" : "FAIL"}</span><span className="text-white/85">{x.name}</span><span className="break-all text-white/50">{x.detail}</span></li>)}
        <li className={test.every((x) => x.ok) ? "text-emerald-300" : "text-rose-300"}>{test.every((x) => x.ok) ? "All steps passed." : "Stopped at the first failure above."}</li></ol>}
    </div>
  );
}

// ---------------------------------------------------------------- Connectors
type Card = { id: string; name: string; how: string; phase: number; tools: string[]; asks: string[]; composio?: string };
const CARDS: Card[] = [
  { id: "github", name: "GitHub", how: "OAuth (today: a fine-grained token in Aura Code)", phase: 2, composio: "github", tools: ["Read repositories", "Create branches", "Commit with an AI message", "Pull, view diffs", "Open pull requests", "Check Actions and deploys"], asks: ["Pushing to main"] },
  { id: "supabase", name: "Supabase", how: "OAuth (Supabase Management API)", phase: 5, tools: ["List tables", "Run SQL", "Create tables", "Deploy Edge Functions", "Set secrets", "View logs", "Upload to storage"], asks: ["SQL that drops, truncates or deletes", "Changing auth or security rules"] },
  { id: "vercel", name: "Vercel", how: "OAuth or an access token", phase: 5, tools: ["Deploy previews", "View deployments", "Environment variables", "Domains", "Logs"], asks: ["Production deploys"] },
  { id: "netlify", name: "Netlify", how: "OAuth or a personal access token", phase: 5, tools: ["Deploy previews", "View deployments", "Environment variables", "Domains", "Logs"], asks: ["Production deploys"] },
  { id: "firebase", name: "Firebase", how: "Google sign-in (service account)", phase: 5, tools: ["Hosting deploys", "Firestore reads", "Functions logs"], asks: ["Production deploys", "Deleting data"] },
  { id: "gsc", name: "Google Search Console", how: "Google sign-in", phase: 5, tools: ["Search performance", "URL inspection", "Sitemaps"], asks: ["Requesting indexing"] },
  { id: "googledrive", name: "Google Drive", how: "Google sign-in", phase: 5, composio: "googledrive", tools: ["Find files", "Read documents"], asks: [] },
  { id: "notion", name: "Notion", how: "Notion sign-in", phase: 5, composio: "notion", tools: ["Search pages", "Read pages"], asks: ["Writing pages"] },
  { id: "stripe", name: "Stripe", how: "Restricted API key", phase: 5, tools: ["Products and prices", "Payments (read)", "Webhooks"], asks: ["Anything that charges, refunds or pays out"] },
];

/** Connectors: what each service will let Aurora do here, and what's already connected in Aurora AI. */
export function ConnectorsPanel({ onOpenConnectors, onOpenAuraCode }: { onOpenConnectors: () => void; onOpenAuraCode: () => void }) {
  const apps = useConnectors();
  const [gh, setGh] = useState<{ login: string } | null | "none">(G.getToken() ? null : "none");
  useEffect(() => { if (G.getToken()) G.me().then((m) => setGh({ login: m.login })).catch(() => setGh("none")); }, []);
  return (
    <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2">
      <p className="px-1 text-[11px] text-white/60">Keys and tokens are kept on the server, encrypted, and never shown in chat or put in files. Each card lists what Aurora will be able to do and what always asks you first.</p>
      {CARDS.map((c) => {
        const viaApps = c.composio ? apps?.apps.find((a) => a.slug === c.composio) : undefined;
        const ghOk = c.id === "github" && gh && gh !== "none";
        const status = ghOk ? `Connected as ${(gh as { login: string }).login} (Aura Code)` : viaApps?.status === "connected" ? "Connected in Aurora AI chat" : c.id === "github" && gh === null ? "Checking…" : "Not connected";
        const on = !!ghOk || viaApps?.status === "connected";
        return (
          <div key={c.id} className={`${panel} p-3`}>
            <div className="flex items-center gap-2">
              <Plug className="h-4 w-4 text-cyan-300" /><span className="text-sm font-semibold">{c.name}</span>
              <span className={`ml-auto rounded-full px-2 py-0.5 text-[10px] ${on ? "bg-emerald-400/15 text-emerald-100" : "bg-white/10 text-white/60"}`}>{status}</span>
            </div>
            <p className="mt-1 text-[11px] text-white/50">Connects with {c.how}. In the Workspace from phase {c.phase}.</p>
            <p className="mt-1.5 text-[11px] text-white/75">{c.tools.join(" · ")}</p>
            {c.asks.length > 0 && <p className="mt-1 flex items-start gap-1 text-[11px] text-amber-100/90"><ShieldCheck className="mt-0.5 h-3 w-3 shrink-0" />Always asks: {c.asks.join(", ")}</p>}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {c.id === "github" && (ghOk ? <>
                <button onClick={onOpenAuraCode} className={ghost}>Open Aura Code</button>
                <button onClick={() => { if (window.confirm("Disconnect GitHub from this device? Aura Code uses the same token.")) { G.setToken(""); setGh("none"); } }} className={ghost}>Disconnect</button>
              </> : <button onClick={onOpenAuraCode} className={primary}>Connect in Aura Code</button>)}
              {c.composio && c.id !== "github" && <button onClick={onOpenConnectors} className={on ? ghost : primary}>{on ? "Manage in Connectors" : "Connect for chat"}</button>}
              {!c.composio && <button disabled className={ghost}><Lock className="h-3 w-3" />Phase {c.phase}</button>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- Context
export function ContextPanel(p: {
  tokens: number; pinned: string[]; read: string[]; files: number; chunks: number; summary: string; autoCompact: boolean;
  setAutoCompact: (v: boolean) => void; compact: () => void; compacting: boolean; clear: () => void; unpin: (path: string) => void; openMemory: () => void;
  activity: Activity[]; openHistory: () => void;
}) {
  const pct = Math.min(1, p.tokens / CONTEXT_MAX_TOKENS);
  const tone = pct >= AUTO_COMPACT_AT ? "from-rose-400 to-rose-500" : pct >= WARN_AT ? "from-amber-300 to-orange-400" : "from-cyan-400 to-fuchsia-500";
  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 text-xs">
      <section className={`${panel} p-3`}>
        <p className="flex items-center gap-1.5 font-semibold"><Gauge className="h-4 w-4 text-cyan-300" />Context</p>
        <p className="mt-1 text-white/70">{fmtTokens(p.tokens)} of {fmtTokens(CONTEXT_MAX_TOKENS)} tokens ({Math.round(pct * 100)}%)</p>
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/10"><div className={`h-full bg-gradient-to-r ${tone}`} style={{ width: `${Math.max(2, pct * 100)}%` }} /></div>
        {pct >= WARN_AT && <p className="mt-1.5 flex items-start gap-1 text-amber-100"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />Getting full. Compact to keep going without losing goals, decisions or the file list.</p>}
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button onClick={p.compact} disabled={p.compacting} className={ghost}>{p.compacting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Minimize2 className="h-3.5 w-3.5" />}Compact now</button>
          <button onClick={p.clear} className={ghost}><Trash2 className="h-3.5 w-3.5" />Clear context</button>
        </div>
        <label className="mt-2 flex items-center gap-1.5 text-white/60"><input type="checkbox" checked={p.autoCompact} onChange={(e) => p.setAutoCompact(e.target.checked)} />Compact on its own at {Math.round(AUTO_COMPACT_AT * 100)}%</label>
        <p className="mt-1 text-[10px] text-white/40">Compacting asks Aurora for a summary, which uses credits like one message.</p>
      </section>
      <section className={`${panel} p-3`}>
        <p className="flex items-center gap-1.5 font-semibold"><Brain className="h-4 w-4 text-fuchsia-300" />AURORA.md</p>
        <p className="mt-1 text-white/60">The project’s memory: stack, rules, where keys are kept (names only), deployment. Aurora reads it first, every time.</p>
        <button onClick={p.openMemory} className={`${ghost} mt-2`}>Open AURORA.md</button>
      </section>
      <section className={`${panel} p-3`}>
        <p className="font-semibold">Pinned to context ({p.pinned.length})</p>
        {p.pinned.length ? p.pinned.map((x) => <div key={x} className="mt-1 flex items-center gap-1.5"><Pin className="h-3 w-3 text-cyan-300" /><span className="min-w-0 flex-1 truncate font-mono text-[11px]">{x}</span><button onClick={() => p.unpin(x)} aria-label={`Unpin ${x}`} className="text-white/50 hover:text-white"><PinOff className="h-3 w-3" /></button></div>)
          : <p className="mt-1 text-white/50">Pin a file in the tree, or type @ in the chat, to always show it to Aurora.</p>}
        <p className="mt-3 font-semibold">Smart context</p>
        <p className="mt-1 text-white/60">{p.files} files indexed in {p.chunks} parts. For each question Aurora gets the pinned and @mentioned files, the files she read, and the parts that match best.</p>
        {p.read.length > 0 && <p className="mt-1 text-white/50">Last answer read: {p.read.join(", ")}</p>}
        {p.summary && <><p className="mt-3 font-semibold">Summary of earlier messages</p><pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-black/30 p-2 text-[11px] text-white/70">{p.summary}</pre></>}
      </section>
      <section className={`${panel} p-3`}>
        <div className="flex items-center"><p className="font-semibold">Activity</p><button onClick={p.openHistory} className="ml-auto text-[11px] text-cyan-300 underline">Permission history</button></div>
        {p.activity.length ? p.activity.slice(0, 60).map((a) => <p key={a.id} className="mt-1 flex gap-2 text-[11px]"><span className="w-16 shrink-0 text-white/40">{timeAgo(a.created_at)}</span><span className="text-white/75">{a.detail}</span></p>)
          : <p className="mt-1 text-white/50">What Aurora and you do in this project shows here.</p>}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- shared
const Empty = ({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) => (
  <div className="flex flex-col items-center gap-2 p-6 text-center">{icon}<p className="text-sm font-semibold">{title}</p><p className="max-w-xs text-xs text-white/60">{text}</p>{action}</div>
);
export const PhaseNote = ({ phase, text }: { phase: number; text: string }) => (
  <p className="flex items-start gap-1.5 border-t border-white/10 bg-white/[0.03] px-3 py-2 text-[10px] text-white/50"><Lock className="mt-0.5 h-3 w-3 shrink-0" /><span><b className="text-white/70">Phase {phase}.</b> {text}</span></p>
);
