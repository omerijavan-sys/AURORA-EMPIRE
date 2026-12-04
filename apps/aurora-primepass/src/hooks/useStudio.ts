import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_LINK_BASE, buildUrl, createSignedCode, validateOffer, newItemId } from '../lib/payLink';
import { STORAGE, getOrCreateKey, getOrderStore, load, save } from '../lib/orders';
import type { StoredKey } from '../lib/crypto';
import type { Item, OfferPayload, Order, Seller } from '../types';

export interface StudioSettings { kesPerUsd: number; linkBase: string; issuedAt: string }

const EMPTY_SELLER: Seller = { name: '', handle: '', mpesa: { kind: 'phone', number: '' }, paystack: '' };

export function cleanSeller(s: Seller): Seller {
  return {
    name: s.name.trim(), handle: s.handle.trim(),
    mpesa: s.mpesa?.number.trim() ? { ...s.mpesa, number: s.mpesa.number.replace(/\s+/g, ''), account: s.mpesa.kind === 'paybill' ? s.mpesa.account?.trim() || undefined : undefined } : undefined,
    paystack: s.paystack?.trim() || undefined,
  };
}

export function sampleItems(): Item[] {
  return [
    { id: newItemId(), title: 'Nairobi Drill Beat Pack Vol. 1', description: '10 royalty-free beats, WAV + stems.', price: 1500, currency: 'KES', delivery: 'digital', digital: { url: 'https://example.com/beat-pack.zip', note: 'Thanks for supporting local sound!' } },
    { id: newItemId(), title: 'Logo & Brand Kit', description: 'Logo, colours and social templates.', price: 25000, currency: 'KES', delivery: 'service', milestones: [{ title: 'Deposit', percent: 40 }, { title: 'First draft', percent: 30 }, { title: 'Final files', percent: 30 }] },
    { id: newItemId(), title: 'Limited Drop Hoodie', description: 'Pick up in town, size M or L.', price: 3200, currency: 'KES', delivery: 'pickup', pickup: { location: 'Kisii Town, Mwembe Tayari stage', window: 'Sat 10am to 4pm' } },
  ];
}

export function useStudio() {
  const [ready, setReady] = useState(false);
  const [key, setKey] = useState<StoredKey | null>(null);
  const [sellerId, setSellerId] = useState('');
  const [seller, setSellerState] = useState<Seller>(() => load(STORAGE.seller, EMPTY_SELLER));
  const [items, setItemsState] = useState<Item[]>(() => load(STORAGE.items, []));
  const [settings, setSettingsState] = useState<StudioSettings>(() => ({ kesPerUsd: 129, linkBase: DEFAULT_LINK_BASE, issuedAt: new Date().toISOString(), ...load<Partial<StudioSettings>>(STORAGE.base, {}) }));
  const [orders, setOrders] = useState<Order[]>([]);
  const [links, setLinks] = useState<Record<string, { code?: string; url?: string; error?: string }>>({});
  const cache = useRef(new Map<string, string>());

  useEffect(() => {
    getOrCreateKey().then(({ key, id }) => { setKey(key); setSellerId(id); setReady(true); });
    getOrderStore().list().then(setOrders).catch(() => undefined);
  }, []);

  const setSeller = useCallback((s: Seller) => { setSellerState(s); save(STORAGE.seller, s); }, []);
  const setItems = useCallback((i: Item[]) => { setItemsState(i); save(STORAGE.items, i); }, []);
  const setSettings = useCallback((p: Partial<StudioSettings>) => setSettingsState((cur) => { const n = { ...cur, ...p }; save(STORAGE.base, n); return n; }), []);
  const refreshOrders = useCallback(async () => setOrders(await getOrderStore().list()), []);

  const payload = useCallback((list: Item[]): OfferPayload => ({ v: 1, seller: cleanSeller(seller), items: list, kesPerUsd: settings.kesPerUsd, createdAt: settings.issuedAt }), [seller, settings.kesPerUsd, settings.issuedAt]);

  /** Why this item cannot get a link yet, or null when it is valid. */
  const itemError = useCallback((item: Item): string | null => {
    try { validateOffer(payload([item])); return null; } catch (e) { return (e as Error).message; }
  }, [payload]);

  const sellerError = useMemo(() => {
    const probe: Item = { id: 'probe', title: 'probe', price: 1, currency: 'KES', delivery: 'pickup', pickup: { location: 'x' } };
    try { validateOffer(payload([probe])); return null; } catch (e) { return (e as Error).message; }
  }, [payload]);

  // Sign a link per valid item plus one storefront link. Signing is cached by payload so URLs stay stable.
  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      const out: typeof links = {};
      const valid = items.filter((i) => !itemError(i));
      const targets: [string, Item[]][] = [...items.map((i): [string, Item[]] => [i.id, [i]]), ['__store__', valid]];
      for (const [id, list] of targets) {
        if (id === '__store__') { if (list.length < 2) continue; }
        else if (itemError(list[0])) { out[id] = { error: itemError(list[0])! }; continue; }
        try {
          const p = payload(list); const k = JSON.stringify(p);
          let code = cache.current.get(k);
          if (!code) { code = await createSignedCode(p, key); cache.current.set(k, code); }
          out[id] = { code, url: buildUrl(settings.linkBase, code) };
        } catch (e) { out[id] = { error: (e as Error).message }; }
      }
      if (!cancelled) setLinks(out);
    }, 250);
    return () => { cancelled = true; clearTimeout(t); };
  }, [key, items, payload, itemError, settings.linkBase]);

  const resetKey = useCallback((k: StoredKey, id: string) => { save(STORAGE.key, k); setKey(k); setSellerId(id); cache.current.clear(); }, []);

  return { ready, key, sellerId, seller, setSeller, items, setItems, settings, setSettings, orders, refreshOrders, links, itemError, sellerError, resetKey, reissue: () => { cache.current.clear(); setSettings({ issuedAt: new Date().toISOString() }); } };
}

export type Studio = ReturnType<typeof useStudio>;
