import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Root } from "./App";
import "./index.css";
import { registerWorker } from "./lib/push";
import { applyPrefs } from "./lib/prefs";

applyPrefs();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
registerWorker();

// The welcome screen plays its full intro once per launch (about 1.4 s), then fades out over the app.
// Reloads in the same session, and lite mode (low-end phones, Data Saver, reduce motion), only wait for the app to be ready.
const splash = document.getElementById("splash");
if (splash) {
  const seen = sessionStorage.getItem("aether-intro") === "1";
  const calm = document.documentElement.classList.contains("lite");
  sessionStorage.setItem("aether-intro", "1");
  const wait = Math.max(0, (seen || calm ? 0 : 1400) - performance.now());
  requestAnimationFrame(() =>
    requestAnimationFrame(() =>
      setTimeout(() => {
        splash.classList.add("out");
        setTimeout(() => splash.remove(), 520);
      }, wait),
    ),
  );
}
