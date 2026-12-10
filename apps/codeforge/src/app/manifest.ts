import type { MetadataRoute } from "next";

export const dynamic = "force-static";
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CodeForge Live — Browser IDE",
    short_name: "CodeForge",
    description: "Write, run and share React, HTML/CSS/JS and Python apps in your browser.",
    start_url: `${base}/`,
    scope: `${base}/`,
    display: "standalone",
    background_color: "#050505",
    theme_color: "#050505",
    categories: ["developer", "education", "productivity"],
    icons: [
      { src: `${base}/icon.svg`, sizes: "any", type: "image/svg+xml" },
      { src: `${base}/icon-192.png`, sizes: "192x192", type: "image/png" },
      { src: `${base}/icon-512.png`, sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
