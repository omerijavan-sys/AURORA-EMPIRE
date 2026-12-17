import { useSyncExternalStore } from "react";

/** Aurora AI's own settings, kept on this device. Voice settings live where Primegram's speech code reads them (aurora_voice_*). */
export type Style = "default" | "concise" | "detailed" | "friendly" | "professional";
export type Lang = "auto" | "en" | "sw" | "sheng";
export interface Settings {
  about: string;          // what Aurora should know about you
  instructions: string;   // how Aurora should answer
  style: Style;
  language: Lang;
  saveChats: boolean;
  textSize: "small" | "normal" | "large";
  reduceMotion: boolean;
  enterToSend: boolean;
  location: boolean;      // connector: local weather and time
  primegram: boolean;     // connector: open Primegram pages by voice or text
  pluginsOff: string[];   // plugins the person switched off (all are on to start)
}
const KEY = "aurora_ai_settings";
const DEFAULTS: Settings = { about: "", instructions: "", style: "default", language: "auto", saveChats: true, textSize: "normal", reduceMotion: false, enterToSend: true, location: false, primegram: true, pluginsOff: [] };

let current: Settings = (() => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { return DEFAULTS; } })();
const subs = new Set<() => void>();
export const getSettings = () => current;
export function setSettings(patch: Partial<Settings>) {
  current = { ...current, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* private browsing */ }
  applyLook();
  subs.forEach((f) => f());
}
export const resetSettings = () => setSettings(DEFAULTS);
export const useSettings = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, getSettings);

/** Text size and reduced motion apply to the whole page. */
export function applyLook() {
  const root = document.documentElement;
  root.style.fontSize = current.textSize === "small" ? "14px" : current.textSize === "large" ? "18px" : "16px";
  root.classList.toggle("reduce-motion", current.reduceMotion);
}

const STYLE: Record<Style, string> = {
  default: "",
  concise: "Keep answers short and to the point.",
  detailed: "Give thorough, detailed answers with examples where useful.",
  friendly: "Be warm, casual and encouraging.",
  professional: "Be precise and professional in tone.",
};
const LANG: Record<Lang, string> = { auto: "", en: "Always answer in English.", sw: "Always answer in Kiswahili.", sheng: "Answer in Sheng where it fits, mixing English and Kiswahili naturally." };

let weather = "";
export const setWeatherNote = (s: string) => { weather = s; };

/** The person's preferences as plain text for Aurora, or "" when they haven't set any. */
export function prefsText(s: Settings = current): string {
  const parts = [STYLE[s.style], LANG[s.language]];
  if (s.about.trim()) parts.push(`About me: ${s.about.trim().slice(0, 600)}`);
  if (s.instructions.trim()) parts.push(`How I want you to answer: ${s.instructions.trim().slice(0, 600)}`);
  if (s.location && weather) parts.push(weather);
  return parts.filter(Boolean).join("\n");
}
