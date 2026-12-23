import { useRef, useState } from "react";
import { Download, Lock, X } from "lucide-react";
import { upload } from "./api";
import { handleError, useStudio } from "./ctx";
import { exportAudio, exportFrame, exportMp4, exportSrt, type Quality } from "./export";
import { Btn, Progress, Toggle } from "./ui";
import { fmtBytes, projectDuration } from "./types";

type Kind = "mp4" | "mp3" | "wav" | "jpg" | "srt";

/** Export: MP4 at the plan's sizes, 24/30/60 fps and three qualities, MP3 or WAV sound, a JPG cover, captions as SRT. */
export default function ExportDialog({ name, onClose }: { name: string; onClose: () => void }) {
  const s = useStudio();
  const L = s.setup.limits;
  const [kind, setKind] = useState<Kind>("mp4");
  const [height, setHeight] = useState(Math.min(1080, L.max_height));
  const [fps, setFps] = useState<24 | 30 | 60>(s.editor.s.project.fps);
  const [quality, setQuality] = useState<Quality>("medium");
  const [keep, setKeep] = useState(true);
  const [prog, setProg] = useState<{ p: number; label: string } | null>(null);
  const [out, setOut] = useState<{ url: string; file: string; size: number; saved?: boolean; saveErr?: string } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const p = s.editor.s.project;
  const safe = name.replace(/[^\w\s-]+/g, "").trim() || "Aurora video";

  const run = async () => {
    abort.current = new AbortController();
    setOut(null); setProg({ p: 0, label: "Starting" });
    s.player.pause();
    try {
      let blob: Blob, file: string;
      if (kind === "mp4") { blob = await exportMp4(p, s.media, { height, fps, quality, watermark: L.watermark, signal: abort.current.signal, onProgress: (x, label) => setProg({ p: x, label }) }); file = `${safe}.mp4`; }
      else if (kind === "mp3" || kind === "wav") { blob = await exportAudio(p, s.media, kind, { signal: abort.current.signal, onProgress: (x, label) => setProg({ p: x, label }) }); file = `${safe}.${kind}`; }
      else if (kind === "jpg") { blob = await exportFrame(p, s.media, s.player.now, Math.min(1080, L.max_height), L.watermark); file = `${safe} cover.jpg`; }
      else { blob = new Blob([exportSrt(p)], { type: "application/x-subrip" }); file = `${safe}.srt`; }
      const url = URL.createObjectURL(blob);
      setOut({ url, file, size: blob.size });
      setProg(null);
      if (keep && (kind === "mp4" || kind === "jpg" || kind === "mp3" || kind === "wav")) {
        setProg({ p: 0, label: "Saving a copy to this project" });
        try {
          const m = await upload(s.projectId, new File([blob], file, { type: blob.type }), { source: "export", meta: {}, signal: abort.current.signal, onProgress: (a, b) => setProg({ p: a / b, label: "Saving a copy to this project" }) });
          s.media.add(m);
          setOut((o) => (o ? { ...o, saved: true } : o));
        } catch (e) { setOut((o) => (o ? { ...o, saveErr: (e as Error).message } : o)); }
        setProg(null);
      }
    } catch (e) { setProg(null); handleError(s, e); }
  };
  const busy = !!prog;
  const sizes = [{ h: 720, label: "720p" }, { h: 1080, label: "1080p" }, { h: 2160, label: "4K" }];

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/70 sm:items-center" onClick={() => !busy && onClose()}>
      <div role="dialog" aria-label="Export" onClick={(e) => e.stopPropagation()} className="safe-area-bottom w-full max-w-md rounded-t-3xl border border-white/10 bg-[#0d0b24] p-4 text-white sm:rounded-3xl">
        <div className="mb-3 flex items-center justify-between"><h3 className="text-base font-bold">Export</h3><button onClick={() => { abort.current?.abort(); onClose(); }} aria-label="Close" className="rounded-full bg-white/10 p-1.5"><X className="h-4 w-4" /></button></div>
        <div className="mb-3 grid grid-cols-5 gap-1">
          {(["mp4", "mp3", "wav", "jpg", "srt"] as Kind[]).map((k) => <button key={k} disabled={busy} onClick={() => setKind(k)} className={`rounded-lg py-1.5 text-[11px] font-bold uppercase ${kind === k ? "bg-fuchsia-500/30" : "bg-white/10"}`}>{k}</button>)}
        </div>
        {kind === "mp4" && (
          <div className="space-y-3 text-xs">
            <div><p className="mb-1 text-white/60">Resolution</p><div className="grid grid-cols-3 gap-1">{sizes.map((z) => {
              const lock = z.h > L.max_height;
              return <button key={z.h} disabled={busy} onClick={() => lock ? s.needPlan(`${z.label} export comes with Aurora AI ${z.h === 2160 ? "Pro" : "Lite"}.`, z.h === 2160 ? "pro" : "lite") : setHeight(z.h)}
                className={`flex items-center justify-center gap-1 rounded-lg py-1.5 font-semibold ${height === z.h ? "bg-fuchsia-500/30" : "bg-white/10"}`}>{lock && <Lock className="h-3 w-3" />}{z.label}</button>;
            })}</div></div>
            <div><p className="mb-1 text-white/60">Frame rate</p><div className="grid grid-cols-3 gap-1">{([24, 30, 60] as const).map((f) => <button key={f} disabled={busy} onClick={() => setFps(f)} className={`rounded-lg py-1.5 font-semibold ${fps === f ? "bg-fuchsia-500/30" : "bg-white/10"}`}>{f} fps</button>)}</div></div>
            <div><p className="mb-1 text-white/60">Quality</p><div className="grid grid-cols-3 gap-1">{(["low", "medium", "high"] as Quality[]).map((q) => <button key={q} disabled={busy} onClick={() => setQuality(q)} className={`rounded-lg py-1.5 font-semibold capitalize ${quality === q ? "bg-fuchsia-500/30" : "bg-white/10"}`}>{q}</button>)}</div></div>
            {L.watermark && <p className="text-[11px] text-amber-200">Free exports carry a small "Made with Aurora AI" mark. Lite and up export without it.</p>}
            <p className="text-[11px] text-white/45">{Math.round(projectDuration(p))} s of video. It's made on this device, so keep this page open until it finishes.</p>
          </div>
        )}
        {kind === "jpg" && <p className="text-xs text-white/60">The frame at the playhead, as a cover picture.</p>}
        {kind === "srt" && <p className="text-xs text-white/60">The captions with their times, for YouTube and other players.</p>}
        {(kind === "mp3" || kind === "wav") && <p className="text-xs text-white/60">The whole timeline's sound, mixed as you hear it.</p>}
        {kind !== "srt" && <div className="mt-3"><Toggle label="Save a copy to this project" on={keep} onChange={setKeep} /></div>}
        <div className="mt-4 space-y-2">
          {prog && <Progress value={prog.p} label={prog.label} />}
          {out && (
            <a href={out.url} download={out.file} className="flex items-center justify-center gap-2 rounded-xl bg-emerald-400/20 px-3 py-2.5 text-sm font-semibold text-emerald-100"><Download className="h-4 w-4" />Download {out.file} ({fmtBytes(out.size)})</a>
          )}
          {out?.saved && <p className="text-center text-[11px] text-emerald-200">A copy is saved in this project's media.</p>}
          {out?.saveErr && <p className="text-center text-[11px] text-amber-200">The download is ready, but the copy wasn't saved: {out.saveErr}</p>}
          {busy ? <Btn tone="danger" className="w-full" onClick={() => abort.current?.abort()}>Cancel</Btn>
            : <Btn tone="main" className="w-full" onClick={() => void run()}>Export {kind.toUpperCase()}</Btn>}
        </div>
      </div>
    </div>
  );
}
