import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { toast } from "sonner";
import { ArrowLeft, Code2, FileCode, FolderGit2, GitBranch, GitCommit, GitPullRequest, Loader2, Pin, PinOff, Play, Plus, RefreshCw, Rocket, RotateCcw, Search, Send, Square, Trash2, Undo2, Pencil, ExternalLink, LogOut } from "lucide-react";
import AuroraAura from "@/components/AuroraAura";
import { sendChat, NeedPlan } from "../chatApi";
import { canUse, getPlans, hasFeature, usePlans, type PlanId } from "../plans";
import ModelPicker from "../ModelPicker";
import { getCodeModel, setCodeModel, useCodeModel, modelInfo, type ModelId } from "../models";

/** The code model to ask with: the chosen one if the plan includes it, else the best coding model it does include. */
const codeModelNow = (): ModelId => {
  const s = getPlans(), m = getCodeModel();
  return canUse(m, s) ? m : (["vortex", "krypton", "aether"] as ModelId[]).find((x) => canUse(x, s)) ?? "aether";
};
let needPlan: ((why: string, needs?: PlanId) => void) | undefined;
import * as G from "./github";
import { diffLines, diffStats, parseAnswer, stripBlocks, SYSTEM } from "./edits";

type Tab = "chat" | "files" | "changes" | "deploy";
type Line = { role: "user" | "assistant"; content: string; note?: string };
type Work = Record<string, { content: string | null; original: string | null }>;
const CONTEXT_BUDGET = 45_000; // characters of file contents sent with each question
const workKey = (r: string, b: string) => `aura_code_work:${r}:${b}`;
const readWork = (r: string, b: string): Work => { try { return JSON.parse(localStorage.getItem(workKey(r, b)) || "{}"); } catch { return {}; } };
const writeWork = (r: string, b: string, w: Work) => { try { Object.keys(w).length ? localStorage.setItem(workKey(r, b), JSON.stringify(w)) : localStorage.removeItem(workKey(r, b)); } catch { /* full */ } };
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "changes";

const btn = "inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold disabled:opacity-40";
const primary = `${btn} bg-gradient-to-r from-cyan-400 to-fuchsia-500 text-black`;
const ghost = `${btn} bg-white/10 text-white`;
const field = "w-full rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-sm text-white outline-none placeholder:text-white/40 focus:border-cyan-300/70";

