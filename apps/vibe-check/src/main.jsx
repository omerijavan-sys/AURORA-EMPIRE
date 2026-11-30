import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import VibeCheck from "../VibeCheck.jsx";
import { auroraHit } from "./hit.js";
import "./index.css";

auroraHit("vibe");

createRoot(document.getElementById("root")).render(<StrictMode><VibeCheck /></StrictMode>);
