import type { MetadataRoute } from "next";

export const dynamic = "force-static";
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "VeriPulse — Proof of real media",
    short_name: "VeriPulse",
    description: "Sign photos and voice notes on your device and prove they were never edited.",
    start_url: `${base}/`,
    scope: `${base}/`,
    display: "standalone",
    background_color: "#050505",
    theme_color: "#050505",
    categories: ["security", "utilities", "photo"],
    icons: [
      { src: `${base}/icon.svg`, sizes: "any", type: "image/svg+xml" },
      { src: `${base}/icon-192.png`, sizes: "192x192", type: "image/png" },
      { src: `${base}/icon-512.png`, sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
