import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, Captions, Clapperboard, Cloud, CloudOff, Download, History, Layers, Music2, Palette, Redo2, SlidersHorizontal, Smile, Sparkles, Type, Undo2, Wand2, ArrowLeftRight, Pencil } from "lucide-react";
import AuroraAura from "@/components/AuroraAura";
import { getProject, getSetup, getVersion, listVersions, saveProject, type Setup } from "./api";
import { StudioContext, Uploads, handleError, type PanelId, type Studio } from "./ctx";
import { MediaStore } from "./media";
import { Player } from "./player";
import { Editor as EditorState, useEditor } from "./store";
import type { Aspect, Project } from "./types";
import { newProject, projectDuration } from "./types";
import Preview from "./Preview";
import Timeline from "./Timeline";
import ExportDialog from "./ExportDialog";
import MediaPanel from "./panels/MediaPanel";
import AIPanel from "./panels/AIPanel";
import TextPanel from "./panels/TextPanel";
import CaptionsPanel from "./panels/CaptionsPanel";
import AudioPanel from "./panels/AudioPanel";
import EditPanel from "./panels/EditPanel";
import { AdjustPanel, EffectsPanel, FiltersPanel, StickersPanel, TransitionsPanel } from "./panels/LookPanels";
import { takePending } from "./pending";
import type { PlanId } from "@/app/credits";

const TABS: { id: PanelId; label: string; icon: typeof Layers }[] = [
  { id: "media", label: "Media", icon: Layers }, { id: "ai", label: "AI Generate", icon: Sparkles }, { id: "text", label: "Text", icon: Type },
  { id: "captions", label: "Captions", icon: Captions }, { id: "audio", label: "Audio", icon: Music2 }, { id: "stickers", label: "Stickers", icon: Smile },
  { id: "effects", label: "Effects", icon: Wand2 }, { id: "transitions", label: "Transitions", icon: ArrowLeftRight }, { id: "filters", label: "Filters", icon: Palette },
  { id: "adjust", label: "Adjust", icon: SlidersHorizontal }, { id: "edit", label: "Edit", icon: Pencil },
];
const PANELS: Record<PanelId, () => JSX.Element> = { media: MediaPanel, ai: AIPanel, text: TextPanel, captions: CaptionsPanel, audio: AudioPanel, stickers: StickersPanel, effects: EffectsPanel, transitions: TransitionsPanel, filters: FiltersPanel, adjust: AdjustPanel, edit: EditPanel };
const BACKUP = (id: string) => `aurora_studio_backup:${id}`;

type Loaded = { studio: Studio; name: string; savedAt: string; expires: string | null };

