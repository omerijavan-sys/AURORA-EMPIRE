import type { NextConfig } from "next";

// Static export for publishing:
//   `npm run export`      → files served at /auratunes/ on the AURORA EMPIRE site (BASE_PATH=/auratunes)
//   `./build.sh` (Android) → files served from the app's root (STATIC_EXPORT=1, no base path)
const basePath = process.env.BASE_PATH ?? "";
const staticExport = Boolean(basePath || process.env.STATIC_EXPORT);

const config: NextConfig = {
  reactStrictMode: true,
  ...(staticExport && { output: "export", trailingSlash: true, images: { unoptimized: true } }),
  ...(basePath && { basePath }),
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
};
export default config;
