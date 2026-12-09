import { useState } from "preact/hooks";
import type { Profile } from "../lib/api";
import { useSaver, photoSeen, markPhotoSeen } from "../lib/saver";
import { go } from "../lib/router";

/**
 * A photo that, with the data saver on, waits for a tap, unless it was downloaded before (then it's free).
 * `ask=false` shows nothing to tap (for small pictures such as avatars, which then show initials).
 */
export function Photo({ src, cls = "media", fallback, ask = true }: { src: string; cls?: string; fallback?: preact.ComponentChildren; ask?: boolean }) {
  const saver = useSaver();
  const [tapped, setTapped] = useState(false);
  if (saver && !tapped && !photoSeen(src)) {
    if (!ask) return <>{fallback}</>;
    return <button class={`${cls} tap-photo`} onClick={e => { e.stopPropagation(); setTapped(true); }}>{fallback ?? <span>Photo · tap to load</span>}</button>;
  }
  return <img class={cls} src={src} loading="lazy" decoding="async" alt="" onLoad={() => markPhotoSeen(src)} />;
}

export function Avatar({ p, size = 36 }: { p?: Profile | null; size?: number }) {
  const letter = (p?.display_name || p?.username || "?").trim().charAt(0).toUpperCase();
  const initials = <span class="avatar letter" style={{ width: size, height: size, fontSize: size * 0.42 }}>{letter}</span>;
  if (!p?.avatar_url) return initials;
  return <span class="avatar-box" style={{ width: size, height: size }}><Photo src={p.avatar_url} cls="avatar" fallback={initials} ask={false} /></span>;
}

export const nameOf = (p?: Profile | null) => p?.display_name || p?.username || "Primegram user";

export function Name({ p }: { p?: Profile | null }) {
  return <b class="name">{nameOf(p)}{(p?.is_verified || p?.is_official) && <span class="tick" title="Verified">✓</span>}</b>;
}

export function Icon({ d, filled }: { d: string; filled?: boolean }) {
  return <svg class={filled ? "ic filled" : "ic"} viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
}

export const ICONS = {
  heart: "M12 20s-7-4.4-9.2-8.6C1.4 8.6 3 5 6.5 5c2 0 3.5 1.2 5.5 3.3C14 6.2 15.5 5 17.5 5 21 5 22.6 8.6 21.2 11.4 19 15.6 12 20 12 20z",
  chat: "M4 5h16v11H9l-5 4z",
  share: "M4 12v7h16v-7M12 3v12M7 8l5-5 5 5",
  back: "M15 5l-7 7 7 7",
  play: "M8 5v14l11-7z",
};

export function Back() {
  return <button class="back" onClick={() => (history.length > 1 ? history.back() : go("feed"))} aria-label="Back"><Icon d={ICONS.back} /></button>;
}

export const Spinner = () => <div class="spin" aria-label="Loading" />;
