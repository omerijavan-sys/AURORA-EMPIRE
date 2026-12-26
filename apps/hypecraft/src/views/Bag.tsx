import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, CreditCard, FlaskConical, Loader2, Lock, Minus, Plus, ShoppingBag, Smartphone, Trash2, Wallet } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Empty } from "../components/ui";
import { useApp } from "../lib/store";
import { fn, sb } from "../lib/supabase";
import { cls, idemKey, kes } from "../lib/util";
import { payWithPrimePay } from "../lib/primepay";

type Next = { type: "stk" | "redirect" | "simulate" | "paid" | "pending" | "prime_pay"; message?: string; url?: string };
type Cfg = { provider: string; test: boolean; simulate: boolean };

export function Bag() {
  const { bag, setQty, removeLine, clearBag, requireAuth, session, toast, setTab, sellers, loadSellers } = useApp();
  const [method, setMethod] = useState<"mpesa" | "card" | "primepay">("mpesa");
  const [phone, setPhone] = useState(""); const [dlv, setDlv] = useState({ name: "", city: "", address: "", notes: "" });
  const [busy, setBusy] = useState(false); const [stage, setStage] = useState<{ ref: string; next: Next; total: number } | null>(null);
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const idem = useRef(idemKey()); // one key per checkout attempt → a double tap can never double-charge
  useEffect(() => { fn<Cfg>("bz-checkout", { action: "config" }).then(setCfg).catch(() => {}); loadSellers(bag.map((l) => l.seller_id)); }, []); // eslint-disable-line
  useEffect(() => { if (!session) return; sb.from("bz_profiles").select("display_name,phone,city,address").eq("user_id", session.user.id).maybeSingle().then(({ data }) => {
    if (!data) return; setPhone((p) => p || (data.phone ?? "").replace(/^254/, "0")); setDlv((d) => ({ ...d, name: d.name || data.display_name || "", city: d.city || data.city || "", address: d.address || (data.address as any)?.line || "" })); }); }, [session]);

  // Estimate shown to the buyer; the server recalculates everything from Postgres.
  const needPhone = method === "mpesa" && cfg?.provider === "daraja"; // Paystack's page asks for the number itself
  const groups = useMemo(() => { const g: Record<string, number> = {}; bag.forEach((l) => (g[l.seller_id] = (g[l.seller_id] ?? 0) + l.price * l.qty)); return g; }, [bag]);
  const sub = Object.values(groups).reduce((a, b) => a + b, 0);
  const fees = Object.values(groups).reduce((a, s) => a + (s >= 5000 ? 0 : 250), 0);

  const pay = async () => {
    if (!requireAuth()) return;
    if (!dlv.name || !dlv.city || !dlv.address) { toast("Add your delivery details", "err"); return; }
    const demo = bag.find((l) => sellers[l.seller_id]?.is_demo);
    if (demo) { toast(`${demo.title} is a demo listing and isn't for sale. Remove it to check out.`, "err"); return; }
    if (needPhone && !/^(\+?254|0)?[17]\d{8}$/.test(phone.replace(/\s/g, ""))) { toast("Enter your M-Pesa number, e.g. 0712 345 678", "err"); return; }
    setBusy(true);
    try {
      const r = await fn<{ checkout: { payment_ref: string; total_kes: number }; next: Next }>("bz-checkout", {
        action: "create", idempotency_key: idem.current, method: method === "primepay" ? "mpesa" : method, delivery: dlv,
        ...(method === "primepay" ? { pay_with: "prime_pay" } : {}),
        phone: needPhone ? phone : "",
        items: bag.map((l) => ({ product_id: l.product_id, qty: l.qty, size: l.size, drop_id: l.drop_id })),
      });
      sb.from("bz_profiles").upsert({ user_id: session!.user.id, display_name: dlv.name, ...(needPhone && phone ? { phone: phone.replace(/\D/g, "").replace(/^0/, "254") } : {}), city: dlv.city, address: { line: dlv.address } }).then(() => {});
      if (r.next.type === "prime_pay") { sessionStorage.setItem("hc-pending", r.checkout.payment_ref); await payWithPrimePay(r.checkout.payment_ref); return; }
      if (r.next.type === "redirect" && r.next.url) { sessionStorage.setItem("hc-pending", r.checkout.payment_ref); location.href = r.next.url; return; }
      setStage({ ref: r.checkout.payment_ref, next: r.next, total: r.checkout.total_kes });
      if (r.next.type === "paid") done();
    } catch (e) { toast((e as Error).message, "err"); idem.current = idemKey(); }
    setBusy(false);
  };
  const done = () => { clearBag(); idem.current = idemKey(); toast("Paid ✦ Funds are locked in the escrow vault"); setTimeout(() => { setStage(null); setTab("vault"); }, 1600); };

  // Poll the provider (server-side verify) while the buyer approves the M-Pesa prompt.
  useEffect(() => {
    if (!stage || !["stk", "pending"].includes(stage.next.type)) return; let n = 0;
    const t = setInterval(async () => {
      n++; try { const r = await fn<{ status: string; reason?: string }>("bz-checkout", { action: "verify", payment_ref: stage.ref });
        if (r.status === "paid") { clearInterval(t); setStage((s) => s && { ...s, next: { type: "paid" } }); done(); }
        else if (r.status === "failed" || r.status === "expired") { clearInterval(t); toast(r.reason || "Payment didn't go through. Your items were released.", "err"); setStage(null); idem.current = idemKey(); }
      } catch { /* keep waiting */ }
      if (n > 60) { clearInterval(t); toast("Still waiting — check Vault later", "err"); setStage(null); }
    }, 3000);
    return () => clearInterval(t);
  }, [stage?.ref, stage?.next.type]); // eslint-disable-line

  const simulate = async () => { setBusy(true); try { const r = await fn<{ status: string }>("bz-checkout", { action: "simulate", payment_ref: stage!.ref }); if (r.status === "paid") done(); } catch (e) { toast((e as Error).message, "err"); } setBusy(false); };

  if (!bag.length && !stage) return <Empty icon={<ShoppingBag />} title="Your bag is empty" text="Find something you love — it stays safe in escrow until it's in your hands." action={<button className="btn-led" onClick={() => setTab("explore")}>Start exploring</button>} />;
  return (
    <div className="mx-auto grid max-w-5xl gap-5 pt-2 lg:grid-cols-[1fr_420px]">
      <div className="space-y-3">
        <h1 className="text-3xl font-bold tracking-tight">Bag</h1>
        <AnimatePresence>{bag.map((l, i) => (
          <motion.div key={`${l.product_id}-${l.size}-${l.drop_id}`} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -40 }} className="glass flex gap-3 rounded-[26px] p-3">
            <img src={l.image} alt="" className="h-24 w-24 rounded-2xl object-cover" />
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="line-clamp-1 font-semibold">{l.title}</div>
              <div className="text-xs text-white/50">{sellers[l.seller_id]?.store_name}{l.size ? ` · Size ${l.size}` : ""}{l.drop_id ? " · Drop price" : ""}</div>
              {sellers[l.seller_id]?.is_demo && <div className="text-xs font-semibold text-amber-300">Demo listing · not for sale</div>}
              <div className="mt-auto flex items-center justify-between">
                <div className="font-bold">{kes(l.price * l.qty)}</div>
                <div className="flex items-center gap-1">
                  <button aria-label="Less" onClick={() => setQty(i, l.qty - 1)} className="grid h-8 w-8 place-items-center rounded-full bg-white/10"><Minus size={14} /></button>
                  <span className="w-6 text-center text-sm">{l.qty}</span>
                  <button aria-label="More" onClick={() => setQty(i, l.qty + 1)} className="grid h-8 w-8 place-items-center rounded-full bg-white/10"><Plus size={14} /></button>
                  <button aria-label="Remove" onClick={() => removeLine(i)} className="ml-1 grid h-8 w-8 place-items-center rounded-full text-white/50 hover:bg-white/10 hover:text-rose-300"><Trash2 size={14} /></button>
                </div>
              </div>
            </div>
          </motion.div>))}</AnimatePresence>
      </div>

      <div className="glass h-fit space-y-4 rounded-[30px] p-5 lg:sticky lg:top-24">
        {cfg?.test && <div className="flex items-center gap-2 rounded-2xl bg-amber-300/10 px-3 py-2 text-xs text-amber-200"><FlaskConical size={14} /> Test mode — no real money moves.</div>}
        <div className="space-y-2"><div className="label">Deliver to</div>
          <input className="input" placeholder="Full name" value={dlv.name} onChange={(e) => { const v = e.target.value; setDlv((x) => ({ ...x, name: v })); }} maxLength={60} />
          <div className="grid grid-cols-2 gap-2"><input className="input" placeholder="Town" value={dlv.city} onChange={(e) => { const v = e.target.value; setDlv((x) => ({ ...x, city: v })); }} maxLength={40} />
            <input className="input" placeholder="Notes (gate, floor)" value={dlv.notes} onChange={(e) => { const v = e.target.value; setDlv((x) => ({ ...x, notes: v })); }} maxLength={160} /></div>
          <input className="input" placeholder="Street, building, landmark" value={dlv.address} onChange={(e) => { const v = e.target.value; setDlv((x) => ({ ...x, address: v })); }} maxLength={160} />
        </div>
        <div className="space-y-2"><div className="label">Pay with</div>
          <div className="grid grid-cols-3 gap-2">
            {([["mpesa", "M-Pesa", Smartphone], ["card", "Card", CreditCard], ["primepay", "Prime Pay", Wallet]] as const).map(([id, label, I]) => (
              <button key={id} onClick={() => setMethod(id)} className={cls("flex items-center justify-center gap-2 rounded-2xl py-3 text-sm font-semibold transition", method === id ? "led bg-white/12" : "bg-white/[.05] text-white/65")}><I size={16} /> {label}</button>))}
          </div>
          {needPhone && <input className="input" inputMode="tel" placeholder="M-Pesa number, e.g. 0712 345 678" value={phone} onChange={(e) => setPhone(e.target.value)} />}
          <p className="text-[11.5px] text-white/45">{method === "primepay" ? "You'll confirm with your Prime Pay PIN on the next page. The money comes from your Prime Pay wallet." : method === "mpesa" ? (needPhone ? "You'll get an M-Pesa prompt on your phone. Enter your PIN there — never here." : "You'll pay on Paystack's secure page: enter your M-Pesa number there, then approve the prompt on your phone with your PIN.") : "You'll pay on Paystack's secure page. Card details never touch HypeCraft."}</p>
        </div>
        <div className="space-y-1.5 border-t border-white/10 pt-3 text-sm">
          <div className="flex justify-between text-white/60"><span>Items</span><span>{kes(sub)}</span></div>
          <div className="flex justify-between text-white/60"><span>Delivery (est.)</span><span>{fees ? kes(fees) : "Free"}</span></div>
          <div className="flex justify-between pt-1 text-lg font-bold"><span>Total</span><span>{kes(sub + fees)}</span></div>
          <p className="text-[11px] text-white/40">Final prices are confirmed by the vault at checkout. Free delivery on KES 5,000+ per store.</p>
        </div>
        <button className="btn-led w-full !py-4 text-base" onClick={pay} disabled={busy || !!stage}>{busy ? <Loader2 className="animate-spin" size={18} /> : <Lock size={18} />} Pay {kes(sub + fees)} into escrow</button>
        <p className="flex items-start gap-2 text-[11.5px] text-white/50"><Lock size={13} className="mt-0.5 shrink-0 text-emerald-300" /> Your money is held in the HypeCraft vault. The seller is paid only after you inspect the item and give them your 6-digit delivery code.</p>
      </div>

      <AnimatePresence>{stage && (
        <motion.div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-5 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div initial={{ scale: 0.9, y: 20 }} animate={{ scale: 1, y: 0 }} className="glass led w-full max-w-sm rounded-[32px] p-7 text-center">
            {stage.next.type === "paid" ? <><CheckCircle2 size={56} className="mx-auto text-emerald-300" /><div className="mt-4 text-xl font-bold">Locked in the vault</div><p className="mt-1 text-sm text-white/60">{kes(stage.total)} is safe in escrow.</p></>
              : stage.next.type === "simulate" ? <><FlaskConical size={44} className="mx-auto text-amber-300" /><div className="mt-4 text-xl font-bold">Test payment</div>
                <p className="mt-1 text-sm text-white/60">Payments aren't connected, so you can simulate paying {kes(stage.total)}. No real money moves.</p>
                <button className="btn-led mt-5 w-full" onClick={simulate} disabled={busy}>{busy ? <Loader2 className="animate-spin" size={18} /> : null} Simulate payment</button>
                <button className="mt-3 text-sm text-white/50" onClick={() => setStage(null)}>Cancel</button></>
              : <><div className="relative mx-auto h-20 w-20"><span className="absolute inset-0 animate-ping rounded-full bg-emerald-400/30" /><div className="relative grid h-20 w-20 place-items-center rounded-full bg-emerald-500/25"><Smartphone size={34} className="text-emerald-200" /></div></div>
                <div className="mt-5 text-xl font-bold">Approve on your phone</div><p className="mt-1 text-sm text-white/60">{stage.next.message}</p>
                <div className="mt-4 text-2xl font-bold">{kes(stage.total)}</div><p className="mt-4 flex items-center justify-center gap-2 text-xs text-white/45"><Loader2 size={14} className="animate-spin" /> Waiting for M-Pesa…</p></>}
          </motion.div>
        </motion.div>)}</AnimatePresence>
    </div>
  );
}
