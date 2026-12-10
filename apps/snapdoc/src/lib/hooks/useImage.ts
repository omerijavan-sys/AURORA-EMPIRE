"use client";

import { useEffect, useState } from "react";
import { vault } from "../vault/db.ts";
import type { ImageSlot } from "../vault/types.ts";

/** Decrypts a page image from the vault and gives an object URL for <img>, revoked when no longer shown. */
export function usePageImage(pageId: string | undefined, slot: ImageSlot = "processed", version = 0): { url: string | null; missing: boolean } {
  const [state, setState] = useState<{ url: string | null; missing: boolean }>({ url: null, missing: false });
  useEffect(() => {
    if (!pageId) return;
    let url: string | null = null;
    let cancelled = false;
    vault
      .getImage(pageId, slot)
      .then((blob) => {
        if (cancelled) return;
        if (!blob) return setState({ url: null, missing: true });
        url = URL.createObjectURL(blob);
        setState({ url, missing: false });
      })
      .catch(() => !cancelled && setState({ url: null, missing: true }));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [pageId, slot, version]);
  return state;
}
