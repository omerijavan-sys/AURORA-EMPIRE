"use client";

import { SearchX } from "lucide-react";
import type { Track } from "@/lib/tracks";
import { useBrowse } from "@/components/providers";
import { TrackCard } from "./TrackCard";

export function TrackGrid({ tracks, ranked = false, empty = "No tracks match your search." }: { tracks: Track[]; ranked?: boolean; empty?: string }) {
  const { filter } = useBrowse();
  const list = filter(tracks);

  if (!list.length) {
    return (
      <div className="glass grid place-items-center gap-3 rounded-[28px] px-6 py-16 text-center">
        <SearchX className="size-8 text-white/30" />
        <p className="text-sm font-medium text-white/50">{empty}</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 min-[520px]:grid-cols-2 xl:grid-cols-3">
      {list.map((t, i) => (
        <TrackCard key={t.id} track={t} index={i} rank={ranked ? i + 1 : undefined} />
      ))}
    </div>
  );
}

export function SectionHeader({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="mb-4 mt-10 flex items-end justify-between first:mt-0">
      <div>
        <h2 className="text-2xl font-extrabold tracking-[-0.03em]">{title}</h2>
        {sub && <p className="mt-1 text-sm text-white/45">{sub}</p>}
      </div>
    </div>
  );
}
