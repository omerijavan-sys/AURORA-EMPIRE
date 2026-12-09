"use client";

import { CloudUpload, Loader2 } from "lucide-react";
import { FeaturedHero } from "@/components/discover/FeaturedHero";
import { SectionHeader, TrackGrid } from "@/components/discover/TrackGrid";
import { useData } from "@/components/data";

export function DiscoverView() {
  const { tracks } = useData();
  const featured = tracks.find((t) => t.featured) ?? tracks[0];
  return (
    <>
      {featured && <FeaturedHero track={featured} />}
      <SectionHeader title="Fresh Drops" sub="Hand-picked beats & tracks from East Africa and beyond" />
      <TrackGrid tracks={tracks} />
    </>
  );
}

export function TrendingView() {
  const { tracks } = useData();
  return (
    <>
      <SectionHeader title="Trending Beats" sub="Most-played this week" />
      <TrackGrid tracks={[...tracks].sort((a, b) => b.plays - a.plays)} ranked />
    </>
  );
}

export function AiDropsView() {
  const { tracks } = useData();
  return (
    <>
      <SectionHeader title="✦ AI Drops" sub="Tracks generated or co-produced with AI, clearly labelled" />
      <TrackGrid tracks={tracks.filter((t) => t.isAi)} />
    </>
  );
}

export function LibraryView() {
  const { tracks, saved, backend, account, status, signIn } = useData();
  // newest save first is the server's order; on screen we keep the catalogue's order for a steady grid
  const mine = tracks.filter((t) => saved.has(t.id));
  return (
    <>
      <SectionHeader title="My Library" sub={account ? "Saved to your Primegram account, on every device" : "Tracks you've saved with ♥"} />
      {backend && !account && (
        <div className="glass mb-5 flex flex-col gap-4 rounded-[24px] p-5 sm:flex-row sm:items-center">
          <span className="aura-gradient grid size-11 shrink-0 place-items-center rounded-2xl text-black">
            <CloudUpload className="size-5" />
          </span>
          <p className="flex-1 text-sm text-white/70">
            <span className="block font-bold text-white">Keep your library on every device</span>
            Sign in with Primegram. Tracks you saved here move to your account.
          </p>
          <button
            type="button"
            onClick={signIn}
            disabled={status === "signing-in"}
            className="btn-gold inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm"
          >
            {status === "signing-in" && <Loader2 className="size-4 animate-spin" />}
            Sign in with Primegram
          </button>
        </div>
      )}
      <TrackGrid tracks={mine} empty="Nothing saved yet. Tap the heart on any track to keep it here." />
    </>
  );
}
