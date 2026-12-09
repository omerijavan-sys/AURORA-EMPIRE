import { render } from "preact";
import App from "./App";
import "./styles.css";

render(<App />, document.getElementById("app")!);

// Offline app shell (only for the built app, and only where the phone supports it).
// Not inside the Android app: its files are already on the phone.
if (import.meta.env.PROD && "serviceWorker" in navigator && location.hostname !== "appassets.androidplatform.net"
  && (location.protocol === "https:" || location.hostname === "localhost")) {
  addEventListener("load", () => { navigator.serviceWorker.register("sw.js").catch(() => {}); });
}
