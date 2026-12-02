import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      // Phones with little height, so the main buttons stay on screen.
      screens: { short: { raw: "(max-height: 760px)" } },
      colors: {
        night: "#0A0A0A",
        pink: "#FF2D55",
        violet: "#7C3AED",
        gold: "#FFD700",
        green: "#00C853",
        panel: "#17101F",
        line: "#3A2A52",
        mist: "#C9BCDA",
      },
      fontFamily: {
        display: ["Bungee", "Impact", "Arial Black", "sans-serif"],
        sans: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
