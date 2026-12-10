import type { MetadataRoute } from "next";

export const dynamic = "force-static";
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "EchoVault — Private voice notes & study AI",
    short_name: "EchoVault",
    description: "Record lectures and meetings, transcribe them on your device, and get notes, action items and flashcards.",
    start_url: `${base}/`,
    scope: `${base}/`,
    display: "standalone",
    background_color: "#050505",
    theme_color: "#050505",
    categories: ["education", "productivity", "utilities"],
    icons: [
      { src: `${base}/icon.svg`, sizes: "any", type: "image/svg+xml" },
      { src: `${base}/icon-192.png`, sizes: "192x192", type: "image/png" },
      { src: `${base}/icon-512.png`, sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
