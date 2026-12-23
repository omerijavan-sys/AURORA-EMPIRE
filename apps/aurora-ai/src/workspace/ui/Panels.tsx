import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowLeft, ArrowRight, Brain, ExternalLink, Gauge, Globe, Loader2, Lock, Minimize2, Monitor, Pin, PinOff, Play, Plug, RefreshCw, RotateCcw, ShieldCheck, Smartphone, Square, Tablet, TerminalSquare, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useConnectors } from "@/app/connectors";
import * as G from "@/app/code/github";
import { buildPreview, needsSandbox, previewEntry, resolvePath } from "../files";
import { AUTO_COMPACT_AT, CONTEXT_MAX_TOKENS, WARN_AT, fmtTokens } from "../context";
import { pageInfo, sandboxStatus, type PageInfo, type SandboxStatus } from "../web";
import type { Activity } from "../store";
import { field, ghost, iconBtn, label, panel, primary, timeAgo } from "./kit";

// ---------------------------------------------------------------- Preview
const SIZES = [{ id: "mobile", w: 390, icon: Smartphone, name: "Phone" }, { id: "tablet", w: 768, icon: Tablet, name: "Tablet" }, { id: "desktop", w: 0, icon: Monitor, name: "Desktop" }] as const;

/**
 * Preview: a static site (HTML, CSS, JavaScript) runs right here, in a sandboxed frame that can't reach Aurora AI, your
 * account or other sites' cookies. Projects that need `npm run dev` or Python wait for the terminal sandbox (phase 3).
 */
