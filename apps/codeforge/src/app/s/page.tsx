import type { Metadata } from "next";
import { SharedApp } from "@/components/share/SharedApp";

export const metadata: Metadata = { title: "Live app · CodeForge Live", robots: { index: false } };

export default function SharedByHash() {
  return <SharedApp />;
}
