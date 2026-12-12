import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
// Older Android phones show the store in a WebView that may not have been updated for years. Build for Chrome 61+
// (the first with module scripts); public/boot.js fills in the few newer features the code uses.
export default defineConfig({ plugins: [react()], build: { target: ["es2017", "chrome61", "safari11", "firefox60"], chunkSizeWarningLimit: 900 } });
