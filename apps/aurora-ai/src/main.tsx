import { Component, useEffect, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import App from "./app/App";
import "./index.css";

type W = Window & { __auroraHub?: boolean; __auroraStarted?: boolean; __auroraCrashed?: boolean; __auroraFail?: (m: string) => void };
const w = window as W;

/** Marks the app as started once it has drawn, so boot.js doesn't show its "couldn't start" screen. */
const Started = ({ children }: { children: ReactNode }) => { useEffect(() => { w.__auroraStarted = true; }, []); return <>{children}</>; };

/** If something breaks while drawing, show a way back instead of an empty dark screen. */
class Guard extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { console.error("Aurora AI crashed:", error); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="fixed inset-0 flex flex-col items-center justify-center gap-3 bg-[#07061a] p-6 text-center text-white">
        <p className="text-lg font-bold">Something went wrong</p>
        <p className="max-w-sm text-sm text-white/70">Aurora hit a problem. Reloading usually fixes it. On Android, updating “Android System WebView” in the Play Store helps too.</p>
        <button onClick={() => location.reload()} className="rounded-full bg-gradient-to-r from-cyan-400 to-fuchsia-500 px-5 py-2 text-sm font-bold text-black">Reload</button>
        <p className="max-w-sm break-words text-[11px] text-white/40">Details: {String(this.state.error.message || this.state.error).slice(0, 300)}</p>
      </div>
    );
  }
}

/** The stylesheet loads without holding up the loading screen (see vite.config.ts): wait for it, so the app never shows unstyled. */
function stylesReady(): Promise<void> {
  const link = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')).find((l) => l.media === "print");
  if (!link) return Promise.resolve();
  return new Promise((done) => {
    const go = () => { link.media = "all"; done(); };
    link.addEventListener("load", go); link.addEventListener("error", go);
    window.setTimeout(go, 30000);
  });
}

// hub.js is handing a sign-in back to another Aurora page: don't start the app underneath it.
if (!w.__auroraHub) {
  void stylesReady().then(() => {
    try {
      createRoot(document.getElementById("root")!).render(<Guard><Started><App /></Started></Guard>);
    } catch (e) { w.__auroraFail?.(e instanceof Error ? e.message : String(e)); }
  });
}
