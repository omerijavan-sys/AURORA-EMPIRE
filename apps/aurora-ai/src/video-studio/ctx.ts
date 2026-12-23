import { createContext, useContext, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { NeedPlan, NeedSignIn } from "@/app/chatApi";
import type { PlanId } from "@/app/credits";
import { upload, type Setup } from "./api";
import { makeProxy, probe, type MediaStore } from "./media";
import type { Player } from "./player";
import type { Editor } from "./store";
import type { MediaInfo } from "./types";

export interface Studio {
  editor: Editor; media: MediaStore; player: Player; setup: Setup; projectId: string;
  uploads: Uploads;
  needPlan: (why: string, needs?: PlanId) => void; needSignIn: (why: string) => void;
  openPanel: (p: PanelId) => void;
}
export type PanelId = "media" | "ai" | "text" | "captions" | "audio" | "stickers" | "effects" | "transitions" | "filters" | "adjust" | "edit";
export const StudioContext = createContext<Studio | null>(null);
export const useStudio = () => useContext(StudioContext)!;

/** Shows a server or device error the way the rest of Aurora AI does (plans, sign-in, or a toast). */
export function handleError(s: Pick<Studio, "needPlan" | "needSignIn">, e: unknown) {
  if (e instanceof NeedPlan) { s.needPlan(e.message, e.needs); return; }
  if (e instanceof NeedSignIn) { s.needSignIn(e.message); return; }
  if ((e as Error)?.name === "AbortError") return;
  toast.error((e as Error)?.message || "Something went wrong.");
}

// ---------------------------------------------------------------- the upload queue
export interface Up { id: string; name: string; size: number; status: "measuring" | "copy" | "uploading" | "done" | "failed" | "cancelled"; sent: number; error?: string; file: File; source: "upload" | "voice"; then?: (m: MediaInfo) => void; abort?: AbortController }

export class Uploads {
  list: Up[] = [];
  private subs = new Set<() => void>();
  constructor(private projectId: string, private media: MediaStore, private onErr: (e: unknown) => void) {}
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  get = () => this.list;
  private emit() { this.list = [...this.list]; this.subs.forEach((f) => f()); }
  private patch(id: string, p: Partial<Up>) { this.list = this.list.map((u) => (u.id === id ? { ...u, ...p } : u)); this.emit(); }
  add(files: File[], o: { source?: "upload" | "voice"; then?: (m: MediaInfo) => void } = {}) {
    for (const f of files) {
      const u: Up = { id: crypto.randomUUID(), name: f.name || "Recording", size: f.size, status: "measuring", sent: 0, file: f, source: o.source ?? "upload", then: o.then };
      this.list.push(u); this.emit();
      void this.run(u);
    }
  }
  retry(id: string) { const u = this.list.find((x) => x.id === id); if (u) void this.run({ ...u }); }
  cancel(id: string) { this.list.find((x) => x.id === id)?.abort?.abort(); this.patch(id, { status: "cancelled" }); }
  clearDone() { this.list = this.list.filter((u) => u.status !== "done" && u.status !== "cancelled"); this.emit(); }
  private async run(u: Up) {
    const abort = new AbortController();
    this.patch(u.id, { status: "measuring", error: undefined, abort, sent: 0 });
    try {
      const p = await probe(u.file);
      let proxy: Blob | null = null;
      if (p.kind === "video") { this.patch(u.id, { status: "copy" }); proxy = await makeProxy(u.file, p); }
      if (abort.signal.aborted) return;
      this.patch(u.id, { status: "uploading" });
      const m = await upload(this.projectId, u.file, { source: u.source, signal: abort.signal, proxy, thumb: p.thumb,
        meta: { duration: p.duration, width: p.width, height: p.height, has_audio: p.has_audio, peaks: p.peaks },
        onProgress: (sent) => this.patch(u.id, { sent }) });
      this.media.add({ ...m, peaks: p.peaks, has_audio: p.has_audio }, u.file);
      this.patch(u.id, { status: "done", sent: u.size });
      u.then?.(this.media.info(m.id)!);
    } catch (e) {
      if ((e as Error).name === "AbortError") { this.patch(u.id, { status: "cancelled" }); return; }
      this.patch(u.id, { status: "failed", error: (e as Error).message });
      if (e instanceof NeedPlan || e instanceof NeedSignIn) this.onErr(e);
    }
  }
}
export const useUploads = (u: Uploads) => useSyncExternalStore(u.subscribe, u.get);

/** The type picker accepts what the studio takes. */
export const ACCEPT = "video/mp4,video/quicktime,video/webm,video/x-matroska,.mkv,.mov,image/jpeg,image/png,image/webp,image/gif,audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,.m4a,.mp3,.wav";
/** Browsers often give .mkv, .m4a and .mov no type: name it from the extension so the server can check it. */
export function typed(f: File): File {
  if (f.type) return f;
  const ext = f.name.split(".").pop()?.toLowerCase() ?? "";
  const type = { mkv: "video/x-matroska", mov: "video/quicktime", m4a: "audio/mp4", mp3: "audio/mpeg", wav: "audio/wav", webm: "video/webm", mp4: "video/mp4" }[ext];
  return type ? new File([f], f.name, { type, lastModified: f.lastModified }) : f;
}
