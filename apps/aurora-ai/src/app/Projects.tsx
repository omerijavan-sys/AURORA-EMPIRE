import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, FileText, FolderOpen, Loader2, MessageSquarePlus, Plus, Save, Trash2, Upload } from "lucide-react";
import { docKind, readDocText } from "@/lib/docText";
import { addProjectFile, deleteProject, deleteProjectFile, listProjects, projectFiles, saveProject, type ChatSummary, type Project, type ProjectFile } from "./chatApi";

const btn = "inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold disabled:opacity-40";
const go = `${btn} bg-gradient-to-r from-cyan-400 to-fuchsia-500 text-black`;
const field = "w-full rounded-xl border border-white/15 bg-black/20 px-3 py-2 text-sm text-white outline-none placeholder:text-white/35 focus:border-cyan-300/70";
const ACCEPT = "application/pdf,text/*,.pdf,.docx,.xlsx,.pptx,.txt,.md,.csv,.tsv,.json,.xml,.yaml,.yml,.html,.css,.js,.jsx,.ts,.tsx,.py,.java,.kt,.go,.rs,.php,.rb,.c,.cpp,.cs,.sql,.sh,.dart,.swift";
const k = (n: number) => n >= 1000 ? `${Math.round(n / 1000)}k` : String(n);

/**
 * Aurora AI 3.8, Projects (like Claude's): a project groups chats and gives every one of them the same instructions and
 * knowledge files. Aurora reads the instructions and files with each question in the project's chats.
 */
