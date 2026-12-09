"use client";

import { SectionHeader, TrackGrid } from "@/components/discover/TrackGrid";
import { useBrowse } from "@/components/providers";
import { TRACKS } from "@/lib/tracks";

export default function LibraryPage() {
  const { saved } = useBrowse();
  return (
    <>
      <SectionHeader title="My Library" sub="Tracks you've saved with ♥" />
      <TrackGrid tracks={TRACKS.filter((t) => saved.has(t.id))} empty="Nothing saved yet. Tap the heart on any track to keep it here." />
    </>
  );
}
