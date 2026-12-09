import { SectionHeader, TrackGrid } from "@/components/discover/TrackGrid";
import { TRACKS } from "@/lib/tracks";

export const metadata = { title: "AI Drops · AuraTunes" };

export default function AiDropsPage() {
  return (
    <>
      <SectionHeader title="✦ AI Drops" sub="Tracks generated or co-produced with AI, clearly labelled" />
      <TrackGrid tracks={TRACKS.filter((t) => t.isAi)} />
    </>
  );
}
