import { useEffect, useState } from "preact/hooks";

/**
 * Data saver. "auto" follows the phone: on when its own Data Saver / Lite mode is on or the connection is 2G/3G
 * (the same signals Primegram X uses). With it on, photos wait for a tap unless they were downloaded before.
 */
export type SaverMode = "auto" | "on" | "off";
const KEY = "elite_saver";
type Conn = { saveData?: boolean; effectiveType?: string; addEventListener?: (t: string, f: () => void) => void };
const conn = () => (navigator as unknown as { connection?: Conn }).connection;

export const saverMode = (): SaverMode => { try { const v = localStorage.getItem(KEY); return v === "on" || v === "off" ? v : "auto"; } catch { return "auto"; } };
export const phoneWantsSaving = () => { const c = conn(); return !!c?.saveData || ["slow-2g", "2g", "3g"].includes(c?.effectiveType ?? ""); };
export const saverOn = () => { const m = saverMode(); return m === "on" || (m === "auto" && phoneWantsSaving()); };

const subs = new Set<() => void>();
const changed = () => subs.forEach(f => f());
conn()?.addEventListener?.("change", changed);
export const setSaverMode = (m: SaverMode) => { try { localStorage.setItem(KEY, m); } catch { /* storage blocked */ } changed(); };

export function useSaver() {
  const [on, setOn] = useState(saverOn);
  useEffect(() => { const f = () => setOn(saverOn()); subs.add(f); return () => { subs.delete(f); }; }, []);
  return on;
}

// Photos already downloaded are in the phone's cache, so showing them again costs no data: no tap needed.
const SEEN = "elite_seen_photos";
let seen: string[] = (() => { try { return JSON.parse(localStorage.getItem(SEEN) || "[]"); } catch { return []; } })();
let seenSet = new Set(seen);
export const photoSeen = (url: string) => seenSet.has(url);
export function markPhotoSeen(url: string) {
  if (seenSet.has(url)) return;
  seen = [...seen.slice(-499), url]; seenSet = new Set(seen);
  try { localStorage.setItem(SEEN, JSON.stringify(seen)); } catch { /* full: fine */ }
}
