import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import VibeCheck from "../VibeCheck.jsx";
import "./index.css";

createRoot(document.getElementById("root")).render(<StrictMode><VibeCheck /></StrictMode>);
