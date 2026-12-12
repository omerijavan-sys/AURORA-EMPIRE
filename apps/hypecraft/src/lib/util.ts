export const kes = (n: number) => "KES " + Math.round(n).toLocaleString("en-KE");
/** A random id; works where crypto.randomUUID is missing (older WebViews). */
export const uuid = (): string => typeof crypto.randomUUID === "function" ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
export const idemKey = () => "hc_" + crypto.getRandomValues(new Uint32Array(4)).reduce((s, n) => s + n.toString(36), "");
export const cls = (...a: (string | number | false | null | undefined)[]) => a.filter(Boolean).join(" ");

/** Remaining time like "1d 04:12:09" */
export function countdown(endIso: string, now = Date.now()) {
  const ms = Math.max(0, new Date(endIso).getTime() - now);
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const p = (n: number) => String(n).padStart(2, "0");
  return (d ? `${d}d ` : "") + `${p(h)}:${p(m)}:${p(sec)}`;
}

/** Reads a File into a data URL, shrinking big photos (for AI Lens). */
export function shrinkImage(file: File, max = 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); resolve(c.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = reject; img.src = url;
  });
}

export const STATUS: Record<string, { label: string; tone: string }> = {
  PENDING_PAYMENT: { label: "Awaiting payment", tone: "text-white/60" },
  ESCROW_VAULT_HELD: { label: "Paid · held in vault", tone: "text-amber-300" },
  SHIPPED: { label: "On the way", tone: "text-sky-300" },
  DELIVERED_RELEASED: { label: "Delivered · released", tone: "text-emerald-300" },
  DISPUTED: { label: "In dispute", tone: "text-rose-300" },
  REFUNDED: { label: "Refunded", tone: "text-emerald-200" },
  CANCELLED: { label: "Cancelled", tone: "text-white/50" },
  EXPIRED: { label: "Expired", tone: "text-white/40" },
};

/** Makes a file safe to upload: photos become JPEG (phones often send HEIC, which storage refuses) and are shrunk.
 *  Videos and PDFs pass through unchanged. */
export async function forUpload(file: File, max = 1600): Promise<{ blob: Blob; ext: string; type: string }> {
  if (file.type.startsWith("image/") && !/gif|svg/.test(file.type)) {
    try {
      const url = await shrinkImage(file, max);
      const blob = await (await fetch(url)).blob();
      return { blob, ext: "jpg", type: "image/jpeg" };
    } catch { /* the browser can't read this photo: send it as it is */ }
  }
  const ext = (file.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "bin";
  return { blob: file, ext, type: file.type || "application/octet-stream" };
}
