import type { Metadata } from "next";
import { PublicNotes } from "@/components/notes/PublicNotes";

export const metadata: Metadata = {
  title: "EchoVault study notes",
  description: "Study notes made privately with EchoVault: summary, action items, key definitions and flashcards.",
  robots: { index: false },
};

export default function NotesByQuery() {
  return <PublicNotes />;
}
