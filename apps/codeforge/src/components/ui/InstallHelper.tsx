"use client";

import { useEffect } from "react";

/** Registers the offline shell (the app itself; sandboxes still need the network for CDNs the first time). */
export function InstallHelper() {
  useEffect(() => {
    if (!("serviceWorker" in navigator) || location.hostname === "localhost") return;
    const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
    navigator.serviceWorker.register(`${base}/sw.js`, { scope: `${base}/` }).catch(() => {});
  }, []);
  return null;
}
