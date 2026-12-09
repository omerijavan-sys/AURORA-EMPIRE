import { supabase } from "./supabase";
import { addUsage } from "./usage";

// Media on Primegram X's old, locked storage can't load: Elite hides it instead of wasting data on broken files.
const OLD_HOST = "kfvoqwbfgptqrrkyhorj.supabase.co";
export const isDeadMedia = (url?: string | null) => !!url && url.includes(OLD_HOST);

/** Photos are shrunk on the phone before upload: 1280px and JPEG quality 0.78 is plenty for a feed and far less data. */
const MAX_SIDE = 1280;
export async function shrinkPhoto(file: File): Promise<File> {
  try {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 250 * 1024) return file;
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
    const canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h;
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, w, h); bmp.close?.();
    const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, "image/jpeg", 0.78));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch { return file; }
}

/**
 * Uploads like Primegram X: first through Primegram X's own upload server (Cloudflare R2),
 * and if that can't be reached from here, into the Supabase "media" bucket, the same fallback Primegram X uses.
 */
const X_SITE = "https://primegramx.co.ke";
const R2_PUBLIC = "https://pub-37993350e1d74ff0a8ffbf394fc68e1b.r2.dev";
export async function uploadMedia(userId: string, file: File): Promise<string> {
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const path = `${userId}/${Date.now()}.${ext}`;
  const contentType = file.type || "application/octet-stream";
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Sign in to post");
  try {
    const r = await fetch(`${X_SITE}/api/upload-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ path, contentType, size: file.size }),
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.url) {
      const put = await fetch(j.url, { method: "PUT", headers: j.headers, body: file });
      addUsage(file.size);
      if (put.ok) return `${R2_PUBLIC}/${path.split("/").map(encodeURIComponent).join("/")}`;
    }
  } catch { /* not reachable from this site: use the fallback below */ }
  const { error } = await supabase.storage.from("media").upload(path, file, { contentType, cacheControl: "31536000" });
  if (error) throw error;
  return supabase.storage.from("media").getPublicUrl(path).data.publicUrl;
}
