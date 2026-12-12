import { Component, StrictMode, type ErrorInfo, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { AppProvider } from "./lib/store";
import "./index.css";

declare global { interface Window { __hcReady?: boolean } }

/** If anything crashes while drawing, show a way out instead of a blank dark screen. */
class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidMount() { window.__hcReady = true; } // the app drew itself: boot.js stops watching
  componentDidCatch(error: Error, info: ErrorInfo) { window.__hcReady = true; console.error("HypeCraft crashed", error, info.componentStack); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-obsidian p-6 text-center text-white">
        <img src="./icon.svg" alt="" width={64} height={64} />
        <h1 className="text-xl font-bold">Something went wrong</h1>
        <p className="max-w-xs text-sm text-white/60">HypeCraft hit a problem on this screen. Your bag and orders are safe.</p>
        <button className="btn-led" onClick={() => { location.href = location.pathname; }}>Reload HypeCraft</button>
      </div>
    );
  }
}

createRoot(document.getElementById("root")!).render(<StrictMode><Guard><AppProvider><App /></AppProvider></Guard></StrictMode>);
