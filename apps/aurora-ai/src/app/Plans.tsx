import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { Check, CreditCard, History, Loader2, Lock, Smartphone, Sparkles, Wallet, X, Zap } from "lucide-react";
import { ModelMark } from "./ModelPicker";
import { UsageBar } from "./CreditsBar";
import { credits, ksh, modelsFor, PLAN_BLURB, startCheckout, startTopup, usePlans, whenText, type Plan, type PlanId, type PayMethod } from "./plans";

const FEATURE: Record<string, string> = {
  connectors: "Aura Code and connectors (GitHub)",
  priority: "Priority answers",
  fastest: "Fastest answers",
  early: "New features first",
};
const TOPUPS = [100, 500, 1000, 2000];

/** Aurora AI's pricing page: five plans paid in credits (Pro is the most popular), credit top-ups, and your usage. */
export default function Plans({ onClose, signedIn, onSignIn, reason, highlight, onHistory }: {
  onClose: () => void; signedIn: boolean; onSignIn: () => void; reason?: string; highlight?: PlanId; onHistory?: () => void;
}) {
  const s = usePlans();
  const { plans, mine } = s;
  const [busy, setBusy] = useState<string | null>(null);
  const [kes, setKes] = useState(500);
  const current = mine?.plan ?? "free";
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [onClose]);

  const buy = async (p: Plan, method: PayMethod) => {
    if (!signedIn) { onSignIn(); return; }
    if (mine?.admin) { toast("You already have every model as a Primegram admin."); return; }
    if (mine && mine.plan !== "free" && p.plan !== current && mine.subscription_end_date &&
      !window.confirm(`You have Aurora AI ${mine.name} until ${whenText(mine.subscription_end_date)}. ${p.name} starts now with ${credits(p.monthly_credits)} for 30 days, and what's left of ${mine.name} ends. Carry on?`)) return;
    setBusy(`${p.plan}:${method}`);
    try { await startCheckout(p.plan as Exclude<PlanId, "free">, method); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't start the payment"); setBusy(null); }
  };
  const topup = async (method: PayMethod) => {
    if (!signedIn) { onSignIn(); return; }
    setBusy(`topup:${method}`);
    try { await startTopup(kes, method); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't start the payment"); setBusy(null); }
  };

  return createPortal(
    <div className="fixed inset-0 z-[110] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Aurora AI plans" onClick={(e) => e.stopPropagation()}
        className="safe-area-bottom max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-white/10 bg-[#0d0b24] p-4 text-white sm:rounded-3xl">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold"><Sparkles className="h-4 w-4 text-fuchsia-300" />Aurora AI plans</h2>
            <p className="text-xs text-white/55">{reason || "Every message uses credits: bigger models use more. Pay monthly by M-Pesa, card or your Prime Pay wallet."}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10"><X className="h-4 w-4" /></button>
        </div>

        {mine && (
          <div className="mb-4 rounded-2xl border border-white/10 bg-white/5 p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span>You’re on <b>{mine.name}</b>{mine.admin ? " as a Primegram admin" : mine.plan !== "free" && mine.subscription_end_date ? ` until ${whenText(mine.subscription_end_date)}` : ""}.</span>
              {onHistory && <button onClick={onHistory} className="flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold"><History className="h-3 w-3" />Payment history</button>}
            </div>
            <UsageBar mine={mine} />
          </div>
        )}

        <ul className="grid gap-3 sm:grid-cols-2">
          {plans.map((p) => {
            const isMine = p.plan === current, hi = highlight === p.plan, all = modelsFor(p.plan, s), adds = all.filter((m) => typeof m.featured === "number").sort((a, b) => a.featured! - b.featured!), more = all.length - adds.length;
            return (
              <li key={p.plan} className={`relative rounded-2xl border p-4 ${p.popular ? "border-fuchsia-400/70 bg-fuchsia-500/10 sm:col-span-2" : hi ? "border-cyan-300/70 bg-white/[.08]" : isMine ? "border-cyan-300/50 bg-white/[.07]" : "border-white/10 bg-white/5"}`}>
                {p.popular && <span className="absolute -top-2.5 left-4 rounded-full bg-gradient-to-r from-fuchsia-400 to-cyan-300 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-black">Most popular</span>}
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-base font-bold">{p.name}{isMine && <span className="rounded-full bg-cyan-300/20 px-2 py-0.5 text-[10px] font-semibold text-cyan-200">Current plan</span>}</h3>
                  <p className="text-sm font-bold">{p.price_kes ? <>{ksh(p.price_kes)}<span className="text-xs font-normal text-white/50"> / month</span></> : "Free"}</p>
                </div>
                <p className="mt-0.5 text-xs text-white/60">{PLAN_BLURB[p.plan] ?? ""}</p>
                <ul className="mt-2 space-y-1 text-xs text-white/80">
                  <li className="flex items-center gap-2"><Zap className="h-3.5 w-3.5 shrink-0 text-cyan-300" />{p.daily_credits ? `${credits(p.daily_credits)} a day, fresh every morning` : `${credits(p.monthly_credits)} a month`}</li>
                  {p.rank > 0 && <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 shrink-0 text-cyan-300" />Everything in {plans.find((x) => x.rank === p.rank - 1)?.name}, plus:</li>}
                  {all.length > 0 && <li className="flex items-start gap-2"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-300" />
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">{adds.map((m) => <span key={m.id} className="inline-flex items-center gap-1"><ModelMark id={m.id} size={12} />{m.name}</span>)}{more > 0 && <span className="text-white/55">and {more.toLocaleString("en-KE")} more model{more === 1 ? "" : "s"}</span>}</span></li>}
                  {p.features.filter((f) => !plans.some((x) => x.rank === p.rank - 1 && x.features.includes(f))).map((f) => (
                    <li key={f} className="flex items-center gap-2"><Check className="h-3.5 w-3.5 shrink-0 text-cyan-300" />{FEATURE[f] ?? f}</li>
                  ))}
                </ul>
                {p.price_kes > 0 && (
                  <div className="mt-3 flex gap-2">
                    <button disabled={!!busy} onClick={() => void buy(p, "mpesa")} className={`flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold text-black disabled:opacity-50 ${p.popular ? "bg-gradient-to-r from-fuchsia-300 to-cyan-300" : "bg-gradient-to-r from-emerald-300 to-cyan-400"}`}>
                      {busy === `${p.plan}:mpesa` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : signedIn ? <Smartphone className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                      {!signedIn ? "Sign in to subscribe" : isMine ? "Add 30 days: M-Pesa" : (mine && p.rank < (plans.find((x) => x.plan === current)?.rank ?? 0)) ? "Switch: M-Pesa" : "Upgrade: M-Pesa"}
                    </button>
                    {signedIn && <button disabled={!!busy} onClick={() => void buy(p, "card")} className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-white/10 px-3 py-2 text-xs font-semibold disabled:opacity-50">
                      {busy === `${p.plan}:card` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CreditCard className="h-3.5 w-3.5" />}Card
                    </button>}
                    {signedIn && <button disabled={!!busy} onClick={() => void buy(p, "primepay")} aria-label={`Pay ${ksh(p.price_kes)} from your Prime Pay wallet`} className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-white/10 px-3 py-2 text-xs font-semibold disabled:opacity-50">
                      {busy === `${p.plan}:primepay` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wallet className="h-3.5 w-3.5" />}Prime Pay
                    </button>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        <section aria-label="Top up credits" className="mt-4 rounded-2xl border border-emerald-300/30 bg-emerald-400/5 p-4">
          <h3 className="flex items-center gap-2 text-sm font-bold"><Zap className="h-4 w-4 text-emerald-300" />Top up credits</h3>
          <p className="mt-0.5 text-xs text-white/60">KSh 100 gives 1,000 credits. Top-up credits never expire and are used after your plan’s credits.</p>
          <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Amount">
            {TOPUPS.map((a) => (
              <button key={a} role="radio" aria-checked={kes === a} onClick={() => setKes(a)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${kes === a ? "border-emerald-300 bg-emerald-300/20" : "border-white/15 bg-white/5"}`}>{ksh(a)} · {credits(a * 10)}</button>
            ))}
          </div>
          <div className="mt-3 flex gap-2">
            <button disabled={!!busy} onClick={() => void topup("mpesa")} className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-emerald-300 to-cyan-400 px-3 py-2 text-xs font-bold text-black disabled:opacity-50">
              {busy === "topup:mpesa" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Smartphone className="h-3.5 w-3.5" />}{signedIn ? `Top up ${ksh(kes)}: M-Pesa` : "Sign in to top up"}
            </button>
            {signedIn && <button disabled={!!busy} onClick={() => void topup("card")} className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-white/10 px-3 py-2 text-xs font-semibold disabled:opacity-50">
              {busy === "topup:card" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CreditCard className="h-3.5 w-3.5" />}Card
            </button>}
            {signedIn && <button disabled={!!busy} onClick={() => void topup("primepay")} aria-label={`Top up ${ksh(kes)} from your Prime Pay wallet`} className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-white/10 px-3 py-2 text-xs font-semibold disabled:opacity-50">
              {busy === "topup:primepay" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wallet className="h-3.5 w-3.5" />}Prime Pay
            </button>}
          </div>
        </section>

        <p className="mt-3 text-[10px] leading-relaxed text-white/40">
          A message costs 1 credit on everyday models, 5 on mid-size ones like Claude Sonnet, 20 on Claude Opus and GPT-5 and 50 on Claude Fable; a picture costs 30.
          A chat longer than about 8,000 tokens costs twice as much, and if no answer comes your credits go back.
          Plan credits refill every 30 days and don’t carry over. Payments go to Primegram X through Paystack; each plan payment covers 30 days and doesn’t renew by itself, and a plan that isn’t paid again goes back to Free.
          Without an account you get Aurora Auto with 2 questions every 3 hours.
        </p>
      </div>
    </div>, document.body);
}
