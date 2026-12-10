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
requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById("splash")?.remove()));
