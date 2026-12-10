import type { NextConfig } from "next";

// Static export for publishing:
//   `npm run export` → files served at /codeforge/ on the AURORA EMPIRE site (BASE_PATH=/codeforge)
//   STATIC_EXPORT=1 next build → files served from the root (Cloudflare Pages, any static host, zero server cost)
// Babel, Pyodide and npm packages used by sandboxes are loaded from CDNs inside the sandbox at run time, never bundled,
// so no file in out/ comes near the 25 MiB Cloudflare Pages limit.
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
