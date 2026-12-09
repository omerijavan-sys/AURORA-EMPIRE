import type { NextConfig } from "next";

// `npm run export` builds static files served at /auratunes/ on the AURORA EMPIRE site (Prime Store).
const basePath = process.env.BASE_PATH ?? "";

const config: NextConfig = {
  reactStrictMode: true,
  ...(basePath && { output: "export", basePath, trailingSlash: true, images: { unoptimized: true } }),
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
};
export default config;
