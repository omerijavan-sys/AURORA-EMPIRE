import { useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Lock, X } from "lucide-react";
import { canMake, KIND_LABEL, madeText, MAKER, makerLogo, PLAN_TAG, setMediaPick, useMediaModels, useMediaPick, type MediaKind, type MediaModel } from "./media";
import { usePlans, planName, type PlanId } from "./plans";

/** The maker's logo on a white tile, so dark and coloured marks both show on Aurora's dark glass. */
export const MakerLogo = ({ maker, size = 28 }: { maker: string; size?: number }) => (
  <span aria-hidden className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white" style={{ width: size, height: size }}>
    <img src={makerLogo(maker)} alt="" className={maker === "aurora" ? "h-full w-full object-cover" : ""} style={maker === "aurora" ? undefined : { width: size * 0.66, height: size * 0.66 }} loading="lazy" />
  </span>
);

const tagTone: Record<string, string> = { free: "bg-emerald-400/20 text-emerald-200", lite: "bg-cyan-400/20 text-cyan-100", pro: "bg-fuchsia-400/25 text-fuchsia-100" };
export const PlanTag = ({ plan }: { plan: string }) => (
  <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold tracking-wide ${tagTone[plan] ?? "bg-amber-400/20 text-amber-100"}`}>{PLAN_TAG[plan] ?? plan.toUpperCase()}</span>
);

type Props = { kind: MediaKind; guest: boolean; onNeedSignIn?: (why: string) => void; onNeedPlan?: (why: string, needs?: PlanId) => void };

/**
 * The model for Create image, Create video or Create music: a pill above the message box that opens Java Prime's list
 * for that kind, in his order, with each maker's logo, the plan it needs (FREE, LITE, PRO) and the credits one costs.
 */
export default function MediaPicker({ kind, guest, onNeedSignIn, onNeedPlan }: Props) {
  const list = useMediaModels(kind);
  const pick = useMediaPick(kind, guest);
  const plans = usePlans();
  const [open, setOpen] = useState(false);
  const choose = (m: MediaModel) => {
    if (!canMake(m, guest)) {
      setOpen(false);
      if (guest) onNeedSignIn?.(`Sign in and choose a plan to use ${m.name}.`);
      else onNeedPlan?.(`${m.name} comes with Aurora AI ${planName(m.min_plan, plans)} and up.`, m.min_plan);
      return;
    }
    setMediaPick(kind, m.id); setOpen(false);
  };
  if (!list.length) return <p className="mb-2 text-[11px] text-white/50">Loading {kind} models…</p>;
  const tiers = [...new Set(list.map((m) => m.min_plan))];
  return (
    <>
      <button onClick={() => setOpen(true)} aria-label={`${KIND_LABEL[kind]} model: ${pick?.name ?? "choose"}`} className="mb-2 flex max-w-full items-center gap-2 rounded-full border border-white/10 bg-white/10 py-1 pl-1 pr-3 text-xs backdrop-blur">
        {pick && <MakerLogo maker={pick.maker} size={22} />}
        <span className="truncate font-semibold">{pick?.name ?? "Choose a model"}</span>
        {pick && <PlanTag plan={pick.min_plan} />}
        {pick && <span className="shrink-0 text-white/55">{pick.credits} credits</span>}
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-white/60" />
      </button>
      {open && createPortal(
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60" onClick={() => setOpen(false)}>
          <div role="dialog" aria-label={`${KIND_LABEL[kind]} models`} onClick={(e) => e.stopPropagation()} className="safe-area-bottom max-h-[82vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-white/10 bg-[#0d0b24] p-4 text-white">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold">{KIND_LABEL[kind]}</h3>
              <button onClick={() => setOpen(false)} aria-label="Close" className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10"><X className="h-4 w-4" /></button>
            </div>
            {tiers.map((t) => (
              <div key={t} className="mb-3">
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/45">{planName(t, plans)}</p>
                <div className="space-y-1.5">
                  {list.filter((m) => m.min_plan === t).map((m) => {
                    const locked = !canMake(m, guest);
                    const on = pick?.id === m.id;
                    return (
                      <button key={m.id} onClick={() => choose(m)} className={`flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left ${on ? "border-fuchsia-400/60 bg-fuchsia-500/10" : "border-white/10 bg-white/5"}`}>
                        <MakerLogo maker={m.maker} size={34} />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5 text-sm font-semibold">{m.id.startsWith("astria") && <span aria-hidden>⭐</span>}{m.name}<PlanTag plan={m.min_plan} /></span>
                          <span className="block truncate text-[11px] text-white/55">{MAKER[m.maker] ?? m.maker} · {madeText(m)} · {m.credits} credits</span>
                        </span>
                        {locked ? <Lock className="h-4 w-4 shrink-0 text-white/45" /> : on ? <Check className="h-4 w-4 shrink-0 text-fuchsia-300" /> : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            <p className="text-[11px] text-white/45">Credits are taken when you start, and given back if it can't be made.</p>
          </div>
        </div>, document.body)}
    </>
  );
}
