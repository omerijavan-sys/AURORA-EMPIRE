import { defineConfig } from "vite";

/** Builds the Firebase phone/email verification panel to ../../chat/assets/phone-verify.js (one self-contained ES module). */
export default defineConfig({
  build: {
    outDir: "../../chat/assets",
    emptyOutDir: false,
    lib: { entry: "src/index.ts", formats: ["es"], fileName: () => "phone-verify.js" },
    rollupOptions: { output: { inlineDynamicImports: true } },
    minify: true,
  },
});
