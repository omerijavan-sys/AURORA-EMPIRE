/**
 * AI Generate: makes music with Lyria (Clip, Pro, 3.5, 4) or Astria Music, from your prompt, style, mood, length, the
 * project's tempo and key, and its lyrics. The cost shows on the button before anything is made; the server charges the
 * credits and gives them back if making it fails. The finished audio becomes a clip: a new track for a full song, or the
 * selected track for a part.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, ListPlus, Loader2, Lock, RefreshCw, Sparkles } from "lucide-react";
import { useEd } from "./context";
import { useStore } from "../store";
import { useCredits } from "@/app/credits";
import { generate, jobStatus, markPlaced, OutOfCredits, projectJobs, studioModels, UpgradeNeeded, type GenJob, type StudioModel } from "../api";
import { addAudioClip, addTrack, placeAt } from "../actions";
import { makerLogo } from "@/app/media";
import { field, btn } from "./controls";

const STYLES = ["Afrobeats", "Amapiano", "Bongo Flava", "Gengetone", "Benga", "Hip-hop", "Trap", "Drill", "R&B", "Pop", "Dancehall", "Reggae", "Gospel", "House", "EDM", "Lo-fi", "Rock", "Jazz", "Soul", "Cinematic", "Acoustic"];
const MOODS = ["Happy", "Energetic", "Romantic", "Chill", "Sad", "Dark", "Epic", "Dreamy", "Hopeful", "Aggressive"];
const TYPE_NAME: Record<string, string> = { vocal: "vocal", drums: "drums", bass: "bass line", melody: "melody", chords: "chords", fx: "FX" };

export default function AiPanel() {
  const ed = useEd();
  const { store, sel, engine, projectId } = ed;
  const tracks = useStore(store, (s) => s.doc.tracks);
  const lyrics = useStore(store, (s) => s.lyrics);
  const mine = useCredits();
  const [models, setModels] = useState<StudioModel[] | null>(null);
  const [modelErr, setModelErr] = useState<string | null>(null);
  const [model, setModel] = useState<string>("");
  const [prompt, setPrompt] = useState("");
  const [style, setStyle] = useState("");
  const [mood, setMood] = useState("");
  const [seconds, setSeconds] = useState(120);
  const [target, setTarget] = useState<"song" | "track">("song");
  const [useLyrics, setUseLyrics] = useState(true);
  const [instrumental, setInstrumental] = useState(false);
  const [busy, setBusy] = useState(false);
  const [jobs, setJobs] = useState<GenJob[]>([]);
  const placeAtBeat = useRef(new Map<string, number>());
  const track = tracks.find((t) => t.id === sel.track) ?? null;

  const loadModels = useCallback(() => {
    setModelErr(null);
    studioModels().then((m) => {
      const list = [...m].sort((a, b) => a.sort - b.sort);
      setModels(list);
      setModel((cur) => cur && list.some((x) => x.id === cur && x.available) ? cur : list.find((x) => x.available)?.id ?? "");
    }).catch((e) => setModelErr(e instanceof Error ? e.message : "Couldn't load the models."));
  }, []);
  useEffect(() => { loadModels(); }, [loadModels]);
  useEffect(() => { projectJobs(projectId).then(setJobs).catch(() => { /* shown as empty */ }); }, [projectId]);

  const m = models?.find((x) => x.id === model) ?? null;
  const fixed = m?.fixed_seconds ?? null;
  const partOnly = target === "track" && track && track.type !== "vocal";
  const lyricsUsed = useLyrics && !instrumental && !partOnly && !!lyrics.trim();

  // ---------------------------------------------------------------- putting finished audio on the timeline
  const place = useCallback(async (j: GenJob, at?: number) => {
    if (!j.url) return;
    try {
      engine.buffers.setUrls({ [j.id]: j.url });
      const buf = await engine.buffers.load(j.id);
      const s = store.state;
      let tr = j.target === "track" && j.track_id && s.doc.tracks.some((t) => t.id === j.track_id) ? j.track_id : null;
      if (!tr) {
        tr = addTrack(store, "melody");
        const name = `AI · ${models?.find((x) => x.id === j.model)?.name ?? "Song"}`.slice(0, 40);
        store.doc((d) => ({ ...d, tracks: d.tracks.map((t) => t.id === tr ? { ...t, name, instrument: "none" } : t) }));
      }
      const beat = at ?? placeAt(s.doc, engine.transport.position());
      const id = addAudioClip(store, tr, beat, "gen", j.id, buf.duration, (models?.find((x) => x.id === j.model)?.name ?? "AI song").slice(0, 60));
      ed.select(tr, id);
      setJobs((js) => js.map((x) => x.id === j.id ? { ...x, placed: true } : x));
      void markPlaced(j.id).catch(() => { /* only a marker */ });
      toast.success("Your AI music is on the timeline.");
    } catch {
      toast.error("The music was made but couldn't be loaded. Try “Add to timeline” again in a moment.");
    }
  }, [engine, store, models, ed]);

  // ask about running jobs every 5 seconds
  useEffect(() => {
    if (!jobs.some((j) => j.status === "running")) return;
    const t = window.setTimeout(async () => {
      const running = jobs.filter((j) => j.status === "running");
      const updated = await Promise.all(running.map((j) => jobStatus(j.id).then((n) => ({ ...j, ...n, target: j.target, track_id: j.track_id, placed: j.placed })).catch(() => j)));
      setJobs((js) => js.map((j) => updated.find((u) => u.id === j.id) ?? j));
      for (const u of updated) {
        if (u.status === "done" && !u.placed && placeAtBeat.current.has(u.id)) { const at = placeAtBeat.current.get(u.id)!; placeAtBeat.current.delete(u.id); void place(u, at); }
        if (u.status === "failed") toast.error(u.error || "That didn't work. Your credits were given back.");
      }
    }, 5000);
    return () => window.clearTimeout(t);
  }, [jobs, place]);

  const go = async () => {
    if (!m) return;
    if (target === "track" && !track) { toast("Select the track to generate into."); return; }
    if (!prompt.trim() && !style && !mood && !lyricsUsed) { toast("Describe the music, or choose a style or mood."); return; }
    setBusy(true);
    try {
      // the server reads the saved lyrics, tempo and key, so save first
      if (!(await ed.flushSave())) { toast.error("Save the project first (it isn't saved yet), then try again."); return; }
      const at = placeAt(store.state.doc, engine.transport.position());
      const job = await generate({ project_id: projectId, model: m.id, prompt: prompt.trim(), style, mood, seconds: fixed ?? seconds, target,
        track_id: target === "track" ? track!.id : null, track_type: target === "track" ? track!.type : null, use_lyrics: lyricsUsed, instrumental });
      placeAtBeat.current.set(job.id, at);
      setJobs((js) => [job, ...js]);
      if (job.status === "failed") toast.error(job.error || "That didn't work. Your credits were given back.");
      else toast(`Making it with ${m.name}. It goes on the timeline when it's ready, even if you switch tabs.`);
    } catch (e) {
      if (e instanceof OutOfCredits) toast.error("You're out of credits for this.", { action: { label: "Get credits", onClick: ed.openPlans } });
      else if (e instanceof UpgradeNeeded) toast.error(e.message, { action: { label: "See plans", onClick: ed.openPlans } });
      else toast.error(e instanceof Error ? e.message : "That didn't start. Please try again.");
    } finally { setBusy(false); }
  };

  const balance = mine ? (mine.admin ? Infinity : mine.available) : null;
  const short = m && balance !== null && balance < m.credits;
  const recent = useMemo(() => jobs.slice(0, 8), [jobs]);

  return (
    <div className="grid h-full min-h-0 gap-3 overflow-auto p-2 lg:grid-cols-[1fr_300px]">
      <div className="min-w-0 space-y-2">
        <div>
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Model</p>
          {modelErr ? <p className="flex items-center gap-2 text-xs text-rose-200"><AlertTriangle className="h-3.5 w-3.5" />{modelErr}<button className={btn} onClick={loadModels}><RefreshCw className="h-3 w-3" />Retry</button></p>
            : !models ? <p className="flex items-center gap-2 text-xs text-zinc-400"><Loader2 className="h-3.5 w-3.5 animate-spin" />Loading models…</p>
            : <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Music model">
              {models.map((x) => (
                <button key={x.id} role="radio" aria-checked={model === x.id} disabled={!x.available} onClick={() => setModel(x.id)} title={x.note ?? x.tagline}
                  className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left text-xs ${model === x.id ? "border-cyan-400 bg-cyan-500/15" : "border-white/10 bg-white/5 hover:bg-white/10"} disabled:cursor-not-allowed disabled:opacity-40`}>
                  <img src={makerLogo(x.maker)} alt="" className="h-4 w-4 rounded-sm bg-white/90 p-px" />
                  <span><span className="block font-semibold text-zinc-100">{x.name}</span><span className="block text-[10px] text-zinc-400">{x.available ? `${x.credits} credits · ${x.tagline}` : x.note}</span></span>
                  {!x.available && <Lock className="h-3 w-3 text-zinc-500" />}
                </button>
              ))}
            </div>}
        </div>
        <textarea aria-label="Describe the music" value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={600} rows={2}
          placeholder="Describe it: “uplifting afro-pop love song with bright guitars and a catchy hook”" className={`${field} w-full resize-none text-sm`} />
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
          <label className="flex items-center gap-1">Style<select value={style} onChange={(e) => setStyle(e.target.value)} className={field}><option value="">Any</option>{STYLES.map((s) => <option key={s}>{s}</option>)}</select></label>
          <label className="flex items-center gap-1">Mood<select value={mood} onChange={(e) => setMood(e.target.value)} className={field}><option value="">Any</option>{MOODS.map((s) => <option key={s}>{s}</option>)}</select></label>
          <label className="flex items-center gap-1">Length
            {fixed ? <span className="text-zinc-300">{fixed} s (fixed for {m?.name})</span>
              : <><input type="range" min={30} max={300} step={15} value={seconds} onChange={(e) => setSeconds(Number(e.target.value))} className="w-24 accent-cyan-400" /><span className="w-10 text-zinc-300">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</span></>}
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-300">
          <label className="flex items-center gap-1"><input type="radio" name="target" checked={target === "song"} onChange={() => setTarget("song")} />Full song (new track)</label>
          <label className={`flex items-center gap-1 ${track ? "" : "opacity-40"}`}><input type="radio" name="target" disabled={!track} checked={target === "track"} onChange={() => setTarget("track")} />
            Only the {track ? `${TYPE_NAME[track.type]} for “${track.name}”` : "selected track"}</label>
          <label className={`flex items-center gap-1 ${lyrics.trim() && !partOnly ? "" : "opacity-40"}`}><input type="checkbox" checked={useLyrics} disabled={!lyrics.trim() || !!partOnly} onChange={(e) => setUseLyrics(e.target.checked)} />Sing my lyrics{lyrics.trim() ? "" : " (none yet)"}</label>
          <label className="flex items-center gap-1"><input type="checkbox" checked={instrumental} onChange={(e) => setInstrumental(e.target.checked)} />Instrumental</label>
        </div>
        <p className="text-[10px] text-zinc-500">The project's tempo, key and time signature go with your prompt. {lyricsUsed && lyrics.length > 1600 ? "Long lyrics are cut to fit (about the first 1,600 characters). " : ""}
          {partOnly ? "A part is asked for in the prompt; the model makes it as one audio file (true stem splitting comes later)." : ""}</p>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => void go()} disabled={!m || busy || !!short} className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-cyan-400 to-fuchsia-500 px-4 py-2 text-sm font-bold text-black disabled:opacity-50">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{m ? `Generate · ${m.credits} credits` : "Generate"}
          </button>
          <span className="text-[11px] text-zinc-400">{balance === null ? "" : balance === Infinity ? "Admin: not charged" : `You have ${balance.toLocaleString()} credits`}</span>
          {short && <button className={`${btn} bg-white/10`} onClick={ed.openPlans}>Get more credits</button>}
        </div>
        <p className="text-[10px] text-zinc-500">If making it fails, your credits are given back.</p>
      </div>
      <div className="min-w-0">
        <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">This project's AI music</p>
        {!recent.length && <p className="text-xs text-zinc-500">Nothing yet. What you make here shows up in this list.</p>}
        <ul className="space-y-1">
          {recent.map((j) => (
            <li key={j.id} className="rounded-md border border-white/10 bg-white/5 p-1.5 text-[11px]">
              <div className="flex items-center gap-1.5">
                {j.status === "running" ? <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-300" /> : j.status === "done" ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" /> : <AlertTriangle className="h-3.5 w-3.5 text-rose-300" />}
                <span className="font-semibold text-zinc-200">{models?.find((x) => x.id === j.model)?.name ?? j.model}</span>
                <span className="text-zinc-500">{j.credits} cr</span>
                {j.status === "done" && j.url && <button className={`${btn} ml-auto`} onClick={() => void place(j)}><ListPlus className="h-3 w-3" />{j.placed ? "Add again" : "Add to timeline"}</button>}
              </div>
              <p className="line-clamp-2 text-zinc-400">{j.status === "failed" ? (j.error || "Failed. Credits given back.") : j.status === "running" ? "Making it…" : j.prompt}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
