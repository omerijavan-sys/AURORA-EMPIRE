import { useMemo, useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight, FilePlus2, FileText, Folder, FolderOpen, FolderPlus, GitCompare, PanelLeftClose, PanelLeftOpen, Pencil, Pin, PinOff, Search, Trash2, Upload, X, Brain } from "lucide-react";
import { buildTree, languageOf, type TreeNode } from "../files";
import { searchFiles } from "../tools";
import type { Pending } from "../store";
import { CodeDiff, CodeEditor } from "./Editor";
import { ghost, iconBtn, primary, danger, field } from "./kit";

export type FilesProps = {
  saved: Map<string, string>; folders: string[]; pending: Record<string, Pending>;
  tabs: string[]; active: string | null; buffers: Record<string, string>; pinned: string[]; narrow: boolean;
  reviewing: boolean; setReviewing: (v: boolean) => void;
  open: (path: string) => void; close: (path: string) => void; change: (path: string, v: string) => void; save: (path: string) => void;
  newFile: (path: string) => void; newFolder: (path: string) => void; rename: (from: string, to: string) => void; remove: (path: string, folder: boolean) => void;
  upload: (files: FileList) => void; togglePin: (path: string) => void;
  accept: (path: string) => void; reject: (path: string) => void; acceptAll: () => void; rejectAll: () => void;
};

const mark = (p: Pending | undefined) => !p ? null : p.proposed === null ? { t: "D", c: "text-rose-300" } : p.original === null ? { t: "A", c: "text-emerald-300" } : { t: "M", c: "text-amber-200" };

