import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, Clapperboard, Copy, FolderOpen, Pencil, Plus, Sparkles, Trash2, Upload, Film } from "lucide-react";
import { createProject, deleteProject, duplicateProject, getSetup, links, myProjects, renameProject, type ProjectRow, type Setup } from "./api";
import { ACCEPT, handleError, typed } from "./ctx";
import { setPending } from "./pending";
import type { Aspect } from "./types";
import { fmtBytes, fmtTime } from "./types";
import type { PlanId } from "@/app/credits";

const ASPECTS: { a: Aspect; label: string }[] = [{ a: "9:16", label: "9:16 Reels, TikTok" }, { a: "16:9", label: "16:9 YouTube" }, { a: "1:1", label: "1:1 Square" }, { a: "4:5", label: "4:5 Feed" }];

/** Aurora AI's Video section: Generate Video, Upload Video, New Project and My Projects. */
export default function StudioHome({ onNeedPlan, onNeedSignIn }: { onNeedPlan: (why: string, needs?: PlanId) => void; onNeedSignIn: (why: string) => void }) {
  const nav = useNavigate();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [list, setList] = useState<ProjectRow[] | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [aspect, setAspect] = useState<Aspect>("9:16");
  const [busy, setBusy] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const err = (e: unknown) => handleError({ needPlan: onNeedPlan, needSignIn: onNeedSignIn }, e);

  const load = async () => {
    try {
      const [s, l] = await Promise.all([getSetup(), myProjects()]);
      setSetup(s); setList(l);
      for (const p of l) if (p.thumb_media) void links(p.id, [p.thumb_media]).then((r) => { const u = r.urls[p.thumb_media!]?.thumb; if (u) setThumbs((t) => ({ ...t, [p.id]: u })); }).catch(() => {});
    } catch (e) { err(e); setList([]); }
  };
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const make = async (name: string, then?: (id: string) => void) => {
    setBusy(true);
    try { const p = await createProject(name, aspect); then?.(p.id); return p.id; } catch (e) { err(e); return null; } finally { setBusy(false); }
  };
  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    const f = [...files].map(typed);
    await make(f[0].name.replace(/\.\w+$/, "").slice(0, 80) || "My video", (id) => { setPending(id, f); nav(`/video-studio/${id}?panel=media`); });
  };
  const rename = async (p: ProjectRow) => { const n = prompt("Project name", p.name)?.trim(); if (n && n !== p.name) { if (await renameProject(p.id, n).catch(() => false)) void load(); else toast.error("Couldn't rename it"); } };
  const dup = async (p: ProjectRow) => { try { await duplicateProject(p.id); toast.success("Copied."); void load(); } catch (e) { err(e); } };
  const del = async (p: ProjectRow) => {
    if (!confirm(`Delete "${p.name}" and all its files? This can't be undone.`)) return;
    try { await deleteProject(p.id); setList((l) => l?.filter((x) => x.id !== p.id) ?? null); } catch (e) { err(e); }
  };
  const L = setup?.limits;

  return (
    <div className="fixed inset-0 overflow-y-auto bg-[#07061a] text-white">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(124,58,237,0.3),transparent_60%)]" />
      <div className="safe-area-top relative mx-auto max-w-5xl px-4 pb-16 pt-3">
        <header className="mb-5 flex items-center gap-2">
          <button onClick={() => nav("/")} aria-label="Back to Aurora" className="rounded-full bg-white/10 p-2"><ArrowLeft className="h-4 w-4" /></button>
          <Clapperboard className="h-5 w-5 text-fuchsia-300" />
          <h1 className="text-lg font-black tracking-wide">Video Studio</h1>
          {L && <span className="ml-auto rounded-full bg-white/10 px-3 py-1 text-[11px]">{L.plan_name}: {L.max_height === 2160 ? "4K" : `${L.max_height}p`} export · {fmtBytes(L.project_bytes)} a project{L.watermark ? " · watermark" : ""}</span>}
        </header>
        <input ref={pick} type="file" multiple accept={ACCEPT} hidden onChange={(e) => { void upload(e.target.files); e.target.value = ""; }} />
        <div className="mb-3 flex flex-wrap gap-1.5">
          {ASPECTS.map((x) => <button key={x.a} onClick={() => setAspect(x.a)} className={`rounded-full px-3 py-1 text-[11px] font-semibold ${aspect === x.a ? "bg-fuchsia-500/30 text-fuchsia-50" : "bg-white/10 text-white/70"}`}>{x.label}</button>)}
        </div>
        <div className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Card icon={Sparkles} title="Generate Video" text="Describe a clip and an AI model makes it" onClick={() => void make("AI video", (id) => nav(`/video-studio/${id}?panel=ai`))} disabled={busy} />
          <Card icon={Upload} title="Upload Video" text="Your own videos, photos and music" onClick={() => pick.current?.click()} disabled={busy} />
          <Card icon={Plus} title="New Project" text={`An empty ${aspect} timeline`} onClick={() => void make("Untitled project", (id) => nav(`/video-studio/${id}`))} disabled={busy} />
          <Card icon={FolderOpen} title="My Projects" text={list ? `${list.length} project${list.length === 1 ? "" : "s"}` : "Loading…"} onClick={() => document.getElementById("projects")?.scrollIntoView({ behavior: "smooth" })} />
        </div>
        <h2 id="projects" className="mb-3 text-sm font-bold">My Projects</h2>
        {L?.keep_days && <p className="mb-3 text-[11px] text-amber-200/80">On {L.plan_name}, projects are deleted {L.keep_days} days after their last change. Pro keeps them until you delete them.</p>}
        {list === null ? <p className="text-xs text-white/50">Loading…</p> : !list.length ? <p className="rounded-2xl border border-dashed border-white/15 p-6 text-center text-xs text-white/50">No projects yet. Start one above.</p> : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {list.map((p) => (
              <div key={p.id} className="overflow-hidden rounded-2xl border border-white/10 bg-white/5">
                <button onClick={() => nav(`/video-studio/${p.id}`)} className="relative block aspect-video w-full bg-black/40">
                  {thumbs[p.id] ? <img src={thumbs[p.id]} alt="" className="h-full w-full object-cover" /> : <Film className="absolute inset-0 m-auto h-7 w-7 text-white/30" />}
                  <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1.5 text-[10px]">{fmtTime(p.duration).slice(0, 5)}</span>
                  <span className="absolute left-1 top-1 rounded bg-black/60 px-1.5 text-[9px]">{p.aspect}</span>
                </button>
                <div className="p-2">
                  <p className="truncate text-xs font-semibold">{p.name}</p>
                  <p className="text-[10px] text-white/45">Edited {new Date(p.updated_at).toLocaleDateString()}{p.expires_at ? ` · deleted ${new Date(p.expires_at).toLocaleDateString()}` : ""}</p>
                  <div className="mt-1.5 flex gap-1">
                    <button onClick={() => nav(`/video-studio/${p.id}`)} className="flex-1 rounded-lg bg-white/10 py-1 text-[10px] font-semibold">Open</button>
                    <button onClick={() => void rename(p)} aria-label="Rename" className="rounded-lg bg-white/10 p-1"><Pencil className="h-3 w-3" /></button>
                    <button onClick={() => void dup(p)} aria-label="Duplicate" className="rounded-lg bg-white/10 p-1"><Copy className="h-3 w-3" /></button>
                    <button onClick={() => void del(p)} aria-label="Delete" className="rounded-lg bg-rose-500/20 p-1 text-rose-100"><Trash2 className="h-3 w-3" /></button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const Card = ({ icon: I, title, text, onClick, disabled }: { icon: typeof Plus; title: string; text: string; onClick: () => void; disabled?: boolean }) => (
  <button onClick={onClick} disabled={disabled} className="flex flex-col items-start gap-2 rounded-2xl border border-white/10 bg-gradient-to-br from-white/10 to-white/[0.02] p-4 text-left transition hover:border-fuchsia-400/50 disabled:opacity-50">
    <span className="rounded-xl bg-gradient-to-br from-cyan-400 to-fuchsia-500 p-2 text-black"><I className="h-5 w-5" /></span>
    <span className="text-sm font-bold">{title}</span>
    <span className="text-[11px] text-white/55">{text}</span>
  </button>
);
