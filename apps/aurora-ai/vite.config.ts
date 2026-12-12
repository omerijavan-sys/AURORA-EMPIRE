import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

// Aurora AI: Primegram X's Aurora, served at /ai/ on the Aurora Empire site.
// Same Supabase project and accounts as Primegram X (the publishable key is public by design).
const SUPABASE_URL = "https://nrtvvddlnreqskzqksss.supabase.co";
const SUPABASE_KEY = "sb_publishable_162c4qCCxAvlUjAXeczauw_ir2m2XwI";

export default defineConfig({
  base: "/ai/",
  define: {
    __WEB_BUILD__: JSON.stringify(String(Date.now())),
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(SUPABASE_URL),
    "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(SUPABASE_KEY),
  },
  // chrome 80: older Android System WebViews (the Android app shows Aurora AI in the phone's WebView)
  build: { outDir: "../../ai", emptyOutDir: true, chunkSizeWarningLimit: 900, target: ["chrome80", "safari14", "firefox78", "edge88"] },
  plugins: [react(), {
    // The stylesheet must not hold back the first paint: on a slow connection (EDGE) the page would stay blank for minutes.
    // index.html shows a loading screen at once; main.tsx waits for the stylesheet before drawing the app.
    name: "aurora-css-not-blocking",
    transformIndexHtml: { order: "post", handler: (html: string) => html.replace(/<link rel="stylesheet" crossorigin href="([^"]+)">/g,
      `<link rel="stylesheet" crossorigin href="$1" media="print" onload="this.media='all'"><noscript><link rel="stylesheet" href="$1"></noscript>`) },
  }],
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
    dedupe: ["react", "react-dom", "react/jsx-runtime"],
  },
});
