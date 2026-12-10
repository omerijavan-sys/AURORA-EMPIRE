"use client";

import { BadgeCheck, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { Backend } from "@/lib/client/backend";
import type { CreatorStore } from "@/lib/types";
import { Field, Section } from "./ui";

export function PayoutsPanel({ backend, token, store, onPayout }: { backend: Backend; token: string; store: CreatorStore; onPayout: (p: { subaccount: string; label: string }) => void }) {
  const [banks, setBanks] = useState<{ name: string; code: string }[]>([]);
  const [businessName, setBusinessName] = useState(store.profile.displayName);
  const [bankCode, setBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(!store.payout.subaccount);

  useEffect(() => {
    backend.banks(token).then(setBanks, (e) => setError((e as Error).message));
  }, [backend, token]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const bankName = banks.find((b) => b.code === bankCode)?.name ?? bankCode;
      onPayout(await backend.setupPayout(token, { businessName, bankCode, bankName, accountNumber }));
      setEditing(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const fee = backend.health.feeBps / 100;
  return (
    <>
      <Section title="Payout account" hint={`Paystack splits every sale at checkout: your share settles to this account, the platform keeps ${fee}% plus any affiliate commission.`}>
        {store.payout.subaccount && !editing ? (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-emerald/10 p-4 ring-1 ring-emerald/30">
            <BadgeCheck className="h-6 w-6 text-emerald" />
            <div className="flex-1">
              <p className="font-semibold text-emerald">Verified payouts on</p>
              <p className="text-sm text-white/60">
                {store.payout.label} · {store.payout.subaccount}
              </p>
            </div>
            <button type="button" onClick={() => setEditing(true)} className="text-sm text-white/60 underline">
              Change
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
            <Field label="Business or full name">
              <input className="field" required value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
            </Field>
            <Field label="Bank / M-Pesa">
              <select className="field" required value={bankCode} onChange={(e) => setBankCode(e.target.value)}>
                <option value="">Choose…</option>
                {banks.map((b) => (
                  <option key={`${b.code}-${b.name}`} value={b.code}>
                    {b.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Account number" hint="Bank account, or M-Pesa number where your bank list offers it">
              <input className="field" required inputMode="numeric" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} />
            </Field>
            <div className="flex items-end">
              <button disabled={busy} className="btn-gold flex w-full items-center justify-center gap-2 rounded-2xl py-3 disabled:opacity-60">
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save payout account
              </button>
            </div>
            {error && <p className="text-sm text-red-300 sm:col-span-2">{error}</p>}
          </form>
        )}
        {backend.health.paystack === "mock" && <p className="mt-3 text-xs text-gold">Mock mode: no real Paystack subaccount is created until the platform adds its Paystack keys.</p>}
        {!store.payout.subaccount && backend.health.paystack !== "mock" && (
          <p className="mt-3 text-xs text-white/45">Until you add an account, sales settle to the platform and are paid out to you manually.</p>
        )}
      </Section>
      <Section title="How a sale is split" hint="All amounts are whole cents; the parts always add up to the total.">
        <ol className="space-y-1.5 text-sm text-white/65">
          <li>1. The buyer pays the total (after any discount, plus any add-on).</li>
          <li>2. The platform fee ({fee}%) and the promoter&apos;s commission (if they came through an affiliate link) stay with the platform.</li>
          <li>3. The rest is your net payout, settled by Paystack to your account above{backend.health.paystack === "live" ? "" : " (in test or mock mode no money moves)"}.</li>
        </ol>
      </Section>
    </>
  );
}
