import { PUBLIC_URL } from "./base";

/** What the Android app lends to the game. Missing on the web, so every use checks for it first. */
interface AndroidBridge {
  shareText(text: string): void;
  beginFile(name: string, type: string): void;
  addChunk(base64: string): void;
  /** "shared", "saved" or "error". */
  endFile(action: "share" | "save", text: string): string;
}

export const bridge = (): AndroidBridge | undefined =>
  typeof window === "undefined" ? undefined : (window as unknown as { AuroraDareNative?: AndroidBridge }).AuroraDareNative;

/** The address to print on videos and in invites: the real website, never the app's private page address. */
export const publicHome = (): string | undefined => (bridge() && PUBLIC_URL ? PUBLIC_URL : undefined);

const toBase64 = (bytes: Uint8Array) => {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
};

/** Older phone browsers have no file.arrayBuffer(), so fall back to reading the file the long way. */
const readBytes = (file: Blob): Promise<ArrayBuffer> =>
  typeof file.arrayBuffer === "function"
    ? file.arrayBuffer()
    : new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as ArrayBuffer);
        reader.onerror = () => reject(reader.error);
        reader.readAsArrayBuffer(file);
      });

/** Hands a recorded video to Android in small pieces, then shares it or saves it to the gallery. */
export async function sendFile(file: File, action: "share" | "save", text: string): Promise<"shared" | "saved" | "error"> {
  const android = bridge();
  if (!android) return "error";
  try {
    android.beginFile(file.name, file.type || "video/mp4");
    const bytes = new Uint8Array(await readBytes(file));
    // A multiple of 3 bytes, so each piece is whole base64.
    for (let at = 0; at < bytes.length; at += 196608) android.addChunk(toBase64(bytes.subarray(at, at + 196608)));
    const answer = android.endFile(action, text);
    return answer === "shared" || answer === "saved" ? answer : "error";
  } catch {
    return "error";
  }
}
