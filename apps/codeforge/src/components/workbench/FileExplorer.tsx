"use client";

import { ChevronDown, ChevronRight, FilePlus2, FolderOpen, FolderClosed, Pencil, Trash2 } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { basename, cleanPath, comparePaths, dirname } from "@/lib/project/paths";
import type { ProjectFile } from "@/lib/project/types";
import { IconButton } from "../ui/buttons";
import { FileIcon } from "./FileIcon";

interface Props {
  files: ProjectFile[];
  active: string;
  onOpen: (path: string) => void;
  onCreate: (path: string) => string | null;
  onRename: (from: string, to: string) => string | null;
  onDelete: (path: string) => void;
}

interface Node {
  name: string;
  path: string;
  children?: Node[];
}

function buildTree(files: ProjectFile[]): Node[] {
  const root: Node = { name: "", path: "", children: [] };
  for (const f of [...files].sort((a, b) => comparePaths(a.path, b.path))) {
    const parts = f.path.split("/");
    let node = root;
    parts.forEach((part, i) => {
      const path = parts.slice(0, i + 1).join("/");
      if (i === parts.length - 1) {
        node.children!.push({ name: part, path });
      } else {
        let next = node.children!.find((c) => c.children && c.name === part);
        if (!next) {
          next = { name: part, path, children: [] };
          node.children!.push(next);
        }
        node = next;
      }
    });
  }
  return root.children!;
}

export function FileExplorer({ files, active, onOpen, onCreate, onRename, onDelete }: Props) {
  const tree = useMemo(() => buildTree(files), [files]);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<{ mode: "new" | "rename"; path: string; value: string } | null>(null);
  const [error, setError] = useState("");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const clean = cleanPath(editing.value);
    if (!clean) return setError("Use letters, numbers, - _ . and / (no ..)");
    const err = editing.mode === "new" ? onCreate(clean) : onRename(editing.path, clean);
    if (err) return setError(err);
    setEditing(null);
    setError("");
  };

  const toggle = (p: string) =>
    setClosed((s) => {
      const n = new Set(s);
      if (n.has(p)) n.delete(p);
      else n.add(p);
      return n;
    });

  const input = (
    <form onSubmit={submit} className="px-2 py-1">
      <input
        autoFocus
        value={editing?.value ?? ""}
        onChange={(e) => setEditing((s) => (s ? { ...s, value: e.target.value } : s))}
        onBlur={() => !error && setEditing(null)}
        onKeyDown={(e) => e.key === "Escape" && (setEditing(null), setError(""))}
        spellCheck={false}
        aria-label={editing?.mode === "new" ? "New file path" : "Rename file"}
        className="w-full rounded-md border border-gold/50 bg-black/40 px-2 py-1 font-mono text-xs text-white outline-none"
      />
      {error && <p className="mt-1 text-[11px] text-red-400">{error}</p>}
    </form>
  );

  const render = (nodes: Node[], depth: number) =>
    nodes.map((n) => {
      const pad = { paddingLeft: 8 + depth * 12 };
      if (n.children) {
        const isClosed = closed.has(n.path);
        return (
          <li key={`d:${n.path}`}>
            <button onClick={() => toggle(n.path)} style={pad} className="flex w-full items-center gap-1.5 py-1 pr-2 text-left text-xs text-zinc-300 hover:bg-white/5">
              {isClosed ? <ChevronRight className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              {isClosed ? <FolderClosed className="h-3.5 w-3.5 text-gold/80" /> : <FolderOpen className="h-3.5 w-3.5 text-gold/80" />}
              <span className="truncate">{n.name}</span>
            </button>
            {!isClosed && <ul>{render(n.children, depth + 1)}</ul>}
          </li>
        );
      }
      if (editing?.mode === "rename" && editing.path === n.path) return <li key={`f:${n.path}`}>{input}</li>;
      const isActive = n.path === active;
      return (
        <li key={`f:${n.path}`} className="group relative">
          <button
            onClick={() => onOpen(n.path)}
            style={{ paddingLeft: 20 + depth * 12 }}
            className={`flex w-full items-center gap-1.5 py-1 pr-14 text-left text-xs transition ${
              isActive ? "bg-gradient-to-r from-crimson/20 to-transparent text-white" : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
            }`}
          >
            {isActive && <span className="absolute inset-y-1 left-0 w-0.5 rounded-full bg-gradient-to-b from-crimson to-gold" />}
            <FileIcon path={n.path} />
            <span className="truncate">{n.name}</span>
          </button>
          <span className="absolute inset-y-0 right-1 hidden items-center group-hover:flex group-focus-within:flex">
            <IconButton label={`Rename ${n.name}`} className="h-6 w-6" onClick={() => (setError(""), setEditing({ mode: "rename", path: n.path, value: n.path }))}>
              <Pencil className="h-3 w-3" />
            </IconButton>
            <IconButton label={`Delete ${n.name}`} className="h-6 w-6 hover:text-red-400" onClick={() => onDelete(n.path)}>
              <Trash2 className="h-3 w-3" />
            </IconButton>
          </span>
        </li>
      );
    });

  return (
    <nav aria-label="Files" className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between px-3 py-2">
        <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">Files</span>
        <IconButton
          label="New file"
          className="h-6 w-6"
          onClick={() => {
            setError("");
            const dir = dirname(active);
            setEditing({ mode: "new", path: "", value: dir ? `${dir}/` : "" });
          }}
        >
          <FilePlus2 className="h-3.5 w-3.5" />
        </IconButton>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto pb-4">
        {editing?.mode === "new" && <li>{input}</li>}
        {render(tree, 0)}
      </ul>
      <p className="border-t border-white/5 px-3 py-2 text-[10px] leading-snug text-zinc-600">
        Tip: type <span className="font-mono text-zinc-500">src/{basename("utils.js")}</span> to make a folder.
      </p>
    </nav>
  );
}
