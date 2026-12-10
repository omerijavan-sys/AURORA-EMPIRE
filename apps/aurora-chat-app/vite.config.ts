import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Builds Aurora Chat into ../../chat, which the site serves at /chat/.
// emptyOutDir is off so phone-verify.js (built by apps/aurora-chat-web) survives; scripts/clean.mjs removes old files.
export default defineConfig({
  base: "/chat/",
  plugins: [react()],
  build: {
    outDir: "../../chat",
    emptyOutDir: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/@supabase")) return "supabase";
          if (id.includes("node_modules/motion") || id.includes("node_modules/framer-motion")) return "motion";
          if (id.includes("node_modules/react")) return "react";
        },
      },
    },
  },
});