export default function Projects(o: {
  onClose: () => void; chats: ChatSummary[]; openId?: string | null;
  /** start a new chat in this project */ onNewChat: (p: Project, files: ProjectFile[]) => void;
  /** open a saved chat */ onPick: (id: string) => void;
  /** the projects changed (renamed, deleted, files added) */ onChanged: () => void;
}) {
  const [list, setList] = useState<Project[] | null | undefined>(undefined); // undefined: loading; null: not switched on yet
  const [openId, setOpenId] = useState<string | null>(o.openId ?? null);
  const [creating, setCreating] = useState(false);
  const load = useCallback(async () => {
    try { setList(await listProjects()); } catch (e) { setList([]); toast.error(e instanceof Error ? e.message : "Couldn't load your projects"); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const open = list?.find((p) => p.id === openId) ?? null;
  const changed = () => { void load(); o.onChanged(); };

  return (
    <div className="fixed inset-0 z-[96] overflow-y-auto bg-[#07061a] text-white">
      <div className="safe-area-top sticky top-0 z-10 bg-[#07061a]/90 px-3 py-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <button onClick={() => open ? setOpenId(null) : o.onClose()} aria-label="Back" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10"><ArrowLeft className="h-4 w-4" /></button>
          <h1 className="flex min-w-0 flex-1 items-center gap-2 text-lg font-bold"><FolderOpen className="h-5 w-5 shrink-0 text-cyan-300" /><span className="truncate">{open ? open.name : "Projects"}</span></h1>
          {!open && list && <button onClick={() => setCreating(true)} className={go}><Plus className="h-3.5 w-3.5" />New project</button>}
        </div>
      </div>
      <div className="mx-auto max-w-2xl px-4 pb-10">
        {list === undefined && <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-white/60" /></div>}
        {list === null && <p className="py-10 text-center text-sm text-white/60">Projects are almost ready. They switch on with the next Aurora AI update.</p>}
        {creating && <NewProject onCancel={() => setCreating(false)} onMade={(id) => { setCreating(false); setOpenId(id); changed(); }} />}
        {list && !open && !creating && (
          list.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <FolderOpen className="h-10 w-10 text-cyan-300" />
              <p className="max-w-sm text-sm text-white/70">Keep chats about one thing together. Give the project instructions and add files (PDF, Word, Excel, PowerPoint, text or code), and Aurora reads them in every chat in it.</p>
              <button onClick={() => setCreating(true)} className={go}><Plus className="h-3.5 w-3.5" />New project</button>
            </div>
          ) : (
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {list.map((p) => (
                <button key={p.id} onClick={() => setOpenId(p.id)} className="rounded-2xl border border-white/10 bg-white/5 p-3 text-left hover:bg-white/10">
                  <p className="truncate font-semibold">{p.name}</p>
                  <p className="mt-0.5 line-clamp-2 text-xs text-white/55">{p.instructions || "No instructions yet"}</p>
                  <p className="mt-1.5 text-[10px] text-white/40">{p.chats} chat{p.chats === 1 ? "" : "s"} · {p.files} file{p.files === 1 ? "" : "s"}</p>
                </button>
              ))}
            </div>
          )
        )}
        {open && <ProjectView key={open.id} project={open} chats={o.chats.filter((c) => c.project === open.id)} onNewChat={o.onNewChat} onPick={o.onPick} onChanged={changed} onDeleted={() => { setOpenId(null); changed(); }} />}
      </div>
    </div>
  );
}

function NewProject({ onCancel, onMade }: { onCancel: () => void; onMade: (id: string) => void }) {
  const [name, setName] = useState("");
  const [ins, setIns] = useState("");
  const [busy, setBusy] = useState(false);
  const make = async () => {
    setBusy(true);
    try { onMade(await saveProject(null, name, ins)); } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't make the project"); } finally { setBusy(false); }
  };
  return (
    <div className="mt-3 space-y-3 rounded-2xl border border-white/10 bg-white/5 p-4">
      <p className="text-sm font-semibold">New project</p>
      <input value={name} onChange={(e) => setName(e.target.value.slice(0, 80))} placeholder="Name, like “My shop” or “Final year project”" className={field} autoFocus />
      <textarea value={ins} onChange={(e) => setIns(e.target.value.slice(0, 8000))} rows={4} placeholder="Instructions for Aurora in this project (optional), like “Answer as my accountant. Prices are in KES.”" className={`${field} resize-y`} />
      <div className="flex justify-end gap-2"><button onClick={onCancel} className={btn}>Cancel</button><button onClick={() => void make()} disabled={!name.trim() || busy} className={go}>{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}Make it</button></div>
    </div>
  );
}

function ProjectView({ project, chats, onNewChat, onPick, onChanged, onDeleted }: {
  project: Project; chats: ChatSummary[]; onNewChat: (p: Project, files: ProjectFile[]) => void; onPick: (id: string) => void; onChanged: () => void; onDeleted: () => void;
}) {
  const [name, setName] = useState(project.name);
  const [ins, setIns] = useState(project.instructions);
  const [files, setFiles] = useState<ProjectFile[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const loadFiles = useCallback(async () => { try { setFiles(await projectFiles(project.id)); } catch (e) { setFiles([]); toast.error(e instanceof Error ? e.message : "Couldn't load the files"); } }, [project.id]);
  useEffect(() => { void loadFiles(); }, [loadFiles]);
  const dirty = name.trim() !== project.name || ins !== project.instructions;
  const total = (files ?? []).reduce((n, f) => n + f.chars, 0);

  const save = async () => {
    setSaving(true);
    try { await saveProject(project.id, name, ins); toast.success("Saved. Aurora follows it in this project's chats."); onChanged(); } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't save"); } finally { setSaving(false); }
  };
  const add = async (list: FileList | null) => {
    if (!list?.length) return;
    for (const f of Array.from(list).slice(0, 10)) {
      if (!docKind(f.name, f.type)) { toast.error(`Aurora can't read ${f.name} yet. Try PDF, Word, Excel, PowerPoint, text or code.`); continue; }
      if (f.size > 30 * 1024 * 1024) { toast.error(`${f.name} is over 30 MB`); continue; }
      setAdding(f.name);
      try {
        const d = await readDocText(f);
        if (!d.text.trim()) throw new Error(`${f.name} has no text Aurora can read.`);
        const text = d.text.slice(0, 200_000);
        await addProjectFile(project.id, f.name, text);
        if (d.truncated) toast(`${f.name} is long, so the project keeps its first ${k(text.length)} characters.`);
      } catch (e) { toast.error(e instanceof Error ? e.message : `Couldn't add ${f.name}`); }
    }
    setAdding(null); if (input.current) input.current.value = "";
    await loadFiles(); onChanged();
  };
  const remove = async (f: ProjectFile) => {
    if (!window.confirm(`Remove ${f.name} from this project?`)) return;
    if (await deleteProjectFile(f.id)) { await loadFiles(); onChanged(); } else toast.error("Couldn't remove it");
  };
  const del = async () => {
    if (!window.confirm(`Delete the project “${project.name}” and its files? Its chats stay in your chat list.`)) return;
    if (await deleteProject(project.id)) { toast.success("Project deleted"); onDeleted(); } else toast.error("Couldn't delete it");
  };

  return (
    <div className="mt-2 space-y-5">
      <button onClick={() => files && onNewChat(project, files)} disabled={!files} className={`${go} w-full justify-center py-2.5 text-sm`}><MessageSquarePlus className="h-4 w-4" />New chat in this project</button>

      <section className="space-y-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-white/45">Name and instructions</p>
        <input value={name} onChange={(e) => setName(e.target.value.slice(0, 80))} className={field} aria-label="Project name" />
        <textarea value={ins} onChange={(e) => setIns(e.target.value.slice(0, 8000))} rows={5} aria-label="Instructions" placeholder="How Aurora should work in this project: who you are, the tone, what to focus on, what to avoid." className={`${field} resize-y`} />
        <div className="flex items-center justify-between text-[10px] text-white/40"><span>{ins.length.toLocaleString()} / 8,000</span>
          <button onClick={() => void save()} disabled={!dirty || !name.trim() || saving} className={go}>{saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}Save</button></div>
      </section>

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-white/45">Files Aurora reads ({files?.length ?? 0} of 20 · {k(total)} of 400k characters)</p>
          <button onClick={() => input.current?.click()} disabled={!!adding || (files?.length ?? 0) >= 20} className={btn}>{adding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}Add files</button>
        </div>
        <input ref={input} type="file" multiple accept={ACCEPT} hidden onChange={(e) => void add(e.target.files)} />
        {adding && <p className="text-xs text-white/60">Reading {adding}…</p>}
        {files === null ? <Loader2 className="h-4 w-4 animate-spin text-white/50" /> : files.length === 0 ? (
          <p className="rounded-xl border border-dashed border-white/15 px-3 py-4 text-center text-xs text-white/50">Add notes, price lists, a syllabus, your CV, code or reports. They're read on your device and only their text is kept.</p>
        ) : files.map((f) => (
          <div key={f.id} className="flex items-center gap-2 rounded-xl bg-white/5 px-3 py-2">
            <FileText className="h-4 w-4 shrink-0 text-cyan-200" />
            <span className="min-w-0 flex-1 truncate text-sm">{f.name}</span>
            <span className="shrink-0 text-[10px] text-white/40">{k(f.chars)} chars</span>
            <button onClick={() => void remove(f)} aria-label={`Remove ${f.name}`} className="p-1 text-white/40 hover:text-rose-300"><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        ))}
        {total > 60_000 && <p className="text-[11px] text-amber-100/80">Aurora reads about 70k characters of project text with each question, so with this much text the later files may be cut short. Long questions use more credits.</p>}
      </section>

      <section className="space-y-1">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-white/45">Chats</p>
        {chats.length === 0 ? <p className="text-xs text-white/50">No chats yet. Start one above.</p> : chats.map((c) => (
          <button key={c.id} onClick={() => onPick(c.id)} className="block w-full truncate rounded-xl px-3 py-2 text-left text-sm hover:bg-white/10">{c.title}</button>
        ))}
      </section>

      <button onClick={() => void del()} className="inline-flex items-center gap-1.5 text-xs text-rose-300/80 hover:text-rose-300"><Trash2 className="h-3.5 w-3.5" />Delete this project</button>
    </div>
  );
}
