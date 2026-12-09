import { defineConfig } from "vite";
import preact from "@preact/preset-vite";

// Preact instead of React and a modest script target keep the download small and older phones working.
export default defineConfig({
  plugins: [preact()],
  build: { target: "chrome70", cssTarget: "chrome70", reportCompressedSize: true },
});
