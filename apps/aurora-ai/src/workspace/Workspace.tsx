import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useDragControls } from "framer-motion";
import { toast } from "sonner";
import { ArrowLeft, Brain, ChevronDown, Code2, FileCode, FolderKanban, Gauge, Globe, Loader2, MessageSquarePlus, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, Pencil, Maximize2, Minimize2, Plug, Plus, Settings as Cog, ShieldCheck, Sparkles, TerminalSquare, Trash2, X, MonitorPlay, Undo2, Lock } from "lucide-react";
import AuroraAura from "@/components/AuroraAura";
import { NeedPlan } from "@/app/chatApi";
import ModelPicker from "@/app/ModelPicker";
import { canUse, getPlans, hasFeature, usePlans, type PlanId } from "@/app/plans";
import { getCodeModel, modelInfo, setCodeModel, useCodeModel, type ModelId } from "@/app/models";
import * as S from "./store";
import type { Chat, Pending, Project, ToolRun, WsMsg } from "./store";
import { runAgentTurn, previewErrors, compact as compactChat, buildRequest, type AskAnswer } from "./agent";
import { buildContext, buildIndex, mentionsIn, readLine, CONTEXT_MAX_TOKENS, AUTO_COMPACT_AT, WARN_AT, fmtTokens, tokensOf } from "./context";
import { isEnvFile, safePath } from "./tools";
import { looksLikeText, MAX_FILE_BYTES, needsSandbox, previewEntry, secretsIn } from "./files";
import { syncToSandbox } from "./sandboxSync";
import { terminalFor } from "./sandbox";
import { MODES, type Mode } from "./permissions";
import { BUILTINS, customCommands, helpText, parse as parseCommand, PROMPTS } from "./commands";
import FilesPanel from "./ui/FilesPanel";
import ChatPane from "./ui/ChatPane";
import { BrowserPanel, ConnectorsPanel, ContextPanel, PreviewPanel, TerminalPanel } from "./ui/Panels";
import { PermissionDialog, SettingsSheet } from "./ui/Dialogs";
import { field, ghost, iconBtn, primary, timeAgo } from "./ui/kit";

/**
 * Aurora Workspace: a coding workspace inside Aurora AI, like Claude Code or Cursor. Projects and chats on the left,
 * Aurora in the middle, and a side panel (Files, Preview, Browser, Terminal, Connectors, Context) on the right, which
 * becomes a sheet that slides up on phones. Phase 1: files, editor, permissions and context. GitHub (phase 2), the
 * terminal sandbox (phase 3), the browser agent (phase 4) and connectors (phase 5) have their tabs ready and say what
 * they need, without pretending to run.
 */
type RightTab = "files" | "preview" | "browser" | "terminal" | "connectors" | "context";
const TABS: { id: RightTab; name: string; icon: typeof FileCode }[] = [
  { id: "files", name: "Files", icon: FileCode }, { id: "preview", name: "Preview", icon: MonitorPlay }, { id: "browser", name: "Browser", icon: Globe },
  { id: "terminal", name: "Terminal", icon: TerminalSquare }, { id: "connectors", name: "Connectors", icon: Plug }, { id: "context", name: "Context", icon: Gauge },
];
const TEMPLATES: Record<string, { name: string; files: Record<string, string> }> = {
  blank: { name: "Blank", files: {} },
  site: { name: "Static website", files: {
    "index.html": `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1" />\n  <title>My site</title>\n  <link rel="stylesheet" href="style.css" />\n</head>\n<body>\n  <main>\n    <h1>Hello from Aurora Workspace</h1>\n    <p>Ask Aurora to turn this into anything.</p>\n    <button id="hi">Say hi</button>\n  </main>\n  <script src="app.js"></script>\n</body>\n</html>\n`,
    "style.css": `body { margin: 0; min-height: 100vh; display: grid; place-items: center; font-family: system-ui, sans-serif; background: #07061a; color: #fff; }\nmain { text-align: center; }\nbutton { border: 0; border-radius: 999px; padding: .6rem 1.2rem; font-weight: 700; background: linear-gradient(90deg, #22d3ee, #d946ef); }\n`,
    "app.js": `document.getElementById("hi").addEventListener("click", () => {\n  console.log("Hi!");\n  alert("Hi from your new site");\n});\n`,
  } },
};
const codeModelNow = (): ModelId => {
  const s = getPlans(), m = getCodeModel();
  return canUse(m, s) ? m : (["vortex", "krypton", "aether"] as ModelId[]).find((x) => canUse(x, s)) ?? "aether";
};
const useMedia = (q: string) => {
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => { const mq = window.matchMedia(q); const f = () => setM(mq.matches); mq.addEventListener("change", f); return () => mq.removeEventListener("change", f); }, [q]);
  return m;
};
const newChat = (pid: string): Chat => ({ id: crypto.randomUUID(), project_id: pid, title: "New chat", messages: [], summary: "", pinned: [], updated_at: new Date().toISOString() });
const errText = (e: unknown) => e instanceof Error ? e.message : String(e);

