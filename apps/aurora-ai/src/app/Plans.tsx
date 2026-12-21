import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { Check, CreditCard, Loader2, Smartphone, Sparkles, X } from "lucide-react";
import { modelInfo } from "./models";
import { ModelMark } from "./ModelPicker";
import { ksh, PLAN_BLURB, startCheckout, usePlans, whenText, windowName, type Plan, type PlanId } from "./plans";

const usageText = (p: Plan) => p.window_hours >= 168
  ? `${p.window_units.toLocaleString("en-KE")} a week, no 3-hour limit`
  : `${p.window_units} every ${windowName(p.window_hours)}`;

/** Aurora AI's plans, and paying for one by M-Pesa or card through Paystack. */
export default function Plans({ onClose, signedIn, onSignIn, reason, highlight }: {
  onClose: () => void; signedIn: boolean; onSignIn: () => void; reason?: string; highlight?: PlanId;
}) {
  const { plans, mine } = usePlans();
  const [busy, setBusy] = useState<string | null>(null);
  const current = mine?.plan ?? "free";
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [onClose]);

  const buy = async (p: Plan, method: "mpesa" | "card") => {
    if (!signedIn) { onSignIn(); return; }
    if (mine?.admin) { toast("You already have every model as a Primegram admin."); return; }
    if (mine?.until && p.plan !== current && current !== "free" &&
      !window.confirm(`You have Aurora AI ${mine.name} until ${whenText(mine.until)}. Switching to ${p.name} turns the days you have left into days of ${p.name}, at its price. Carry on?`)) return;
    setBusy(`${p.plan}:${method}`);
    try { await startCheckout(p.plan as never, method); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't start the payment"); setBusy(null); }
  };

  return createPortal(
    <div className="fixed inset-0 z-[110] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Aurora AI plans" onClick={(e) => e.stopPropagation()}
        className="safe-area-bottom max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-white/10 bg-[#0d0b24] p-4 text-white sm:rounded-3xl">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold"><Sparkles className="h-4 w-4 text-fuchsia-300" />Aurora AI plans</h2>
            <p className="text-xs text-white/55">{reason || "More models and more use. Pay monthly by M-Pesa or card."}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10"><X className="h-4 w-4" /></button>
        </div>
        {mine && mine.plan !== "free" && (
          <p className="mb-3 rounded-xl bg-white/5 px-3 py-2 text-xs text-white/70">
            You’re on <b>{mine.name}</b>{mine.admin ? " as a Primegram admin" : mine.until ? ` until ${whenText(mine.until)}` : ""}. Paying for the same plan again adds 30 days.
          </p>
        )}
        <ul className="space-y-3">
          {plans.map((p) => {
            const isMine = p.plan === current, hi = highlight === p.plan;
            return (
              <li key={p.plan} className={`rounded-2xl border p-4 ${hi ? "border-fuchsia-400/70 bg-fuchsia-500/10" : isMine ? "border-cyan-300/50 bg-white/[.07]" : "border-white/10 bg-white/5"}`}>
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-base font-bold">{p.name}{isMine && <span className="ml-2 rounded-full bg-cyan-300/20 px-2 py-0.5 text-[10px] font-semibold text-cyan-200">Your plan</span>}</h3>
                  <p className="text-sm font-bold">{p.price_kes ? <>{ksh(p.price_kes)}<span className="text-xs font-normal text-white/50"> / month</span></> : "Free"}</p>
                </div>
                <p className="mt-0.5 text-xs text-white/60">{PLAN_BLURB[p.plan]}</p>
                <ul className="mt-2 space-y-1 text-xs text-white/80">
                  <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 shrink-0 text-cyan-300" />{p.models.length === 1 ? "1 model" : p.models.length === 5 ? "All 5 models" : `${p.models.length} models`}:
                    <span className="flex flex-wrap items-center gap-1">{p.models.map((m) => <span key={m} className="inline-flex items-center gap-1"><ModelMark id={m} size={12} />{modelInfo(m).name}</span>)}</span></li>
                  <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 shrink-0 text-cyan-300" />Usage: {usageText(p)}</li>
                </ul>
                {p.price_kes > 0 && (
                  <div className="mt-3 flex gap-2">
                    <button disabled={!!busy} onClick={() => void buy(p, "mpesa")} className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-emerald-300 to-cyan-400 px-3 py-2 text-xs font-bold text-black disabled:opacity-50">
                      {busy === `${p.plan}:mpesa` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Smartphone className="h-3.5 w-3.5" />}{signedIn ? (isMine ? "Add 30 days: M-Pesa" : "M-Pesa") : "Sign in to subscribe"}
                    </button>
                    {signedIn && <button disabled={!!busy} onClick={() => void buy(p, "card")} className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-white/10 px-3 py-2 text-xs font-semibold disabled:opacity-50">
                      {busy === `${p.plan}:card` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CreditCard className="h-3.5 w-3.5" />}Card
                    </button>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-[10px] leading-relaxed text-white/40">
          Usage counts each question by model: Aether-V1 and Krypton 1, Vortex-Coder 2, Obsidian-1 3, Apex-1 5. A question stops counting 3 hours after you asked it (a week on Ultra).
          Every plan, Free included, gets Voice mode, photos, images, songs, saved chats and Aura Code once you sign in.
          Payments go to Primegram X through Paystack; each one covers 30 days and doesn’t renew by itself. Without an account you get Aether-V1 with 2 questions every 3 hours.
        </p>
      </div>
    </div>, document.body);
}
