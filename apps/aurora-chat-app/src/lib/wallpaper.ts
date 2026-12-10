// Chat wallpapers, chosen per chat and kept on this device (like WhatsApp's per-chat wallpaper).
import { useEffect, useState, type CSSProperties } from "react";

export const WALLPAPERS: { id: string; label: string }[] = [
  { id: "dots", label: "Dots" },
  { id: "none", label: "Plain" },
  { id: "dusk", label: "Dusk" },
  { id: "forest", label: "Forest" },
  { id: "ocean", label: "Ocean" },
  { id: "ember", label: "Ember" },
  { id: "grid", label: "Grid" },
  { id: "waves", label: "Waves" },
];

const key = (conv: string) => `aurora-wallpaper-${conv}`;
const EVENT = "aurora-wallpaper";

export function setWallpaper(conv: string, id: string) {
  try {
    if (id === "dots") localStorage.removeItem(key(conv));
    else localStorage.setItem(key(conv), id);
  } catch { /* storage blocked */ }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: conv }));
}

export function useWallpaper(conv: string): string {
  const read = () => {
    try {
      return localStorage.getItem(key(conv)) ?? "dots";
    } catch {
      return "dots";
    }
  };
  const [id, setId] = useState(read);
  useEffect(() => {
    setId(read());
    const on = (e: Event) => (e as CustomEvent<string>).detail === conv && setId(read());
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conv]);
  return id;
}

export function wallpaperStyle(id: string, accent: string): CSSProperties {
  switch (id) {
    case "none":
      return {};
    case "dusk":
      return { background: "linear-gradient(160deg, rgba(180,107,255,.16), rgba(224,53,75,.10) 55%, transparent)" };
    case "forest":
      return { background: "linear-gradient(170deg, rgba(0,201,167,.14), rgba(16,80,60,.18) 60%, transparent)" };
    case "ocean":
      return { background: "linear-gradient(180deg, rgba(43,140,255,.16), rgba(10,40,90,.2) 70%, transparent)" };
    case "ember":
      return { background: "radial-gradient(120% 80% at 80% 0%, rgba(255,106,61,.2), transparent 60%), radial-gradient(90% 70% at 0% 100%, rgba(212,162,76,.14), transparent 60%)" };
    case "grid":
      return { backgroundImage: `linear-gradient(${accent}14 1px, transparent 1px), linear-gradient(90deg, ${accent}14 1px, transparent 1px)`, backgroundSize: "28px 28px" };
    case "waves":
      return { backgroundImage: `repeating-radial-gradient(circle at 0 100%, transparent 0 18px, ${accent}12 18px 19px)` };
    default:
      return { backgroundImage: `radial-gradient(${accent}0d 1px, transparent 1.5px)`, backgroundSize: "22px 22px" };
  }
}
