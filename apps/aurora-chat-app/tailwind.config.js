/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        obsidian: "#050609",
        crimson: { DEFAULT: "#e0354b", glow: "#ff4d64" },
        gold: { DEFAULT: "#d4a24c", glow: "#f5c66b" },
      },
    },
  },
  plugins: [],
};
