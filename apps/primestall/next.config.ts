import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Public storefronts live at /@username; the route itself is app/s/[username].
  async rewrites() {
    return [{ source: "/@:username", destination: "/s/:username" }];
  },
};

export default nextConfig;
