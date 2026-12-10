import type { NextConfig } from "next";

// Static export for publishing:
//   `npm run export` → files served at /veripulse/ on the AURORA EMPIRE site (BASE_PATH=/veripulse)
//   STATIC_EXPORT=1 next build → files served from the root (any static host, zero server cost)
const basePath = process.env.BASE_PATH ?? "";
const staticExport = Boolean(basePath || process.env.STATIC_EXPORT);

const config: NextConfig = {
  outputFileTracingRoot: process.cwd(),
  reactStrictMode: true,
  ...(staticExport && { output: "export", trailingSlash: true, images: { unoptimized: true } }),
  ...(basePath && { basePath }),
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
};
export default config;
