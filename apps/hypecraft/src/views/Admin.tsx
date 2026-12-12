import { Check, ExternalLink, Gavel, IdCard, RotateCcw, Wallet, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useApp } from "../lib/store";
import { nice, sb } from "../lib/supabase";
import type { Seller } from "../lib/types";
import { kes } from "../lib/util";

type DisputeRow = { id: string; order_id: string; reason: string; details: string | null; evidence: string[]; status: string; created_at: string };
type PayoutRow = { id: string; seller_id: string; amount_kes: number; phone: string; status: string; created_at: string };
type LateRow = { id: string; payment_ref: string; total_kes: number; method: string; provider_ref: string; created_at: string };

/** Admin: verify sellers (KYC), resolve disputes from the Evidence Vault, settle payouts. */
export function Admin() {
  const { toast } = useApp();
  const [kyc, setKyc] = useState<Seller[]>([]); const [disputes, setDisputes] = useState<DisputeRow[]>([]); const [payouts, setPayouts] = useState<PayoutRow[]>([]); const [names, setNames] = useState<Record<string, string>>({}); const [late, setLate] = useState<LateRow[]>([]);
  const load = async () => {
    const [a, b, c] = await Promise.all([
      sb.from("bz_sellers").select("*").eq("kyc_status", "pending").order("created_at"),
      sb.from("bz_disputes").select("*").eq("status", "open").order("created_at"),
      sb.from("bz_payout_requests").select("*").eq("status", "requested").order("created_at"),
    ]);
    sb.from("bz_checkouts").select("id,payment_ref,total_kes,method,provider_ref,created_at").like("provider_ref", "LATE_PAYMENT_REFUND_DUE%").order("created_at", { ascending: false }).limit(50)
      .then(({ data }) => setLate((data as LateRow[]) ?? []));
    setKyc((a.data as Seller[]) ?? []); setDisputes((b.data as DisputeRow[]) ?? []); setPayouts((c.data as PayoutRow[]) ?? []);
    const ids = [...new Set(((c.data as PayoutRow[]) ?? []).map((p) => p.seller_id))];
    if (ids.length) sb.from("bz_sellers").select("id,store_name").in("id", ids).then(({ data }) => setNames(Object.fromEntries((data ?? []).map((s) => [s.id, s.store_name]))));
  };
  useEffect(() => { load(); }, []);
  const view = async (bucket: string, path: string) => { const { data, error } = await sb.storage.from(bucket).createSignedUrl(path, 300); if (error) return toast(nice(error), "err"); window.open(data.signedUrl, "_blank", "noopener"); };
  const act = async (p: PromiseLike<{ error: any }>, ok: string) => { const { error } = await p; if (error) toast(nice(error), "err"); else { toast(ok); load(); } };
  return (
    <div className="space-y-6">
      <Section icon={<IdCard size={18} />} title={`Seller verification (${kyc.length})`}>
        {kyc.map((s) => (
          <div key={s.id} className="glass flex flex-wrap items-center justify-between gap-3 rounded-[22px] p-4">
            <div><div className="font-semibold">{s.store_name}</div><div className="text-xs text-white/50">{s.city} · {s.kyc_kind}</div></div>
            <div className="flex gap-2">{s.kyc_doc_path && <button className="btn-glass !py-2 text-sm" onClick={() => view("bz-kyc", s.kyc_doc_path!)}><ExternalLink size={14} /> Document</button>}
              <button className="btn-glass !py-2 text-sm !text-rose-200" onClick={() => act(sb.rpc("bz_set_kyc", { p_seller: s.id, p_status: "rejected", p_note: prompt("Reason for the seller?") || "Document unclear" }), "Rejected")}><X size={14} /> Reject</button>
              <button className="btn-led !py-2 text-sm" onClick={() => act(sb.rpc("bz_set_kyc", { p_seller: s.id, p_status: "verified" }), "Verified ✦")}><Check size={14} /> Verify</button></div>
          </div>))}
      </Section>
      <Section icon={<Gavel size={18} />} title={`Open disputes (${disputes.length})`}>
        {disputes.map((d) => (
          <div key={d.id} className="glass space-y-3 rounded-[22px] p-4">
            <div className="flex justify-between text-sm"><b className="capitalize">{d.reason.replace("_", " ")}</b><span className="text-white/45">{new Date(d.created_at).toLocaleString("en-KE")}</span></div>
            {d.details && <p className="text-sm text-white/70">{d.details}</p>}
            <div className="flex flex-wrap gap-2">{d.evidence.map((e, i) => <button key={e} className="pill" onClick={() => view("bz-evidence", e)}>Evidence {i + 1}</button>)}</div>
            <div className="flex gap-2"><button className="btn-glass flex-1 !py-2 text-sm" onClick={() => act(sb.rpc("bz_resolve_dispute", { p_order: d.order_id, p_outcome: "release", p_note: "Seller in the right" }), "Released to seller")}>Release to seller</button>
              <button className="btn-led flex-1 !py-2 text-sm" onClick={() => act(sb.rpc("bz_resolve_dispute", { p_order: d.order_id, p_outcome: "refund", p_note: "Refunded to buyer" }), "Buyer refunded")}>Refund buyer</button></div>
            <p className="text-[11px] text-white/40">“Refund buyer” marks the order refunded in the ledger — send the money back from Paystack (Transactions → Refund).</p>
          </div>))}
      </Section>
      <Section icon={<Wallet size={18} />} title={`Payout requests (${payouts.length})`}>
        {payouts.map((p) => (
          <div key={p.id} className="glass flex flex-wrap items-center justify-between gap-3 rounded-[22px] p-4">
            <div><div className="font-semibold">{kes(p.amount_kes)} → {p.phone.replace(/^254/, "0")}</div><div className="text-xs text-white/50">{names[p.seller_id] ?? "Seller"} · {new Date(p.created_at).toLocaleDateString("en-KE")}</div></div>
            <div className="flex gap-2"><button className="btn-glass !py-2 text-sm" onClick={() => act(sb.rpc("bz_settle_payout", { p_id: p.id, p_status: "rejected" }), "Returned to seller's balance")}>Reject</button>
              <button className="btn-led !py-2 text-sm" onClick={() => confirm(`Mark ${kes(p.amount_kes)} as sent to ${p.phone}?`) && act(sb.rpc("bz_settle_payout", { p_id: p.id, p_status: "paid" }), "Marked paid")}><Check size={14} /> I've sent it</button></div>
          </div>))}
      </Section>
      <Section icon={<RotateCcw size={18} />} title={`Refunds due (${late.length})`}>
        {late.map((c) => (
          <div key={c.id} className="glass flex flex-wrap items-center justify-between gap-3 rounded-[22px] p-4">
            <div><div className="font-semibold">{kes(c.total_kes)} · {c.payment_ref}</div><div className="text-xs text-white/50">{c.method === "mpesa" ? "M-Pesa" : "Card"} · {new Date(c.created_at).toLocaleString("en-KE")}</div></div>
            <p className="max-w-sm text-[11px] text-white/45">Paid after the checkout expired and its items were sold out. Refund it in Paystack (Transactions → search {c.payment_ref} → Refund).</p>
          </div>))}
      </Section>
    </div>
  );
}
const Section = ({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) => (
  <section><h2 className="mb-2 flex items-center gap-2 text-lg font-semibold text-white/90">{icon} {title}</h2><div className="space-y-2">{Array.isArray(children) && children.length === 0 ? <p className="text-sm text-white/40">All clear.</p> : children}</div></section>
);