export default function Workspace({ onClose, onNeedPlan, onOpenConnectors, onOpenAuraCode }: { onClose: () => void; onNeedPlan?: (why: string, needs?: PlanId) => void; onOpenConnectors: () => void; onOpenAuraCode: () => void }) {
  const plans = usePlans();
  const locked = !!plans.mine && !hasFeature("connectors", plans);
  const where = S.useStorageWhere();
  const narrow = useMedia("(max-width: 1023px)");

  const [projects, setProjects] = useState<Project[] | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [saved, setSaved] = useState<Map<string, string>>(new Map());
  const [folders, setFolders] = useState<string[]>([]);
  const [pending, setPendingRaw] = useState<Record<string, Pending>>({});
  const [chats, setChats] = useState<Chat[]>([]);
  const [chat, setChat] = useState<Chat | null>(null);
  const [rules, setRules] = useState<string[]>([]);
  const [activity, setActivity] = useState<S.Activity[]>([]);
  const [loadingProject, setLoadingProject] = useState(false);
  const [tabs, setTabs] = useState<string[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [buffers, setBuffers] = useState<Record<string, string>>({});
  const [reviewing, setReviewing] = useState(false);
  const [tab, setTab] = useState<RightTab>("files");
  const [rightW, setRightW] = useState(() => Number(localStorage.getItem("aurora_ws_right")) || 560);
  const [rightOpen, setRightOpen] = useState(true);
  const [leftOpen, setLeftOpen] = useState(true);
  const [sheet, setSheet] = useState(false);
  // full screen: the side panel (Preview, Browser, Terminal, Files and the rest) fills the whole screen, in the browser's
  // own full screen where it has one (iPhones don't, so there it fills the app's window)
  const [full, setFull] = useState(false);
  const toggleFull = () => {
    if (full) { setFull(false); if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); return; }
    setFull(true); void document.documentElement.requestFullscreen?.().catch(() => {});
  };
  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.fullscreenElement) setFull(false); };
    const onFs = () => { if (!document.fullscreenElement) setFull(false); };
    window.addEventListener("keydown", onKey); document.addEventListener("fullscreenchange", onFs);
    return () => { window.removeEventListener("keydown", onKey); document.removeEventListener("fullscreenchange", onFs); };
  }, [full]);
  const [drawer, setDrawer] = useState(false);
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState<string | null>(null); // the file Aurora wrote last: the Preview shows its project
  useEffect(() => { setFocus(null); }, [project?.id]);
  const [stopped, setStopped] = useState(false);
  const [asking, setAsking] = useState<{ run: ToolRun; resolve: (a: AskAnswer) => void } | null>(null);
  const [browserUrl, setBrowserUrl] = useState("");
  const [settings, setSettings] = useState(false);
  const [creating, setCreating] = useState(false);
  const [compacting, setCompacting] = useState(false);
  const [autoCompact, setAutoCompactRaw] = useState(() => localStorage.getItem("aurora_ws_autocompact") !== "off");
  const [undo, setUndo] = useState<{ path: string; before: string | null }[]>([]);
  // 3.8: Plan mode (like Claude Code's): Aurora only reads and plans until "Build it"
  const [planMode, setPlanModeRaw] = useState(() => sessionStorage.getItem("aurora_ws_plan") === "on");
  const setPlanMode = (v: boolean) => { setPlanModeRaw(v); try { sessionStorage.setItem("aurora_ws_plan", v ? "on" : "off"); } catch { /* private browsing */ } };
  const abortRef = useRef<AbortController | null>(null);
  // the sheet on phones is dragged only from its handle, so scrolling inside it still works
  const sheetDrag = useDragControls();
  const model = useCodeModel(); usePlans();
  const modelNow = codeModelNow() === model ? model : codeModelNow();

  // the newest values, for the agent's loop (which runs across many renders)
  const ref = useRef({ saved, pending, folders, project, chat });
  ref.current = { saved, pending, folders, project, chat };
  const setPending = useCallback((next: Record<string, Pending>) => { setPendingRaw(next); ref.current.pending = next; if (ref.current.project) S.savePending(ref.current.project.id, next); }, []);
  const setAutoCompact = (v: boolean) => { setAutoCompactRaw(v); localStorage.setItem("aurora_ws_autocompact", v ? "on" : "off"); };

  /** The files as Aurora sees them: saved, with her pending changes on top. */
  const viewOf = (s: Map<string, string>, p: Record<string, Pending>) => {
    const v = new Map(s);
    for (const [path, x] of Object.entries(p)) { if (x.proposed === null) v.delete(path); else v.set(path, x.proposed); }
    return v;
  };
  const view = useMemo(() => viewOf(saved, pending), [saved, pending]);
  const deferredView = useDeferredValue(view);
  const index = useMemo(() => buildIndex([...deferredView].map(([path, content]) => ({ path, content }))), [deferredView]);
  const indexRef = useRef(index); indexRef.current = index;
  const note = (kind: string, detail: string) => {
    const pid = ref.current.project?.id; if (!pid) return;
    setActivity((a) => [{ id: crypto.randomUUID(), kind, detail, created_at: new Date().toISOString() }, ...a].slice(0, 200));
    void S.logActivity(pid, kind, detail);
  };

  // ---------- projects ----------
  const loadProjects = useCallback(async () => {
    try { const list = await S.listProjects(); setProjects(list); return list; } catch (e) { toast.error(errText(e)); setProjects([]); return []; }
  }, []);
  const openProject = useCallback(async (p: Project) => {
    setLoadingProject(true);
    try {
      const [files, cs, rs, act] = await Promise.all([S.listFiles(p.id), S.listChats(p.id), S.listRules(p.id), S.listActivity(p.id).catch(() => [])]);
      setProject(p);
      setSaved(new Map(files.filter((f) => f.kind === "file").map((f) => [f.path, f.content])));
      setFolders(files.filter((f) => f.kind === "folder").map((f) => f.path));
      setPendingRaw(S.loadPending(p.id));
      setChats(cs); setChat(cs[0] ?? newChat(p.id)); setRules(rs); setActivity(act);
      setTabs([]); setActive(null); setBuffers({}); setReviewing(false); setUndo([]); setStopped(false);
      localStorage.setItem("aurora_ws_last", p.id);
    } catch (e) { toast.error(errText(e)); } finally { setLoadingProject(false); }
  }, []);
  useEffect(() => {
    void loadProjects().then((list) => {
      const last = localStorage.getItem("aurora_ws_last");
      const p = list.find((x) => x.id === last) ?? list[0];
      if (p) void openProject(p);
    });
  }, [loadProjects, openProject]);

  const createProject = async (name: string, template: string) => {
    try {
      const p = await S.createProject(name.trim().slice(0, 80) || "My project");
      const files = { "AURORA.md": S.AURORA_MD(p.name), ...TEMPLATES[template]?.files };
      await S.saveFiles(p.id, Object.entries(files).map(([path, content]) => ({ path, content })));
      void S.logActivity(p.id, "project", `Made the project ${p.name}`);
      setProjects((l) => [p, ...(l ?? [])]); setCreating(false); setDrawer(false);
      await openProject(p);
      setTabs(["AURORA.md"]); setActive(template === "site" ? "index.html" : "AURORA.md"); if (template === "site") setTabs(["AURORA.md", "index.html"]);
    } catch (e) { toast.error(errText(e)); }
  };
  const deleteProject = async () => {
    if (!project || !window.confirm(`Delete “${project.name}” with all its files and chats? This can't be undone.`)) return;
    try { await S.deleteProject(project.id); S.savePending(project.id, {}); setSettings(false); setProject(null); const list = await loadProjects(); if (list[0]) void openProject(list[0]); toast.success("Project deleted"); }
    catch (e) { toast.error(errText(e)); }
  };
  const renameProject = async () => {
    if (!project) return; const n = window.prompt("Project name", project.name)?.trim(); if (!n || n === project.name) return;
    try { await S.updateProject(project.id, { name: n.slice(0, 80) }); const p = { ...project, name: n.slice(0, 80) }; setProject(p); setProjects((l) => l?.map((x) => x.id === p.id ? p : x) ?? null); } catch (e) { toast.error(errText(e)); }
  };
  const setMode = async (m: Mode) => {
    if (!project) return;
    const p = { ...project, permission_mode: m }; setProject(p);
    try { await S.updateProject(project.id, { permission_mode: m }); note("mode", `Permission mode: ${MODES.find((x) => x.id === m)?.name}`); } catch (e) { toast.error(errText(e)); }
  };

  // ---------- files ----------
  const guard = (path: string, content: string): boolean => {
    if (isEnvFile(path)) { toast.error(`${path} would hold secrets, so the Workspace doesn't keep it. Put secrets in your host's settings or Supabase secrets, and note their names in AURORA.md.`); return false; }
    const found = secretsIn(content);
    if (found.length && !window.confirm(`This looks like it contains ${found.join(" and ")}. Secrets shouldn't be kept in project files (they could end up on GitHub). Save anyway?`)) return false;
    return true;
  };
  const saveFile = async (path: string, quiet = false) => {
    if (!project) return;
    const content = buffers[path] ?? saved.get(path) ?? "";
    if (!guard(path, content)) return;
    try {
      await S.saveFiles(project.id, [{ path, content }]);
      setSaved((m) => new Map(m).set(path, content)); ref.current.saved = new Map(ref.current.saved).set(path, content);
      setBuffers((b) => { const n = { ...b }; if (n[path] === content) delete n[path]; return n; });
      if (!quiet) note("saved", `Saved ${path}`);
      void syncToSandbox(project.id, [{ path, content }]);
    } catch (e) { toast.error(errText(e)); }
  };
  // edits in the editor save themselves a moment after typing stops (Ctrl+S still saves at once). A file that looks like
  // it holds a secret waits for Ctrl+S, which asks first.
  useEffect(() => {
    if (!project) return;
    const dirty = Object.entries(buffers).filter(([p, v]) => v !== saved.get(p) && !isEnvFile(p) && !secretsIn(v).length);
    if (!dirty.length) return;
    const t = setTimeout(() => { for (const [p] of dirty) void saveFile(p, true); }, 1500);
    return () => clearTimeout(t);
  }, [buffers]); // eslint-disable-line react-hooks/exhaustive-deps
  const openFile = (path: string) => { setTabs((t) => t.includes(path) ? t : [...t, path]); setActive(path); setReviewing(false); setTab("files"); if (narrow) setSheet(true); };
  const closeTab = (path: string) => {
    if (path in buffers && buffers[path] !== saved.get(path) && !window.confirm(`${path} has changes that aren't saved. Close it anyway?`)) return;
    setBuffers((b) => { const n = { ...b }; delete n[path]; return n; });
    setTabs((t) => { const n = t.filter((x) => x !== path); if (active === path) setActive(n[n.length - 1] ?? null); return n; });
  };
  const newFile = async (raw: string) => {
    if (!project) return; const path = safePath(raw);
    if (!path) { toast.error("That isn't a usable path. Use something like src/main.ts."); return; }
    if (view.has(path) || folders.includes(path)) { toast.error(`${path} already exists.`); return; }
    if (!guard(path, "")) return;
    try { await S.saveFiles(project.id, [{ path, content: "" }]); setSaved((m) => new Map(m).set(path, "")); note("created", `Made ${path}`); openFile(path); } catch (e) { toast.error(errText(e)); }
  };
  const newFolder = async (raw: string) => {
    if (!project) return; const path = safePath(raw);
    if (!path) { toast.error("That isn't a usable folder name."); return; }
    if (folders.includes(path) || view.has(path)) { toast.error(`${path} already exists.`); return; }
    try { await S.saveFiles(project.id, [{ path, content: "", kind: "folder" }]); setFolders((f) => [...f, path]); note("created", `Made the folder ${path}`); } catch (e) { toast.error(errText(e)); }
  };
  const under = (p: string, root: string) => p === root || p.startsWith(`${root}/`);
  const rename = async (from: string, raw: string) => {
    if (!project) return; const to = safePath(raw);
    if (!to) { toast.error("That isn't a usable path."); return; }
    if (Object.keys(pending).some((p) => under(p, from))) { toast.error("Review Aurora's changes there first, then rename."); return; }
    if (isEnvFile(to)) { toast.error(`${to} would hold secrets, so the Workspace doesn't keep it.`); return; }
    try {
      await S.movePath(project.id, from, to);
      const move = (p: string) => under(p, from) ? to + p.slice(from.length) : p;
      setSaved((m) => new Map([...m].map(([p, c]) => [move(p), c])));
      setFolders((f) => f.map(move)); setTabs((t) => t.map(move)); setActive((a) => a && move(a));
      setBuffers((b) => Object.fromEntries(Object.entries(b).map(([p, c]) => [move(p), c])));
      if (chat) setChat({ ...chat, pinned: chat.pinned.map(move) });
      note("renamed", `Renamed ${from} to ${to}`);
    } catch (e) { toast.error(errText(e)); }
  };
  const remove = async (path: string, folder: boolean) => {
    if (!project) return;
    const n = [...saved.keys()].filter((p) => under(p, path)).length;
    if (!window.confirm(folder ? `Delete the folder ${path}${n ? ` and the ${n} file${n === 1 ? "" : "s"} in it` : ""}? This can't be undone.` : `Delete ${path}? This can't be undone.`)) return;
    try {
      await S.removePath(project.id, path);
      setSaved((m) => new Map([...m].filter(([p]) => !under(p, path))));
      setFolders((f) => f.filter((p) => !under(p, path)));
      setTabs((t) => t.filter((p) => !under(p, path))); setActive((a) => a && under(a, path) ? null : a);
      const np = { ...ref.current.pending }; for (const k of Object.keys(np)) if (under(k, path)) delete np[k]; setPending(np);
      note("deleted", `Deleted ${path}`);
    } catch (e) { toast.error(errText(e)); }
  };
  const upload = async (list: FileList) => {
    if (!project) return;
    const out: { path: string; content: string }[] = [];
    for (const f of Array.from(list)) {
      const path = safePath((f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name);
      if (!path) { toast.error(`${f.name}: that name can't be used.`); continue; }
      if (isEnvFile(path)) { toast.error(`${path} was left out: .env files hold secrets, and the Workspace doesn't keep them.`); continue; }
      if (f.size > MAX_FILE_BYTES) { toast.error(`${path} is over 1 MB, so it was left out.`); continue; }
      const bytes = new Uint8Array(await f.arrayBuffer());
      if (!looksLikeText(bytes)) { toast.error(`${path} isn't a text file. The Workspace keeps text and code files for now.`); continue; }
      const content = new TextDecoder().decode(bytes);
      if (secretsIn(content).length && !window.confirm(`${path} looks like it contains a secret key. Upload it anyway?`)) continue;
      out.push({ path, content });
    }
    if (!out.length) return;
    try { await S.saveFiles(project.id, out); setSaved((m) => { const n = new Map(m); out.forEach((f) => n.set(f.path, f.content)); return n; }); note("uploaded", `Uploaded ${out.map((f) => f.path).join(", ")}`); toast.success(`${out.length} file${out.length === 1 ? "" : "s"} uploaded`); }
    catch (e) { toast.error(errText(e)); }
  };

  // ---------- Aurora's changes ----------
  const stage = (path: string, proposed: string | null) => {
    const cur = ref.current.pending;
    const original = path in cur ? cur[path].original : ref.current.saved.has(path) ? ref.current.saved.get(path)! : null;
    const next = { ...cur };
    if (proposed === original) delete next[path]; else next[path] = { original, proposed, at: new Date().toISOString(), by: "aurora" };
    setPending(next);
  };
  const write = async (path: string, proposed: string | null) => {
    const pid = ref.current.project!.id;
    if (proposed === null) { if (ref.current.saved.has(path)) await S.removePath(pid, path); }
    else await S.saveFiles(pid, [{ path, content: proposed }]);
    const next = new Map(ref.current.saved); if (proposed === null) next.delete(path); else next.set(path, proposed);
    ref.current.saved = next; setSaved(next);
  };
  const applyNow = async (path: string, proposed: string | null) => {
    const before = ref.current.saved.has(path) ? ref.current.saved.get(path)! : null;
    await write(path, proposed);
    setUndo((u) => [{ path, before }, ...u].slice(0, 50));
    note(proposed === null ? "deleted" : "applied", `${proposed === null ? "Deleted" : before === null ? "Made" : "Changed"} ${path} (Aurora)`);
  };
  const accept = async (path: string) => {
    const x = ref.current.pending[path]; if (!x) return;
    if (x.proposed !== null && !guard(path, x.proposed)) return;
    try {
      await write(path, x.proposed);
      const next = { ...ref.current.pending }; delete next[path]; setPending(next);
      note("accepted", `Accepted Aurora's change to ${path}`);
    } catch (e) { toast.error(errText(e)); }
  };
  const reject = (path: string) => { const next = { ...ref.current.pending }; delete next[path]; setPending(next); note("rejected", `Rejected Aurora's change to ${path}`); };
  const acceptAll = async () => { for (const p of Object.keys(ref.current.pending)) await accept(p); setReviewing(false); };
  const rejectAll = () => { if (!window.confirm("Reject all of Aurora's changes?")) return; const n = Object.keys(ref.current.pending).length; setPending({}); setReviewing(false); note("rejected", `Rejected ${n} change${n === 1 ? "" : "s"}`); };
  const undoLast = async () => {
    const u = undo[0]; if (!u) return;
    try { await write(u.path, u.before); setUndo((l) => l.slice(1)); note("undone", `Undid Aurora's change to ${u.path}`); toast.success(`Undid the change to ${u.path}`); } catch (e) { toast.error(errText(e)); }
  };

  // ---------- chats ----------
  const persistChat = async (c: Chat) => {
    setChats((l) => [c, ...l.filter((x) => x.id !== c.id)]);
    try { await S.saveChat(c); } catch (e) { toast.error(errText(e)); }
  };
  const togglePin = (path: string) => {
    if (!chat) return;
    const pinned = chat.pinned.includes(path) ? chat.pinned.filter((p) => p !== path) : [...chat.pinned, path].slice(-50);
    const c = { ...chat, pinned }; setChat(c); if (c.messages.length) void persistChat(c);
  };
  const tokens = useMemo(() => {
    if (!project || !chat) return 0;
    const b = buildRequest({ project: project.name, mode: project.permission_mode, view: deferredView, folders, index, pinned: chat.pinned, summary: chat.summary, messages: chat.messages, read: [], results: [], pending: Object.keys(pending) });
    return tokensOf(b.messages.map((m) => m.content).join(""));
  }, [project, chat, deferredView, folders, index, pending]);

  const doCompact = async (c: Chat): Promise<Chat> => {
    setCompacting(true);
    try {
      const summary = await compactChat({ messages: c.messages, summary: c.summary, model: codeModelNow() });
      const keepFrom = Math.max(0, c.messages.length - 2);
      const messages: WsMsg[] = [...c.messages.map((m, i) => i < keepFrom ? { ...m, compacted: true } : m), { id: crypto.randomUUID(), role: "assistant", note: true, content: "Earlier messages were summarised to make room. Aurora keeps the goals, decisions and file list.", at: new Date().toISOString() }];
      const next = { ...c, summary, messages };
      setChat(next); await persistChat(next); note("compacted", "Compacted the chat into a summary");
      return next;
    } catch (e) {
      if (e instanceof NeedPlan) onNeedPlan?.(e.message, e.needs); else toast.error(`Couldn't compact: ${errText(e)}`);
      return c;
    } finally { setCompacting(false); }
  };
  const clearContext = () => {
    if (!chat || !window.confirm("Clear the context? Aurora forgets this chat's earlier messages, its summary and the pinned files. Your files stay.")) return;
    const c = { ...chat, pinned: [], summary: "", messages: [...chat.messages.map((m) => ({ ...m, compacted: true })), { id: crypto.randomUUID(), role: "assistant" as const, note: true, content: "Context cleared. Aurora starts fresh from here (she still reads AURORA.md).", at: new Date().toISOString() }] };
    setChat(c); void persistChat(c); note("context", "Cleared the context");
  };

  const shownRef = useRef<string[]>([]);
  /** What Aurora is shown about the project with a question: AURORA.md, every path, the summary and the most relevant files. */
  const contextFor = (c: Chat, question: string) => {
    const v = viewOf(ref.current.saved, ref.current.pending);
    const paths = [...v.keys()].sort();
    const pend = Object.keys(ref.current.pending);
    const memory = (v.get("AURORA.md") ?? "").slice(0, 12000);
    const head = [
      `AURORA.md (the project's memory; read it first):\n${memory.trim() || "(empty: write it once you know the stack and rules)"}`,
      `FILES IN THE PROJECT (${paths.length}):\n${paths.slice(0, 500).map((p) => `${p} (${(v.get(p) ?? "").split("\n").length} lines)`).join("\n") || "(none yet)"}${ref.current.folders.length ? `\nFolders: ${ref.current.folders.join(", ")}` : ""}`,
      pend.length ? `Your changes waiting for the person's review (you see them as made): ${pend.join(", ")}` : "",
      c.summary ? `SUMMARY OF THE EARLIER CONVERSATION (the full messages were compacted)\n${c.summary}` : "",
    ].filter(Boolean).join("\n\n");
    const ctx = buildContext({ files: v, pinned: c.pinned, mentioned: mentionsIn(question, paths), read: [], changed: pend.filter((p) => v.has(p)), question, index: indexRef.current, budget: Math.max(8000, 70000 - head.length) });
    shownRef.current = readLine(ctx.shown);
    return `${head}\n\n${ctx.note}`.slice(0, 80000);
  };

  /** A message from the Workspace itself in the chat (not sent to Aurora). */
  const addNote = (content: string) => {
    if (!project) return;
    const c = chat ?? newChat(project.id);
    const next = { ...c, messages: [...c.messages, { id: crypto.randomUUID(), role: "assistant" as const, note: true, content, at: new Date().toISOString() }] };
    setChat(next); if (c.messages.length) void persistChat(next);
  };
  const commandList = useMemo(() => [...BUILTINS, ...customCommands(view)], [view]);
  /** 3.8: a message that starts with "/" runs a command; anything else goes to Aurora. */
  const submit = (text: string) => {
    const cmd = parseCommand(text, view);
    if (!cmd) { void send(text); return; }
    if (cmd.kind === "unknown") { toast(`There's no /${cmd.name} command. Type /help to see them.`); return; }
    if (cmd.kind === "custom") { void send(cmd.prompt); return; }
    const a = cmd.args;
    switch (cmd.name) {
      case "help": addNote(helpText(customCommands(view))); return;
      case "plan":
        if (a) { setPlanMode(true); void send(a, undefined, 0, true); return; }
        setPlanMode(!planMode); toast(planMode ? "Plan mode is off: Aurora makes changes again." : "Plan mode is on: Aurora reads and plans, and changes nothing until you tap Build it."); return;
      case "build": setPlanMode(false); void send(a || PROMPTS.build, undefined, 0, false); return;
      case "clear": clearContext(); return;
      case "compact": if (chat) void doCompact(chat); return;
      case "undo": if (undo.length) void undoLast(); else toast("There's no change of Aurora's to undo."); return;
      case "mode": {
        const m = ({ ask: "ask", always: "ask", safe: "safe", auto: "auto", full: "auto" } as Record<string, Mode>)[a.toLowerCase().split(/\s+/)[0] ?? ""];
        if (!m) { toast(`Permission mode is ${MODES.find((x) => x.id === project?.permission_mode)?.name}. Type /mode ask, /mode safe or /mode auto.`); return; }
        void setMode(m); toast(`Permission mode: ${MODES.find((x) => x.id === m)?.name}`); return;
      }
      case "init": void send(PROMPTS.init); return;
      case "review": void send(PROMPTS.review(a), undefined, 0, true); return;
      case "test": void send(PROMPTS.test); return;
      case "explain": void send(PROMPTS.explain(a), undefined, 0, true); return;
    }
  };

  /** fixes: how many times Aurora has been sent back to fix errors the preview showed, for this question; plan: Plan mode for this question */
  const send = async (text: string, base?: Chat, fixes = 0, plan = planMode) => {
    if (!project || busy) return;
    if (locked) { onNeedPlan?.("Asking Aurora in the Workspace comes with Aurora AI Pro, like Aura Code.", "pro"); return; }
    let c = base ?? chat ?? newChat(project.id);
    if (autoCompact && tokens >= CONTEXT_MAX_TOKENS * AUTO_COMPACT_AT && c.messages.some((m) => !m.compacted && !m.note)) c = await doCompact(c);
    const user: WsMsg = { id: crypto.randomUUID(), role: "user", content: text, at: new Date().toISOString() };
    const before = [...c.messages, user];
    const title = c.title === "New chat" ? text.replace(/\s+/g, " ").slice(0, 60) : c.title;
    c = { ...c, title, messages: before }; setChat(c);
    setBusy(true); setStopped(false);
    const ctrl = new AbortController(); abortRef.current = ctrl;
    let turn: WsMsg[] = [];
    let final: Chat = c;
    try {
      turn = await runAgentTurn({
        projectId: project.id, mode: project.permission_mode, model: codeModelNow(), signal: ctrl.signal, messages: before, planOnly: plan,
        local: where === "device" ? { files: () => Object.fromEntries(ref.current.saved), name: project.name, rules } : undefined,
        pending: () => Object.fromEntries(Object.entries(ref.current.pending).map(([p, x]) => [p, x.proposed])),
        context: () => contextFor(c, text), shown: () => shownRef.current,
        onUpdate: (t) => { turn = t; setChat((cur) => cur && cur.id === c.id ? { ...cur, messages: [...before, ...t] } : cur); },
        ask: (run) => new Promise<AskAnswer>((resolve) => setAsking({ run, resolve })),
        stage,
        saved: (path, beforeText, after) => {
          // the server saved it (a project on this device is saved here instead)
          if (where === "device") void (after === null ? S.removePath(project.id, path) : S.saveFiles(project.id, [{ path, content: after }])).catch((e) => toast.error(errText(e)));
          const next = new Map(ref.current.saved); if (after === null) next.delete(path); else next.set(path, after);
          ref.current.saved = next; setSaved(next);
          if (path in ref.current.pending) { const np = { ...ref.current.pending }; delete np[path]; setPending(np); }
          setUndo((u) => [{ path, before: beforeText }, ...u].slice(0, 50));
          note(after === null ? "deleted" : "applied", `${after === null ? "Deleted" : beforeText === null ? "Made" : "Changed"} ${path} (Aurora)`);
        },
        openUrl: (url) => { setBrowserUrl(url); if (!narrow) { setTab("browser"); setRightOpen(true); } },
        openPreview: (port) => { void terminalFor(project.id).openPreview(port); if (!narrow) { setTab("preview"); setRightOpen(true); } },
        log: (tool, summary, decision) => void S.logPermission(project.id, { tool, summary, decision, mode: project.permission_mode }),
        addRule: (tool) => { setRules((r) => r.includes(tool) ? r : [...r, tool]); void S.addRule(project.id, tool).catch((e) => toast.error(errText(e))); },
        activity: note,
      });
      const staged = turn.flatMap((m) => m.tools ?? []).filter((t) => t.status === "review").length;
      if (staged) toast.success(`${staged} change${staged === 1 ? "" : "s"} ready for your review`, { action: { label: "Review", onClick: () => { setTab("files"); setReviewing(true); setRightOpen(true); if (narrow) setSheet(true); } } });
      // the project folder Aurora worked in: the Preview shows that project's page
      const wrote = turn.flatMap((m) => m.tools ?? []).filter((t) => t.file && !t.file.deleted).map((t) => t.file!.path);
      if (wrote.length) setFocus(wrote[wrote.length - 1]);
      // a new or changed static site: open it in the Preview tab
      if (turn.some((m) => m.tools?.some((t) => t.file && /\.(html?|css|m?js)$/i.test(t.file.path))) && !narrow) { setTab("preview"); setRightOpen(true); }
    } catch (e) {
      const msg = errText(e);
      if (e instanceof NeedPlan) onNeedPlan?.(e.message, e.needs);
      const lastA = turn[turn.length - 1];
      if (lastA && lastA.role === "assistant") turn = [...turn.slice(0, -1), { ...lastA, error: msg }];
      else turn = [...turn, { id: crypto.randomUUID(), role: "assistant", content: "", error: msg, at: new Date().toISOString() }];
    } finally {
      if (ctrl.signal.aborted) { setStopped(true); turn = [...turn, { id: crypto.randomUUID(), role: "assistant", note: true, content: "Stopped. Changes made so far are kept.", at: new Date().toISOString() }]; }
      // a plan: its answer gets "Build it"
      if (plan) { const k = turn.map((m) => !m.note && m.role === "assistant" && !!m.content).lastIndexOf(true); if (k >= 0) turn = turn.map((m, i) => i === k ? { ...m, planned: true } : m); }
      final = { ...c, messages: [...before, ...turn] };
      setChat(final); void persistChat(final);
      setBusy(false); abortRef.current = null;
      setAsking((a) => { a?.resolve("deny"); return null; });
    }
    // the preview's errors go back to Aurora to fix (at most 3 times for one question)
    const changed = turn.some((m) => m.tools?.some((t) => t.file && (t.status === "applied" || t.status === "review")));
    const failed = turn.some((m) => m.error);
    if (plan || !changed || failed || ctrl.signal.aborted || fixes >= 3) return;
    const v = viewOf(ref.current.saved, ref.current.pending);
    const near = turn.flatMap((m) => m.tools ?? []).filter((t) => t.file && !t.file.deleted).map((t) => t.file!.path).pop() ?? null;
    const page = previewEntry([...v.keys()], near);
    if (needsSandbox([...v.keys()], v, page)) return;
    const errs = await previewErrors(v, page);
    if (!errs.length) return;
    note("preview", `The preview showed ${errs.length} error${errs.length === 1 ? "" : "s"}; Aurora is fixing them (try ${fixes + 1} of 3)`);
    await send(`The Preview shows ${errs.length === 1 ? "this error" : "these errors"} when it loads. Find the cause and fix it:\n${errs.map((x) => `- ${x}`).join("\n")}`, final, fixes + 1, false);
  };
  const stop = () => { abortRef.current?.abort(); setAsking((a) => { a?.resolve("deny"); return null; }); };
  const lastShown = chat?.messages.filter((m) => !m.hidden).slice(-1)[0];
  const canResume = !busy && (stopped || (!!lastShown?.note && /Resume|stopped/i.test(lastShown.content)));

  // ---------- keyboard and leaving ----------
  const dirty = Object.entries(buffers).some(([p, v]) => v !== saved.get(p));
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); if (active && active in buffers) void saveFile(active); } };
    const leave = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("keydown", k); window.addEventListener("beforeunload", leave);
    return () => { window.removeEventListener("keydown", k); window.removeEventListener("beforeunload", leave); };
  });
  const leaveFor = (go: () => void) => { if (busy) { toast("Aurora is working. Stop her first."); return; } if (dirty && !window.confirm("Some files have changes that aren't saved. Leave the Workspace anyway?")) return; go(); };
  const back = () => { if (busy && !window.confirm("Aurora is still working. Stop and leave?")) return; stop(); if (dirty && !window.confirm("Some files have changes that aren't saved. Leave anyway?")) return; onClose(); };

  // ---------- the right side panel ----------
  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const move = (ev: PointerEvent) => setRightW(Math.round(Math.min(window.innerWidth * 0.72, Math.max(320, window.innerWidth - ev.clientX))));
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); setRightW((w) => { localStorage.setItem("aurora_ws_right", String(w)); return w; }); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };
  const pendingCount = Object.keys(pending).length;
  const body: Record<RightTab, ReactNode> = {
    files: <FilesPanel saved={saved} folders={folders} pending={pending} tabs={tabs} active={active} buffers={buffers} pinned={chat?.pinned ?? []} narrow={narrow || rightW < 520}
      reviewing={reviewing} setReviewing={setReviewing} open={openFile} close={closeTab} change={(p, v) => setBuffers((b) => ({ ...b, [p]: v }))} save={(p) => void saveFile(p)}
      newFile={(p) => void newFile(p)} newFolder={(p) => void newFolder(p)} rename={(a, b) => void rename(a, b)} remove={(p, f) => void remove(p, f)} upload={(l) => void upload(l)}
      togglePin={togglePin} accept={(p) => void accept(p)} reject={reject} acceptAll={() => void acceptAll()} rejectAll={rejectAll} />,
    preview: <PreviewPanel project={project?.id ?? "none"} saved={saved} view={view} pendingCount={pendingCount} near={focus} />,
    browser: <BrowserPanel project={project?.id ?? "none"} url={browserUrl} go={setBrowserUrl} />,
    terminal: <TerminalPanel project={project?.id ?? "none"} files={saved} onPreview={() => setTab("preview")} />,
    connectors: <ConnectorsPanel onOpenConnectors={() => leaveFor(onOpenConnectors)} onOpenAuraCode={() => leaveFor(onOpenAuraCode)} />,
    context: <ContextPanel tokens={tokens} pinned={chat?.pinned ?? []} read={[...chat?.messages ?? []].reverse().find((m) => m.read?.length)?.read ?? []} files={index.files} chunks={index.chunks.length}
      summary={chat?.summary ?? ""} autoCompact={autoCompact} setAutoCompact={setAutoCompact} compact={() => { if (chat) void doCompact(chat); }} compacting={compacting}
      clear={clearContext} unpin={togglePin} openMemory={() => openFile("AURORA.md")} activity={activity} openHistory={() => setSettings(true)} />,
  };
  const tabBar = (
    <div className="flex items-center border-b border-white/10 px-1 pt-1">
      <div className="flex min-w-0 flex-1 gap-0.5 overflow-x-auto">
      {TABS.map((t) => (
        <button key={t.id} onClick={() => setTab(t.id)} className={`flex shrink-0 items-center gap-1 rounded-t-xl px-2.5 py-1.5 text-[11px] ${tab === t.id ? "bg-white/10 font-semibold text-white" : "text-white/50 hover:text-white/80"}`}>
          <t.icon className="h-3.5 w-3.5" />{t.name}{t.id === "files" && pendingCount > 0 && <span className="rounded-full bg-amber-300/25 px-1.5 text-[9px] text-amber-100">{pendingCount}</span>}
        </button>
      ))}
      </div>
      <button onClick={toggleFull} aria-label={full ? "Exit full screen" : "Full screen"} title={full ? "Exit full screen (Esc)" : "Full screen"} className="shrink-0 p-1.5 text-white/50 hover:text-white">{full ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}</button>
      {!narrow && !full && <button onClick={() => setRightOpen(false)} aria-label="Hide the side panel" title="Hide the side panel" className="shrink-0 p-1.5 text-white/50 hover:text-white"><PanelRightClose className="h-4 w-4" /></button>}
      {narrow && !full && <button onClick={() => setSheet(false)} aria-label="Close" className="shrink-0 p-1.5 text-white/50 hover:text-white"><X className="h-4 w-4" /></button>}
    </div>
  );
  const pct = tokens / CONTEXT_MAX_TOKENS;

  const left = (
    <ProjectsPanel projects={projects} project={project} chats={chats} chat={chat} busy={busy} loading={loadingProject}
      onProject={(p) => { if (busy) return toast("Aurora is working. Stop her first."); setDrawer(false); void openProject(p); }} onNewProject={() => setCreating(true)} onRenameProject={() => void renameProject()}
      onChat={(c) => { if (busy) return; setChat(c); setStopped(false); setDrawer(false); }} onNewChat={() => { if (project && !busy) { setChat(newChat(project.id)); setStopped(false); setDrawer(false); } }}
      onRenameChat={(c) => { const t = window.prompt("Chat name", c.title)?.trim(); if (t) { const n = { ...c, title: t.slice(0, 120) }; if (chat?.id === c.id) setChat(n); void persistChat(n); } }}
      onDeleteChat={async (c) => { if (!project || !window.confirm(`Delete the chat “${c.title}”?`)) return; try { await S.deleteChat(project.id, c.id); setChats((l) => l.filter((x) => x.id !== c.id)); if (chat?.id === c.id) setChat(newChat(project.id)); } catch (e) { toast.error(errText(e)); } }}
      onClose={narrow ? () => setDrawer(false) : () => setLeftOpen(false)} />
  );

  return (
    <div className="fixed inset-0 z-[70] flex flex-col overflow-hidden bg-[#07061a] text-white">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(124,58,237,0.25),transparent_60%),radial-gradient(ellipse_at_bottom_right,rgba(6,182,212,0.14),transparent_55%)]" />
      <header className="safe-area-top relative z-10 flex items-center gap-2 px-3 pb-2 pt-3">
        <button onClick={back} aria-label="Back" className={iconBtn}><ArrowLeft className="h-4 w-4" /></button>
        {(narrow || !leftOpen) && <button onClick={() => narrow ? setDrawer(true) : setLeftOpen(true)} aria-label="Projects and chats" className={iconBtn}><PanelLeftOpen className="h-4 w-4" /></button>}
        <Code2 className="hidden h-5 w-5 text-cyan-300 sm:block" />
        <h1 className="hidden bg-gradient-to-r from-cyan-300 via-violet-300 to-fuchsia-300 bg-clip-text text-sm font-black tracking-[0.2em] text-transparent sm:block">WORKSPACE</h1>
        {project && <button onClick={() => narrow ? setDrawer(true) : setLeftOpen(true)} className="flex min-w-0 items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold"><FolderKanban className="h-3.5 w-3.5 shrink-0 text-cyan-300" /><span className="truncate">{project.name}</span><ChevronDown className="h-3 w-3 shrink-0" /></button>}
        <div className="ml-auto flex items-center gap-1.5">
          {where === "device" && <span title="Saved on this device until the Workspace's server part is switched on" className="hidden rounded-full bg-amber-300/15 px-2 py-1 text-[10px] text-amber-100 sm:inline">On this device</span>}
          {undo.length > 0 && <button onClick={() => void undoLast()} title={`Undo Aurora's change to ${undo[0].path}`} aria-label="Undo Aurora's last change" className={iconBtn}><Undo2 className="h-4 w-4" /></button>}
          {project && <button onClick={() => setSettings(true)} title="Permission mode" className="flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1.5 text-[11px]"><ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />{MODES.find((m) => m.id === project.permission_mode)?.name}</button>}
          {project && <button onClick={() => setSettings(true)} aria-label="Workspace settings" className={iconBtn}><Cog className="h-4 w-4" /></button>}
          {!narrow && project && !rightOpen && <button onClick={() => setRightOpen(true)} aria-label="Show the side panel" className={iconBtn}><PanelRightOpen className="h-4 w-4" /></button>}
        </div>
      </header>

      {projects === null ? <div className="relative z-10 flex flex-1 items-center justify-center"><AuroraAura size={110} state="thinking" /></div>
        : !project ? (
          <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
            {loadingProject ? <Loader2 className="h-6 w-6 animate-spin" /> : <>
              <AuroraAura size={120} />
              <h2 className="text-lg font-bold">Build with Aurora</h2>
              <p className="max-w-md text-sm text-white/70">Make a project, then ask Aurora to plan, write and fix code across many files. You review every change before it’s applied, and preview websites right here.</p>
              <button onClick={() => setCreating(true)} className={primary}><Plus className="h-3.5 w-3.5" />New project</button>
            </>}
          </div>
        ) : (
          <div className="relative z-10 flex min-h-0 flex-1">
            {!narrow && leftOpen && <div className="flex w-60 shrink-0 flex-col border-r border-white/10 bg-white/[0.02]">{left}</div>}
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
              <ChatPane messages={chat?.messages ?? []} busy={busy} paths={[...view.keys()].sort()} projectName={project.name}
                locked={locked ? (
                  <div className="mx-3 mb-2 flex items-center gap-2 rounded-2xl border border-fuchsia-300/30 bg-fuchsia-500/10 px-3 py-2 text-xs"><Lock className="h-4 w-4 shrink-0 text-fuchsia-200" /><span className="flex-1">Asking Aurora here comes with Aurora AI Pro, like Aura Code. Your files, the editor and Preview work on every plan.</span>
                    <button onClick={() => onNeedPlan?.("The Workspace's Aurora comes with Aurora AI Pro and up.", "pro")} className={primary}><Sparkles className="h-3.5 w-3.5" />See plans</button></div>
                ) : null}
                onSend={submit} onStop={stop} onResume={canResume ? () => void send("Carry on with the task from where you stopped.") : null}
                commands={commandList} planMode={planMode} onTogglePlan={() => setPlanMode(!planMode)}
                onBuild={() => { setPlanMode(false); void send(PROMPTS.build, undefined, 0, false); }}
                onReview={() => { setTab("files"); setReviewing(true); setRightOpen(true); if (narrow) setSheet(true); }}
                onOpenFile={(p) => { if (view.has(p)) { openFile(p); setRightOpen(true); } else toast(`${p} isn't in the project.`); }}
                hint={where === "device" ? <p className="max-w-sm text-[11px] text-amber-100/80">For now this project is saved on this device. It moves to your account once the Workspace’s server part is switched on.</p> : null}
                footer={
                  <div className="flex flex-wrap items-center gap-2 text-[10px] text-white/50">
                    <ModelPicker value={modelNow} onChange={setCodeModel} guest={false} onNeedPlan={(w, n) => onNeedPlan?.(w, n)} compact label="Workspace model" />
                    <span className="hidden truncate sm:inline">{modelInfo(modelNow).credits} credit{modelInfo(modelNow).credits === 1 ? "" : "s"} a step</span>
                    <button onClick={() => { setTab("context"); setRightOpen(true); if (narrow) setSheet(true); }} title="Context used" className={`flex items-center gap-1 rounded-full px-2 py-0.5 ${pct >= WARN_AT ? "bg-amber-300/20 text-amber-100" : "bg-white/10"}`}>
                      <Gauge className="h-3 w-3" />{fmtTokens(tokens)} / {fmtTokens(CONTEXT_MAX_TOKENS)}
                      <span className="h-1 w-10 overflow-hidden rounded-full bg-white/15"><span className={`block h-full ${pct >= WARN_AT ? "bg-amber-300" : "bg-cyan-300"}`} style={{ width: `${Math.min(100, Math.max(3, pct * 100))}%` }} /></span>
                    </button>
                    {narrow && <div className="flex w-full gap-1 overflow-x-auto pt-1">
                      {TABS.map((t) => <button key={t.id} onClick={() => { setTab(t.id); setSheet(true); }} className="flex shrink-0 items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] text-white/80"><t.icon className="h-3.5 w-3.5" />{t.name}{t.id === "files" && pendingCount > 0 && <span className="rounded-full bg-amber-300/25 px-1.5 text-[9px] text-amber-100">{pendingCount}</span>}</button>)}
                    </div>}
                  </div>
                } />
            </div>
            {!narrow && rightOpen && (
              <>
                <div onPointerDown={startResize} role="separator" aria-orientation="vertical" aria-label="Resize the side panel" className="w-1.5 shrink-0 cursor-col-resize bg-white/5 hover:bg-cyan-300/40" />
                <div style={{ width: rightW }} className="flex min-h-0 shrink-0 flex-col bg-white/[0.03]">{tabBar}<div className="flex min-h-0 flex-1 flex-col">{!full && body[tab]}</div></div>
              </>
            )}
          </div>
        )}

      {/* phones: the side panel is a sheet that slides up; swipe it down to close */}
      <AnimatePresence>
        {narrow && sheet && project && (
          <>
            <motion.div key="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSheet(false)} className="fixed inset-0 z-[80] bg-black/50" />
            <motion.div key="sheet" initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", stiffness: 380, damping: 38 }}
              drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }} dragListener={false} onDragEnd={(_, i) => { if (i.offset.y > 120 || i.velocity.y > 600) setSheet(false); }}
              dragControls={sheetDrag} className="safe-area-bottom fixed inset-x-0 bottom-0 z-[81] flex h-[88dvh] flex-col overflow-hidden rounded-t-3xl border-t border-white/15 bg-[#0d0b24]">
              <div onPointerDown={(e) => sheetDrag.start(e)} className="flex cursor-grab justify-center py-2 touch-none" aria-label="Swipe down to close"><span className="h-1.5 w-12 rounded-full bg-white/25" /></div>
              {tabBar}
              <div className="flex min-h-0 flex-1 flex-col">{!full && body[tab]}</div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {narrow && drawer && (
          <>
            <motion.div key="dscrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setDrawer(false)} className="fixed inset-0 z-[82] bg-black/50" />
            <motion.aside key="drawer" initial={{ x: "-100%" }} animate={{ x: 0 }} exit={{ x: "-100%" }} transition={{ type: "spring", stiffness: 380, damping: 36 }} className="safe-area-top fixed inset-y-0 left-0 z-[83] flex w-[min(19rem,86vw)] flex-col bg-[#0d0b24]">{left}</motion.aside>
          </>
        )}
      </AnimatePresence>

      {full && project && (
        <div role="dialog" aria-label="Full screen" className="safe-area-top safe-area-bottom fixed inset-0 z-[85] flex flex-col bg-[#0d0b24]">
          {tabBar}
          <div className="flex min-h-0 flex-1 flex-col">{body[tab]}</div>
        </div>
      )}
      {creating && <NewProject onCancel={() => setCreating(false)} onCreate={(n, t) => void createProject(n, t)} />}
      {asking && project && <PermissionDialog run={asking.run} mode={project.permission_mode} onAnswer={(a) => { asking.resolve(a); setAsking(null); }} />}
      {settings && project && <SettingsSheet mode={project.permission_mode} setMode={(m) => void setMode(m)} rules={rules} where={where}
        removeRule={(t) => { setRules((r) => r.filter((x) => x !== t)); void S.removeRule(project.id, t).catch((e) => toast.error(errText(e))); }}
        loadLog={() => S.listPermissionLog(project.id)} onClose={() => setSettings(false)} projectName={project.name} deleteProject={() => void deleteProject()} />}
    </div>
  );
}

