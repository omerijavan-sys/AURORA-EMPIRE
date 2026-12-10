"use client";

import { Loader2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { currentRef, getBackend, getDemoBackend, rememberRef, type Backend } from "@/lib/client/backend";
import type { Product, PublicStore } from "@/lib/types";
import { CheckoutDrawer } from "./CheckoutDrawer";
import { StoreView } from "./StoreView";

export function StorePage({ username }: { username: string }) {
  const [backend, setBackend] = useState<Backend | null>(null);
  const [store, setStore] = useState<PublicStore | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Product | null>(null);
  const [ref, setRef] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const b = username === "demo" ? getDemoBackend() : await getBackend();
      setBackend(b);
      const params = new URLSearchParams(location.search);
      rememberRef(username, params.get("ref"));
      const r = currentRef(username);
      setRef(r);
      try {
        const s = await b.publicStore(username);
        setStore(s);
        document.title = `${s.profile.displayName} (@${s.username}) · PrimeStall`;
        b.track(username, "view", null, params.get("ref") ? r : null);
        const want = params.get("p");
        const p = want && s.products.find((x) => x.id === want);
        if (p && p.type !== "link") setOpen(p);
      } catch (e) {
        setError((e as Error).message);
      }
    })();
  }, [username]);

  const select = useCallback(
    (p: Product) => {
      if (!backend || !store) return;
      backend.track(store.username, "click", p.id, ref);
      if (p.type === "link") {
        window.open(backend.linkUrl(store.username, p.id, ref), "_blank", "noopener");
        return;
      }
      setOpen(p);
    },
    [backend, store, ref],
  );

  const close = useCallback(() => setOpen(null), []);
  const done = useCallback((url: string) => location.assign(url), []);

  if (error)
    return (
      <main className="grid min-h-dvh place-items-center px-6 text-center">
        <div>
          <p className="text-5xl">🛍️</p>
          <h1 className="mt-4 text-xl font-bold">{error}</h1>
          <a href="/" className="mt-6 inline-block text-sm text-gold">Create your own store →</a>
        </div>
      </main>
    );
  if (!store || !backend)
    return (
      <main className="grid min-h-dvh place-items-center">
        <Loader2 className="h-6 w-6 animate-spin text-white/40" />
      </main>
    );
  return (
    <main className="min-h-dvh">
      {backend.kind === "local" && username !== "demo" && (
        <p className="bg-gold/10 py-2 text-center text-xs text-gold">Local demo mode: this store lives in this browser only.</p>
      )}
      {username === "demo" && <p className="bg-gold/10 py-2 text-center text-xs text-gold">Sample store · checkout is simulated, no real money</p>}
      <StoreView store={store} onSelect={select} />
      {open && <CheckoutDrawer backend={backend} store={store} product={open} affiliateRef={ref} onClose={close} onDone={done} />}
    </main>
  );
}