/** Aura Code: Aurora reads a GitHub repository, writes the changes, and commits, pushes and deploys them when you say so. */
const AuraCode = ({ onClose, onNeedPlan }: { onClose: () => void; onNeedPlan?: (why: string, needs?: PlanId) => void }) => {
  needPlan = onNeedPlan;
  const plansNow = usePlans();
  const [token, setTok] = useState(G.getToken);
  const [me, setMe] = useState<G.Me | null>(null);
  const [repos, setRepos] = useState<G.Repo[]>([]);
  const [repo, setRepo] = useState<G.Repo | null>(null);
  const [branch, setBranch] = useState("");
  const [branchList, setBranchList] = useState<string[]>([]);
  const [files, setFiles] = useState<string[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [pinned, setPinned] = useState<Record<string, string>>({});
  const [work, setWork] = useState<Work>({});
  const [tab, setTab] = useState<Tab>("chat");
  const [lines, setLines] = useState<Line[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadingRepo, setLoadingRepo] = useState(false);
  const [commitMsg, setCommitMsg] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  // ---------- GitHub sign-in ----------
  const connect = async (t: string) => {
    try { const who = await G.me(t.trim()); G.setToken(t.trim()); setTok(t.trim()); setMe(who); toast.success(`Connected to GitHub as ${who.login}`); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't connect"); }
  };
  useEffect(() => {
    if (!token) return;
    void G.me().then(setMe).catch(() => { G.setToken(""); setTok(""); });
    void G.repos().then(setRepos).catch((e) => toast.error(e.message));
  }, [token]);

  // ---------- repository ----------
  const openRepo = useCallback(async (r: G.Repo, b = r.default_branch) => {
    setLoadingRepo(true);
    try {
      const [t, bl] = await Promise.all([G.tree(r.full_name, b), G.branches(r.full_name)]);
      setRepo(r); setBranch(b); setBranchList(bl); setFiles(t.items.map((i) => i.path)); setTruncated(t.truncated);
      setPinned({}); setWork(readWork(r.full_name, b)); setLines([]); setTab("chat");
      try { localStorage.setItem("aura_code_last", JSON.stringify({ repo: r.full_name, branch: b })); } catch { /* ignore */ }
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't open that repository"); }
    finally { setLoadingRepo(false); }
  }, []);
  useEffect(() => {
    if (!repos.length || repo) return;
    try { const last = JSON.parse(localStorage.getItem("aura_code_last") || "null"); const r = last && repos.find((x) => x.full_name === last.repo); if (r) void openRepo(r, last.branch); } catch { /* ignore */ }
  }, [repos, repo, openRepo]);
  useEffect(() => { if (repo && branch) writeWork(repo.full_name, branch, work); }, [work, repo, branch]);

  /** The file as it is now in this session: the pending change if there is one, otherwise the branch's copy. */
  const current = useCallback(async (path: string): Promise<string | null> => {
    if (path in work) return work[path].content;
    if (path in pinned) return pinned[path];
    return repo ? G.readFile(repo.full_name, path, branch) : null;
  }, [work, pinned, repo, branch]);

  const pin = async (path: string) => {
    const c = await current(path);
    if (c === null) { toast.error(`${path} can't be read here (binary, too big or missing)`); return; }
    setPinned((p) => ({ ...p, [path]: c }));
  };
  const unpin = (path: string) => setPinned((p) => { const n = { ...p }; delete n[path]; return n; });

  const applyEdits = async (edits: { path: string; content: string | null }[]) => {
    const next: Work = { ...work };
    for (const e of edits) {
      const original = e.path in next ? next[e.path].original : files.includes(e.path) ? await G.readFile(repo!.full_name, e.path, branch).catch(() => null) : null;
      if (e.content === original) { delete next[e.path]; continue; }
      next[e.path] = { content: e.content, original };
    }
    setWork(next);
    setPinned((p) => { const n = { ...p }; for (const e of edits) if (e.content !== null && e.path in n) n[e.path] = e.content; return n; });
  };

  // ---------- asking Aurora ----------
  const ask = async (text: string, history: Line[], round = 0) => {
    if (!repo) return;
    setBusy(true);
    const ctrl = new AbortController(); abortRef.current = ctrl;
    const context: { path: string; content: string }[] = []; let used = 0;
    for (const [path, content] of Object.entries({ ...pinned, ...Object.fromEntries(Object.entries(work).filter(([, w]) => w.content !== null).map(([p, w]) => [p, w.content as string])) })) {
      if (used + content.length > CONTEXT_BUDGET) { context.push({ path, content: "(left out: over the size budget. Unpin other files to include it.)" }); continue; }
      context.push({ path, content }); used += content.length;
    }
    const convo = [...history, { role: "user" as const, content: text }];
    setLines([...convo, { role: "assistant", content: "" }]);
    let answer = "";
    try {
      const r = await sendChat([{ role: "system", content: SYSTEM(repo.full_name, branch, files, context, Object.keys(work)) }, ...convo.slice(-12).map((l) => ({ role: l.role, content: l.content }))], { mode: "tool", model: codeModelNow() }, ctrl.signal);
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Aurora said ${r.status}`);
      const rd = r.body!.getReader(), dec = new TextDecoder(); let buf = "";
      for (;;) {
        const { done, value } = await rd.read(); if (done) break;
        buf += dec.decode(value, { stream: true }); let i: number;
        while ((i = buf.indexOf("\n")) !== -1) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
          if (!line.startsWith("data: ") || line.slice(6) === "[DONE]") continue;
          try { const piece = JSON.parse(line.slice(6)).choices?.[0]?.delta?.content; if (piece) { answer += piece; setLines([...convo, { role: "assistant", content: answer }]); } } catch { /* partial */ }
        }
      }
    } catch (e) {
      if (e instanceof NeedPlan && needPlan) needPlan(e.message, e.needs);
      else if (!ctrl.signal.aborted) toast.error(e instanceof Error ? e.message : "Aurora couldn't answer");
    } finally { setBusy(false); abortRef.current = null; }
    if (!answer) { setLines(convo); return; }
    const p = parseAnswer(answer);
    const note = p.edits.length ? `Changed ${p.edits.map((e) => e.path).join(", ")}` : "";
    const done: Line[] = [...convo, { role: "assistant", content: answer, note }];
    setLines(done);
    if (p.edits.length) { await applyEdits(p.edits); if (p.commit) setCommitMsg(p.commit); toast.success(`${p.edits.length} file${p.edits.length === 1 ? "" : "s"} changed. Review them in Changes.`); }
    // Aurora asked to read files: fetch them and carry on, a couple of times at most
    if (p.reads.length && round < 3) {
      const got: string[] = [];
      for (const path of p.reads.slice(0, 5)) {
        const c = await current(path).catch(() => null);
        if (c !== null) { pinned[path] = c; got.push(path); }
      }
      setPinned({ ...pinned });
      await ask(got.length ? `Here ${got.length === 1 ? "is" : "are"} ${got.join(", ")}. Carry on.` : `I couldn't read ${p.reads.join(", ")} (missing, binary or too big). Carry on without ${p.reads.length === 1 ? "it" : "them"}.`, done, round + 1);
    }
  };
  const send = () => { const t = input.trim(); if (!t || busy) return; setInput(""); void ask(t, lines.filter((l) => l.content)); };

  // ---------- commit, push, deploy ----------
  const [target, setTarget] = useState<"same" | "new">("same");
  const [newBranch, setNewBranch] = useState("");
  const [committing, setCommitting] = useState(false);
  const [last, setLast] = useState<{ sha: string; url: string; branch: string } | null>(null);
  const [pr, setPr] = useState<G.PR | null>(null);
  const changed = Object.keys(work);

  const commit = async () => {
    if (!repo || !changed.length) return;
    const to = target === "new" ? (newBranch.trim() || `aura/${slug(commitMsg)}-${Date.now().toString(36)}`) : branch;
    const msg = commitMsg.trim() || `Aura Code: update ${changed.length} file${changed.length === 1 ? "" : "s"}`;
    if (!window.confirm(`Commit ${changed.length} file${changed.length === 1 ? "" : "s"} and push to ${repo.full_name} on branch "${to}"?${to === repo.default_branch ? "\n\nThis is the main branch: hosts like Vercel and Netlify will deploy it." : ""}`)) return;
    setCommitting(true);
    try {
      const res = await G.commitAndPush(repo.full_name, to, branch, changed.map((p) => ({ path: p, content: work[p].content })), msg);
      setLast({ ...res, branch: to }); setPr(null);
      writeWork(repo.full_name, branch, {}); setWork({}); setCommitMsg("");
      toast.success(`Pushed to ${to}`);
      if (to !== branch) { setBranch(to); setBranchList((b) => b.includes(to) ? b : [...b, to]); }
      const t = await G.tree(repo.full_name, to); setFiles(t.items.map((i) => i.path));
      setTab("deploy");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't push"); }
    finally { setCommitting(false); }
  };

  // Aurora AI 4.0: Aura Code and connectors come with Pro and up (the server refuses them below Pro too)
  if (plansNow.mine && !hasFeature("connectors", plansNow)) return (
    <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-3 bg-[#07061a] p-6 text-center text-white">
      <Code2 className="h-8 w-8 text-cyan-300" />
      <h1 className="text-lg font-bold">Aura Code comes with Aurora AI Pro</h1>
      <p className="max-w-sm text-sm text-white/65">Aura Code works on your GitHub repositories. It’s part of Pro, Ultra and Max, with the other connectors.</p>
      <div className="flex gap-2">
        <button onClick={() => onNeedPlan?.("Aura Code and connectors come with Aurora AI Pro and up.", "pro")} className="rounded-full bg-gradient-to-r from-fuchsia-300 to-cyan-300 px-4 py-2 text-sm font-bold text-black">See plans</button>
        <button onClick={onClose} className="rounded-full bg-white/10 px-4 py-2 text-sm">Back</button>
      </div>
    </div>
  );
  if (!token) return <Connect onClose={onClose} onConnect={connect} />;

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-[#07061a] text-white">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(124,58,237,0.25),transparent_60%)]" />
      <header className="safe-area-top relative z-10 flex items-center gap-2 px-3 pt-3">
        <button onClick={onClose} aria-label="Back" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10"><ArrowLeft className="h-4 w-4" /></button>
        <Code2 className="h-5 w-5 text-cyan-300" />
        <h1 className="bg-gradient-to-r from-cyan-300 via-violet-300 to-fuchsia-300 bg-clip-text text-base font-black tracking-[0.2em] text-transparent">AURA CODE</h1>
        <div className="ml-auto flex items-center gap-2 text-[11px] text-white/60">
          {me && <img src={me.avatar_url} alt="" className="h-6 w-6 rounded-full" />}
          <button onClick={() => { if (window.confirm("Disconnect GitHub from Aura Code on this device?")) { G.setToken(""); setTok(""); setRepo(null); } }} aria-label="Disconnect GitHub" className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10"><LogOut className="h-3.5 w-3.5" /></button>
        </div>
      </header>

      <div className="relative z-20 flex flex-wrap items-center gap-2 px-3 py-2">
        <RepoPicker repos={repos} repo={repo} busy={loadingRepo} onPick={(r) => void openRepo(r)} onCreate={async (name, priv) => { try { const r = await G.createRepo(name, priv); setRepos((x) => [r, ...x]); await openRepo(r); toast.success(`Created ${r.full_name}`); } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't create it"); } }} />
        {repo && (
          <label className="flex items-center gap-1 rounded-full bg-white/10 px-2 py-1 text-xs"><GitBranch className="h-3.5 w-3.5" />
            <select value={branch} onChange={(e) => { if (changed.length && !window.confirm("Your uncommitted changes stay saved on this branch. Switch?")) return; void openRepo(repo, e.target.value); }} className="max-w-[9rem] bg-transparent outline-none">
              {branchList.map((b) => <option key={b} value={b} className="bg-[#07061a]">{b}</option>)}
            </select>
          </label>
        )}
      </div>

      {!repo ? (
        <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-sm text-white/70">
          {loadingRepo ? <Loader2 className="h-6 w-6 animate-spin" /> : <><AuroraAura size={110} /><p>Pick a repository, or create a new one, and tell Aurora what to build or fix.</p></>}
        </div>
      ) : (
        <>
          <nav className="relative z-10 flex gap-1 px-3">
            {([["chat", "Aurora", Code2], ["files", `Files (${files.length})`, FileCode], ["changes", `Changes${changed.length ? ` (${changed.length})` : ""}`, GitCommit], ["deploy", "Deploy", Rocket]] as const).map(([k, label, Icon]) => (
              <button key={k} onClick={() => setTab(k)} className={`flex flex-1 items-center justify-center gap-1 rounded-t-xl px-2 py-2 text-xs ${tab === k ? "bg-white/10 font-semibold text-white" : "text-white/50"}`}><Icon className="h-3.5 w-3.5" />{label}</button>
            ))}
          </nav>
          <main className="relative z-10 flex min-h-0 flex-1 flex-col bg-white/[0.04]">
            {tab === "chat" && (
              <ChatTab lines={lines} busy={busy} input={input} setInput={setInput} send={send} stop={() => abortRef.current?.abort()} pinned={Object.keys(pinned)} unpin={unpin}
                repoName={repo.full_name} onReview={() => setTab("changes")} onClear={() => setLines([])} />
            )}
            {tab === "files" && <FilesTab files={files} truncated={truncated} pinned={pinned} work={work} read={current} pin={pin} unpin={unpin}
              save={(path, content) => void applyEdits([{ path, content }])} />}
            {tab === "changes" && (
              <ChangesTab work={work} branch={branch} defaultBranch={repo.default_branch} commitMsg={commitMsg} setCommitMsg={setCommitMsg} target={target} setTarget={setTarget}
                newBranch={newBranch} setNewBranch={setNewBranch} committing={committing} commit={() => void commit()}
                revert={(p) => setWork((w) => { const n = { ...w }; delete n[p]; return n; })} edit={(p, c) => void applyEdits([{ path: p, content: c }])} />
            )}
            {tab === "deploy" && <DeployTab repo={repo} branch={branch} last={last} pr={pr} setPr={setPr} />}
          </main>
        </>
      )}
    </div>
  );
};
export default AuraCode;

// ---------- connect GitHub ----------
const TOKEN_URL = "https://github.com/settings/personal-access-tokens/new?name=Aura%20Code&description=Aurora%20AI%20Aura%20Code&expires_in=90&contents=write&pull_requests=write&actions=write&workflows=write&administration=write&pages=write&deployments=read&metadata=read";
const Connect = ({ onClose, onConnect }: { onClose: () => void; onConnect: (t: string) => Promise<void> }) => {
  const [t, setT] = useState(""); const [busy, setBusy] = useState(false);
  return (
    <div className="fixed inset-0 z-[70] overflow-y-auto bg-[#07061a] text-white">
      <div className="safe-area-top mx-auto flex max-w-md flex-col gap-4 px-5 py-6">
        <button onClick={onClose} className={`${ghost} self-start`}><ArrowLeft className="h-3.5 w-3.5" />Back</button>
        <div className="flex items-center gap-3"><AuroraAura size={64} /><div><h1 className="text-xl font-black tracking-[0.2em]">AURA CODE</h1><p className="text-xs text-white/60">Aurora codes in your GitHub repositories</p></div></div>
        <p className="text-sm text-white/80">Tell Aurora what to build or fix. She reads your repository, writes the changes, and you review them. Then commit, push, open a pull request, merge and deploy, all from here.</p>
        <ol className="list-decimal space-y-2 pl-5 text-sm text-white/80">
          <li><a href={TOKEN_URL} target="_blank" rel="noreferrer" className="text-cyan-300 underline">Create a GitHub token</a> (fine-grained). Choose the repositories Aurora may work on. It needs <b>Contents</b>, <b>Pull requests</b>, <b>Actions</b> and <b>Workflows</b> set to Read and write; <b>Pages</b> and <b>Administration</b> too if you want Aurora to turn on Pages or create repositories.</li>
          <li>Paste it here.</li>
        </ol>
        <input className={field} type="password" value={t} onChange={(e) => setT(e.target.value)} placeholder="github_pat_…" autoComplete="off" />
        <button disabled={!t.trim() || busy} onClick={async () => { setBusy(true); await onConnect(t); setBusy(false); }} className={primary}>{busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Connect GitHub</button>
        <p className="text-[11px] leading-relaxed text-white/50">Your token stays on this device and is only sent to GitHub. Aurora sees the files you work on (they go to Primegram’s servers and the AI services that answer), never the token. Nothing is committed or pushed until you press the button. You can disconnect any time, and revoke the token on GitHub.</p>
      </div>
    </div>
  );
};

const RepoPicker = ({ repos, repo, busy, onPick, onCreate }: { repos: G.Repo[]; repo: G.Repo | null; busy: boolean; onPick: (r: G.Repo) => void; onCreate: (name: string, priv: boolean) => Promise<void> }) => {
  const [open, setOpen] = useState(false); const [q, setQ] = useState(""); const [name, setName] = useState(""); const [priv, setPriv] = useState(true);
  const shown = repos.filter((r) => r.full_name.toLowerCase().includes(q.toLowerCase())).slice(0, 60);
  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} className={`${ghost} max-w-[15rem]`}><FolderGit2 className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{repo ? repo.full_name : "Choose a repository"}</span>{busy && <Loader2 className="h-3 w-3 animate-spin" />}</button>
      {open && (
        <div className="absolute left-0 top-9 z-30 w-[min(22rem,90vw)] rounded-2xl border border-white/15 bg-[#120f2e] p-2 shadow-2xl">
          <input autoFocus className={field} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your repositories" />
          <ul className="mt-2 max-h-72 overflow-y-auto">
            {shown.map((r) => (
              <li key={r.full_name}><button onClick={() => { setOpen(false); onPick(r); }} className="w-full rounded-xl px-2 py-2 text-left text-sm hover:bg-white/10">
                <span className="block truncate font-semibold">{r.full_name}</span>
                <span className="block truncate text-[11px] text-white/50">{r.private ? "Private" : "Public"}{r.permissions?.push === false ? " · read only" : ""}{r.description ? ` · ${r.description}` : ""}</span>
              </button></li>
            ))}
            {!shown.length && <li className="px-2 py-3 text-xs text-white/50">No repositories found. Check which ones your token can use.</li>}
          </ul>
          <div className="mt-2 border-t border-white/10 pt-2">
            <p className="mb-1 text-[11px] text-white/60">New repository</p>
            <div className="flex gap-2"><input className={field} value={name} onChange={(e) => setName(e.target.value.replace(/[^A-Za-z0-9._-]/g, "-"))} placeholder="my-new-app" />
              <button disabled={!name} onClick={async () => { await onCreate(name, priv); setOpen(false); setName(""); }} className={primary}><Plus className="h-3.5 w-3.5" />Create</button></div>
            <label className="mt-1 flex items-center gap-2 text-[11px] text-white/60"><input type="checkbox" checked={priv} onChange={(e) => setPriv(e.target.checked)} />Private</label>
          </div>
        </div>
      )}
    </div>
  );
};

const ChatTab = ({ lines, busy, input, setInput, send, stop, pinned, unpin, repoName, onReview, onClear }: {
  lines: Line[]; busy: boolean; input: string; setInput: (s: string) => void; send: () => void; stop: () => void; pinned: string[]; unpin: (p: string) => void; repoName: string; onReview: () => void; onClear: () => void;
}) => {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [lines]);
  return (
    <>
      <div className="flex-1 space-y-3 overflow-y-auto px-3 py-3">
        {!lines.length && (
          <div className="flex flex-col items-center gap-2 py-6 text-center text-sm text-white/70">
            <AuroraAura size={90} />
            <p>What should Aurora do in <b>{repoName}</b>?</p>
            <div className="flex flex-wrap justify-center gap-2">
              {["Explain how this project is organised", "Find and fix bugs in the main page", "Add a dark mode toggle", "Write a README for this project"].map((s) => (
                <button key={s} onClick={() => setInput(s)} className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs">{s}</button>
              ))}
            </div>
          </div>
        )}
        {lines.map((l, i) => (
          <div key={i} className={`flex ${l.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[92%] rounded-2xl px-3 py-2 text-sm aurora-glass ${l.role === "user" ? "aurora-glass-user" : ""}`}>
              {l.role === "assistant" ? (
                l.content ? <div className="prose prose-sm prose-invert max-w-none break-words"><ReactMarkdown>{stripBlocks(l.content) || (busy && i === lines.length - 1 ? "Writing code…" : "")}</ReactMarkdown></div> : <span className="flex items-center gap-2 text-white/70"><Loader2 className="h-4 w-4 animate-spin" />Thinking…</span>
              ) : l.content}
              {l.note && <button onClick={onReview} className="mt-2 flex items-center gap-1 rounded-lg bg-cyan-400/15 px-2 py-1 text-left text-[11px] text-cyan-200"><GitCommit className="h-3 w-3 shrink-0" />{l.note} · Review</button>}
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      <div className="flex items-center gap-2 px-3 pb-1 text-[10px] text-white/50"><CodeModel /></div>
      {pinned.length > 0 && (
        <div className="flex gap-1 overflow-x-auto px-3 pb-1">
          {pinned.map((p) => <button key={p} onClick={() => unpin(p)} className="flex shrink-0 items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-white/70"><Pin className="h-2.5 w-2.5" />{p.split("/").pop()} ×</button>)}
        </div>
      )}
      <div className="safe-area-bottom flex items-end gap-2 px-3 pb-3 pt-1">
        {lines.length > 0 && !busy && <button onClick={onClear} aria-label="New conversation" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10"><RotateCcw className="h-4 w-4" /></button>}
        <textarea value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send(); }} rows={2} placeholder="Describe a change, a feature or a bug…" className={`${field} resize-none`} />
        {busy ? <button onClick={stop} aria-label="Stop" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15"><Square className="h-4 w-4" /></button>
          : <button onClick={send} disabled={!input.trim()} aria-label="Send" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-cyan-400 to-fuchsia-500 text-black disabled:opacity-40"><Send className="h-4 w-4" /></button>}
      </div>
    </>
  );
};

/** Aura Code's own model choice (Vortex-Coder unless changed), kept apart from the chat's. */
const CodeModel = () => {
  const chosen = useCodeModel(); usePlans();
  const m = codeModelNow() === chosen ? chosen : codeModelNow();
  return <><ModelPicker value={m} onChange={setCodeModel} guest={false} onNeedPlan={(w, n) => needPlan?.(w, n)} compact label="Aura Code model" /><span className="truncate">{modelInfo(m).tagline}</span></>;
};

const FilesTab = ({ files, truncated, pinned, work, read, pin, unpin, save }: {
  files: string[]; truncated: boolean; pinned: Record<string, string>; work: Work; read: (p: string) => Promise<string | null>; pin: (p: string) => Promise<void>; unpin: (p: string) => void; save: (p: string, c: string | null) => void;
}) => {
  const [q, setQ] = useState(""); const [open, setOpen] = useState<{ path: string; content: string | null } | null>(null); const [editing, setEditing] = useState(false); const [draft, setDraft] = useState("");
  const all = useMemo(() => [...new Set([...files, ...Object.keys(work).filter((p) => work[p].content !== null)])].sort(), [files, work]);
  const shown = all.filter((f) => f.toLowerCase().includes(q.toLowerCase())).slice(0, 300);
  if (open) return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2">
        <button onClick={() => { setOpen(null); setEditing(false); }} className={ghost}><ArrowLeft className="h-3.5 w-3.5" /></button>
        <span className="min-w-0 flex-1 truncate font-mono text-xs">{open.path}</span>
        {open.content !== null && (open.path in pinned ? <button onClick={() => unpin(open.path)} className={ghost}><PinOff className="h-3.5 w-3.5" />Unpin</button> : <button onClick={() => void pin(open.path)} className={ghost}><Pin className="h-3.5 w-3.5" />Show Aurora</button>)}
        {open.content !== null && !editing && <button onClick={() => { setDraft(open.content ?? ""); setEditing(true); }} className={ghost}><Pencil className="h-3.5 w-3.5" />Edit</button>}
        {editing && <button onClick={() => { save(open.path, draft); setOpen({ ...open, content: draft }); setEditing(false); toast.success("Saved to Changes"); }} className={primary}>Save</button>}
        <button onClick={() => { if (window.confirm(`Delete ${open.path}? You can undo it in Changes.`)) { save(open.path, null); setOpen(null); } }} className={ghost} aria-label="Delete file"><Trash2 className="h-3.5 w-3.5" /></button>
      </div>
      {editing ? <textarea value={draft} onChange={(e) => setDraft(e.target.value)} spellCheck={false} className="min-h-0 flex-1 resize-none bg-black/30 p-3 font-mono text-[12px] text-white outline-none" />
        : <pre className="min-h-0 flex-1 overflow-auto bg-black/30 p-3 font-mono text-[12px] leading-relaxed text-white/90">{open.content ?? "This file can't be shown here (binary or over 1 MB)."}</pre>}
    </div>
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 px-3 py-2"><Search className="h-4 w-4 text-white/50" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a file" className={field} />
        <button onClick={() => { const p = window.prompt("New file path, e.g. src/hello.ts"); if (p) { save(p.replace(/^\/+/, ""), ""); setOpen({ path: p.replace(/^\/+/, ""), content: "" }); setDraft(""); setEditing(true); } }} className={ghost} aria-label="New file"><Plus className="h-3.5 w-3.5" /></button></div>
      {truncated && <p className="px-3 text-[11px] text-amber-300">This repository is very large; GitHub only listed part of it.</p>}
      <p className="px-3 pb-1 text-[11px] text-white/50">Tap a file to read it. “Show Aurora” adds it to what she reads with your next question.</p>
      <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {shown.map((f) => (
          <li key={f}><button onClick={async () => setOpen({ path: f, content: await read(f).catch(() => null) })} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left font-mono text-[12px] hover:bg-white/10">
            <FileCode className="h-3.5 w-3.5 shrink-0 text-white/40" /><span className="min-w-0 flex-1 truncate">{f}</span>
            {f in work && <span className="rounded bg-amber-400/20 px-1 text-[10px] text-amber-200">{work[f].content === null ? "deleted" : work[f].original === null ? "new" : "changed"}</span>}
            {f in pinned && <Pin className="h-3 w-3 text-cyan-300" />}
          </button></li>
        ))}
        {all.length > shown.length && <li className="px-2 py-2 text-[11px] text-white/40">{all.length - shown.length} more. Search to find them.</li>}
      </ul>
    </div>
  );
};

const ChangesTab = ({ work, branch, defaultBranch, commitMsg, setCommitMsg, target, setTarget, newBranch, setNewBranch, committing, commit, revert, edit }: {
  work: Work; branch: string; defaultBranch: string; commitMsg: string; setCommitMsg: (s: string) => void; target: "same" | "new"; setTarget: (t: "same" | "new") => void;
  newBranch: string; setNewBranch: (s: string) => void; committing: boolean; commit: () => void; revert: (p: string) => void; edit: (p: string, c: string) => void;
}) => {
  const paths = Object.keys(work).sort();
  const [openPath, setOpenPath] = useState<string | null>(null);
  if (!paths.length) return <div className="flex flex-1 items-center justify-center px-6 text-center text-sm text-white/60">No changes yet. Ask Aurora to change something, or edit a file yourself.</div>;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-3">
        {paths.map((p) => {
          const w = work[p]; const d = diffLines(w.original ?? "", w.content ?? ""); const s = diffStats(d);
          return (
            <li key={p} className="rounded-xl bg-white/5">
              <div className="flex items-center gap-2 px-3 py-2">
                <button onClick={() => setOpenPath(openPath === p ? null : p)} className="min-w-0 flex-1 truncate text-left font-mono text-[12px]">{p}</button>
                <span className="text-[11px]"><span className="text-emerald-300">+{s.add}</span> <span className="text-rose-300">−{s.del}</span></span>
                <span className="rounded bg-white/10 px-1 text-[10px]">{w.content === null ? "delete" : w.original === null ? "new" : "edit"}</span>
                <button onClick={() => revert(p)} aria-label={`Undo changes to ${p}`} className="text-white/60"><Undo2 className="h-3.5 w-3.5" /></button>
              </div>
              {openPath === p && (
                <div className="max-h-96 overflow-auto border-t border-white/10 font-mono text-[11px] leading-relaxed">
                  {d.filter((l, i) => l.kind !== "same" || d.slice(Math.max(0, i - 2), i + 3).some((x) => x.kind !== "same")).slice(0, 800).map((l, i) => (
                    <div key={i} className={`whitespace-pre-wrap px-3 ${l.kind === "add" ? "bg-emerald-500/15 text-emerald-100" : l.kind === "del" ? "bg-rose-500/15 text-rose-100" : "text-white/50"}`}>{l.kind === "add" ? "+ " : l.kind === "del" ? "− " : "  "}{l.text}</div>
                  ))}
                  {w.content !== null && <button onClick={() => { const c = window.prompt("Edit isn't comfortable here on a phone; use Files → Edit for long changes. Replace the whole file with:", w.content ?? ""); if (c !== null) edit(p, c); }} className="m-2 text-[11px] text-cyan-300 underline">Edit by hand</button>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <div className="safe-area-bottom space-y-2 border-t border-white/10 px-3 pb-3 pt-2">
        <input className={field} value={commitMsg} onChange={(e) => setCommitMsg(e.target.value)} placeholder="Commit message" maxLength={300} />
        <div className="flex flex-wrap gap-3 text-xs">
          <label className="flex items-center gap-1"><input type="radio" checked={target === "same"} onChange={() => setTarget("same")} />Push to <b>{branch}</b>{branch === defaultBranch && <span className="text-amber-300"> (main, deploys)</span>}</label>
          <label className="flex items-center gap-1"><input type="radio" checked={target === "new"} onChange={() => setTarget("new")} />New branch</label>
        </div>
        {target === "new" && <input className={field} value={newBranch} onChange={(e) => setNewBranch(e.target.value.replace(/[^A-Za-z0-9._/-]/g, "-"))} placeholder="aura/my-change (leave empty for a name)" />}
        <button onClick={commit} disabled={committing} className={`${primary} w-full py-2.5`}>{committing ? <Loader2 className="h-4 w-4 animate-spin" /> : <GitCommit className="h-4 w-4" />}Commit & push {paths.length} file{paths.length === 1 ? "" : "s"}</button>
      </div>
    </div>
  );
};

const DeployTab = ({ repo, branch, last, pr, setPr }: { repo: G.Repo; branch: string; last: { sha: string; url: string; branch: string } | null; pr: G.PR | null; setPr: (p: G.PR | null) => void }) => {
  const [flows, setFlows] = useState<G.Workflow[]>([]);
  const [runs, setRuns] = useState<G.Run[]>([]);
  const [deps, setDeps] = useState<{ environment: string; state: string; url: string | null }[]>([]);
  const [pages, setPages] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [shaToWatch, setSha] = useState<string | null>(last?.sha ?? null);
  const refresh = useCallback(async () => {
    const [f, r, p] = await Promise.all([G.workflows(repo.full_name).catch(() => []), G.runs(repo.full_name).catch(() => []), G.pagesUrl(repo.full_name)]);
    setFlows(f); setRuns(r); setPages(p);
    if (shaToWatch) setDeps(await G.deploymentsFor(repo.full_name, shaToWatch).catch(() => []));
  }, [repo.full_name, shaToWatch]);
  useEffect(() => { void refresh(); const t = setInterval(() => void refresh(), 15000); return () => clearInterval(t); }, [refresh]);
  const onMain = branch === repo.default_branch;
  const doing = async (label: string, f: () => Promise<void>) => { setBusy(label); try { await f(); } catch (e) { toast.error(e instanceof Error ? e.message : "That didn't work"); } finally { setBusy(""); void refresh(); } };

  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 py-3 text-sm">
      {last && <a href={last.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-xl bg-emerald-500/15 px-3 py-2 text-xs text-emerald-100"><GitCommit className="h-4 w-4" />Pushed {last.sha.slice(0, 7)} to {last.branch}<ExternalLink className="ml-auto h-3.5 w-3.5" /></a>}

      {!onMain && (
        <section className="space-y-2 rounded-xl bg-white/5 p-3">
          <h3 className="flex items-center gap-1 text-xs font-semibold"><GitPullRequest className="h-4 w-4" />Pull request: {branch} → {repo.default_branch}</h3>
          {!pr ? <button disabled={!!busy} onClick={() => void doing("pr", async () => { setPr(await G.openPR(repo.full_name, branch, repo.default_branch, window.prompt("Pull request title", last ? `Aura Code: changes on ${branch}` : branch) || branch, "Made with Aura Code in Aurora AI.")); toast.success("Pull request open"); })} className={primary}>{busy === "pr" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Open pull request</button>
            : <div className="flex flex-wrap items-center gap-2">
                <a href={pr.html_url} target="_blank" rel="noreferrer" className={ghost}>#{pr.number}<ExternalLink className="h-3 w-3" /></a>
                <button disabled={!!busy} onClick={() => { if (window.confirm(`Merge #${pr.number} into ${repo.default_branch}? Hosts like Vercel and Netlify will deploy it.`)) void doing("merge", async () => { const m = await G.mergePR(repo.full_name, pr.number); if (!m.merged) throw new Error(m.message); setSha(m.sha); setPr({ ...pr, merged: true }); toast.success(`Merged into ${repo.default_branch}`); }); }} className={primary}>{busy === "merge" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}<Rocket className="h-3.5 w-3.5" />Merge & deploy</button>
              </div>}
        </section>
      )}

      <section className="space-y-2 rounded-xl bg-white/5 p-3">
        <h3 className="flex items-center justify-between text-xs font-semibold"><span className="flex items-center gap-1"><Rocket className="h-4 w-4" />Deployments</span><button onClick={() => void refresh()} aria-label="Refresh"><RefreshCw className="h-3.5 w-3.5" /></button></h3>
        {deps.length ? deps.map((d, i) => <div key={i} className="flex items-center gap-2 text-xs"><span className={`h-2 w-2 rounded-full ${d.state === "success" ? "bg-emerald-400" : d.state === "failure" || d.state === "error" ? "bg-rose-400" : "bg-amber-300 animate-pulse"}`} />{d.environment}: {d.state}{d.url && <a href={d.url} target="_blank" rel="noreferrer" className="ml-auto text-cyan-300 underline">Open</a>}</div>)
          : <p className="text-[11px] text-white/50">{shaToWatch ? "Waiting for a host to report a deployment of this commit. Vercel, Netlify and GitHub Pages report here when they're connected to the repository." : "Push to the main branch (or merge a pull request) to deploy. Hosts connected to the repository deploy it by themselves."}</p>}
        {pages ? <a href={pages} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-cyan-300 underline">GitHub Pages: {pages}<ExternalLink className="h-3 w-3" /></a>
          : <button disabled={!!busy} onClick={() => { if (window.confirm(`Publish ${repo.full_name} with GitHub Pages from the ${repo.default_branch} branch?`)) void doing("pages", async () => { const p = await G.enablePages(repo.full_name, repo.default_branch); setPages(p.html_url); toast.success("GitHub Pages is on. The first deploy takes a minute."); }); }} className={ghost}>{busy === "pages" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Publish with GitHub Pages</button>}
      </section>

      <section className="space-y-2 rounded-xl bg-white/5 p-3">
        <h3 className="flex items-center gap-1 text-xs font-semibold"><Play className="h-4 w-4" />GitHub Actions</h3>
        {flows.length ? flows.map((w) => (
          <div key={w.id} className="flex items-center gap-2 text-xs"><span className="min-w-0 flex-1 truncate">{w.name}</span>
            <button disabled={!!busy} onClick={() => void doing(`run${w.id}`, async () => { if (!(await G.dispatchable(repo.full_name, w, branch))) throw new Error(`“${w.name}” can't be started by hand (it has no workflow_dispatch trigger).`); await G.runWorkflow(repo.full_name, w.id, branch); toast.success(`Started ${w.name} on ${branch}`); })} className={ghost}>{busy === `run${w.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}Run</button></div>
        )) : <p className="text-[11px] text-white/50">No workflows in this repository. Ask Aurora to add one (for example, to test and deploy on every push).</p>}
        {runs.length > 0 && <ul className="space-y-1 border-t border-white/10 pt-2">
          {runs.map((r) => <li key={r.id}><a href={r.html_url} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-[11px] text-white/80">
            <span className={`h-2 w-2 shrink-0 rounded-full ${r.status !== "completed" ? "bg-amber-300 animate-pulse" : r.conclusion === "success" ? "bg-emerald-400" : "bg-rose-400"}`} />
            <span className="min-w-0 flex-1 truncate">{r.name} · {r.head_branch}</span><span className="text-white/40">{r.status === "completed" ? r.conclusion : r.status}</span></a></li>)}
        </ul>}
      </section>
    </div>
  );
};
