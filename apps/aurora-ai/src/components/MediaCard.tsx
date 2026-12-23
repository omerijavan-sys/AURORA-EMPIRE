import { useEffect, useRef, useState } from "react";
import { AlertCircle, Clapperboard, Download, Loader2, Share2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { openInEditor } from "@/video-studio/openInEditor";
import { toast } from "sonner";
import { mediaStatus, findMediaModel, type MediaJob, type MediaKind } from "@/app/media";
import { MakerLogo } from "@/app/MediaPicker";

const WAIT_TEXT: Record<MediaKind, string> = {
  image: "Making your picture…",
  video: "Making your video… this can take a few minutes. You can keep chatting.",
  music: "Making your music… this can take a minute or two.",
};

/** One creation in the chat: waits for it (asking the server every few seconds), then shows the picture, video or song. */
export default function MediaCard({ id, kind, modelName, maker }: { id: string; kind: MediaKind; modelName: string; maker: string }) {
  const [job, setJob] = useState<MediaJob | null>(null);
  const [gone, setGone] = useState(false);
  const [opening, setOpening] = useState(false);
  const navigate = useNavigate();
  const timer = useRef<number | null>(null);
  useEffect(() => {
    let alive = true; let tries = 0;
    const tick = async () => {
      try {
        const j = await mediaStatus(id);
        if (!alive) return;
        setJob(j);
        if (j.status === "running") timer.current = window.setTimeout(tick, kind === "video" ? 10000 : 4000);
      } catch {
        if (!alive) return;
        if (++tries > 4) { setGone(true); return; }
        timer.current = window.setTimeout(tick, 8000);
      }
    };
    void tick();
    return () => { alive = false; if (timer.current) window.clearTimeout(timer.current); };
  }, [id, kind]);

  const m = findMediaModel(job?.model ?? "");
  const name = m?.name ?? modelName; const mk = m?.maker ?? maker;
  const head = <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-white/60"><MakerLogo maker={mk} size={18} />{name}</p>;

  if (gone) return <div className="mt-2">{head}<p className="text-xs text-white/60">This creation can't be shown right now.</p></div>;
  if (!job || job.status === "running") return (
    <div className="mt-2">{head}<p className="flex items-center gap-2 text-xs text-white/75"><Loader2 className="h-4 w-4 animate-spin" />{WAIT_TEXT[kind]}</p></div>
  );
  if (job.status === "failed" || !job.url) return (
    <div className="mt-2">{head}<p className="flex items-start gap-2 text-xs text-rose-200"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{job.error || "It couldn't be made. Your credits were given back."}</p></div>
  );

  const file = `aurora-${kind}-${job.id.slice(0, 8)}`;
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: "Made with Aurora AI", url: job.url! });
      else { await navigator.clipboard.writeText(job.url!); toast.success("Link copied"); }
    } catch { /* cancelled */ }
  };
  return (
    <div className="mt-2">
      {head}
      {kind === "image" && <img src={job.url} alt={job.prompt} className="max-h-96 w-full rounded-xl object-contain" />}
      {kind === "video" && <video src={job.url} controls playsInline preload="metadata" className="max-h-96 w-full rounded-xl bg-black" />}
      {kind === "music" && <audio src={job.url} controls className="w-full" />}
      {job.lyrics && <details className="mt-1.5 text-xs text-white/70"><summary className="cursor-pointer">Lyrics</summary><pre className="mt-1 whitespace-pre-wrap font-sans">{job.lyrics}</pre></details>}
      <div className="mt-1.5 flex gap-3">
        <a href={job.url} download={file} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-[10px] text-white/55"><Download className="h-3 w-3" />Save</a>
        <button onClick={() => void share()} className="flex items-center gap-1 text-[10px] text-white/55"><Share2 className="h-3 w-3" />Share</button>
        {kind === "video" && <button disabled={opening} onClick={() => { setOpening(true); void openInEditor(job.url!, job.prompt, (p) => { navigate(p); }).catch((e) => toast.error(e instanceof Error ? e.message : "Couldn't open the editor")).finally(() => setOpening(false)); }}
          className="flex items-center gap-1 text-[10px] font-semibold text-fuchsia-200"><Clapperboard className="h-3 w-3" />{opening ? "Opening…" : "Open in Editor"}</button>}
        <span className="text-[10px] text-white/35">{job.credits} credits</span>
      </div>
    </div>
  );
}
