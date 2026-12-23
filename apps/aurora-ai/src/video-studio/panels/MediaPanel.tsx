import { useEffect, useRef, useState } from "react";
import { Film, Image as ImageIcon, Music, Pencil, Plus, RefreshCw, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { deleteMedia, renameMedia } from "../api";
import { ACCEPT, handleError, typed, useStudio, useUploads } from "../ctx";
import { Btn, Empty, Progress, Section } from "../ui";
import { fmtBytes, fmtTime, type MediaInfo } from "../types";
import { useEditor } from "../store";

const icon = (k: string) => (k === "video" ? Film : k === "image" ? ImageIcon : Music);

/** The media bin: upload (drag and drop or pick, several at once), progress with cancel and retry, and every file of the project. */
export default function MediaPanel() {
  const s = useStudio();
  const ups = useUploads(s.uploads);
  const [, force] = useState(0);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [over, setOver] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const selected = useEditor(s.editor, (x) => x.selected);
  useEffect(() => s.media.onChange(() => force((n) => n + 1)), [s.media]);
  const list = s.media.all().filter((m) => m.source !== "frame" && m.source !== "export");
  const exports = s.media.all().filter((m) => m.source === "export");
  useEffect(() => { for (const m of list) if (m.thumb && !thumbs[m.id]) void s.media.thumbUrl(m.id).then((u) => u && setThumbs((t) => ({ ...t, [m.id]: u }))); }, [list.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = (files: FileList | File[] | null) => { if (files?.length) s.uploads.add([...files].map(typed)); };
  const sel = selected.length === 1 ? s.editor.find(selected[0])?.item : undefined;
  const rename = async (m: MediaInfo) => {
    const name = prompt("Name", m.name)?.trim(); if (!name || name === m.name) return;
    if (await renameMedia(m.id, name).catch(() => false)) s.media.add({ ...m, name }); else toast.error("Couldn't rename it");
  };
  const remove = async (m: MediaInfo) => {
    const used = s.editor.s.project.tracks.some((t) => t.items.some((i) => (i.type === "clip" && i.mediaId === m.id) || (i.type === "sticker" && i.mediaId === m.id)));
    if (!confirm(used ? `${m.name} is on the timeline. Delete it and its clips?` : `Delete ${m.name}?`)) return;
    try {
      await deleteMedia(m.id);
      if (used) s.editor.edit((p) => { for (const t of p.tracks) t.items = t.items.filter((i) => !((i.type === "clip" || i.type === "sticker") && i.mediaId === m.id)); });
      s.media.remove(m.id);
    } catch (e) { handleError(s, e); }
  };

  return (
    <div onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); setOver(false); add(e.dataTransfer.files); } }}>
      <input ref={pick} type="file" multiple accept={ACCEPT} hidden onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
      <button onClick={() => pick.current?.click()} className={`mb-3 flex w-full flex-col items-center gap-1 rounded-2xl border-2 border-dashed px-3 py-5 text-xs ${over ? "border-fuchsia-400 bg-fuchsia-500/10" : "border-white/15 bg-white/5"}`}>
        <Upload className="h-5 w-5 text-fuchsia-300" />
        <span className="font-semibold">Drop files or tap to upload</span>
        <span className="text-white/50">Video, photos and sound. Your plan takes {fmtBytes(s.setup.limits.file_bytes)} a file and {fmtBytes(s.setup.limits.project_bytes)} a project.</span>
      </button>
      {ups.length > 0 && (
        <Section title="Uploads" right={<button onClick={() => s.uploads.clearDone()} className="text-[10px] text-white/50">Clear finished</button>}>
          {ups.map((u) => (
            <div key={u.id} className="rounded-xl bg-white/5 p-2">
              <div className="mb-1 flex items-center gap-2 text-[11px]">
                <span className="min-w-0 flex-1 truncate">{u.name}</span>
                {(u.status === "failed" || u.status === "cancelled") && <button onClick={() => s.uploads.retry(u.id)} aria-label="Retry" className="rounded p-1 hover:bg-white/10"><RefreshCw className="h-3 w-3" /></button>}
                {(u.status === "uploading" || u.status === "measuring" || u.status === "copy") && <button onClick={() => s.uploads.cancel(u.id)} aria-label="Cancel" className="rounded p-1 hover:bg-white/10"><X className="h-3 w-3" /></button>}
              </div>
              {u.status === "failed" ? <p className="text-[10px] text-rose-300">{u.error}</p>
                : <Progress value={u.status === "done" ? 1 : u.sent / Math.max(1, u.size)} label={{ measuring: "Reading the file…", copy: "Making a small editing copy…", uploading: `${fmtBytes(u.sent)} of ${fmtBytes(u.size)}`, done: "Done", cancelled: "Cancelled", failed: "" }[u.status]} />}
            </div>
          ))}
        </Section>
      )}
      <Section title={`In this project (${list.length})`}>
        {!list.length && <Empty>Nothing here yet. Upload your own video, photos and music, or make a clip with AI Generate.</Empty>}
        <div className="grid grid-cols-2 gap-2">
          {list.map((m) => {
            const I = icon(m.kind);
            return (
              <div key={m.id} draggable onDragStart={(e) => { e.dataTransfer.setData("aurora/media", m.id); e.dataTransfer.effectAllowed = "copy"; }}
                className="group overflow-hidden rounded-xl border border-white/10 bg-white/5">
                <button onClick={() => s.editor.addMedia(m)} title="Add to the timeline" className="relative block aspect-video w-full bg-black/40">
                  {thumbs[m.id] ? <img src={thumbs[m.id]} alt="" className="h-full w-full object-cover" /> : <I className="absolute inset-0 m-auto h-6 w-6 text-white/40" />}
                  {m.duration ? <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 text-[9px]">{fmtTime(m.duration).slice(0, 5)}</span> : null}
                  <span className="absolute left-1 top-1 rounded-full bg-black/60 p-0.5 opacity-0 group-hover:opacity-100"><Plus className="h-3 w-3" /></span>
                </button>
                <div className="px-1.5 py-1">
                  <p className="truncate text-[10px] font-semibold" title={m.name}>{m.name}</p>
                  <p className="truncate text-[9px] text-white/45">{m.width && m.height ? `${m.width}×${m.height} · ` : ""}{fmtBytes(m.bytes)}{m.source === "ai" ? " · AI" : m.source === "tts" ? " · Voice" : ""}</p>
                  <div className="mt-1 flex gap-1">
                    <button onClick={() => void rename(m)} aria-label="Rename" className="rounded p-1 text-white/60 hover:bg-white/10"><Pencil className="h-3 w-3" /></button>
                    <button onClick={() => void remove(m)} aria-label="Delete" className="rounded p-1 text-white/60 hover:bg-white/10"><Trash2 className="h-3 w-3" /></button>
                    {sel?.type === "clip" && m.kind !== "audio" && <button onClick={() => s.editor.replaceClip(sel.id, m)} className="ml-auto rounded bg-white/10 px-1.5 text-[9px]">Replace clip</button>}
                    {sel?.type !== "clip" && m.kind !== "audio" && <button onClick={() => s.editor.addMedia(m, { kind: "overlay", at: s.player.now })} className="ml-auto rounded bg-white/10 px-1.5 text-[9px]">Overlay</button>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </Section>
      {exports.length > 0 && (
        <Section title="Exports saved here">
          {exports.map((m) => <ExportRow key={m.id} m={m} />)}
        </Section>
      )}
      <Btn onClick={() => pick.current?.click()} className="w-full"><Upload className="h-3.5 w-3.5" />Upload more</Btn>
    </div>
  );
}

function ExportRow({ m }: { m: MediaInfo }) {
  const s = useStudio();
  const [busy, setBusy] = useState(false);
  const get = async () => {
    setBusy(true);
    try { const b = await s.media.full(m.id); const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = m.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
    catch (e) { handleError(s, e); } finally { setBusy(false); }
  };
  return (
    <div className="flex items-center gap-2 rounded-xl bg-white/5 px-2 py-1.5 text-[11px]">
      <Film className="h-3.5 w-3.5 text-white/50" /><span className="min-w-0 flex-1 truncate">{m.name}</span><span className="text-white/45">{fmtBytes(m.bytes)}</span>
      <Btn onClick={() => void get()} disabled={busy}>{busy ? "…" : "Download"}</Btn>
    </div>
  );
}
