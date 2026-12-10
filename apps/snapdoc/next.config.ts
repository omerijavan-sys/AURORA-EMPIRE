import type { NextConfig } from "next";

// Static export for publishing:
//   `npm run export` → files served at /snapdoc/ on the AURORA EMPIRE site (BASE_PATH=/snapdoc)
//   STATIC_EXPORT=1 next build → files served from the root (Cloudflare Pages, any static host)
//
// Nothing heavy is bundled: tesseract.js's worker, its WASM core (~5 MB) and the English model (~11 MB) load from
// jsDelivr at run time (see src/lib/ocr/engine.ts), so no file in out/ comes near Cloudflare Pages' 25 MiB cap.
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
