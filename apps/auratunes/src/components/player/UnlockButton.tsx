"use client";

import { useState } from "react";
import { Download, Loader2, Lock } from "lucide-react";
import { formatKes } from "@/lib/format";
import type { Track } from "@/lib/tracks";
import { usePlayer } from "@/components/providers";

/** Unlock / Download CTA. Checkout is mocked until the payments step. */
export function UnlockButton({ track, compact = false }: { track: Track; compact?: boolean }) {
  const { unlocked, unlock } = usePlayer();
  const [busy, setBusy] = useState(false);
  const owned = unlocked.has(track.id);

  const onClick = () => {
    if (owned) return; // download wired up with storage in a later step
    setBusy(true);
    setTimeout(() => {
      unlock(track.id);
      setBusy(false);
    }, 900);
  };

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={owned ? `Download ${track.title}` : `Unlock ${track.title} for ${formatKes(track.priceKes)}`}
      className={`btn-gold inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl text-[13px] tracking-tight ${compact ? "px-3" : "px-4"}`}
    >
      {busy ? <Loader2 className="size-4 animate-spin" /> : owned ? <Download className="size-4" strokeWidth={2.6} /> : <Lock className="size-3.5" strokeWidth={2.8} />}
      {owned ? (compact ? null : "Download") : <span className="tabular">{compact ? formatKes(track.priceKes) : `Unlock · ${formatKes(track.priceKes)}`}</span>}
    </button>
  );
}
