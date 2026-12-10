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
  webpack(webpackConfig) {
    // onnxruntime-web references its 25+ MiB WASM binary via `new URL(..., import.meta.url)`, so
    // webpack would copy it into the build. Cloudflare Pages rejects files over 25 MiB, and the
    // file is never used: transformers.js points ONNX Runtime at the matching jsDelivr build at
    // runtime (env.backends.onnx.wasm.wasmPaths). Keep the URL reference but don't emit the file.
    webpackConfig.module.rules.push({
      test: /ort-wasm[^/\\]*\.wasm$/,
      type: "asset/resource",
      generator: { emit: false },
    });
    return webpackConfig;
  },
};
export default config;
