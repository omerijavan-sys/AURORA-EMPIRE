import { useEffect, useMemo, useState } from "react";
import { Lock, Sparkles, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { aiStart, aiStatus, upload, type Job, type VideoModel } from "../api";
import { handleError, useStudio, type Studio } from "../ctx";
import { cutClip, exportFrame } from "../export";
import { MakerLogo, PlanTag } from "@/app/MediaPicker";
import { Btn, Empty, Progress, Section } from "../ui";
import { useEditor } from "../store";
import type { ClipItem, MediaInfo, Project } from "../types";
import { end } from "../types";

/** What to do with a finished clip. */
type Then = { kind: "insert"; at: number } | { kind: "gap"; at: number; len: number } | { kind: "after"; clip: string } | { kind: "replace"; clip: string } | { kind: "overlay"; clip: string };
type Pending = { id: string; tool: string; label: string; then: Then; at: number };
const KEY = (p: string) => `aurora_studio_jobs:${p}`;
const load = (p: string): Pending[] => { try { return JSON.parse(localStorage.getItem(KEY(p)) || "[]"); } catch { return []; } };
const save = (p: string, l: Pending[]) => { try { localStorage.setItem(KEY(p), JSON.stringify(l)); } catch { /* ignore */ } };

/** Puts a finished AI clip where the tool said: at the playhead, in a gap, after a clip, in a clip's place or over it with green removed. */
function place(s: Studio, m: MediaInfo, then: Then) {
  const e = s.editor;
  if (then.kind === "replace") { if (e.find(then.clip)) { e.replaceClip(then.clip, m); return; } }
  if (then.kind === "overlay") {
    const r = e.find(then.clip);
    if (r) { const id = e.addMedia(m, { kind: "overlay", at: r.item.start }); e.update(id, (i) => { if (i.type === "clip") { i.dur = Math.min(i.dur, r.item.dur); i.tf.scale = 1; i.chroma = { on: true, color: "#00ff00", tolerance: 0.22, softness: 0.12, spill: 0.6 }; } }); return; }
  }
  if (then.kind === "after") { const r = e.find(then.clip); if (r) { const id = e.addMedia(m, { kind: r.track.kind, at: end(r.item), track: r.track.id }); void id; return; } }
  if (then.kind === "gap") { const id = e.addMedia(m, { kind: "video", at: then.at }); e.update(id, (i) => { i.dur = Math.min(i.dur, then.len); }); return; }
  e.addMedia(m, { kind: "video", at: then.kind === "insert" ? then.at : undefined });
}

/** Jobs keep being checked while the editor is open, also after a reload. */
export function useAiJobs(s: Studio) {
  const [jobs, setJobs] = useState<Pending[]>(() => load(s.projectId));
  const [state, setState] = useState<Record<string, Job>>({});
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      const list = load(s.projectId);
      for (const p of list) {
        try {
          const r = await aiStatus(p.id);
          setState((x) => ({ ...x, [p.id]: r.job }));
          if (r.job.status === "done" && r.media) {
            s.media.add(r.media); place(s, s.media.info(r.media.id)!, p.then);
            toast.success(`${p.label} is ready and on your timeline.`);
            save(s.projectId, load(s.projectId).filter((x) => x.id !== p.id));
          } else if (r.job.status === "failed") {
            toast.error(r.job.error || `${p.label} didn't work. Your credits were given back.`);
            save(s.projectId, load(s.projectId).filter((x) => x.id !== p.id));
          }
        } catch (e) { if ((e as { status?: number }).status === 404) save(s.projectId, load(s.projectId).filter((x) => x.id !== p.id)); }
      }
      if (!stop) setJobs(load(s.projectId));
    };
    void tick();
    const t = window.setInterval(() => void tick(), 6000);
    return () => { stop = true; clearInterval(t); };
  }, [s]);
  const add = (p: Pending) => { const l = [...load(s.projectId), p]; save(s.projectId, l); setJobs(l); };
  return { jobs, state, add };
}

/** A frame of the timeline as a picture in the project (for image to video and extend). */
async function frameMedia(s: Studio, p: Project, t: number): Promise<MediaInfo> {
  const blob = await exportFrame(p, s.media, t, 720, false);
  return upload(s.projectId, new File([blob], "frame.jpg", { type: "image/jpeg" }), { source: "frame", meta: {} });
}