/** The Files tab: the project's tree, the editor with its tabs, and the review of Aurora's changes. */
export default function FilesPanel(p: FilesProps) {
  const [q, setQ] = useState(""); const [inContents, setInContents] = useState(false);
  const [treeOpen, setTreeOpen] = useState(true);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const upRef = useRef<HTMLInputElement>(null);
  const entries = useMemo(() => [
    ...[...p.saved.keys()].map((path) => ({ path, kind: "file" as const })),
    ...Object.entries(p.pending).filter(([path, x]) => x.proposed !== null && !p.saved.has(path)).map(([path]) => ({ path, kind: "file" as const })),
    ...p.folders.map((path) => ({ path, kind: "folder" as const })),
  ], [p.saved, p.pending, p.folders]);
  const tree = useMemo(() => buildTree(entries), [entries]);
  const hits = useMemo(() => {
    if (!q.trim()) return null;
    if (inContents) return searchFiles([...p.saved].map(([path, content]) => ({ path, content })), q, 200);
    return entries.filter((e) => e.kind === "file" && e.path.toLowerCase().includes(q.toLowerCase())).slice(0, 200).map((e) => ({ path: e.path, line: 0, text: "" }));
  }, [q, inContents, entries, p.saved]);
  const pendingList = Object.keys(p.pending).sort();
  const ask = (what: string, start = "") => { const v = window.prompt(what, start); return v ? v.trim().replace(/^\/+|\/+$/g, "") : null; };

  const Row = ({ n, depth }: { n: TreeNode; depth: number }) => {
    const isOpen = !closed.has(n.path);
    const m = mark(p.pending[n.path]);
    return (
      <>
        <div className={`group flex items-center gap-1 rounded-lg pr-1 text-[12px] ${p.active === n.path ? "bg-white/15" : "hover:bg-white/[0.07]"}`} style={{ paddingLeft: 6 + depth * 12 }}>
          <button className="flex min-w-0 flex-1 items-center gap-1.5 py-1 text-left" onClick={() => n.kind === "folder" ? setClosed((s) => { const x = new Set(s); if (x.has(n.path)) x.delete(n.path); else x.add(n.path); return x; }) : p.open(n.path)}>
            {n.kind === "folder" ? <>{isOpen ? <ChevronDown className="h-3 w-3 shrink-0 text-white/40" /> : <ChevronRight className="h-3 w-3 shrink-0 text-white/40" />}{isOpen ? <FolderOpen className="h-3.5 w-3.5 shrink-0 text-cyan-300" /> : <Folder className="h-3.5 w-3.5 shrink-0 text-cyan-300" />}</>
              : n.path === "AURORA.md" ? <Brain className="ml-4 h-3.5 w-3.5 shrink-0 text-fuchsia-300" /> : <FileText className="ml-4 h-3.5 w-3.5 shrink-0 text-white/50" />}
            <span className={`truncate ${m?.t === "D" ? "line-through opacity-60" : ""}`}>{n.name}</span>
            {m && <span className={`ml-auto pl-1 text-[10px] font-bold ${m.c}`}>{m.t}</span>}
            {p.pinned.includes(n.path) && <Pin className="h-3 w-3 shrink-0 text-cyan-300" />}
          </button>
          <span className="hidden shrink-0 items-center group-hover:flex group-focus-within:flex">
            {n.kind === "folder" && <button title="New file here" aria-label={`New file in ${n.path}`} onClick={() => { const v = ask("New file name", `${n.path}/`); if (v) p.newFile(v); }} className="p-0.5 text-white/50 hover:text-white"><FilePlus2 className="h-3 w-3" /></button>}
            {n.kind === "file" && <button title={p.pinned.includes(n.path) ? "Remove from context" : "Pin to context"} aria-label={`Pin ${n.path}`} onClick={() => p.togglePin(n.path)} className="p-0.5 text-white/50 hover:text-white">{p.pinned.includes(n.path) ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />}</button>}
            <button title="Rename" aria-label={`Rename ${n.path}`} onClick={() => { const v = ask("New path", n.path); if (v && v !== n.path) p.rename(n.path, v); }} className="p-0.5 text-white/50 hover:text-white"><Pencil className="h-3 w-3" /></button>
            <button title="Delete" aria-label={`Delete ${n.path}`} onClick={() => p.remove(n.path, n.kind === "folder")} className="p-0.5 text-white/50 hover:text-rose-300"><Trash2 className="h-3 w-3" /></button>
          </span>
        </div>
        {n.kind === "folder" && isOpen && n.children.map((c) => <Row key={c.path} n={c} depth={depth + 1} />)}
      </>
    );
  };

  const treeCol = (
    <div className={`flex min-h-0 flex-col ${p.narrow ? "max-h-[38%] border-b" : "w-52 shrink-0 border-r"} border-white/10`}>
      <div className="flex items-center gap-1 p-2">
        <label className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg bg-white/10 px-2 py-1"><Search className="h-3 w-3 text-white/50" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={inContents ? "Search in files" : "Find a file"} className="min-w-0 flex-1 bg-transparent text-[12px] outline-none placeholder:text-white/40" /></label>
        <button title="New file" aria-label="New file" onClick={() => { const v = ask("New file path, e.g. src/main.ts"); if (v) p.newFile(v); }} className={iconBtn}><FilePlus2 className="h-3.5 w-3.5" /></button>
        <button title="New folder" aria-label="New folder" onClick={() => { const v = ask("New folder path, e.g. src/components"); if (v) p.newFolder(v); }} className={iconBtn}><FolderPlus className="h-3.5 w-3.5" /></button>
        <button title="Upload files" aria-label="Upload files" onClick={() => upRef.current?.click()} className={iconBtn}><Upload className="h-3.5 w-3.5" /></button>
        <input ref={upRef} type="file" multiple hidden onChange={(e) => { if (e.target.files?.length) p.upload(e.target.files); e.target.value = ""; }} />
      </div>
      <label className="flex items-center gap-1.5 px-3 pb-1 text-[10px] text-white/50"><input type="checkbox" checked={inContents} onChange={(e) => setInContents(e.target.checked)} />Search inside files</label>
      {pendingList.length > 0 && (
        <button onClick={() => p.setReviewing(true)} className="mx-2 mb-1 flex items-center gap-1.5 rounded-lg bg-amber-300/15 px-2 py-1.5 text-left text-[11px] text-amber-100"><GitCompare className="h-3.5 w-3.5" />{pendingList.length} change{pendingList.length === 1 ? "" : "s"} from Aurora to review</button>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto px-1 pb-2">
        {hits ? (hits.length ? hits.map((h, i) => (
          <button key={`${h.path}:${h.line}:${i}`} onClick={() => p.open(h.path)} className="block w-full rounded-lg px-2 py-1 text-left text-[11px] hover:bg-white/10">
            <span className="block truncate font-mono text-white/90">{h.path}{h.line ? `:${h.line}` : ""}</span>{h.text && <span className="block truncate text-white/50">{h.text}</span>}
          </button>)) : <p className="px-2 py-3 text-[11px] text-white/50">Nothing found.</p>)
          : tree.length ? tree.map((n) => <Row key={n.path} n={n} depth={0} />) : <p className="px-2 py-3 text-[11px] text-white/50">No files yet. Make one, upload some, or ask Aurora to build something.</p>}
      </div>
    </div>
  );

  return (
    <div className={`flex min-h-0 flex-1 ${p.narrow ? "flex-col" : "flex-row"}`}>
      {treeOpen && treeCol}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {p.reviewing && pendingList.length ? <Review {...p} list={pendingList} /> : (
          <>
            <div className="flex items-center gap-1 overflow-x-auto border-b border-white/10 px-1 py-1">
              <button onClick={() => setTreeOpen(!treeOpen)} title={treeOpen ? "Hide the file tree" : "Show the file tree"} aria-label="Toggle the file tree" className="p-1 text-white/50 hover:text-white">{treeOpen ? <PanelLeftClose className="h-3.5 w-3.5" /> : <PanelLeftOpen className="h-3.5 w-3.5" />}</button>
              {p.tabs.map((t) => {
                const dirty = t in p.buffers && p.buffers[t] !== p.saved.get(t);
                return (
                  <div key={t} className={`flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11px] ${p.active === t ? "bg-white/15 text-white" : "text-white/60 hover:bg-white/10"}`}>
                    <button onClick={() => p.open(t)} title={t} className="max-w-[9rem] truncate">{t.split("/").pop()}</button>
                    {dirty ? <button onClick={() => p.close(t)} aria-label={`Close ${t} (not saved)`} title="Not saved. Ctrl+S saves." className="h-2 w-2 rounded-full bg-amber-300" />
                      : <button onClick={() => p.close(t)} aria-label={`Close ${t}`} className="text-white/40 hover:text-white"><X className="h-3 w-3" /></button>}
                  </div>
                );
              })}
            </div>
            {p.active ? (
              <div className="relative min-h-0 flex-1">
                <CodeEditor path={p.active} language={languageOf(p.active)} value={p.buffers[p.active] ?? p.saved.get(p.active) ?? ""} onChange={(v) => p.change(p.active!, v)} onSave={() => p.save(p.active!)} />
                {p.active in p.buffers && p.buffers[p.active] !== p.saved.get(p.active) && (
                  <button onClick={() => p.save(p.active!)} className={`${primary} absolute bottom-3 right-3 shadow-lg`}><Check className="h-3.5 w-3.5" />Save (Ctrl+S)</button>
                )}
              </div>
            ) : <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-white/50">Open a file from the tree to edit it. Type @ in the chat to show Aurora a file.</div>}
          </>
        )}
      </div>
    </div>
  );
}

function Review(p: FilesProps & { list: string[] }) {
  const [at, setAt] = useState(p.list[0]);
  const cur = p.list.includes(at) ? at : p.list[0];
  const x = p.pending[cur];
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 p-2">
        <GitCompare className="h-4 w-4 text-amber-200" /><span className="text-xs font-semibold">Review Aurora’s changes</span>
        <span className="ml-auto flex gap-1.5"><button onClick={p.rejectAll} className={danger}>Reject all</button><button onClick={p.acceptAll} className={primary}><Check className="h-3.5 w-3.5" />Accept all</button>
          <button onClick={() => p.setReviewing(false)} aria-label="Close review" className={iconBtn}><X className="h-3.5 w-3.5" /></button></span>
      </div>
      <div className="flex gap-1 overflow-x-auto border-b border-white/10 p-1">
        {p.list.map((path) => { const m = mark(p.pending[path]); return (
          <button key={path} onClick={() => setAt(path)} className={`flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11px] ${cur === path ? "bg-white/15" : "text-white/60 hover:bg-white/10"}`}><span className={`font-bold ${m?.c}`}>{m?.t}</span>{path}</button>
        ); })}
      </div>
      {x && (
        <>
          <div className="flex items-center gap-2 px-2 py-1.5 text-[11px] text-white/70">
            <span className="min-w-0 flex-1 truncate font-mono">{cur}{x.proposed === null ? " will be deleted" : x.original === null ? " is new" : ""}</span>
            <button onClick={() => p.reject(cur)} className={ghost}><X className="h-3.5 w-3.5" />Reject</button>
            <button onClick={() => p.accept(cur)} className={primary}><Check className="h-3.5 w-3.5" />Accept</button>
          </div>
          <div className="min-h-0 flex-1"><CodeDiff path={cur} original={x.original ?? ""} modified={x.proposed ?? ""} language={languageOf(cur)} inline={p.narrow} /></div>
        </>
      )}
    </div>
  );
}