function ProjectsPanel(p: {
  projects: Project[] | null; project: Project | null; chats: Chat[]; chat: Chat | null; busy: boolean; loading: boolean;
  onProject: (p: Project) => void; onNewProject: () => void; onRenameProject: () => void; onChat: (c: Chat) => void; onNewChat: () => void;
  onRenameChat: (c: Chat) => void; onDeleteChat: (c: Chat) => void; onClose: () => void;
}) {
  const [showProjects, setShowProjects] = useState(false);
  return (
    <div className="flex min-h-0 flex-1 flex-col text-white">
      <div className="flex items-center gap-1 px-2 pt-2">
        <button onClick={() => setShowProjects(!showProjects)} className="flex min-w-0 flex-1 items-center gap-1.5 rounded-xl px-2 py-2 text-left text-sm font-semibold hover:bg-white/10">
          <FolderKanban className="h-4 w-4 shrink-0 text-cyan-300" /><span className="truncate">{p.project?.name ?? "Projects"}</span><ChevronDown className={`h-3.5 w-3.5 shrink-0 transition ${showProjects ? "rotate-180" : ""}`} />
        </button>
        {p.project && <button onClick={p.onRenameProject} aria-label="Rename the project" className="p-1.5 text-white/50 hover:text-white"><Pencil className="h-3.5 w-3.5" /></button>}
        <button onClick={p.onClose} aria-label="Hide" className="p-1.5 text-white/50 hover:text-white"><PanelLeftClose className="h-4 w-4" /></button>
      </div>
      {showProjects && (
        <div className="mx-2 mb-1 rounded-xl bg-white/5 p-1">
          {(p.projects ?? []).map((x) => <button key={x.id} onClick={() => { setShowProjects(false); p.onProject(x); }} className={`block w-full truncate rounded-lg px-2 py-1.5 text-left text-xs ${x.id === p.project?.id ? "bg-white/15" : "hover:bg-white/10"}`}>{x.name}<span className="ml-1 text-white/40">{timeAgo(x.updated_at)}</span></button>)}
          <button onClick={p.onNewProject} className="mt-1 flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-xs text-cyan-200 hover:bg-white/10"><Plus className="h-3.5 w-3.5" />New project</button>
        </div>
      )}
      <div className="px-2"><button onClick={p.onNewChat} disabled={p.busy || !p.project} className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left text-sm hover:bg-white/10 disabled:opacity-40"><MessageSquarePlus className="h-4 w-4 text-cyan-300" />New chat</button></div>
      <p className="px-4 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-white/40">Chats in this project</p>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {p.loading && <Loader2 className="mx-auto my-3 h-4 w-4 animate-spin text-white/50" />}
        {!p.loading && !p.chats.length && <p className="px-2 py-2 text-[11px] text-white/50">Your chats with Aurora about this project appear here.</p>}
        {p.chats.map((c) => (
          <div key={c.id} className={`group flex items-center rounded-xl ${c.id === p.chat?.id ? "bg-white/10" : "hover:bg-white/5"}`}>
            <button onClick={() => p.onChat(c)} className="min-w-0 flex-1 truncate px-2 py-2 text-left text-[13px]">{c.title}</button>
            <button onClick={() => p.onRenameChat(c)} aria-label={`Rename ${c.title}`} className="p-1 text-white/40 hover:text-white"><Pencil className="h-3 w-3" /></button>
            <button onClick={() => p.onDeleteChat(c)} aria-label={`Delete ${c.title}`} className="p-1 pr-2 text-white/40 hover:text-rose-300"><Trash2 className="h-3 w-3" /></button>
          </div>
        ))}
      </div>
      <p className="border-t border-white/10 px-3 py-2 text-[10px] text-white/40"><Brain className="mr-1 inline h-3 w-3 text-fuchsia-300" />Aurora reads each project’s AURORA.md first.</p>
    </div>
  );
}

