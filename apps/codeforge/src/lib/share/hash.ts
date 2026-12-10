// Backend-free sharing: the whole snapshot, LZ-compressed into the URL #fragment. Fragments never reach a server.

import LZString from "lz-string";
import { parseSnapshot, serializeSnapshot, type Snapshot } from "../project/snapshot.ts";

/** Links longer than this get unwieldy in chat apps and QR codes. */
export const HASH_SOFT_LIMIT = 6000;

export function encodeHash(s: Snapshot): string {
  return LZString.compressToEncodedURIComponent(serializeSnapshot(s));
}

export function decodeHash(encoded: string): Snapshot {
  const json = LZString.decompressFromEncodedURIComponent(encoded);
  if (!json) throw new Error("This link is damaged or incomplete.");
  if (json.length > 2_000_000) throw new Error("This link is too large.");
  return parseSnapshot(JSON.parse(json));
}

/** Reads `#c=<lz>` from a location hash. */
export function snapshotFromHash(hash: string): Snapshot | null {
  const m = /[#&]c=([^&]+)/.exec(hash);
  return m ? decodeHash(m[1]) : null;
}
