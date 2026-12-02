import os from "node:os";
import type { NextConfig } from "next";

/** Addresses of this computer on the local network, so phones on the same Wi-Fi can open `npm run dev`. */
function lanAddresses(): string[] {
  return Object.values(os.networkInterfaces())
    .flatMap((list) => list ?? [])
    .filter((net) => net.family === "IPv4" && !net.internal)
    .map((net) => net.address);
}

const config: NextConfig = {
  // Plain files in out/: they can be hosted anywhere and load fast on slow phones.
  output: "export",
  images: { unoptimized: true },
  // Set when the game shares a website with other things, e.g. NEXT_PUBLIC_BASE_PATH=/dare.
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || undefined,
  agentRules: false,
  devIndicators: false,
  poweredByHeader: false,
  reactStrictMode: true,
  allowedDevOrigins: lanAddresses(),
};

export default config;
