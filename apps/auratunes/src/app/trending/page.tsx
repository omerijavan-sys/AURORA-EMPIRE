import { SectionHeader, TrackGrid } from "@/components/discover/TrackGrid";
import { TRACKS } from "@/lib/tracks";

export const metadata = { title: "Trending Beats · AuraTunes" };

export default function TrendingPage() {
  const ranked = [...TRACKS].sort((a, b) => b.plays - a.plays);
  return (
    <>
      <SectionHeader title="Trending Beats" sub="Most-played this week" />
      <TrackGrid tracks={ranked} ranked />
    </>
  );
}