export default function AIPanel() {
  const s = useStudio();
  const { setup } = s;
  const selected = useEditor(s.editor, (x) => x.selected);
  const project = useEditor(s.editor, (x) => x.project);
  const { jobs, state, add } = useAiJobs(s);
  const models = useMemo(() => [...setup.models].sort((a, b) => a.credits - b.credits), [setup.models]);
  const rank = setup.limits.rank;
  const rankOf = (p: string) => ({ free: 0, lite: 1, pro: 2, ultra: 3, max: 4 })[p] ?? 0;
  const [model, setModel] = useState<string>(() => localStorage.getItem("aurora_studio_model") || "");
  const pickModel = models.find((m) => m.id === model && rankOf(m.min_plan) <= rank) ?? models.find((m) => rankOf(m.min_plan) <= rank) ?? null;
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [cutP, setCutP] = useState(0);
  const tool = (id: string) => setup.tools.find((t) => t.id === id);
  const sel = selected.length === 1 ? s.editor.find(selected[0]) : null;
  const clip = sel?.item.type === "clip" ? (sel.item as ClipItem) : null;
  const clipMedia = clip ? s.media.info(clip.mediaId) : undefined;

  if (!setup.keys.video) return <Empty>AI video tools aren't set up on the server yet (it needs the OpenRouter key).</Empty>;
  if (setup.limits.ai_level === 0) return (
    <div className="space-y-3 text-xs text-white/70">
      <p>AI tools come with Aurora AI Lite and up: make clips from words, captions and voices on Lite, and every tool on Pro.</p>
      <Btn tone="main" onClick={() => s.needPlan("AI video tools come with Aurora AI Lite and up.", "lite")}>See plans</Btn>
    </div>
  );

  const locked = (min: string) => rankOf(min) > rank;
  const run = async (id: string, label: string, body: () => Promise<{ job: Job; then: Then }>) => {
    const t = tool(id);
    if (t && locked(t.min_plan)) { s.needPlan(`${t.name} comes with Aurora AI ${t.min_plan === "pro" ? "Pro" : "Lite"}.`, t.min_plan); return; }
    setBusy(id);
    try {
      const { job, then } = await body();
      add({ id: job.id, tool: id, label, then, at: Date.now() });
      toast(`${label} started. It usually takes 1 to 5 minutes; you can keep editing.`);
    } catch (e) { handleError(s, e); } finally { setBusy(null); setCutP(0); }
  };
  const needModel = () => { if (!pickModel) throw new Error("Choose a video model first."); return pickModel; };
  const cost = (id: string, units = 1) => { const t = tool(id); if (!t) return null; return t.unit === "model" ? pickModel?.credits ?? null : t.credits * units; };
  const secs = clip ? Math.ceil(Math.min(clip.dur, 15)) : 0;

  // the first gap on the main video track at or after the playhead (or the end)
  const gap = (() => {
    const t = s.player.now, main = project.tracks.find((x) => x.kind === "video");
    if (!main) return null;
    const items = [...main.items].sort((a, b) => a.start - b.start);
    let cursor = 0;
    for (const i of items) {
      const from = Math.max(cursor, t);
      if (i.start - from > 0.2) return { at: from, len: i.start - from };
      cursor = Math.max(cursor, end(i));
    }
    return null;
  })();

  return (
    <div>
      <Section title="Model (lowest to highest)">
        <div className="max-h-48 space-y-1 overflow-y-auto pr-1">
          {models.map((m: VideoModel) => {
            const lock = locked(m.min_plan); const on = pickModel?.id === m.id;
            return (
              <button key={m.id} onClick={() => { if (lock) { s.needPlan(`${m.name} comes with Aurora AI ${m.min_plan === "pro" ? "Pro" : "Lite"}.`, m.min_plan); return; } setModel(m.id); localStorage.setItem("aurora_studio_model", m.id); }}
                className={`flex w-full items-center gap-2 rounded-xl border px-2 py-1.5 text-left ${on ? "border-fuchsia-400/60 bg-fuchsia-500/10" : "border-white/10 bg-white/5"}`}>
                <MakerLogo maker={m.maker} size={24} />
                <span className="min-w-0 flex-1"><span className="flex items-center gap-1 text-[11px] font-semibold">{m.name}<PlanTag plan={m.min_plan} /></span>
                  <span className="block truncate text-[10px] text-white/50">{m.seconds ?? 5} s · {m.credits} credits{m.frame ? " · starts from a picture" : ""}</span></span>
                {lock && <Lock className="h-3.5 w-3.5 text-white/40" />}
              </button>
            );
          })}
        </div>
      </Section>
      <Section title="Describe it">
        <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3} maxLength={2000} placeholder="A drone shot over Nairobi at sunset, warm light"
          className="w-full rounded-xl border border-white/10 bg-white/5 p-2 text-xs text-white outline-none placeholder:text-white/35" />
        <Btn tone="main" className="w-full" disabled={!!busy || !prompt.trim() || !pickModel} onClick={() => void run("generate", "AI clip", async () => {
          const m = needModel(); const at = s.player.now;
          const r = await aiStart({ project: s.projectId, tool: "generate", model: m.id, prompt }); return { job: r.job, then: { kind: "insert", at } };
        })}><Sparkles className="h-3.5 w-3.5" />Generate clip{cost("generate") ? ` · ${cost("generate")} credits` : ""}</Btn>
        <Btn className="w-full" disabled={!!busy || !prompt.trim() || !pickModel || !gap} title={gap ? `Fills ${gap.len.toFixed(1)} s from ${gap.at.toFixed(1)} s` : "There's no gap on the video track at the playhead"}
          onClick={() => void run("broll", "AI B-roll", async () => {
            const m = needModel(); const g = gap!;
            const r = await aiStart({ project: s.projectId, tool: "broll", model: m.id, prompt }); return { job: r.job, then: { kind: "gap", at: g.at, len: g.len } };
          })}>AI B-roll into the gap{gap ? ` (${gap.len.toFixed(1)} s)` : ""}{cost("broll") ? ` · ${cost("broll")}` : ""}</Btn>
        <Btn className="w-full" disabled={!!busy || !pickModel?.frame} title={pickModel?.frame ? "" : "This model can't start from a picture"}
          onClick={() => void run("image_video", "Clip from picture", async () => {
            const m = needModel(); const at = s.player.now;
            const f = await frameMedia(s, project, at);
            const r = await aiStart({ project: s.projectId, tool: "image_video", model: m.id, prompt: prompt || "Bring this picture to life with gentle natural motion.", frame: f.id });
            return { job: r.job, then: { kind: "insert", at } };
          })}>Image to video (frame at the playhead){cost("image_video") ? ` · ${cost("image_video")}` : ""}</Btn>
      </Section>
      <Section title="On the selected clip">
        {!clip || clipMedia?.kind !== "video" ? <Empty>Select a video clip on the timeline to extend it, remove or replace its background, enhance or upscale it.</Empty> : (
          <>
            <Btn className="w-full" disabled={!!busy || !pickModel?.frame} onClick={() => void run("extend", "Extended clip", async () => {
              const m = needModel();
              const f = await frameMedia(s, project, end(clip) - 1 / project.fps);
              const r = await aiStart({ project: s.projectId, tool: "extend", model: m.id, prompt: prompt || "Continue this shot naturally, same scene, same style.", frame: f.id });
              return { job: r.job, then: { kind: "after", clip: clip.id } };
            })}><Wand2 className="h-3.5 w-3.5" />Extend (continues from its last frame){cost("extend") ? ` · ${cost("extend")}` : ""}</Btn>
            {([["green_screen", "Remove background", "overlay"], ["replace_bg", "Replace background", "replace"], ["enhance", "Enhance face and quality", "replace"], ["upscale_1080", "Upscale to 1080p", "replace"], ["upscale_4k", "Upscale to 4K", "replace"]] as const).map(([id, label, how]) => {
              const t = tool(id); if (!t) return null;
              const max = t.max_units;
              return (
                <Btn key={id} className="w-full" disabled={!!busy || (id === "replace_bg" && !prompt.trim())} title={id === "replace_bg" && !prompt.trim() ? "Describe the new background above" : ""}
                  onClick={() => void run(id, label, async () => {
                    const blob = await cutClip(project, s.media, clip, max, undefined, setCutP);
                    const src = await upload(s.projectId, new File([blob], "clip.mp4", { type: "video/mp4" }), { source: "frame", meta: { duration: Math.min(clip.dur, max) } });
                    const r = await aiStart({ project: s.projectId, tool: id, source: src.id, prompt });
                    return { job: r.job, then: how === "overlay" ? { kind: "overlay", clip: clip.id } : { kind: "replace", clip: clip.id } };
                  })}>
                  {locked(t.min_plan) && <Lock className="h-3 w-3" />}{label} · {t.credits * Math.min(secs, max)} credits{clip.dur > max ? ` (first ${max} s)` : ""}
                </Btn>
              );
            })}
            {busy && cutP > 0 && cutP < 1 && <Progress value={cutP} label="Preparing the clip…" />}
          </>
        )}
      </Section>
      {jobs.length > 0 && (
        <Section title="Being made">
          {jobs.map((j) => <div key={j.id} className="flex items-center justify-between rounded-xl bg-white/5 px-2 py-1.5 text-[11px]"><span>{j.label}</span><span className="text-white/50">{state[j.id]?.status === "failed" ? "Didn't work" : "Working…"}</span></div>)}
        </Section>
      )}
      <p className="text-[10px] text-white/45">Credits are taken when a tool starts and given back if it fails. Results go into your media and onto the timeline.</p>
      <p className="mt-2 text-[10px] text-white/35">Not available yet: voice cloning, true stabilisation and motion blur (they need services Aurora AI isn't connected to).</p>
    </div>
  );
}