export function PreviewPanel({ saved, view, pendingCount, sandboxUrl = null }: { saved: Map<string, string>; view: Map<string, string>; pendingCount: number; sandboxUrl?: string | null }) {
  const [withPending, setWithPending] = useState(true);
  const files = withPending ? view : saved;
  const pages = useMemo(() => [...files.keys()].filter((p) => /\.html?$/i.test(p)).sort(), [files]);
  const [page, setPage] = useState<string | null>(null);
  const entry = page && files.has(page) ? page : previewEntry([...files.keys()]);
  const [size, setSize] = useState<(typeof SIZES)[number]["id"]>("desktop");
  const [n, setN] = useState(0);
  const [logs, setLogs] = useState<{ level: string; message: string }[]>([]);
  const frame = useRef<HTMLIFrameElement>(null);
  const html = useMemo(() => entry ? buildPreview(entry, files) : "", [entry, files, n]); // eslint-disable-line react-hooks/exhaustive-deps
  const sandboxNote = needsSandbox([...files.keys()], files);
  useEffect(() => { setLogs([]); }, [html]);
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || !e.data || typeof e.data !== "object") return;
      const d = e.data as { auroraPreview?: string; href?: string; level?: string; message?: string };
      if (d.auroraPreview === "go" && d.href && entry) { const to = resolvePath(entry, d.href); if (to && files.has(to)) setPage(to); else if (to && files.has(`${to}/index.html`)) setPage(`${to}/index.html`); }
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
        <select value={entry ?? ""} onChange={(e) => setPage(e.target.value)} aria-label="Page to preview" className="max-w-[11rem] rounded-full bg-white/10 px-2 py-1 text-xs outline-none">
          {pages.map((x) => <option key={x} value={x} className="bg-[#07061a]">{x}</option>)}
          {!pages.length && <option value="">No HTML page</option>}
        </select>
        {SIZES.map((s) => <button key={s.id} onClick={() => setSize(s.id)} aria-label={s.name} title={s.name} className={`${iconBtn} ${size === s.id ? "bg-white/25" : ""}`}><s.icon className="h-3.5 w-3.5" /></button>)}
        <button onClick={() => setN((x) => x + 1)} aria-label="Refresh" title="Refresh" className={iconBtn}><RefreshCw className="h-3.5 w-3.5" /></button>
        <button onClick={openOutside} disabled={!html} aria-label="Open in a new tab" title="Open in a new tab" className={iconBtn}><ExternalLink className="h-3.5 w-3.5" /></button>
        {pendingCount > 0 && <label className="ml-auto flex items-center gap-1 text-[10px] text-white/60"><input type="checkbox" checked={withPending} onChange={(e) => setWithPending(e.target.checked)} />Include {pendingCount} unreviewed change{pendingCount === 1 ? "" : "s"}</label>}
      </div>
      {sandboxNote && !sandboxUrl && <p className="mx-2 mt-2 rounded-xl bg-amber-300/10 px-3 py-2 text-[11px] text-amber-100">{sandboxNote}, so the full app runs in the terminal sandbox (Aurora starts it with start_preview). {entry ? "Below is its HTML as a static page." : ""}</p>}
      <div className="flex min-h-0 flex-1 items-stretch justify-center overflow-auto bg-black/30 p-2">
        {sandboxNote && sandboxUrl ? <iframe key={`${sandboxUrl}-${n}`} title="Preview" src={sandboxUrl} sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups"
          style={{ width: width ? `${width}px` : "100%", maxWidth: "100%" }} className="h-full min-h-[300px] rounded-xl bg-white" />
          : html ? <iframe ref={frame} key={`${entry}-${n}`} title="Preview" sandbox="allow-scripts allow-forms allow-modals" srcDoc={html}
          style={{ width: width ? `${width}px` : "100%", maxWidth: "100%" }} className="h-full min-h-[300px] rounded-xl bg-white" />
          : <p className="self-center p-6 text-center text-xs text-white/50">Add an index.html (or ask Aurora to build a page) to preview it here.</p>}
      </div>
      {logs.length > 0 && (
        <div className="max-h-28 overflow-y-auto border-t border-white/10 bg-black/40 px-2 py-1 font-mono text-[10px]">
          {logs.map((l, i) => <p key={i} className={l.level === "error" ? "text-rose-300" : l.level === "warn" ? "text-amber-200" : "text-white/70"}>{l.level === "error" ? "✕ " : "› "}{l.message}</p>)}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Browser
/**
 * Browser: pages that allow it show in a frame; the rest as readable text (through Aurora Browser's page service, which
 * never passes on cookies or scripts). Aurora's open_url and read_page tools use the same. Signing in inside the panel,
 * clicking and typing for you, and screenshots need the browser agent (phase 4).
 */
/** A page of this very site loses its own origin in the frame, so it can't reach Aurora AI's storage. */
const sameSite = (u: string) => { try { return new URL(u).host === location.host; } catch { return true; } };
export function BrowserPanel({ url, go }: { url: string; go: (u: string) => void }) {
  const [hist, setHist] = useState<string[]>(url ? [url] : []);
  const [at, setAt] = useState(url ? 0 : -1);
  const [input, setInput] = useState(url);
  const [info, setInfo] = useState<PageInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [n, setN] = useState(0);
  const cur = at >= 0 ? hist[at] : "";
  useEffect(() => { if (url && url !== cur) { setHist((h) => [...h.slice(0, at + 1), url]); setAt((a) => a + 1); } }, [url]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!cur) return;
    setInput(cur); setLoading(true); setInfo(null);
    const ctrl = new AbortController();
    pageInfo(cur, ctrl.signal).then(setInfo).catch((e) => { if (!ctrl.signal.aborted) setInfo({ ok: false, url: cur, error: e instanceof Error ? e.message : "Couldn't open it" }); }).finally(() => setLoading(false));
    return () => ctrl.abort();
  }, [cur, n]);
  const submit = () => {
    let u = input.trim(); if (!u) return;
    if (!/^https?:\/\//i.test(u)) u = /\s/.test(u) || !/\.[a-z]{2,}/i.test(u) ? `https://duckduckgo.com/html/?q=${encodeURIComponent(u)}` : `https://${u}`;
    go(u);
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-1 border-b border-white/10 p-2">
        <button onClick={() => setAt((a) => Math.max(0, a - 1))} disabled={at <= 0} aria-label="Back" className={iconBtn}><ArrowLeft className="h-3.5 w-3.5" /></button>
        <button onClick={() => setAt((a) => Math.min(hist.length - 1, a + 1))} disabled={at >= hist.length - 1} aria-label="Forward" className={iconBtn}><ArrowRight className="h-3.5 w-3.5" /></button>
        <button onClick={() => setN((x) => x + 1)} disabled={!cur} aria-label="Reload" className={iconBtn}><RotateCcw className="h-3.5 w-3.5" /></button>
        <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submit(); }} placeholder="Type an address or search" aria-label="Address" className={`${field} py-1.5 text-xs`} />
        {cur && <a href={cur} target="_blank" rel="noreferrer noopener" aria-label="Open in a new tab" title="Open in a new tab" className={iconBtn}><ExternalLink className="h-3.5 w-3.5" /></a>}
      </div>
      <div className="relative min-h-0 flex-1 overflow-auto">
        {!cur && <Empty icon={<Globe className="h-6 w-6 text-cyan-300" />} title="Aurora’s browser" text="Open a page to look at it with Aurora. She can read public pages for you (ask “read example.com”). Signing in to sites here and letting Aurora click and type for you come with the browser agent." />}
        {loading && <div className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin text-white/60" /></div>}
        {info && !info.ok && <p className="m-3 rounded-xl bg-rose-500/10 p-3 text-xs text-rose-100">{info.error}</p>}
        {info?.ok && info.embeddable && <iframe key={`${cur}-${n}`} title={info.title || cur} src={cur} sandbox={sameSite(cur) ? "allow-scripts allow-forms allow-popups" : "allow-scripts allow-same-origin allow-forms allow-popups"} referrerPolicy="no-referrer" className="h-full min-h-[300px] w-full bg-white" />}
        {info?.ok && !info.embeddable && (
          <article className="space-y-2 p-3 text-sm">
            <p className="rounded-xl bg-white/5 px-3 py-2 text-[11px] text-white/60">{info.siteName || new URL(info.url).hostname} doesn’t allow being shown inside other apps, so here is its text. Screenshots of such pages come with the browser agent.</p>
            <h2 className="text-base font-bold">{info.title}</h2>
            {(info.blocks ?? []).slice(0, 120).map((b, i) => b.t.startsWith("h") ? <h3 key={i} className="pt-2 font-semibold">{b.x}</h3> : b.t === "li" ? <p key={i} className="pl-3 text-white/80">• {b.x}</p> : b.t === "pre" ? <pre key={i} className="overflow-auto rounded-lg bg-black/40 p-2 text-[11px]">{b.x}</pre> : <p key={i} className="text-white/80">{b.x}</p>)}
          </article>
        )}
      </div>
      <PhaseNote phase={4} text="Browser agent: sign in yourself inside the panel (Aurora never asks for or keeps passwords), then let Aurora click, type, scroll and take screenshots, for example to request indexing in Google Search Console. Steps that submit, delete, send or change settings ask you first unless Auto Safe allows them." />
    </div>
  );
}

