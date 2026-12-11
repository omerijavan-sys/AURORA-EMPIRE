/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: { obsidian: "#06070A", crimson: "#e11d48", gold: "#d4a24c" },
      fontFamily: { sans: ["Inter", "SF Pro Display", "-apple-system", "Segoe UI", "system-ui", "sans-serif"] },
      boxShadow: { glass: "inset 0 1px 0 rgba(255,255,255,.18), 0 20px 50px -20px rgba(0,0,0,.7)" },
    },
  },
  plugins: [],
};
