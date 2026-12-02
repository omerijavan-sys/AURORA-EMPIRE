import { bridge, publicHome } from "./native";

export type ShareResult = "shared" | "copied" | "cancelled" | "failed";

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older phones, and pages opened without https, need the old way.
    const box = document.createElement("textarea");
    box.value = text;
    box.setAttribute("readonly", "");
    box.style.position = "fixed";
    box.style.opacity = "0";
    document.body.appendChild(box);
    box.select();
    let done = false;
    try {
      done = document.execCommand("copy");
    } catch {
      done = false;
    }
    box.remove();
    return done;
  }
}

/** Opens the phone's share sheet, or copies the words where there is none. */
export async function shareText(title: string, text: string, url: string): Promise<ShareResult> {
  const android = bridge();
  if (android) {
    android.shareText(`${text} ${url}`);
    return "shared";
  }
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ title, text, url });
      return "shared";
    } catch (error) {
      if ((error as Error).name === "AbortError") return "cancelled";
    }
  }
  return (await copyText(`${text} ${url}`)) ? "copied" : "failed";
}

export const whatsappLink = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;

export function canShareFile(file: File): boolean {
  try {
    return typeof navigator.share === "function" && !!navigator.canShare?.({ files: [file] });
  } catch {
    return false;
  }
}

export async function shareFile(file: File, text: string): Promise<ShareResult> {
  if (!canShareFile(file)) return "failed";
  try {
    await navigator.share({ files: [file], text });
    return "shared";
  } catch (error) {
    return (error as Error).name === "AbortError" ? "cancelled" : "failed";
  }
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** The address friends open, without any room or screen on the end. */
export const homeUrl = () => publicHome() ?? `${window.location.origin}${window.location.pathname}`;
