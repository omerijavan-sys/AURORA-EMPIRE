import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Lock, Search, X } from "lucide-react";
import { groupLabel, groupModels, modelInfo, useChatModels, type ModelId, type ModelInfo } from "./models";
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
  const { models: all, locked: isLocked, choose } = useChoose(props);
  // Aurora AI's own picks, and the chosen model if it came from a provider's full list; the rest are in the picker
  const models = all.filter((m) => m.source !== "sync" || m.id === props.value);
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

/** One model in the picker: short for a maker's long list, with the longer note for Aurora's own models. */
function Row({ m, on, locked, guest, showGroup, onPick }: { m: ModelInfo; on: boolean; locked: boolean; guest: boolean; showGroup: boolean; onPick: () => void }) {
  const mine = m.provider === "aurora";
  return (
    <li>
      <button onClick={onPick} aria-pressed={on}
        className={`flex w-full items-start gap-3 rounded-2xl border text-left transition ${mine ? "p-3" : "px-3 py-2"} ${on ? "border-cyan-300/60 bg-white/10" : "border-white/10 bg-white/5 hover:bg-white/10"} ${locked ? "opacity-75" : ""}`}>
        <ModelMark id={m.id} size={mine ? 34 : 26} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-bold"><span className="min-w-0 break-words">{m.name}</span>
            {m.id === "aether" && <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-white/60">Default</span>}
            {locked && <span className="flex items-center gap-1 rounded-full bg-amber-300/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-amber-200"><Lock className="h-2.5 w-2.5" aria-hidden />{planName(m.plan)}</span>}
          </span>
          {mine ? <>
            <span className="block text-xs font-medium text-cyan-200/80">{m.tagline}</span>
            <span className="mt-0.5 block text-xs text-white/60">{m.about}</span>
          </> : <span className="block truncate text-[11px] text-white/55">{showGroup ? `${groupLabel(m.provider)} · ` : ""}{m.tagline}</span>}
          <span className="mt-0.5 block text-[10px] text-white/40">
            {locked ? (guest ? "Sign in and choose a plan to use it" : `Comes with ${planName(m.plan)} and up · ${creditText(m.credits)}`) : creditText(m.credits)}
          </span>
        </span>
        {on && <Check className="mt-1 h-4 w-4 shrink-0 text-cyan-300" />}
      </button>
    </li>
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
  // one tab per maker (Aurora, Claude, Gemini, Grok, OpenAI, OpenRouter, Nvidia…): tap one to see all its models
  const groups = useMemo(() => groupModels(models), [models]);
  const [group, setGroup] = useState<string>(cur.provider);
  const [q, setQ] = useState("");
  useEffect(() => { if (open) { setGroup(cur.provider); setQ(""); } }, [open, cur.provider]);
  const shown = groups.find((g) => g.id === group) ?? groups[0];
  const query = q.trim().toLowerCase();
  const found = query ? models.filter((m) => `${m.name} ${m.tagline} ${groupLabel(m.provider)}`.toLowerCase().includes(query)) : null;
  const list = found ?? shown?.models ?? [];
  return (
    <>
      {title ? <button onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`${label}: ${cur.name}. Change`}
        className="flex min-w-0 items-center gap-2 rounded-full px-3 py-1.5 text-white active:bg-white/10">
        <ModelMark id={cur.id} size={22} /><span className="truncate text-base font-bold">{cur.name}</span><ChevronDown className="h-4 w-4 shrink-0 opacity-70" />
      </button> : <button onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`${label}: ${cur.name}. Change`}
        className={`flex max-w-[14rem] items-center gap-1.5 rounded-full border border-white/15 bg-white/10 backdrop-blur ${compact ? "px-2 py-1 text-[11px]" : "px-3 py-1.5 text-xs"} font-semibold text-white`}>
        <ModelMark id={cur.id} size={compact ? 16 : 18} /><span className="truncate">{cur.name}</span><ChevronDown className="h-3 w-3 shrink-0 opacity-60" />
      </button>}
      {open && createPortal(
        <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center" onClick={() => setOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label="Choose a model" onClick={(e) => e.stopPropagation()}
            className="safe-area-bottom flex max-h-[85vh] w-full max-w-md flex-col rounded-t-3xl border border-white/10 bg-[#0d0b24] p-4 text-white sm:rounded-3xl">
            <div className="mb-3 flex items-center justify-between">
              <div><h2 className="text-base font-bold">Choose a model</h2><p className="text-xs text-white/50">{guest ? "Without an account, Aurora answers with Aether-V1." : `You’re on Aurora AI ${plans.mine?.name ?? "Free"}${plans.mine ? ` with ${plans.mine.available.toLocaleString("en-KE")} credits` : ""}.`} {models.length} models. You can switch at any time.</p></div>
              <button onClick={() => setOpen(false)} aria-label="Close" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10"><X className="h-4 w-4" /></button>
            </div>
            <label className="relative mb-2 block">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-white/40" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search all models" aria-label="Search all models"
                className="w-full rounded-xl border border-white/15 bg-white/10 py-2 pl-9 pr-3 text-sm text-white outline-none placeholder:text-white/35 focus:border-cyan-300/70" />
            </label>
            {!found && <div role="tablist" aria-label="Makers" className="-mx-4 mb-2 flex shrink-0 gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
              {groups.map((g) => {
                const on = g.id === shown?.id;
                return <button key={g.id} role="tab" aria-selected={on} onClick={() => setGroup(g.id)}
                  className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${on ? "border-cyan-300/70 bg-cyan-300/15 text-white" : "border-white/10 bg-white/5 text-white/70"}`}>
                  {g.label}<span className={`rounded-full px-1.5 text-[10px] ${on ? "bg-cyan-300/25" : "bg-white/10"}`}>{g.models.length}</span></button>;
              })}
            </div>}
            <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto" aria-label={found ? "Search results" : `${shown?.label ?? ""} models`}>
              {list.map((m) => <Row key={m.id} m={m} on={m.id === value} locked={isLocked(m.id)} guest={guest} showGroup={!!found} onPick={() => pick(m.id)} />)}
              {found && !found.length && <li className="py-6 text-center text-xs text-white/50">No model matches “{q.trim()}”.</li>}
            </ul>
            <p className="mt-3 shrink-0 text-[10px] leading-relaxed text-white/40">Voice mode always uses Aether-V1. A chat longer than about 8,000 tokens costs twice as much, and if no answer comes your credits go back. Aurora’s own models run AI models such as OpenAI’s gpt-oss, Google Gemini and Kimi K2, and move to another if one is busy. AI can make mistakes, so check anything important.</p>
          </div>
        </div>, document.body)}
    </>
  );
}
