import type { Metadata } from "next";
import { PublicNotes } from "@/components/notes/PublicNotes";

// Static export builds a single shell at /notes/_/ ; Cloudflare's public/_redirects rewrites every /notes/<id> to it
// and the page reads the real ID from the URL. In `next dev` / server builds, any ID renders directly.
export function generateStaticParams() {
  return [{ id: "_" }];
}

export const metadata: Metadata = {
  title: "EchoVault study notes",
  description: "Study notes made privately with EchoVault: summary, action items, key definitions and flashcards.",
  robots: { index: false },
};

export default async function NotesById({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PublicNotes initialId={id === "_" ? null : decodeURIComponent(id)} />;
}
