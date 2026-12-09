"use client";

import { useEffect } from "react";
import { X } from "lucide-react";
import { useData } from "@/components/data";

/** One short message at a time (sign-in problems, a save that didn't go through). */
export function Notice() {
  const { notice, dismissNotice } = useData();
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(dismissNotice, 6000);
    return () => clearTimeout(t);
  }, [notice, dismissNotice]);
  if (!notice) return null;
  return (
    <div role="status" className="glass-strong fixed left-1/2 top-4 z-[60] flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-2xl py-2.5 pl-4 pr-2 text-sm font-medium animate-rise">
      <span>{notice}</span>
      <button type="button" onClick={dismissNotice} aria-label="Dismiss" className="rounded-full p-1 text-white/60 hover:bg-white/10 hover:text-white">
        <X className="size-4" />
      </button>
    </div>
  );
}
