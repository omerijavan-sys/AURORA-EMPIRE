/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      // "white" is the ink colour and "obsidian" the page colour; both flip in the light theme (index.css).
      // "snow" stays white in both, for text and knobs on coloured backgrounds.
      colors: {
        white: "rgb(var(--ink) / <alpha-value>)",
        snow: "#ffffff",
        obsidian: "rgb(var(--base) / <alpha-value>)",
        crimson: { DEFAULT: "#e0354b", glow: "rgb(var(--crimson-glow) / <alpha-value>)" },
        gold: { DEFAULT: "rgb(var(--gold) / <alpha-value>)", glow: "rgb(var(--gold-glow) / <alpha-value>)" },
      },
    },
  },
  plugins: [],
};