// ---------------------------------------------------------------- Terminal
/** Terminal: real structure, no made-up output. Commands run once the E2B sandbox is set up (phase 3). */
export function TerminalPanel() {
  const [s, setS] = useState<SandboxStatus>({ state: "unknown" });
  const check = useCallback(async () => { setS({ state: "unknown" }); const { data } = await supabase.auth.getSession(); setS(await sandboxStatus(data.session?.access_token ?? null)); }, []);
  useEffect(() => { void check(); }, [check]);
  const msg = s.state === "unknown" ? "Checking the sandbox…"
    : s.state === "ready" ? "The server has its E2B key. Running commands here is built in phase 3."
    : s.state === "no-key" ? "The sandbox service is there, but the server has no E2B_API_KEY yet."
    : "The terminal sandbox isn't set up yet.";
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-1.5 border-b border-white/10 p-2">
        <TerminalSquare className="h-4 w-4 text-cyan-300" /><span className="text-xs font-semibold">Terminal</span>
        <span className={`ml-1 rounded-full px-2 py-0.5 text-[10px] ${s.state === "ready" ? "bg-emerald-400/15 text-emerald-100" : "bg-white/10 text-white/60"}`}>{s.state === "unknown" ? "Checking" : s.state === "ready" ? "Key set" : "Not set up"}</span>
        <span className="ml-auto flex gap-1">
          <button disabled title="Run (needs the sandbox)" aria-label="Run" className={iconBtn}><Play className="h-3.5 w-3.5" /></button>
          <button disabled title="Stop (needs the sandbox)" aria-label="Stop" className={iconBtn}><Square className="h-3.5 w-3.5" /></button>
          <button disabled title="Restart (needs the sandbox)" aria-label="Restart" className={iconBtn}><RotateCcw className="h-3.5 w-3.5" /></button>
          <button onClick={() => void check()} title="Check again" aria-label="Check again" className={iconBtn}><RefreshCw className="h-3.5 w-3.5" /></button>
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto bg-black/50 p-3 font-mono text-[11px] leading-relaxed text-white/75">
        <p className="text-amber-200">● {msg}</p>
        <p className="mt-2 text-white/50">Nothing has run. Output from your commands will appear here, live, once the sandbox is on.</p>
        <p className="mt-3 text-white/60">Setup (phase 3):</p>
        <ol className="ml-4 list-decimal text-white/60">
          <li>Make an account at e2b.dev and create an API key.</li>
          <li>Add it in Supabase as the Edge Function secret E2B_API_KEY (never in a file or in chat).</li>
          <li>Deploy the aurora-ws-sandbox function.</li>
        </ol>
      </div>
      <div className="flex flex-wrap gap-1 border-t border-white/10 p-2">
        {["npm install", "npm run dev", "npm run build", "python main.py", "pip install -r requirements.txt"].map((c) => <button key={c} disabled className="rounded-full bg-white/10 px-2 py-1 font-mono text-[10px] text-white/50">{c}</button>)}
        <input disabled placeholder="Type a command (needs the sandbox)" aria-label="Command" className={`${field} mt-1 py-1.5 font-mono text-xs`} />
      </div>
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
const Empty = ({ icon, title, text }: { icon: ReactNode; title: string; text: string }) => (
  <div className="flex flex-col items-center gap-2 p-6 text-center">{icon}<p className="text-sm font-semibold">{title}</p><p className="max-w-xs text-xs text-white/60">{text}</p></div>
);
export const PhaseNote = ({ phase, text }: { phase: number; text: string }) => (
  <p className="flex items-start gap-1.5 border-t border-white/10 bg-white/[0.03] px-3 py-2 text-[10px] text-white/50"><Lock className="mt-0.5 h-3 w-3 shrink-0" /><span><b className="text-white/70">Phase {phase}.</b> {text}</span></p>
);