function NewProject({ onCancel, onCreate }: { onCancel: () => void; onCreate: (name: string, template: string) => void }) {
  const [name, setName] = useState(""); const [t, setT] = useState("site"); const [busy, setBusy] = useState(false);
  return (
    <div className="fixed inset-0 z-[95] flex items-end justify-center bg-black/60 p-3 sm:items-center" onClick={onCancel}>
      <form onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); if (!name.trim() || busy) return; setBusy(true); onCreate(name, t); }} className="w-full max-w-sm rounded-3xl border border-white/15 bg-[#120f2e] p-4 text-white shadow-2xl">
        <p className="font-semibold">New project</p>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Project name" className={`${field} mt-3`} />
        <p className="mt-3 text-xs text-white/60">Start from</p>
        <div className="mt-1 grid grid-cols-2 gap-2">
          {Object.entries(TEMPLATES).map(([id, x]) => <button type="button" key={id} onClick={() => setT(id)} className={`rounded-2xl border px-3 py-2 text-left text-xs ${t === id ? "border-cyan-300/60 bg-cyan-400/10" : "border-white/10 bg-white/5"}`}><b className="block text-sm">{x.name}</b>{id === "site" ? "index.html, style.css, app.js" : "Only AURORA.md"}</button>)}
        </div>
        <div className="mt-4 flex justify-end gap-2"><button type="button" onClick={onCancel} className={ghost}>Cancel</button><button disabled={!name.trim() || busy} className={primary}>{busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Create</button></div>
      </form>
    </div>
  );
}
