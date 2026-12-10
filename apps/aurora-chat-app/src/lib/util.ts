// Small helpers shared across Aurora Chat.
import { locale, t } from "./i18n";

export async function sha256(text: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Normalises a phone number to E.164, assuming `country` when it has no prefix. */
export function toE164(raw: string, country = "+254"): string {
  let n = raw.replace(/[^\d+]/g, "");
  if (n.startsWith("00")) n = "+" + n.slice(2);
  if (n.startsWith("+")) return n;
  if (n.startsWith("0")) n = n.slice(1);
  return country + n;
}

export const STATUS_GRADIENTS = [
  "linear-gradient(135deg,#e0354b 0%,#7a1630 50%,#1a0b14 100%)",
  "linear-gradient(135deg,#f5c66b 0%,#d4a24c 40%,#5a3a12 100%)",
  "linear-gradient(160deg,#2b5cff 0%,#7b2ff7 55%,#13072e 100%)",
  "linear-gradient(140deg,#00c9a7 0%,#0f6b5a 55%,#04140f 100%)",
  "linear-gradient(135deg,#ff6a3d 0%,#e0354b 45%,#3b0a1a 100%)",
  "linear-gradient(160deg,#1f1f2e 0%,#3a3a55 50%,#0a0a12 100%)",
];

export const QUICK_REACTIONS = ["❤️", "😂", "😮", "😢", "🙏", "👍", "🔥"];

export function timeOf(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function dayStart(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function daysAgo(iso: string): number {
  return Math.floor((dayStart(new Date()) - dayStart(new Date(iso))) / 864e5);
}

/** "14:05", "Yesterday", "Mon" or "3 Dec", for chat lists. */
export function shortWhen(iso: string): string {
  const n = daysAgo(iso);
  const d = new Date(iso);
  if (n === 0) return timeOf(iso);
  if (n === 1) return t("Yesterday");
  if (n < 7) return d.toLocaleDateString(locale(), { weekday: "short" });
  return d.toLocaleDateString(locale(), { day: "numeric", month: "short" });
}

/** "Today", "Yesterday" or "Monday 3 December", for day dividers. */
export function dayLabel(iso: string): string {
  const n = daysAgo(iso);
  if (n === 0) return t("Today");
  if (n === 1) return t("Yesterday");
  return new Date(iso).toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" });
}

export function lastSeen(iso: string): string {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 6e4);
  if (m < 1) return t("last seen just now");
  if (m < 60) return t("last seen {n} min ago", { n: m });
  return daysAgo(iso) === 1 ? t("last seen yesterday") : t("last seen at {when}", { when: shortWhen(iso) });
}

export function ago(iso: string): string {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 6e4);
  if (m < 1) return t("Just now");
  if (m < 60) return t("{n}m ago", { n: m });
  const h = Math.round(m / 60);
  return h < 24 ? t("{n}h ago", { n: h }) : shortWhen(iso);
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function fileSize(bytes = 0): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

export function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join("") || "?"
  );
}

export function uuid(): string {
  if (crypto.randomUUID) return crypto.randomUUID();
  // Older Android web views have no randomUUID.
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64;
  b[8] = (b[8] & 63) | 128;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** The hue (0-359) of a #rrggbb colour. */
export function hueOf(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return 0;
  const d = max - min;
  let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  return Math.round(h);
}

export type MediaKind = "image" | "video" | "audio" | "document";

export function kindOfMime(mime: string): MediaKind {
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  return "document";
}
