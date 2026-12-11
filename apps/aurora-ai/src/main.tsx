import { createRoot } from "react-dom/client";
import App from "./app/App";
import "./index.css";

// hub.js is handing a sign-in back to another Aurora page: don't start the app underneath it.
if (!(window as unknown as { __auroraHub?: boolean }).__auroraHub) createRoot(document.getElementById("root")!).render(<App />);
