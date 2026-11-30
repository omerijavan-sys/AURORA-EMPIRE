import { moderate } from "./moderation";

const RESERVED = new Set([
  "admin", "api", "app", "aurora", "auroracrush", "auroraempire", "crush", "help", "inbox", "moderator", "official",
  "primegram", "primestore", "root", "safety", "staff", "support", "system", "team", "wall",
]);

/** Strong words that are rejected even when buried inside a longer handle. */
const BURIED = ["fuck", "pussy", "porn", "nude", "whore", "slut", "bitch", "nigg", "faggot", "kutomba", "mboro", "rapist"];

export const HANDLE_RULE = "3 to 20 letters, numbers or underscores";

export type HandleCheck = { ok: true; handle: string; id: string } | { ok: false; message: string };

/** The part of a link after /c/. Case is kept for display and ignored for matching. */
export function checkHandle(input: unknown): HandleCheck {
  const handle = typeof input === "string" ? input.trim() : "";
  if (!/^[A-Za-z0-9_]{3,20}$/.test(handle)) return { ok: false, message: `Use ${HANDLE_RULE}.` };
  const id = handle.toLowerCase();
  if (RESERVED.has(id)) return { ok: false, message: "That name is reserved. Try another." };
  const spaced = handle.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ");
  if (BURIED.some((w) => id.includes(w)) || !moderate(spaced, 40).ok || !moderate(id, 40).ok) {
    return { ok: false, message: "Pick a kinder name." };
  }
  return { ok: true, handle, id };
}

/** Turns whatever someone types into the box into a legal handle as they go. */
export function sanitiseHandle(input: string): string {
  return input.replace(/\s+/g, "").replace(/[^A-Za-z0-9_]/g, "").slice(0, 20);
}
