/** The studio's top bar: project name, tempo, key and scale, time signature, transport, metronome, loop, undo/redo, save state and export. */
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, Check, CircleDot, CloudOff, Download, Loader2, Pause, Play, Redo2, Repeat, Square, Timer, Undo2 } from "lucide-react";
import { useEd, usePlayhead, usePlaying } from "./context";
import { useStore } from "../store";
import { KEYS, SCALES, TIME_SIGS } from "../types";
import { barBeat, beatsToSec, fmtTime } from "../theory";
import { exportWav } from "../engine/render";
import { fileName } from "../engine/wav";
import { IconBtn, field } from "./controls";

export default function TopBar({ save, saveErr, onSaveNow }: { save: string; saveErr: string; onSaveNow: () => void }) {
  const { store, engine, rec, toggleRecord, saving } = useEd();
  const nav = useNavigate();
  const name = useStore(store, (s) => s.name);
  const bpm = useStore(store, (s) => s.bpm);
  const key = useStore(store, (s) => s.key_root);
  const scale = useStore(store, (s) => s.scale);
  const ts = useStore(store, (s) => s.time_sig);
  const metro = useStore(store, (s) => s.doc.metronome);
  const loop = useStore(store, (s) => s.doc.loop.on);
  useStore(store, () => store.revision);   // undo/redo buttons follow the history
  const playing = usePlaying(engine);
  const pos = usePlayhead(engine);
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [bpmDraft, setBpmDraft] = useState<string | null>(null);
  const [exporting, setExporting] = useState<number | null>(null);

  const commitName = () => { const n = (nameDraft ?? "").trim().slice(0, 80); if (n && n !== name) store.update((s) => ({ ...s, name: n })); setNameDraft(null); };
  const commitBpm = () => {
    const v = Number(bpmDraft);
    if (Number.isFinite(v) && v >= 40 && v <= 300) store.update((s) => ({ ...s, bpm: Math.round(v * 10) / 10 }));
    else if (bpmDraft !== null) toast("Choose a tempo from 40 to 300 BPM.");
    setBpmDraft(null);
  };

  const doExport = async () => {
    const s = store.state;
    if (!s.doc.clips.length) { toast("Add some clips first: there's nothing to export yet."); return; }
    setExporting(0);
    try {
      const refs = [...new Set(s.doc.clips.filter((c) => c.audio).map((c) => c.audio!.ref))];
      const results = await engine.buffers.loadAll(refs);
      const missing = results.filter((r) => r.status === "rejected").length;
      if (missing) toast(`${missing} audio clip${missing > 1 ? "s" : ""} couldn't be loaded and will be silent in the export.`);
      const blob = await exportWav(s.doc, s.bpm, s.time_sig, engine.buffers, (f) => setExporting(f));
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = fileName(s.name, "wav"); document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      toast.success(`Exported “${fileName(s.name, "wav")}”.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The export didn't finish.");
    } finally { setExporting(null); }
  };

  const saveBadge = save === "saved" ? <span className="flex items-center gap-1 text-emerald-300/80"><Check className="h-3 w-3" />Saved</span>
    : save === "saving" ? <span className="flex items-center gap-1 text-zinc-400"><Loader2 className="h-3 w-3 animate-spin" />Saving…</span>
    : save === "error" ? <button onClick={onSaveNow} title={saveErr} className="flex items-center gap-1 text-rose-300"><CloudOff className="h-3 w-3" />Not saved, retry</button>
    : save === "conflict" ? <span className="text-amber-300">Not saved</span>
    : <span className="text-zinc-500">Unsaved changes</span>;

  return (
    <header className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-white/10 bg-[#101016] px-2 py-1.5">
      <IconBtn label="My projects" onClick={() => nav("/studio")}><ArrowLeft className="h-4 w-4" /></IconBtn>
      <input aria-label="Project name" value={nameDraft ?? name} onChange={(e) => setNameDraft(e.target.value)} onFocus={() => setNameDraft(name)}
        onBlur={commitName} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setNameDraft(null); }}
        maxLength={80} className="w-40 min-w-0 truncate rounded-md bg-transparent px-1.5 py-1 text-sm font-semibold text-white outline-none hover:bg-white/5 focus:bg-black/40 sm:w-52" />
      <div className="flex items-center gap-1 text-[11px] text-zinc-400">
        <label className="flex items-center gap-1">BPM<input aria-label="Tempo in BPM" inputMode="decimal" value={bpmDraft ?? String(bpm)} onChange={(e) => setBpmDraft(e.target.value)}
          onBlur={commitBpm} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); const v = Math.min(300, Math.max(40, bpm + (e.key === "ArrowUp" ? 1 : -1))); store.update((s) => ({ ...s, bpm: v }), "bpm"); } }}
          className={`${field} w-14 text-center`} /></label>
        <select aria-label="Key" value={key} onChange={(e) => store.update((s) => ({ ...s, key_root: e.target.value }))} className={field}>{KEYS.map((k) => <option key={k}>{k}</option>)}</select>
        <select aria-label="Scale" value={scale} onChange={(e) => store.update((s) => ({ ...s, scale: e.target.value }))} className={field}>{Object.entries(SCALES).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}</select>
        <select aria-label="Time signature" value={ts} onChange={(e) => store.update((s) => ({ ...s, time_sig: e.target.value }))} className={field}>{TIME_SIGS.map((k) => <option key={k}>{k}</option>)}</select>
      </div>
      <div className="mx-auto flex items-center gap-0.5 rounded-lg bg-black/40 px-1 py-0.5">
        <IconBtn label="Stop (back to the start)" onClick={() => { if (rec) toggleRecord(); engine.transport.stop(0); }}><Square className="h-4 w-4" /></IconBtn>
        <IconBtn label={playing ? "Pause (Space)" : "Play (Space)"} onClick={() => { engine.unlock(); if (playing) engine.transport.pause(); else void engine.transport.play(); }} active={playing && !rec}>
          {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}</IconBtn>
        <IconBtn label={rec ? "Stop recording (R)" : "Record into the armed track (R)"} onClick={toggleRecord} disabled={saving} className={rec ? "bg-rose-500/30 text-rose-100" : "text-rose-300"}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CircleDot className={`h-4 w-4 ${rec ? "animate-pulse" : ""}`} />}</IconBtn>
        <span className="mx-1 w-24 text-center font-mono text-[11px] text-cyan-200" aria-live="off">{barBeat(pos, ts)} · {fmtTime(beatsToSec(pos, bpm))}</span>
        <IconBtn label="Metronome" active={metro} onClick={() => store.doc((d) => ({ ...d, metronome: !d.metronome }))}><Timer className="h-4 w-4" /></IconBtn>
        <IconBtn label="Loop the loop region" active={loop} onClick={() => store.doc((d) => ({ ...d, loop: { ...d.loop, on: !d.loop.on } }))}><Repeat className="h-4 w-4" /></IconBtn>
      </div>
      <div className="flex items-center gap-0.5">
        <IconBtn label="Undo (Ctrl+Z)" onClick={() => store.undo()} disabled={!store.canUndo}><Undo2 className="h-4 w-4" /></IconBtn>
        <IconBtn label="Redo (Ctrl+Shift+Z)" onClick={() => store.redo()} disabled={!store.canRedo}><Redo2 className="h-4 w-4" /></IconBtn>
      </div>
      <div className="text-[11px]" aria-live="polite">{saveBadge}</div>
      <button onClick={() => void doExport()} disabled={exporting !== null} className="flex items-center gap-1.5 rounded-md bg-gradient-to-r from-cyan-400 to-fuchsia-500 px-3 py-1 text-xs font-bold text-black disabled:opacity-60">
        {exporting !== null ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />{Math.round(exporting * 100)}%</> : <><Download className="h-3.5 w-3.5" />Export WAV</>}
      </button>
    </header>
  );
}
