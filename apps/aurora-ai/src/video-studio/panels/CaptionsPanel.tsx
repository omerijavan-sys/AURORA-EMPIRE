import { useState } from "react";
import { Captions, Download, Merge, Scissors, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { captions as transcribe } from "../api";
import { renderMix, toWav } from "../audio/mix";
import { handleError, useStudio } from "../ctx";
import { exportSrt } from "../export";
import { useEditor } from "../store";
import type { TextItem, TextStyle } from "../types";
import { defaultTextStyle, end, projectDuration } from "../types";
import { Btn, Empty, Progress, Section, Select, Toggle } from "../ui";
import { StyleEditor } from "./TextPanel";

const TEMPLATES: { name: string; style: Partial<TextStyle> }[] = [
  { name: "Classic", style: { color: "#ffffff", highlight: "#facc15", stroke: { on: true, color: "#000000", width: 0.12 }, shadow: { on: false, color: "#000000", blur: 0, x: 0, y: 0 }, box: { on: false, color: "#000000", opacity: 0.6, pad: 0.3, radius: 0.2 } } },
  { name: "Boxed", style: { color: "#ffffff", highlight: "#22d3ee", stroke: { on: false, color: "#000000", width: 0.1 }, box: { on: true, color: "#000000", opacity: 0.65, pad: 0.3, radius: 0.25 } } },
  { name: "Pop", style: { color: "#ffffff", highlight: "#f472b6", size: 0.07, font: "Impact", stroke: { on: true, color: "#000000", width: 0.14 } } },
  { name: "Neon", style: { color: "#e9d5ff", highlight: "#f0abfc", shadow: { on: true, color: "#d946ef", blur: 0.6, x: 0, y: 0 } } },
  { name: "Minimal", style: { color: "#ffffff", highlight: "#ffffff", bold: false, size: 0.045, stroke: { on: false, color: "#000000", width: 0.1 }, shadow: { on: true, color: "#000000", blur: 0.4, x: 0, y: 0.03 } } },
];
const b64 = async (b: Blob) => { const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };

/** Auto captions (English, Swahili or any), karaoke highlighting, styles, editing text and timing, split, merge, SRT. */
export default function CaptionsPanel() {
  const s = useStudio(); const e = s.editor;
  const project = useEditor(e, (x) => x.project);
  const [busy, setBusy] = useState(0);
  const [karaoke, setKaraoke] = useState(true);
  const tool = s.setup.tools.find((t) => t.id === "captions");
  const dur = projectDuration(project);
  const minutes = Math.max(1, Math.ceil(dur / 60));
  const track = project.tracks.find((t) => t.kind === "text" && t.name === "Captions");
  const items = (track?.items.filter((i) => i.type === "text") as TextItem[] | undefined)?.sort((a, b) => a.start - b.start) ?? [];

  const run = async () => {
    if (!tool) return;
    if (s.setup.limits.ai_level < 1) { s.needPlan("Auto captions come with Aurora AI Lite and up.", "lite"); return; }
    setBusy(0.02);
    try {
      // the timeline's own sound (what you hear), 16 kHz mono, sent ten minutes at a time
      for (const m of s.media.all()) await s.media.soundAsync(m.id);
      const words = [];
      for (let from = 0; from < dur; from += 600) {
        const mix = await renderMix(project, (id) => s.media.info(id), (id) => s.media.sound(id), { from, to: Math.min(dur, from + 600), rate: 16000, mono: true });
        const r = await transcribe({ project: s.projectId, audio: await b64(toWav(mix)), lang: project.captionLang, offset: from });
        words.push(...r.words);
        setBusy(Math.min(0.95, (from + 600) / dur));
      }
      if (!words.length) { toast("No speech was found in the timeline's sound."); return; }
      const n = e.addCaptions(words, karaoke);
      toast.success(`Added ${n} captions. Edit them below or on the timeline.`);
    } catch (err) { handleError(s, err); } finally { setBusy(0); }
  };
  const downloadSrt = () => {
    const srt = exportSrt(e.s.project);
    if (!srt.trim()) { toast("There are no captions yet."); return; }
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([srt], { type: "application/x-subrip" })); a.download = "captions.srt"; a.click();
  };
  const st = project.captionStyle;

  return (
    <div>
      <Section title="Auto captions">
        {!s.setup.keys.captions && <Empty>Captions need a speech-to-text key on the server (GROQ_API_KEY or GEMINI_API_KEY).</Empty>}
        <Select label="Language" value={project.captionLang} options={[{ v: "en", label: "English" }, { v: "sw", label: "Swahili" }, { v: "auto", label: "Detect" }]} onChange={(v) => e.edit((p) => { p.captionLang = v; })} />
        <Toggle label="Word-by-word highlight (karaoke)" on={karaoke} onChange={setKaraoke} />
        <Btn tone="main" className="w-full" disabled={!!busy || !s.setup.keys.captions || dur <= 0} onClick={() => void run()}>
          <Captions className="h-3.5 w-3.5" />Make captions{tool ? ` · ${tool.credits * minutes} credits (${minutes} min)` : ""}
        </Btn>
        {busy > 0 && <Progress value={busy} label="Listening to the timeline…" />}
      </Section>
      <Section title="Style">
        <div className="grid grid-cols-3 gap-1">{TEMPLATES.map((t) => <Btn key={t.name} onClick={() => e.styleCaptions({ ...defaultTextStyle(), size: 0.055, ...JSON.parse(JSON.stringify(t.style)) })}>{t.name}</Btn>)}</div>
        <details className="rounded-xl bg-white/5 p-2"><summary className="cursor-pointer text-[11px] text-white/70">Fine-tune the style</summary>
          <div className="mt-2 space-y-2.5"><StyleEditor st={st} onLive={(f) => e.live((p) => { f(p.captionStyle); for (const t of p.tracks) for (const i of t.items) if (i.type === "text" && i.words) f(i.style); })} onDone={() => e.commit()} /></div>
        </details>
        {track && <Toggle label="Burn captions into the video" on={!track.hidden} onChange={(v) => e.edit((p) => { const t = p.tracks.find((x) => x.id === track.id); if (t) t.hidden = !v; })} />}
        <Btn className="w-full" onClick={downloadSrt}><Download className="h-3.5 w-3.5" />Download SRT file</Btn>
      </Section>
      <Section title={`Captions (${items.length})`}>
        {!items.length && <Empty>Make captions above, or add text on a track named Captions.</Empty>}
        <div className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
          {items.map((it, n) => (
            <div key={it.id} className="rounded-xl bg-white/5 p-2">
              <div className="mb-1 flex items-center gap-1 text-[10px] text-white/50">
                <input type="number" step={0.1} min={0} value={it.start.toFixed(2)} aria-label="Start (seconds)" onChange={(ev) => { const v = Math.max(0, Number(ev.target.value)); e.update(it.id, (i) => { const stop = end(i); i.start = Math.min(v, stop - 0.1); i.dur = stop - i.start; }); }} className="w-14 rounded bg-black/30 px-1" />
                <span>to</span>
                <input type="number" step={0.1} min={0} value={end(it).toFixed(2)} aria-label="End (seconds)" onChange={(ev) => { const v = Number(ev.target.value); e.update(it.id, (i) => { i.dur = Math.max(0.1, v - i.start); }); }} className="w-14 rounded bg-black/30 px-1" />
                <button onClick={() => s.player.seek(it.start)} className="ml-auto rounded px-1 hover:bg-white/10">Go</button>
                <button onClick={() => { s.player.seek(it.start + it.dur / 2); e.select([it.id]); e.split(it.start + it.dur / 2); }} title="Split in half" className="rounded p-0.5 hover:bg-white/10"><Scissors className="h-3 w-3" /></button>
                {items[n + 1] && <button onClick={() => e.mergeCaptions(it.id, items[n + 1].id)} title="Merge with the next" className="rounded p-0.5 hover:bg-white/10"><Merge className="h-3 w-3" /></button>}
                <button onClick={() => e.remove([it.id])} title="Delete" className="rounded p-0.5 hover:bg-white/10"><Trash2 className="h-3 w-3" /></button>
              </div>
              <textarea value={it.text} rows={2} onChange={(ev) => e.liveUpdate(it.id, (i) => { if (i.type === "text") { i.text = ev.target.value; if (i.words && i.text.split(/\s+/).length !== i.words.length) i.karaoke = false; } })} onBlur={() => e.commit()}
                className="w-full rounded-lg bg-black/20 p-1.5 text-[11px] text-white outline-none" />
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
}
