import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        night: "#0A0A0A",
        pink: "#FF2D55",
        violet: "#7C3AED",
        neon: "#00D4FF",
        paper: "#FFE9EF",
        ink: "#1E0B2B",
        mist: "#C3B3D3",
        panel: "#171022",
        line: "#34254A",
      },
      fontFamily: {
        display: ["var(--font-display)", "cursive"],
        sans: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
