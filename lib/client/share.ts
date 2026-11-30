/** Sharing, with fallbacks for in-app browsers and plain-http testing on a phone. */

export function siteOrigin(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || window.location.origin).replace(/\/+$/, "");
}

export const crushLink = (handle: string) => `${siteOrigin()}/c/${handle}`;
export const inviteLink = (handle: string) => `${siteOrigin()}/?ref=${handle}`;
export const readable = (link: string) => link.replace(/^https?:\/\//, "");

/** True when the link only works on this very device. */
export const isLocalOnly = () => /^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(siteOrigin());

export async function copyText(text: string): Promise<boolean> {
  try {
    if (window.isSecureContext && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the older way */
  }
  const box = document.createElement("textarea");
  box.value = text;
  box.setAttribute("readonly", "");
  box.style.position = "fixed";
  box.style.opacity = "0";
  document.body.appendChild(box);
  box.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  }
  box.remove();
  return copied;
}

export type Outcome = "shared" | "copied" | "downloaded" | "cancelled" | "failed";

const cancelled = (error: unknown) => error instanceof DOMException && error.name === "AbortError";

export async function shareText(text: string): Promise<Outcome> {
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ text });
      return "shared";
    } catch (error) {
      if (cancelled(error)) return "cancelled";
    }
  }
  return (await copyText(text)) ? "copied" : "failed";
}

export function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function canShareImage(blob: Blob, filename: string): boolean {
  if (typeof navigator.canShare !== "function") return false;
  return navigator.canShare({ files: [new File([blob], filename, { type: blob.type })] });
}

/** Opens the share sheet with the picture, where WhatsApp offers "My status". */
export async function shareImage(blob: Blob, filename: string, text: string): Promise<Outcome> {
  if (canShareImage(blob, filename)) {
    try {
      await navigator.share({ files: [new File([blob], filename, { type: blob.type })], text });
      return "shared";
    } catch (error) {
      if (cancelled(error)) return "cancelled";
    }
  }
  download(blob, filename);
  return "downloaded";
}

export const OUTCOME_MESSAGE: Record<Outcome, string> = {
  shared: "Shared.",
  copied: "Copied. Paste it on your Status.",
  downloaded: "Saved. If nothing downloaded, press and hold the picture to save it.",
  cancelled: "",
  failed: "Couldn't share. Press and hold the link to copy it.",
};
