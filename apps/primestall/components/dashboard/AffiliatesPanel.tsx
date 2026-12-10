"use client";

import { Copy, Loader2, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import type { Analytics } from "@/lib/analytics";
import type { Backend } from "@/lib/client/backend";
import { formatMoney } from "@/lib/money";
import type { Affiliate, CreatorStore } from "@/lib/types";
import { copy, Field, PercentInput, Section, Toggle } from "./ui";

export function AffiliatesPanel({ backend, token, store }: { backend: Backend; token: string; store: CreatorStore }) {
  const [list, setList] = useState<Affiliate[] | null>(null);
  const [stats, setStats] = useState<Analytics | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [bps, setBps] = useState(store.profile.affiliateBps);
  const [productId, setProductId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    backend.affiliates(token).then(setList, (e) => setError((e as Error).message));
    backend.analytics(token, 90).then(setStats, () => {});
  }, [backend, token]);

  const linkFor = (a: Affiliate) => `${location.origin}/@${store.username}?ref=${a.code}${productId ? `&p=${productId}` : ""}`;

  async function generate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const a = await backend.createAffiliate(token, { name: name.trim(), email: email.trim() || undefined, commissionBps: bps });
      setList((l) => [a, ...(l ?? [])]);
      setName("");
      setEmail("");
      if (await copy(linkFor(a))) setCopied(a.id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const perf = new Map(stats?.affiliates.map((a) => [a.affiliateId, a]) ?? []);
  return (
    <>
      <Section title="Generate affiliate link" hint="Promoters earn an automatic commission on every sale they send. Attribution lasts 30 days.">
        <form onSubmit={generate} className="grid gap-3 sm:grid-cols-[1.3fr_1.3fr_0.7fr_auto] sm:items-end">
          <Field label="Promoter name">
            <input className="field" required placeholder="e.g. Brian K." value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Email (optional)" hint="Blocks self-referral">
            <input className="field" type="email" placeholder="brian@…" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label="Commission">
            <PercentInput bps={bps} onChange={setBps} />
          </Field>
          <button disabled={busy} className="btn-gold mb-[18px] flex items-center justify-center gap-1.5 rounded-2xl px-4 py-3 text-sm disabled:opacity-60">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Generate link
          </button>
        </form>
        <Field label="Links open" className="mt-2 max-w-sm">
          <select className="field" value={productId} onChange={(e) => setProductId(e.target.value)}>
            <option value="">The whole store</option>
            {store.products.filter((p) => p.type !== "link" && p.active).map((p) => (
              <option key={p.id} value={p.id}>
                Checkout for {p.title}
              </option>
            ))}
          </select>
        </Field>
        {error && <p className="mt-3 text-sm text-red-300">{error}</p>}
      </Section>

      <Section title="Promoters" hint="Last 90 days. Commission is paid from the platform's share of each sale.">
        {!list ? (
          <Loader2 className="mx-auto h-6 w-6 animate-spin text-white/40" />
        ) : list.length === 0 ? (
          <p className="py-4 text-center text-sm text-white/40">No promoters yet.</p>
        ) : (
          <ul className="divide-y divide-white/5">
            {list.map((a) => {
              const p = perf.get(a.id);
              return (
                <li key={a.id} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">
                      {a.name} <span className="font-normal text-white/40">· {a.commissionBps / 100}%</span>
                    </p>
                    <p className="truncate font-mono text-xs text-white/40">{linkFor(a)}</p>
                  </div>
                  <div className="flex gap-4 text-right text-xs text-white/50">
                    <span>
                      <b className="block text-sm text-white">{p?.clicks ?? 0}</b>visits
                    </span>
                    <span>
                      <b className="block text-sm text-white">{p?.sales ?? 0}</b>sales
                    </span>
                    <span>
                      <b className="block text-sm text-emerald">{formatMoney(p?.commission ?? 0, store.currency)}</b>earned
                    </span>
                  </div>
                  <button type="button" onClick={async () => (await copy(linkFor(a))) && setCopied(a.id)} className="flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-xs ring-1 ring-white/15">
                    <Copy className="h-3.5 w-3.5" /> {copied === a.id ? "Copied" : "Copy"}
                  </button>
                  <Toggle
                    checked={a.active}
                    label={`${a.name} active`}
                    onChange={async (active) => {
                      await backend.setAffiliateActive(token, a.id, active);
                      setList((l) => l?.map((x) => (x.id === a.id ? { ...x, active } : x)) ?? null);
                    }}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </Section>
    </>
  );
}
