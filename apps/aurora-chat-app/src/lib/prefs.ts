// Device settings: theme, text size, sounds and language. Kept on this device (like WhatsApp), not on the server.
import { useSyncExternalStore } from "react";

export type Theme = "system" | "dark" | "light";
export type TextSize = "small" | "medium" | "large" | "xl";
export type Lang = "en" | "sw";

export interface Prefs {
  theme: Theme;
  textSize: TextSize;
  /** Tone for new messages in 1:1 chats, groups, and the incoming call ring. */
  messageTone: string;
  groupTone: string;
  ringtone: string;
  vibrate: boolean;
  lang: Lang;
  /** The Enter key sends the message (Shift+Enter makes a new line). */
  enterToSend: boolean;
  /** Ask for smaller video in calls. */
  lowDataCalls: boolean;
  /** Suggest replies with Aurora AI. */
  smartReplies: boolean;
}

const KEY = "aurora-chat-prefs";
const browserLang = (): Lang => (/^sw\b/i.test(navigator.language ?? "") ? "sw" : "en");
const DEFAULTS = (): Prefs => ({
  theme: "dark",
  textSize: "medium",
  messageTone: "aurora",
  groupTone: "pop",
  ringtone: "classic",
  vibrate: true,
  lang: browserLang(),
  enterToSend: true,
  lowDataCalls: false,
  smartReplies: true,
});

let current: Prefs = (() => {
  try {
    return { ...DEFAULTS(), ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Prefs>) };
  } catch {
    return DEFAULTS();
  }
})();
const listeners = new Set<() => void>();

export const prefs = (): Prefs => current;

/** Lite mode, decided in index.html before the app loads: low-end phone, Data Saver or "reduce motion". */
export const lite = (): boolean => document.documentElement.classList.contains("lite");

export function setPrefs(patch: Partial<Prefs>): void {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch { /* private mode: keep for this visit */ }
  applyPrefs();
  listeners.forEach((l) => l());
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}

const SCALE: Record<TextSize, string> = { small: "93.75%", medium: "100%", large: "112.5%", xl: "125%" };
const dark = matchMedia("(prefers-color-scheme: dark)");

export const isLight = (p: Prefs = current) => p.theme === "light" || (p.theme === "system" && !dark.matches);

/** Puts the theme, text size and language on <html>. Called at startup and on every change. */
export function applyPrefs(): void {
  const root = document.documentElement;
  const light = isLight();
  root.classList.toggle("light", light);
  root.style.colorScheme = light ? "light" : "dark";
  root.style.fontSize = SCALE[current.textSize];
  root.lang = current.lang;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", light ? "#f4f1ec" : "#050609");
}
dark.addEventListener("change", () => {
  if (current.theme === "system") {
    current = { ...current };
    applyPrefs();
    listeners.forEach((l) => l());
  }
});
