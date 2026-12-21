import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Lock, X } from "lucide-react";
import { modelInfo, providerLabel, useChatModels, type ModelId } from "./models";
import { canUse, planName, usePlans, type PlanId } from "./plans";

/** A model's badge: its initial on its colours. */
export const ModelMark = ({ id, size = 28 }: { id: ModelId; size?: number }) => {
  const m = modelInfo(id);
  return <span aria-hidden className={`inline-flex shrink-0 items-center justify-center rounded-lg bg-gradient-to-br ${m.tint} font-black text-black`} style={{ width: size, height: size, fontSize: size * 0.46 }}>{m.name[0]}</span>;
};
const creditText = (n: number) => `${n} credit${n === 1 ? "" : "s"} a message`;

/**
 * Aurora AI's model picker: a pill that opens a sheet listing the models the server offers.
 * Models outside the person's plan show a lock and the plan they need: guests are asked to sign in, members are
 * shown the pricing page. The server refuses them too, whatever the app shows.
 */
type Pick = { value: ModelId; onChange: (id: ModelId) => void; guest: boolean; onNeedSignIn?: (why: string) => void; onNeedPlan?: (why: string, needs?: PlanId) => void };
/** Choosing a model: one outside the person's plan asks them to sign in (guests) or shows the plans (members). */
function useChoose({ onChange, guest, onNeedSignIn, onNeedPlan }: Pick) {
  const plans = usePlans();
  const models = useChatModels();
  const locked = (id: ModelId) => !canUse(id, plans, guest);
  const choose = (id: ModelId): boolean => {
    const m = modelInfo(id);
    if (locked(id)) {
      if (guest) onNeedSignIn?.(`Sign in and choose a plan to use ${m.name}. Without an account, Aurora answers with Aether-V1.`);
      else onNeedPlan?.(`${m.name} comes with Aurora AI ${planName(m.plan, plans)} and up.`, m.plan);
      return false;
    }
    onChange(id); return true;
  };
  return { plans, models, locked, choose };
}

/** All five models side by side, one tap to switch: for the start of a chat. */
export function ModelStrip(props: Pick) {
  const { models, locked: isLocked, choose } = useChoose(props);
  return (
    <div role="radiogroup" aria-label="Models" className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
      {models.map((m) => {
        const on = m.id === props.value, locked = isLocked(m.id);
        return (
          <button key={m.id} role="radio" aria-checked={on} onClick={() => choose(m.id)}
            className={`flex w-[8.5rem] shrink-0 snap-start flex-col items-start gap-1 rounded-2xl border p-3 text-left transition ${on ? "border-cyan-300/70 bg-white/[.12]" : "border-white/10 bg-white/5 active:bg-white/10"}`}>
            <span className="flex w-full items-center justify-between"><ModelMark id={m.id} size={26} />
              {locked ? <span className="flex items-center gap-1 rounded-full bg-amber-300/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200"><Lock className="h-2.5 w-2.5" aria-hidden />{planName(m.plan)}</span>
                : on ? <Check className="h-4 w-4 text-cyan-300" aria-hidden /> : null}</span>
            <span className="text-sm font-bold">{m.name}</span>
            <span className="text-[11px] leading-snug text-white/55">{m.tagline}</span>
          </button>
        );
      })}
    </div>
  );
}

export default function ModelPicker({ value, onChange, guest, onNeedSignIn, onNeedPlan, compact = false, label = "Model", title = false }: {
  value: ModelId; onChange: (id: ModelId) => void; guest: boolean; onNeedSignIn?: (why: string) => void;
  onNeedPlan?: (why: string, needs?: PlanId) => void; compact?: boolean; label?: string;
  /** the big "Aurora · Model ▾" switch at the top of the chat */
  title?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { plans, models, locked: isLocked, choose } = useChoose({ value, onChange, guest, onNeedSignIn, onNeedPlan });
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false); addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [open]);
  const cur = modelInfo(value);
  const pick = (id: ModelId) => { setOpen(false); choose(id); };
  return (
    <>
      {title ? <button onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`${label}: ${cur.name}. Change`}
        className="flex min-w-0 items-center gap-2 rounded-full px-3 py-1.5 text-white active:bg-white/10">
        <ModelMark id={cur.id} size={22} /><span className="truncate text-base font-bold">{cur.name}</span><ChevronDown className="h-4 w-4 shrink-0 opacity-70" />
      </button> : <button onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`${label}: ${cur.name}. Change`}
        className={`flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 backdrop-blur ${compact ? "px-2 py-1 text-[11px]" : "px-3 py-1.5 text-xs"} font-semibold text-white`}>
        <ModelMark id={cur.id} size={compact ? 16 : 18} />{cur.name}<ChevronDown className="h-3 w-3 opacity-60" />
      </button>}
      {open && createPortal(
        <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center" onClick={() => setOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label="Choose a model" onClick={(e) => e.stopPropagation()}
            className="safe-area-bottom max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/10 bg-[#0d0b24] p-4 text-white sm:rounded-3xl">
            <div className="mb-3 flex items-center justify-between">
              <div><h2 className="text-base font-bold">Choose a model</h2><p className="text-xs text-white/50">{guest ? "Without an account, Aurora answers with Aether-V1." : `You’re on Aurora AI ${plans.mine?.name ?? "Free"}${plans.mine ? ` with ${plans.mine.available.toLocaleString("en-KE")} credits` : ""}.`} You can switch at any time.</p></div>
              <button onClick={() => setOpen(false)} aria-label="Close" className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10"><X className="h-4 w-4" /></button>
            </div>
            <ul className="space-y-2">
              {models.map((m) => {
                const locked = isLocked(m.id), on = m.id === value;
                return (
                  <li key={m.id}>
                    <button onClick={() => pick(m.id)} aria-pressed={on}
                      className={`flex w-full items-start gap-3 rounded-2xl border p-3 text-left transition ${on ? "border-cyan-300/60 bg-white/10" : "border-white/10 bg-white/5 hover:bg-white/10"} ${locked ? "opacity-75" : ""}`}>
                      <ModelMark id={m.id} size={34} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2 text-sm font-bold">{m.name}
                          {m.id === "aether" && <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-white/60">Default</span>}
                          {locked && <span className="flex items-center gap-1 rounded-full bg-amber-300/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-amber-200"><Lock className="h-2.5 w-2.5" aria-hidden />{planName(m.plan)}</span>}
                        </span>
                        <span className="block text-xs font-medium text-cyan-200/80">{m.tagline}</span>
                        <span className="mt-0.5 block text-xs text-white/60">{m.about}</span>
                        <span className="mt-1 block text-[10px] text-white/40">
                          {locked ? (guest ? "Sign in and choose a plan to use it" : `Comes with ${planName(m.plan)} and up · ${creditText(m.credits)}`) : `${m.provider === "aurora" ? "" : `${providerLabel(m.provider)} · `}${creditText(m.credits)}`}
                        </span>
                      </span>
                      {on && <Check className="mt-1 h-4 w-4 shrink-0 text-cyan-300" />}
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-[10px] leading-relaxed text-white/40">Voice mode always uses Aether-V1. A chat longer than about 8,000 tokens costs twice as much, and if no answer comes your credits go back. Aurora’s own models run AI models such as OpenAI’s gpt-oss, Google Gemini and Kimi K2, and move to another if one is busy. AI can make mistakes, so check anything important.</p>
          </div>
        </div>, document.body)}
    </>
  );
}
