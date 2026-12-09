import { FeaturedHero } from "@/components/discover/FeaturedHero";
import { SectionHeader, TrackGrid } from "@/components/discover/TrackGrid";
import { FEATURED_TRACK, TRACKS } from "@/lib/tracks";

export default function DiscoverPage() {
  return (
    <>
      <FeaturedHero track={FEATURED_TRACK} />
      <SectionHeader title="Fresh Drops" sub="Hand-picked beats & tracks from East Africa and beyond" />
      <TrackGrid tracks={TRACKS} />
    </>
  );
}
