import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Tailwind 3 and a modest script target keep older phones working.
export default defineConfig({ plugins: [react()], build: { target: "chrome80" } });
