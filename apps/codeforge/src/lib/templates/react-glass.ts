import type { Template } from "./types.ts";

export const reactGlass: Template = {
  id: "react-glass",
  name: "React Liquid Glass UI",
  blurb: "React 19 + Tailwind: a frosted glass dashboard with live state.",
  runtime: "web",
  accent: "from-crimson to-gold",
  open: "App.jsx",
  files: [
    {
      path: "index.html",
      content: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Liquid Glass</title>
    <script src="https://cdn.tailwindcss.com"></script>
    <link rel="stylesheet" href="styles.css" />
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="main.jsx"></script>
  </body>
</html>
`,
    },
    {
      path: "main.jsx",
      content: `import { createRoot } from "react-dom/client";
import App from "./App";

createRoot(document.getElementById("root")).render(<App />);
`,
    },
    {
      path: "App.jsx",
      content: `import { useState } from "react";
import { Sparkles, Flame, Zap, Plus, Minus } from "lucide-react";
import GlassCard from "./components/GlassCard";

const stats = [
  { label: "Deploys", value: "128", icon: Zap },
  { label: "Streak", value: "21 days", icon: Flame },
  { label: "Stars", value: "4.9k", icon: Sparkles },
];

export default function App() {
  const [count, setCount] = useState(3);
  const [name, setName] = useState("Forge");

  return (
    <main className="min-h-screen p-6 sm:p-10 text-white">
      <div className="blob bg-red-500 -top-20 -left-16" />
      <div className="blob bg-amber-500 top-40 right-0" />

      <header className="relative mb-8">
        <p className="text-xs uppercase tracking-[0.3em] text-amber-300/80">CodeForge Live</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight">
          Hello, <span className="bg-gradient-to-r from-red-400 to-amber-300 bg-clip-text text-transparent">{name}</span>
        </h1>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="mt-4 w-full max-w-xs rounded-xl border border-white/10 bg-white/5 px-4 py-2 outline-none backdrop-blur-xl focus:border-amber-400/60"
          placeholder="Your name"
        />
      </header>

      <section className="relative grid gap-4 sm:grid-cols-3">
        {stats.map(({ label, value, icon: Icon }) => (
          <GlassCard key={label}>
            <Icon className="h-5 w-5 text-amber-300" />
            <p className="mt-3 text-2xl font-semibold">{value}</p>
            <p className="text-sm text-white/60">{label}</p>
          </GlassCard>
        ))}
      </section>

      <GlassCard className="relative mt-6 flex items-center justify-between">
        <div>
          <p className="text-sm text-white/60">Counter</p>
          <p className="text-5xl font-bold tabular-nums">{count}</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setCount((c) => c - 1)} className="btn"><Minus className="h-5 w-5" /></button>
          <button onClick={() => { setCount((c) => c + 1); console.log("count is now", count + 1); }} className="btn btn-hot">
            <Plus className="h-5 w-5" />
          </button>
        </div>
      </GlassCard>
    </main>
  );
}
`,
    },
    {
      path: "components/GlassCard.jsx",
      content: `export default function GlassCard({ className = "", children }) {
  return (
    <div className={"rounded-2xl border border-white/10 bg-white/5 p-5 shadow-2xl backdrop-blur-xl " + className}>
      {children}
    </div>
  );
}
`,
    },
    {
      path: "styles.css",
      content: `body {
  margin: 0;
  background: #050505;
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  overflow-x: hidden;
}

.blob {
  position: fixed;
  width: 320px;
  height: 320px;
  border-radius: 9999px;
  filter: blur(90px);
  opacity: 0.35;
  pointer-events: none;
}

.btn {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  border-radius: 14px;
  border: 1px solid rgb(255 255 255 / 0.12);
  background: rgb(255 255 255 / 0.06);
  color: white;
  cursor: pointer;
  transition: transform 0.15s;
}
.btn:active { transform: scale(0.94); }
.btn-hot {
  border: 0;
  background: linear-gradient(135deg, #ef4444, #f59e0b);
  box-shadow: 0 0 30px -6px #ef4444;
}
`,
    },
  ],
};
