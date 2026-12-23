import { createProject } from "./api";
import { setPending } from "./pending";
import type { Aspect } from "./types";

/** Opens a video Aurora made in chat in a new Video Studio project (the file is copied into the project). */
export async function openInEditor(url: string, name: string, go: (path: string) => void): Promise<void> {
  const r = await fetch(url);
  if (!r.ok) throw new Error("Couldn't get the video. Try again in a moment.");
  const blob = await r.blob();
  const file = new File([blob], `${name.replace(/[^\w\s-]+/g, "").trim().slice(0, 60) || "Aurora video"}.mp4`, { type: blob.type || "video/mp4", lastModified: Date.now() });
  const aspect: Aspect = await new Promise((ok) => {
    const v = document.createElement("video"); v.preload = "metadata"; v.muted = true;
    const u = URL.createObjectURL(blob);
    v.onloadedmetadata = () => { const w = v.videoWidth, h = v.videoHeight; URL.revokeObjectURL(u); ok(!w || !h ? "9:16" : Math.abs(w / h - 1) < 0.1 ? "1:1" : w > h ? "16:9" : "9:16"); };
    v.onerror = () => { URL.revokeObjectURL(u); ok("9:16"); };
    v.src = u;
  });
  const p = await createProject(name.slice(0, 80) || "AI video", aspect);
  setPending(p.id, [file]);
  go(`/video-studio/${p.id}?panel=media`);
}
