"use client";

import { Copy, FileArchive, FolderOpen, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { deleteProject, listProjects, loadProject, storageUsed, type ProjectMeta } from "@/lib/project/library";
import { download, slug, zipProject } from "@/lib/project/export";
import { GlassButton, IconButton } from "../ui/buttons";
import { Modal } from "../ui/Modal";

interface Props {
  open: boolean;
  currentId: string;
  onClose: () => void;
  onOpen: (id: string) => void;
  onDuplicate: (id: string) => void;
  onNew: () => void;
  onDeleted: (id: string) => void;
}

function ago(t: number): string {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(t).toLocaleDateString();
}

export function LibraryDialog({ open, currentId, onClose, onOpen, onDuplicate, onNew, onDeleted }: Props) {
  const [items, setItems] = useState<ProjectMeta[]>([]);
  const [used, setUsed] = useState(0);
  const refresh = () => {
    setItems(listProjects());
    setUsed(storageUsed());
  };
  useEffect(() => {
    if (open) refresh();
  }, [open]);

  return (
    <Modal open={open} onClose={onClose} title="Project library" wide>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <GlassButton onClick={onNew}>
          <Plus className="h-4 w-4" /> New project
        </GlassButton>
        <span className="ml-auto text-xs text-zinc-500">
          {items.length} project{items.length === 1 ? "" : "s"} · {(used / 1024).toFixed(0)} KB in this browser
        </span>
      </div>
      <ul className="divide-y divide-white/5 overflow-hidden rounded-2xl border border-white/10">
        {items.map((m) => (
          <li key={m.id} className={`flex items-center gap-3 px-4 py-3 ${m.id === currentId ? "bg-gradient-to-r from-crimson/10 to-transparent" : ""}`}>
            <button className="min-w-0 flex-1 text-left" onClick={() => onOpen(m.id)}>
              <p className="truncate text-sm font-medium text-white">
                {m.title}
                {m.id === currentId && <span className="ml-2 rounded-full bg-gold/15 px-1.5 py-0.5 text-[10px] text-gold">open</span>}
              </p>
              <p className="text-xs text-zinc-500">
                {m.runtime === "python" ? "Python" : "Web"} · {m.files} file{m.files === 1 ? "" : "s"} · {ago(m.updatedAt)}
              </p>
            </button>
            <IconButton label="Open" onClick={() => onOpen(m.id)}>
              <FolderOpen className="h-4 w-4" />
            </IconButton>
            <IconButton label="Duplicate" onClick={() => onDuplicate(m.id)}>
              <Copy className="h-4 w-4" />
            </IconButton>
            <IconButton
              label="Download ZIP"
              onClick={async () => {
                const p = loadProject(m.id);
                if (p) download(`${slug(p.title)}.zip`, await zipProject(p));
              }}
            >
              <FileArchive className="h-4 w-4" />
            </IconButton>
            <IconButton
              label="Delete"
              className="hover:text-red-400"
              onClick={() => {
                if (!confirm(`Delete "${m.title}" from this browser? This can't be undone.`)) return;
                deleteProject(m.id);
                onDeleted(m.id);
                refresh();
              }}
            >
              <Trash2 className="h-4 w-4" />
            </IconButton>
          </li>
        ))}
        {items.length === 0 && <li className="px-4 py-6 text-center text-sm text-zinc-500">No saved projects yet.</li>}
      </ul>
      <p className="mt-3 text-xs text-zinc-500">Projects are saved automatically, only in this browser. Download a ZIP to keep a copy elsewhere.</p>
    </Modal>
  );
}