export default function StudioEditor({ onNeedPlan, onNeedSignIn }: { onNeedPlan: (why: string, needs?: PlanId) => void; onNeedSignIn: (why: string) => void }) {
  const { projectId = "" } = useParams();
  const [q] = useSearchParams();
  const nav = useNavigate();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [panel, setPanel] = useState<PanelId>((q.get("panel") as PanelId) || "media");

  useEffect(() => {
    let live = true; let made: Studio | null = null;
    (async () => {
      try {
        const [setup, got] = await Promise.all([getSetup(), getProject(projectId)]);
        if (!got) { setErr("This project isn't there. It may have been deleted or expired."); return; }
        let data = (got.project.data && (got.project.data as Project).tracks ? got.project.data : newProject(got.project.aspect)) as Project;
        // work kept on this device that the server never got (closed tab, lost connection)
        try {
          const b = JSON.parse(localStorage.getItem(BACKUP(projectId)) || "null");
          if (b?.data?.tracks && Date.parse(b.at) > Date.parse(got.project.updated_at) + 2000) {
            if (confirm("This device has changes to this project that weren't saved. Bring them back?")) data = b.data;
            else localStorage.removeItem(BACKUP(projectId));
          }
        } catch { /* ignore */ }
        const editor = new EditorState(data);
        const media = new MediaStore(projectId);
        media.set(got.media);
        editor.media = (id) => media.info(id);
        const player = new Player(editor, media);
        player.watermark = setup.limits.watermark;
        const studio: Studio = { editor, media, player, setup, projectId, uploads: null as unknown as Uploads, needPlan: onNeedPlan, needSignIn: onNeedSignIn, openPanel: setPanel };
        studio.uploads = new Uploads(projectId, media, (e) => handleError(studio, e));
        made = studio;
        if (!live) return;
        setLoaded({ studio, name: got.project.name, savedAt: got.project.updated_at, expires: got.project.expires_at });
        const files = takePending(projectId);
        if (files.length) studio.uploads.add(files, { then: (m) => editor.addMedia(m) });
      } catch (e) { handleError({ needPlan: onNeedPlan, needSignIn: onNeedSignIn }, e); setErr((e as Error).message || "Couldn't open the project."); }
    })();
    return () => { live = false; if (made) { made.player.destroy(); made.media.destroy(); } };
  }, [projectId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (err) return <div className="fixed inset-0 flex flex-col items-center justify-center gap-3 bg-[#07061a] p-6 text-center text-white"><p className="text-sm text-white/70">{err}</p><button onClick={() => nav("/video-studio")} className="rounded-full bg-white/10 px-4 py-2 text-sm">Back to Video Studio</button></div>;
  if (!loaded) return <div className="fixed inset-0 flex flex-col items-center justify-center gap-3 bg-[#07061a] text-white"><AuroraAura size={110} state="thinking" /><p className="text-xs text-white/60">Opening your project…</p></div>;
  return <StudioContext.Provider value={{ ...loaded.studio, openPanel: setPanel }}><Workspace loaded={loaded} panel={panel} setPanel={setPanel} /></StudioContext.Provider>;
}

function Workspace({ loaded, panel, setPanel }: { loaded: Loaded; panel: PanelId; setPanel: (p: PanelId) => void }) {
  const s = loaded.studio; const e = s.editor;
  const nav = useNavigate();
  const project = useEditor(e, (x) => x.project);
  const dirty = useEditor(e, (x) => x.dirty);
  const selected = useEditor(e, (x) => x.selected);
  const [name, setName] = useState(loaded.name);
  const [save, setSave] = useState<"saved" | "saving" | "offline">("saved");
  const [expires, setExpires] = useState(loaded.expires);
  const [exporting, setExporting] = useState(false);
  const [versions, setVersions] = useState<{ id: number; label: string; created_at: string }[] | null>(null);
  const [mobile, setMobile] = useState(() => window.innerWidth < 900);
  const [sheet, setSheet] = useState(false);
  const lastSaved = useRef(dirty);
  useEffect(() => { const f = () => setMobile(window.innerWidth < 900); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);

  // ---- autosave: to this device at once, to the server 1.5 s after the last change
  const doSave = useCallback(async (version = false) => {
    const p = e.s.project;
    try { localStorage.setItem(BACKUP(s.projectId), JSON.stringify({ at: new Date().toISOString(), data: p })); } catch { /* full */ }
    setSave("saving");
    try {
      const first = p.tracks.find((t) => t.kind === "video")?.items.find((i) => i.type === "clip");
      const thumb = first && first.type === "clip" && s.media.info(first.mediaId)?.thumb ? first.mediaId : null;
      const r = await saveProject(s.projectId, p, { name, aspect: p.aspect, duration: projectDuration(p), thumb, version, label: version ? new Date().toLocaleString() : "" });
      setExpires(r.expires_at); setSave("saved");
      try { localStorage.removeItem(BACKUP(s.projectId)); } catch { /* ignore */ }
      if (version) toast.success(r.version ? "Saved, with a version you can go back to." : "Saved.");
    } catch (err) { setSave("offline"); if (version) handleError(s, err); }
  }, [e, s, name]);
  useEffect(() => {
    if (dirty === lastSaved.current) return;
    lastSaved.current = dirty;
    try { localStorage.setItem(BACKUP(s.projectId), JSON.stringify({ at: new Date().toISOString(), data: e.s.project })); } catch { /* full */ }
    setSave("saving");
    const t = setTimeout(() => void doSave(), 1500);
    return () => clearTimeout(t);
  }, [dirty, doSave, e, s.projectId]);
  useEffect(() => { const t = setTimeout(() => void doSave(), 800); return () => clearTimeout(t); }, [name]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const warn = (ev: BeforeUnloadEvent) => { if (save !== "saved" || s.uploads.list.some((u) => u.status === "uploading")) { ev.preventDefault(); ev.returnValue = ""; } }; window.addEventListener("beforeunload", warn); return () => window.removeEventListener("beforeunload", warn); }, [save, s.uploads]);

  // ---- keyboard shortcuts
  useEffect(() => {
    const key = (ev: KeyboardEvent) => {
      const el = ev.target as HTMLElement;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      const mod = ev.ctrlKey || ev.metaKey, k = ev.key.toLowerCase();
      if (k === " " && !mod) { ev.preventDefault(); s.player.toggle(); }
      else if (k === "s" && mod) { ev.preventDefault(); void doSave(s.setup.limits.versions); }
      else if (k === "s") e.split(s.player.now);
      else if (k === "z" && mod && ev.shiftKey) { ev.preventDefault(); e.redo(); }
      else if (k === "z" && mod) { ev.preventDefault(); e.undo(); }
      else if (k === "y" && mod) { ev.preventDefault(); e.redo(); }
      else if (k === "d" && mod) { ev.preventDefault(); e.duplicate(); }
      else if (k === "c" && mod) e.copy();
      else if (k === "x" && mod) e.cut();
      else if (k === "v" && mod) { e.seek(s.player.now); e.paste(); }
      else if (k === "delete" || k === "backspace") { ev.preventDefault(); e.remove(undefined, ev.shiftKey); }
      else if (k === "arrowleft") { ev.preventDefault(); s.player.step(ev.shiftKey ? -project.fps : -1); }
      else if (k === "arrowright") { ev.preventDefault(); s.player.step(ev.shiftKey ? project.fps : 1); }
      else if (k === "m") e.addMarker("", s.player.now);
      else if (k === "escape") e.select([]);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [e, s, doSave, project.fps]);

  const openVersions = async () => { try { setVersions(await listVersions(s.projectId)); } catch (err) { handleError(s, err); } };
  const restore = async (id: number) => { try { const d = await getVersion(id); if (d) { e.replace(d); setVersions(null); toast.success("That version is back. Undo brings this one back."); } } catch (err) { handleError(s, err); } };
  const setAspect = (a: Aspect) => e.edit((p) => { p.aspect = a; });
  const Panel = PANELS[panel];
  const pick = (p: PanelId) => { setPanel(p); if (mobile) setSheet(true); };
  // selecting something opens Edit on desktop's side panel; on a phone it waits for a tap
  const tabs = useMemo(() => TABS.filter((t) => !mobile || t.id !== "edit" || selected.length), [mobile, selected.length]);
  const daysLeft = expires ? Math.max(0, Math.ceil((Date.parse(expires) - Date.now()) / 86400000)) : null;

  const top = (
    <header className="safe-area-top flex items-center gap-2 border-b border-white/10 bg-[#0b0a1f] px-2 py-1.5 text-white">
      <button onClick={() => { void doSave(); nav("/video-studio"); }} aria-label="Back to Video Studio" className="rounded-full p-2 hover:bg-white/10"><ArrowLeft className="h-4 w-4" /></button>
      <Clapperboard className="hidden h-4 w-4 text-fuchsia-300 sm:block" />
      <input value={name} onChange={(ev) => setName(ev.target.value.slice(0, 80))} aria-label="Project name" className="min-w-0 max-w-[40vw] flex-1 rounded-lg bg-transparent px-2 py-1 text-sm font-semibold outline-none focus:bg-white/10 sm:max-w-xs" />
      <select value={project.aspect} onChange={(ev) => setAspect(ev.target.value as Aspect)} aria-label="Aspect ratio" className="rounded-lg border border-white/10 bg-[#15132e] px-1.5 py-1 text-xs">
        {(["9:16", "16:9", "1:1", "4:5"] as Aspect[]).map((a) => <option key={a} value={a}>{a}</option>)}
      </select>
      <button onClick={() => e.undo()} disabled={!e.canUndo()} aria-label="Undo" className="rounded-full p-2 hover:bg-white/10 disabled:opacity-30"><Undo2 className="h-4 w-4" /></button>
      <button onClick={() => e.redo()} disabled={!e.canRedo()} aria-label="Redo" className="rounded-full p-2 hover:bg-white/10 disabled:opacity-30"><Redo2 className="h-4 w-4" /></button>
      <span className="hidden items-center gap-1 text-[10px] text-white/50 sm:flex" title={daysLeft !== null ? `Projects on your plan are deleted ${s.setup.limits.keep_days} days after the last change.` : ""}>
        {save === "offline" ? <><CloudOff className="h-3.5 w-3.5 text-amber-300" />Kept on this device</> : <><Cloud className="h-3.5 w-3.5" />{save === "saving" ? "Saving…" : "Saved"}</>}
        {daysLeft !== null && <span className="ml-1 text-amber-200/80">· kept {daysLeft} more days</span>}
      </span>
      {s.setup.limits.versions && <button onClick={() => void openVersions()} title="Version history" className="rounded-full p-2 hover:bg-white/10"><History className="h-4 w-4" /></button>}
      <button onClick={() => setExporting(true)} className="ml-auto flex items-center gap-1.5 rounded-full bg-gradient-to-r from-cyan-400 to-fuchsia-500 px-3 py-1.5 text-xs font-bold text-black"><Download className="h-3.5 w-3.5" />Export</button>
    </header>
  );

  const dialogs = (
    <>
      {exporting && <ExportDialog name={name} onClose={() => setExporting(false)} />}
      {versions && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70" onClick={() => setVersions(null)}>
          <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#0d0b24] p-4 text-white" onClick={(ev) => ev.stopPropagation()}>
            <h3 className="mb-2 text-base font-bold">Versions</h3>
            <p className="mb-3 text-[11px] text-white/50">Ctrl+S saves a version (at most one a minute, the last 30 are kept).</p>
            {!versions.length && <p className="text-xs text-white/60">No versions yet.</p>}
            <div className="max-h-72 space-y-1 overflow-y-auto">{versions.map((v) => <button key={v.id} onClick={() => void restore(v.id)} className="flex w-full justify-between rounded-xl bg-white/5 px-3 py-2 text-left text-xs hover:bg-white/10"><span>{new Date(v.created_at).toLocaleString()}</span><span className="text-white/50">Restore</span></button>)}</div>
          </div>
        </div>
      )}
    </>
  );

  if (mobile) return (
    <div className="fixed inset-0 flex flex-col bg-[#07061a] text-white">
      {top}
      <div className="h-[38vh] min-h-[200px] shrink-0"><Preview editor={e} player={s.player} /></div>
      <div className="relative min-h-0 flex-1"><Timeline editor={e} player={s.player} media={s.media} compact onTransition={() => pick("transitions")} />
        {sheet && (
          <div className="absolute inset-x-0 bottom-0 z-40 max-h-[85%] overflow-y-auto rounded-t-3xl border-t border-white/10 bg-[#0d0b24] p-3 shadow-2xl">
            <div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-bold">{TABS.find((t) => t.id === panel)?.label}</h3><button onClick={() => setSheet(false)} className="rounded-full bg-white/10 px-3 py-1 text-xs">Done</button></div>
            <Panel />
          </div>
        )}
      </div>
      <nav className="safe-area-bottom flex shrink-0 gap-1 overflow-x-auto border-t border-white/10 bg-[#0b0a1f] px-2 py-1.5">
        {tabs.map((t) => <button key={t.id} onClick={() => pick(t.id)} className={`flex min-w-[58px] flex-col items-center gap-0.5 rounded-xl px-2 py-1 text-[10px] ${sheet && panel === t.id ? "bg-fuchsia-500/20 text-fuchsia-100" : "text-white/70"}`}><t.icon className="h-4 w-4" />{t.label}</button>)}
      </nav>
      {dialogs}
    </div>
  );
  return (
    <div className="fixed inset-0 flex flex-col bg-[#07061a] text-white">
      {top}
      <div className="flex min-h-0 flex-1">
        <nav className="flex w-16 shrink-0 flex-col gap-1 overflow-y-auto border-r border-white/10 bg-[#0b0a1f] py-2">
          {TABS.map((t) => <button key={t.id} onClick={() => setPanel(t.id)} className={`mx-1 flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[9px] ${panel === t.id ? "bg-fuchsia-500/20 text-fuchsia-100" : "text-white/60 hover:bg-white/5"}`}><t.icon className="h-4 w-4" />{t.label}</button>)}
        </nav>
        <aside className="w-[300px] shrink-0 overflow-y-auto border-r border-white/10 bg-[#0d0b24] p-3"><h3 className="mb-3 text-sm font-bold">{TABS.find((t) => t.id === panel)?.label}</h3><Panel /></aside>
        <main className="min-w-0 flex-1"><Preview editor={e} player={s.player} /></main>
        {panel !== "edit" && <aside className="hidden w-[280px] shrink-0 overflow-y-auto border-l border-white/10 bg-[#0d0b24] p-3 xl:block"><h3 className="mb-3 text-sm font-bold">Edit</h3><EditPanel /></aside>}
      </div>
      <div className="h-[34vh] min-h-[220px] shrink-0"><Timeline editor={e} player={s.player} media={s.media} compact={false} onTransition={() => setPanel("transitions")} /></div>
      {dialogs}
    </div>
  );
}
