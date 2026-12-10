import { toHex, utf8 } from "./encoding.ts";

/** SHA-256 of every byte of a Blob/File, as lowercase hex. Runs fully in the browser via crypto.subtle. */
export async function sha256Blob(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  return toHex(await crypto.subtle.digest("SHA-256", buffer));
}

export async function sha256Text(text: string): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", utf8(text)));
}
