"use client";

import {
  Code2,
  Download,
  Eye,
  FileArchive,
  FileCode,
  FolderTree,
  LayoutTemplate,
  Library,
  Loader2,
  Maximize2,
  Monitor,
  Play,
  RefreshCw,
  Rocket,
  Smartphone,
  Square,
  Tablet,
  X,
  Zap,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { download, slug, standaloneHtml, zipProject } from "@/lib/project/export";
import { projectFromSnapshot, projectFromTemplate } from "@/lib/project/factory";
import { StorageFullError, lastProjectId, loadProject, saveProject } from "@/lib/project/library";
import { MAX_FILES, comparePaths } from "@/lib/project/paths";
import type { Project } from "@/lib/project/types";
import { buildDocument, pickPythonEntry, pickWebEntry } from "@/lib/runtime/document";
import { fetchPublished } from "@/lib/share/client";
import { snapshotFromHash } from "@/lib/share/hash";
import { reactGlass } from "@/lib/templates/react-glass";
import { templateById, type Template } from "@/lib/templates";
import { CodeEditor } from "../editor/CodeEditor";
import { SandboxFrame, type FrameMessage, type SandboxHandle } from "../runtime/SandboxFrame";
import { PublishDialog } from "../share/PublishDialog";
import { GlassButton, HotButton, IconButton } from "../ui/buttons";
import { Logo } from "../ui/Logo";
import { ConsolePanel, type ConsoleEntry } from "./ConsolePanel";
import { FileExplorer } from "./FileExplorer";
import { FileIcon } from "./FileIcon";
import { LibraryDialog } from "./LibraryDialog";
import { Resizer } from "./Resizer";
import { TemplatesDialog } from "./TemplatesDialog";

type Device = "full" | "tablet" | "phone";
type MobilePane = "files" | "code" | "preview";
const DEVICE_WIDTH: Record<Device, string> = { full: "100%", tablet: "768px", phone: "390px" };
const IDLE_PYTHON = `<!doctype html><html><body style="margin:0;height:100vh;display:grid;place-items:center;background:#050505;color:#71717a;font:13px system-ui,sans-serif"><p>Press Run (Ctrl/⌘ + Enter) to start Python.</p></body></html>`;

function firstFile(p: Project, prefer?: string): string {
  if (prefer && p.files.some((f) => f.path === prefer)) return prefer;
  const t = templateById(p.template);
  if (t && p.files.some((f) => f.path === t.open)) return t.open;
  if (p.runtime === "python") return pickPythonEntry(p.files) ?? p.files[0].path;
  return pickWebEntry(p.files).html ?? p.files[0].path;
}

export function Workbench() {
  const [project, setProject] = useState<Project | null>(null);
  const [tabs, setTabs] = useState<string[]>([]);
  const [active, setActive] = useState("");
  const [doc, setDoc] = useState<{ html: string; key: number }>({ html: "", key: 0 });
  const [entries, setEntries] = useState<ConsoleEntry[]>([]);
  const [status, setStatus] = useState("");
  const [running, setRunning] = useState(false);
  const [autoRun, setAutoRun] = useState(true);
  const [explorer, setExplorer] = useState(true);
  const [consoleOpen, setConsoleOpen] = useState(true);
  const [split, setSplit] = useState(50);
  const [consoleH, setConsoleH] = useState(200);
  const [device, setDevice] = useState<Device>("full");
  const [mobile, setMobile] = useState<MobilePane>("code");
  const [dialog, setDialog] = useState<"templates" | "library" | "publish" | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [saved, setSaved] = useState(true);
  const [desktop, setDesktop] = useState(true);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const sync = () => setDesktop(mq.matches);
    sync();
    if (!mq.matches) {
      setConsoleOpen(false);
      setConsoleH(170);
    }
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const frame = useRef<SandboxHandle>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const colRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);
  const projectRef = useRef<Project | null>(null);
  projectRef.current = project;

  const flash = useCallback((text: string) => {
    setToast(text);
    setTimeout(() => setToast((t) => (t === text ? "" : t)), 3200);
  }, []);

  const log = useCallback((kind: ConsoleEntry["kind"], text: string) => {
    setEntries((list) => {
      const last = list[list.length - 1];
      if (last && last.kind === kind && last.text === text && kind !== "input") {
        return [...list.slice(0, -1), { ...last, count: last.count + 1 }];
      }
      const next = [...list, { id: nextId.current++, kind, text, count: 1 }];
      return next.length > 500 ? next.slice(-500) : next;
    });
  }, []);

  // ---------- running ----------

  const run = useCallback(
    (p: Project | null = projectRef.current) => {
      if (!p) return;
      setEntries([]);
      setStatus("");
      setRunning(p.runtime === "python");
      setDoc((d) => ({ html: buildDocument(p.runtime, p.files, { bridge: true, overlay: true, title: p.title }), key: d.key + 1 }));
    },
    [],
  );

  const stop = useCallback(() => {
    setRunning(false);
    setStatus("");
    log("system", "Stopped.");
    setDoc((d) => ({ html: IDLE_PYTHON, key: d.key + 1 }));
  }, [log]);

  const onFrame = useCallback(
    (m: FrameMessage) => {
      if (m.type === "console") log(m.level, m.text);
      else if (m.type === "result") log("result", m.text);
      else if (m.type === "status") setStatus(m.text);
      else if (m.type === "clear") setEntries([]);
      else if (m.type === "done") setRunning(false);
    },
    [log],
  );

  // ---------- loading projects ----------

  const open = useCallback(
    (p: Project, opts: { run?: boolean; prefer?: string } = {}) => {
      const first = firstFile(p, opts.prefer);
      setProject(p);
      setTabs([first]);
      setActive(first);
      setEntries([]);
      setStatus("");
      setSaved(true);
      setAutoRun(p.runtime === "web");
      try {
        saveProject(p);
      } catch (err) {
        if (err instanceof StorageFullError) flash(err.message);
      }
      if (p.runtime === "web" || opts.run) run(p);
      else {
        setRunning(false);
        setDoc((d) => ({ html: IDLE_PYTHON, key: d.key + 1 }));
      }
    },
    [flash, run],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const params = new URLSearchParams(location.search);
      const remix = params.get("remix");
      try {
        const fromHash = snapshotFromHash(location.hash);
        if (fromHash) {
          history.replaceState(null, "", location.pathname);
          if (!cancelled) open(projectFromSnapshot(fromHash));
          return;
        }
        if (remix) {
          const { snapshot } = await fetchPublished(remix);
          history.replaceState(null, "", location.pathname);
          if (!cancelled) open(projectFromSnapshot(snapshot, remix));
          return;
        }
      } catch (err) {
        flash(`Couldn't open that app: ${(err as Error).message}`);
      }
      const last = lastProjectId();
      const saved = last ? loadProject(last) : null;
      if (!cancelled) open(saved ?? projectFromTemplate(reactGlass));
    })();
    return () => {
      cancelled = true;
    };
  }, [open, flash]);

  // ---------- editing ----------

  const update = useCallback((fn: (p: Project) => Project) => {
    setProject((p) => (p ? { ...fn(p), updatedAt: Date.now() } : p));
    setSaved(false);
  }, []);

  const onChange = useCallback(
    (path: string, content: string) => update((p) => ({ ...p, files: p.files.map((f) => (f.path === path ? { ...f, content } : f)) })),
    [update],
  );

  // Autosave.
  useEffect(() => {
    if (!project || saved) return;
    const t = setTimeout(() => {
      try {
        saveProject(project);
        setSaved(true);
      } catch (err) {
        flash((err as Error).message);
      }
    }, 600);
    return () => clearTimeout(t);
  }, [project, saved, flash]);

  // Live preview for web projects.
  const filesKey = useMemo(() => (project ? JSON.stringify(project.files) : ""), [project]);
  const firstRun = useRef(true);
  useEffect(() => {
    if (!project || project.runtime !== "web" || !autoRun) return;
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    const t = setTimeout(() => run(projectRef.current), 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filesKey, autoRun]);

  const saveNow = useCallback(() => {
    if (!projectRef.current) return;
    try {
      saveProject(projectRef.current);
      setSaved(true);
      flash("Saved to your library");
    } catch (err) {
      flash((err as Error).message);
    }
  }, [flash]);

  const openFile = (path: string) => {
    setTabs((t) => (t.includes(path) ? t : [...t, path]));
    setActive(path);
    setMobile("code");
  };

  const closeTab = (path: string) => {
    setTabs((t) => {
      const next = t.filter((x) => x !== path);
      if (path === active) setActive(next[next.length - 1] ?? "");
      return next;
    });
  };

  const createFile = (path: string): string | null => {
    const p = projectRef.current!;
    if (p.files.some((f) => f.path === path)) return "That file already exists";
    if (p.files.length >= MAX_FILES) return `Projects can have up to ${MAX_FILES} files`;
    update((q) => ({ ...q, files: [...q.files, { path, content: "" }].sort((a, b) => comparePaths(a.path, b.path)) }));
    openFile(path);
    return null;
  };

  const renameFile = (from: string, to: string): string | null => {
    const p = projectRef.current!;
    if (from === to) return null;
    if (p.files.some((f) => f.path === to)) return "That name is taken";
    update((q) => ({ ...q, files: q.files.map((f) => (f.path === from ? { ...f, path: to } : f)) }));
    setTabs((t) => t.map((x) => (x === from ? to : x)));
    if (active === from) setActive(to);
    return null;
  };

  const deleteFile = (path: string) => {
    const p = projectRef.current!;
    if (p.files.length <= 1) return flash("A project needs at least one file");
    if (!confirm(`Delete ${path}?`)) return;
    update((q) => ({ ...q, files: q.files.filter((f) => f.path !== path) }));
    closeTab(path);
  };

  // ---------- project actions ----------

  const persistCurrent = () => {
    if (projectRef.current) {
      try {
        saveProject(projectRef.current);
      } catch {
        /* reported by autosave */
      }
    }
  };

  const pickTemplate = (t: Template) => {
    persistCurrent();
    setDialog(null);
    open(projectFromTemplate(t), { run: t.runtime === "python" });
  };

  const openFromLibrary = (id: string) => {
    persistCurrent();
    const p = loadProject(id);
    if (p) {
      setDialog(null);
      open(p);
    }
  };

  const duplicate = (id: string) => {
    persistCurrent();
    const p = loadProject(id);
    if (!p) return;
    const copy = { ...projectFromTemplate({ ...reactGlass, files: p.files }), title: `${p.title} copy`.slice(0, 80), runtime: p.runtime, template: p.template };
    setDialog(null);
    open(copy);
  };

  // Global keys: Ctrl/Cmd+Enter runs, Ctrl/Cmd+S saves.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key === "Enter") {
        e.preventDefault();
        run();
      } else if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveNow();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [run, saveNow]);

  // ---------- layout ----------

  const dragSplit = (x: number) => {
    const r = rowRef.current?.getBoundingClientRect();
    if (r) setSplit(Math.min(80, Math.max(20, ((x - r.left) / r.width) * 100)));
  };
  const dragConsole = (y: number) => {
    const r = colRef.current?.getBoundingClientRect();
    if (r) {
      setConsoleH(Math.min(r.height - 120, Math.max(90, r.bottom - y)));
      setConsoleOpen(true);
    }
  };

  if (!project) {
    return (
      <div className="grid h-dvh place-items-center bg-obsidian">
        <Loader2 className="h-6 w-6 animate-spin text-gold" />
      </div>
    );
  }

  const file = project.files.find((f) => f.path === active);
  const python = project.runtime === "python";

  const preview = (
    <section ref={previewRef} aria-label="Preview" className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-[#0D0D10]">
      <div className="flex h-10 shrink-0 items-center gap-1 border-b border-white/5 px-2">
        <span className="flex items-center gap-1.5 px-1.5 text-xs font-medium text-zinc-300">
          <Eye className="h-3.5 w-3.5 text-gold" /> {python ? "Output" : "Preview"}
        </span>
        {running && <Loader2 className="h-3.5 w-3.5 animate-spin text-gold" />}
        <span className="ml-auto" />
        {!python && (
          <>
            <button
              onClick={() => setAutoRun((a) => !a)}
              title="Refresh the preview as you type"
              className={`mr-1 inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                autoRun ? "bg-gold/15 text-gold" : "text-zinc-500 hover:bg-white/5"
              }`}
            >
              <Zap className="h-3 w-3" /> Live
            </button>
            <IconButton label="Full width" className={device === "full" ? "text-gold" : ""} onClick={() => setDevice("full")}>
              <Monitor className="h-3.5 w-3.5" />
            </IconButton>
            <IconButton label="Tablet width" className={device === "tablet" ? "text-gold" : ""} onClick={() => setDevice("tablet")}>
              <Tablet className="h-3.5 w-3.5" />
            </IconButton>
            <IconButton label="Phone width" className={device === "phone" ? "text-gold" : ""} onClick={() => setDevice("phone")}>
              <Smartphone className="h-3.5 w-3.5" />
            </IconButton>
          </>
        )}
        <IconButton label="Reload preview" onClick={() => run()}>
          <RefreshCw className="h-3.5 w-3.5" />
        </IconButton>
        <IconButton label="Full screen" onClick={() => previewRef.current?.requestFullscreen?.().catch(() => {})}>
          <Maximize2 className="h-3.5 w-3.5" />
        </IconButton>
      </div>
      <div className="relative min-h-0 flex-1 overflow-auto bg-[repeating-conic-gradient(#111114_0%_25%,#0d0d10_0%_50%)] bg-[length:16px_16px]">
        <div className="mx-auto h-full transition-[width]" style={{ width: DEVICE_WIDTH[device], maxWidth: "100%" }}>
          {doc.html && <SandboxFrame key={doc.key} ref={frame} html={doc.html} title={`${project.title} preview`} onMessage={onFrame} />}
        </div>
      </div>
    </section>
  );

  const editor = (
    <section aria-label="Editor" className="flex h-full min-h-0 min-w-0 flex-col bg-[#0D0D10]">
      <div role="tablist" className="flex h-10 shrink-0 items-end gap-px overflow-x-auto border-b border-white/5 bg-[#09090b] px-1">
        {tabs.map((t) => {
          const on = t === active;
          return (
            <div
              key={t}
              role="tab"
              aria-selected={on}
              className={`group relative flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-t-lg pl-3 pr-1.5 text-xs transition ${
                on ? "bg-[#0D0D10] text-white" : "text-zinc-500 hover:bg-white/[0.03] hover:text-zinc-300"
              }`}
              onClick={() => setActive(t)}
              onAuxClick={(e) => e.button === 1 && closeTab(t)}
            >
              {on && <span className="absolute inset-x-2 top-0 h-0.5 rounded-full bg-gradient-to-r from-crimson to-gold shadow-[0_0_10px_#EF4444]" />}
              <FileIcon path={t} />
              <span className="max-w-40 truncate">{t.split("/").pop()}</span>
              <button
                aria-label={`Close ${t}`}
                onClick={(e) => {
                  e.stopPropagation();
                  closeTab(t);
                }}
                className={`rounded p-0.5 hover:bg-white/10 ${on ? "opacity-70" : "opacity-0 group-hover:opacity-70"}`}
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          );
        })}
      </div>
      <div className="min-h-0 flex-1">
        {file ? (
          <CodeEditor key={project.id} path={file.path} value={file.content} onChange={onChange} onRun={() => run()} onSave={saveNow} />
        ) : (
          <div className="grid h-full place-items-center text-sm text-zinc-600">Open a file from the explorer.</div>
        )}
      </div>
    </section>
  );

  const explorerEl = (
    <FileExplorer files={project.files} active={active} onOpen={openFile} onCreate={createFile} onRename={renameFile} onDelete={deleteFile} />
  );

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-obsidian text-zinc-100">
      {/* ---------- Liquid Glass toolbar ---------- */}
      <header className="relative z-20 flex h-14 shrink-0 items-center gap-2 border-b border-white/10 bg-white/5 px-2 backdrop-blur-xl sm:px-3">
        {desktop && (
          <IconButton label={explorer ? "Hide files" : "Show files"} onClick={() => setExplorer((e) => !e)}>
            <FolderTree className="h-4 w-4" />
          </IconButton>
        )}
        <a href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/`} className="flex shrink-0 items-center gap-2" aria-label="CodeForge Live home">
          <Logo />
          <span className="hidden text-sm font-semibold tracking-tight lg:inline">
            CodeForge <span className="bg-gradient-to-r from-crimson to-gold bg-clip-text text-transparent">Live</span>
          </span>
        </a>
        <span className="mx-1 hidden h-6 w-px bg-white/10 sm:block" />
        <input
          value={project.title}
          onChange={(e) => update((p) => ({ ...p, title: e.target.value.slice(0, 80) }))}
          aria-label="Project title"
          className="min-w-[6rem] max-w-56 flex-1 truncate rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm font-medium text-white outline-none hover:border-white/10 focus:border-gold/50 focus:bg-black/30"
        />
        <span
          className={`hidden shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider sm:inline ${
            python ? "border-gold/40 bg-gold/10 text-gold" : "border-crimson/40 bg-crimson/10 text-red-300"
          }`}
        >
          {python ? "Python · WASM" : "Web · Live"}
        </span>
        <span className="hidden text-[11px] text-zinc-500 xl:inline">{saved ? "Saved" : "Saving…"}</span>
        <span className="ml-auto" />
        {desktop && (
          <GlassButton onClick={() => setDialog("templates")} aria-label="Templates">
            <LayoutTemplate className="h-4 w-4" /> <span className="hidden lg:inline">Templates</span>
          </GlassButton>
        )}
        <GlassButton onClick={() => setDialog("library")} aria-label="Library">
          <Library className="h-4 w-4" /> <span className="hidden lg:inline">Library</span>
        </GlassButton>
        <div className="relative">
          <GlassButton onClick={() => setExportOpen((o) => !o)} aria-expanded={exportOpen} aria-label="Export">
            <Download className="h-4 w-4" /> <span className="hidden lg:inline">Export</span>
          </GlassButton>
          {exportOpen && (
            <>
              <div className="fixed inset-0" onClick={() => setExportOpen(false)} />
              <div className="absolute right-0 top-11 w-64 overflow-hidden rounded-xl border border-white/10 bg-[#111114]/95 p-1 shadow-2xl backdrop-blur-xl">
                <button
                  className="flex w-full items-start gap-2.5 rounded-lg px-3 py-2 text-left hover:bg-white/5"
                  onClick={async () => {
                    setExportOpen(false);
                    download(`${slug(project.title)}.zip`, await zipProject(project));
                  }}
                >
                  <FileArchive className="mt-0.5 h-4 w-4 text-gold" />
                  <span>
                    <span className="block text-sm text-white">Project .zip</span>
                    <span className="block text-xs text-zinc-500">All files, a README and a runnable standalone.html</span>
                  </span>
                </button>
                <button
                  className="flex w-full items-start gap-2.5 rounded-lg px-3 py-2 text-left hover:bg-white/5"
                  onClick={() => {
                    setExportOpen(false);
                    download(`${slug(project.title)}.html`, standaloneHtml(project));
                  }}
                >
                  <FileCode className="mt-0.5 h-4 w-4 text-gold" />
                  <span>
                    <span className="block text-sm text-white">Single HTML file</span>
                    <span className="block text-xs text-zinc-500">Everything in one file. Double-click to run.</span>
                  </span>
                </button>
              </div>
            </>
          )}
        </div>
        {python && running ? (
          <GlassButton onClick={stop} className="border-red-500/40 text-red-300">
            <Square className="h-3.5 w-3.5 fill-current" /> <span className="hidden sm:inline">Stop</span>
          </GlassButton>
        ) : (
          <HotButton onClick={() => run()} title="Run (Ctrl/⌘ + Enter)">
            <Play className="h-4 w-4 fill-current" /> <span className="hidden sm:inline">Run</span>
          </HotButton>
        )}
        <HotButton onClick={() => setDialog("publish")} className="from-gold to-crimson" title="Publish live app">
          <Rocket className="h-4 w-4" /> <span className="hidden md:inline">Publish</span>
        </HotButton>
      </header>

      {/* ---------- mobile pane switcher ---------- */}
      <nav className="flex shrink-0 gap-1 border-b border-white/5 bg-[#09090b] p-1 md:hidden" aria-label="Panes">
        {(
          [
            ["files", FolderTree, "Files"],
            ["code", Code2, "Code"],
            ["preview", Eye, python ? "Output" : "Preview"],
          ] as const
        ).map(([id, Icon, label]) => (
          <button
            key={id}
            onClick={() => setMobile(id)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium ${
              mobile === id ? "bg-gradient-to-r from-crimson/25 to-gold/20 text-white" : "text-zinc-500"
            }`}
          >
            <Icon className="h-3.5 w-3.5" /> {label}
          </button>
        ))}
        <button onClick={() => setDialog("templates")} className="flex items-center gap-1 rounded-lg px-2.5 text-xs text-zinc-400" aria-label="Templates">
          <LayoutTemplate className="h-3.5 w-3.5" />
        </button>
      </nav>

      <div className="flex min-h-0 flex-1">
        {desktop && explorer && <aside className="w-56 shrink-0 border-r border-white/5 bg-[#09090b]">{explorerEl}</aside>}

        <div ref={colRef} className="flex min-h-0 min-w-0 flex-1 flex-col">
          {desktop ? (
            <div ref={rowRef} className="flex min-h-0 flex-1">
              <div style={{ width: `${split}%` }} className="min-h-0 min-w-0">
                {editor}
              </div>
              <Resizer axis="x" label="Resize editor and preview" onDrag={dragSplit} />
              {preview}
            </div>
          ) : (
            // Phones: one pane at a time. The preview stays mounted (just hidden) so a running app keeps running.
            <div className="relative min-h-0 flex-1">
              <div className={`absolute inset-0 bg-[#09090b] ${mobile === "files" ? "" : "invisible"}`}>{explorerEl}</div>
              <div className={`absolute inset-0 ${mobile === "code" ? "" : "invisible"}`}>{editor}</div>
              <div className={`absolute inset-0 flex ${mobile === "preview" ? "" : "invisible"}`}>{preview}</div>
            </div>
          )}

          {consoleOpen && <Resizer axis="y" label="Resize console" onDrag={dragConsole} />}
          <div style={{ height: consoleOpen ? consoleH : 36 }} className="shrink-0 border-t border-white/5">
            <ConsolePanel
              entries={entries}
              open={consoleOpen}
              status={status}
              onToggle={() => setConsoleOpen((o) => !o)}
              onClear={() => setEntries([])}
              prompt={python ? ">>>" : "›"}
              placeholder={python ? "Run Python here, e.g. describe(scores)" : "Evaluate JavaScript in the preview, e.g. document.title"}
              onEval={(code) => {
                log("input", code);
                frame.current?.evaluate(code);
              }}
            />
          </div>
        </div>
      </div>

      {toast && (
        <div role="status" className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-white/10 bg-[#16161b]/95 px-4 py-2 text-sm text-zinc-100 shadow-2xl backdrop-blur-xl">
          {toast}
        </div>
      )}

      <TemplatesDialog open={dialog === "templates"} onClose={() => setDialog(null)} onPick={pickTemplate} />
      <LibraryDialog
        open={dialog === "library"}
        currentId={project.id}
        onClose={() => setDialog(null)}
        onOpen={openFromLibrary}
        onDuplicate={duplicate}
        onNew={() => setDialog("templates")}
        onDeleted={(id) => {
          if (id === project.id) open(projectFromTemplate(reactGlass));
        }}
      />
      <PublishDialog open={dialog === "publish"} onClose={() => setDialog(null)} project={project} />
    </div>
  );
}
