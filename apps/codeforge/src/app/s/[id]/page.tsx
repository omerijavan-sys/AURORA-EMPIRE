import type { Metadata } from "next";
import { SharedApp } from "@/components/share/SharedApp";

// Static export builds one shell at /s/_/ ; Cloudflare's public/_redirects rewrites every /s/<id> to it and the page
// reads the real ID from the URL.
export function generateStaticParams() {
  return [{ id: "_" }];
}

export const metadata: Metadata = { title: "Live app · CodeForge Live", robots: { index: false } };

export default function SharedById() {
  return <SharedApp />;
}
