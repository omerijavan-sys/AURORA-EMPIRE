/** My Projects: open, rename, duplicate and delete your studio projects, or start a new one. */
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Copy, Loader2, Music2, Pencil, Plus, RefreshCw, Trash2, ArrowLeft } from "lucide-react";
import { createProject, deleteProject, duplicateProject, listProjects, renameProject, SignInNeeded, UpgradeNeeded } from "./api";
import { newDoc, type ProjectSummary } from "./types";

const when = (iso: string) => {
  const d = new Date(iso), mins = (Date.now() - d.getTime()) / 60000;
  if (mins < 1) return "just now";
  if (mins < 60) return `${Math.floor(mins)} min ago`;
  if (mins < 1440) return `${Math.floor(mins / 60)} h ago`;
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
};

export default function ProjectList({ onLocked, onSignIn }: { onLocked: () => void; onSignIn: () => void }) {
  const nav = useNavigate();
  const [list, setList] = useState<ProjectSummary[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const fail = (e: unknown) => {
    if (e instanceof UpgradeNeeded) onLocked();
    else if (e instanceof SignInNeeded) onSignIn();
    else toast.error(e instanceof Error ? e.message : "Something went wrong.");
  };
  const load = () => { setErr(null); listProjects().then(setList).catch((e) => { if (e instanceof UpgradeNeeded || e instanceof SignInNeeded) fail(e); else setErr(e instanceof Error ? e.message : "Couldn't load your projects."); }); };
  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps

  const make = async () => {
    setBusy("new");
    try {
      const n = (list?.length ?? 0) + 1;
      const p = await createProject({ name: `My song ${n}`, bpm: 120, key_root: "C", scale: "minor", time_sig: "4/4", doc: newDoc(), lyrics: "" });
      nav(`/studio/${p.id}`);
    } catch (e) { fail(e); } finally { setBusy(null); }
  };
  const rename = async (p: ProjectSummary) => {
    const name = window.prompt("Rename project", p.name)?.trim();
    if (!name || name === p.name) return;
    setBusy(p.id);
    try { const r = await renameProject(p.id, name.slice(0, 80)); setList((l) => l?.map((x) => x.id === p.id ? { ...x, ...r } : x) ?? null); } catch (e) { fail(e); } finally { setBusy(null); }
  };
  const duplicate = async (p: ProjectSummary) => {
    setBusy(p.id);
    try {
      const r = await duplicateProject(p.id, `${p.name} (copy)`.slice(0, 80));
      setList((l) => [r.project, ...(l ?? [])]);
      if (r.missing) toast(`Copied, but ${r.missing} recording${r.missing > 1 ? "s" : ""} couldn't be copied.`); else toast.success("Project copied.");
    } catch (e) { fail(e); } finally { setBusy(null); }
  };
  const remove = async (p: ProjectSummary) => {
    if (!window.confirm(`Delete “${p.name}” and its recordings? This can't be undone.`)) return;
    setBusy(p.id);
    try { await deleteProject(p.id); setList((l) => l?.filter((x) => x.id !== p.id) ?? null); toast.success("Project deleted."); } catch (e) { fail(e); } finally { setBusy(null); }
  };

  return (
    <div className="mx-auto h-full w-full max-w-4xl overflow-auto px-4 py-5">
      <div className="mb-4 flex items-center gap-2">
        <button onClick={() => { location.href = `${import.meta.env.BASE_URL}`; }} aria-label="Back to Aurora" className="rounded-md p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"><ArrowLeft className="h-4 w-4" /></button>
        <div>
          <h1 className="bg-gradient-to-r from-cyan-300 to-fuchsia-300 bg-clip-text text-2xl font-black text-transparent">Astria Studio</h1>
          <p className="text-xs text-zinc-400">Your music projects, saved to your Primegram X account.</p>
        </div>
        <button onClick={() => void make()} disabled={busy === "new"} className="ml-auto flex items-center gap-1.5 rounded-full bg-gradient-to-r from-cyan-400 to-fuchsia-500 px-4 py-2 text-sm font-bold text-black disabled:opacity-60">
          {busy === "new" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}New project</button>
      </div>
      {err && <div role="alert" className="flex items-center gap-2 rounded-lg border border-rose-400/30 bg-rose-500/10 p-3 text-sm text-rose-100">{err}<button onClick={load} className="ml-auto flex items-center gap-1 rounded bg-white/10 px-2 py-1 text-xs"><RefreshCw className="h-3 w-3" />Try again</button></div>}
      {!list && !err && <div className="flex items-center gap-2 p-6 text-sm text-zinc-400"><Loader2 className="h-4 w-4 animate-spin" />Loading your projects…</div>}
      {list && !list.length && (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-white/15 p-10 text-center">
          <Music2 className="h-8 w-8 text-cyan-300" />
          <p className="text-sm text-zinc-300">No projects yet. Start one: it opens with vocal, drums, bass, melody, chords and FX tracks.</p>
          <button onClick={() => void make()} disabled={busy === "new"} className="rounded-full bg-white/10 px-4 py-2 text-sm font-semibold text-white hover:bg-white/15">Start a project</button>
        </div>
      )}
      {list && !!list.length && (
        <ul className="grid gap-2 sm:grid-cols-2">
          {list.map((p) => (
            <li key={p.id} className="group flex items-center gap-3 rounded-xl border border-white/10 bg-[#14141b] p-3 hover:border-cyan-400/40">
              <button onClick={() => nav(`/studio/${p.id}`)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-500/30 to-fuchsia-500/30"><Music2 className="h-5 w-5 text-white" /></span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-white">{p.name}</span>
                  <span className="block text-[11px] text-zinc-400">{Number(p.bpm)} BPM · {p.key_root} {p.scale.replace(/_/g, " ")} · {p.time_sig} · {when(p.updated_at)}</span>
                </span>
              </button>
              {busy === p.id ? <Loader2 className="h-4 w-4 animate-spin text-zinc-400" /> : (
                <div className="flex gap-0.5">
                  <button onClick={() => void rename(p)} aria-label={`Rename ${p.name}`} className="rounded p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"><Pencil className="h-3.5 w-3.5" /></button>
                  <button onClick={() => void duplicate(p)} aria-label={`Duplicate ${p.name}`} className="rounded p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"><Copy className="h-3.5 w-3.5" /></button>
                  <button onClick={() => void remove(p)} aria-label={`Delete ${p.name}`} className="rounded p-1.5 text-zinc-400 hover:bg-rose-500/20 hover:text-rose-200"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
