"use client";

import { Banknote, CalendarClock, ChevronDown, FileWarning, Gavel, ListChecks, ShieldAlert, Users } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import type { Clause, ContractData, Severity } from "@/lib/intel/contract";
import { formatMoney } from "@/lib/intel/text";

const SEV: Record<Severity, { label: string; cls: string }> = {
  high: { label: "High risk", cls: "glow-crimson border-crimson/55 bg-crimson/10" },
  medium: { label: "Check this", cls: "border-crimson/30 bg-crimson/[0.06]" },
  low: { label: "Good to know", cls: "border-white/10 bg-white/5" },
};

export function ContractCard({ c, currency }: { c: ContractData; currency?: string | null }) {
  const riskTone = c.riskScore >= 60 ? "text-crimson" : c.riskScore >= 25 ? "text-gold" : "text-cyan";
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <Badge tone={c.docType === "notice" ? "live" : "ai"} icon={c.docType === "notice" ? FileWarning : Gavel}>
            {c.docType === "notice" ? "Notice" : "Contract"}
          </Badge>
          {c.title && <p className="mt-2 text-lg font-semibold">{c.title}</p>}
          {c.parties.length > 0 && (
            <p className="mt-1 flex items-center gap-1.5 text-xs text-white/50">
              <Users className="size-3.5" />
              {c.parties.join(" · ")}
            </p>
          )}
        </div>
        <div className="text-right" aria-label={`Risk score ${c.riskScore} out of 100`}>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-white/40">Risk</p>
          <p className={`text-3xl font-semibold tabular-nums ${riskTone}`}>{c.riskScore}</p>
          <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-white/10">
            <div className={`h-full rounded-full ${c.riskScore >= 60 ? "bg-crimson" : c.riskScore >= 25 ? "bg-gold" : "bg-cyan"}`} style={{ width: `${Math.max(4, c.riskScore)}%` }} />
          </div>
        </div>
      </div>

      <p className="rounded-2xl border border-white/10 bg-white/5 p-3 text-sm leading-relaxed text-white/80">{c.summary}</p>

      {c.redFlags.length > 0 && (
        <Section icon={ShieldAlert} title="Red flags" tone="text-crimson" count={c.redFlags.length} open>
          <ul className="space-y-2">
            {c.redFlags.map((f) => (
              <li key={f.id} className={`rounded-2xl border p-3 ${SEV[f.severity].cls}`}>
                <p className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-crimson">{f.title}</span>
                  <span className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] uppercase tracking-wider text-white/55">{SEV[f.severity].label}</span>
                </p>
                <p className="mt-1 text-sm text-white/80">{f.plain}</p>
                <Quote text={f.text} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {c.deadlines.length > 0 && (
        <Section icon={CalendarClock} title="Deadlines & dates" tone="text-gold" count={c.deadlines.length} open>
          <ul className="space-y-2">
            {c.deadlines.map((d, i) => (
              <li key={i} className="rounded-2xl border border-gold/25 bg-gold/[0.06] p-3">
                <p className="flex flex-wrap gap-2 text-sm font-semibold text-gold">
                  {d.date && <span className="tabular-nums">{d.date}</span>}
                  {d.period && <span>{d.date ? "· " : ""}within {d.period}</span>}
                  {!d.date && !d.period && <span>Timing</span>}
                </p>
                <p className="mt-1 text-sm text-white/80">{d.plain}</p>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {c.fees.length > 0 && (
        <Section icon={Banknote} title="Money terms" tone="text-gold" count={c.fees.length}>
          <ClauseList items={c.fees.map((f) => ({ ...f, head: f.amount !== null ? `${f.label}: ${formatMoney(f.amount, currency)}` : f.label }))} />
        </Section>
      )}

      {c.obligations.length > 0 && (
        <Section icon={ListChecks} title="Obligations" tone="text-cyan" count={c.obligations.length}>
          <ClauseList items={c.obligations} />
        </Section>
      )}

      <p className="text-[11px] leading-relaxed text-white/35">Found by pattern rules on this device, not by a lawyer or an online AI. Read the full document, and get advice for anything important.</p>
    </div>
  );
}

function Section({ icon: Icon, title, tone, count, open = false, children }: { icon: typeof ShieldAlert; title: string; tone: string; count: number; open?: boolean; children: React.ReactNode }) {
  const [show, setShow] = useState(open);
  return (
    <section>
      <button onClick={() => setShow(!show)} className="flex w-full items-center gap-2 py-1 text-left" aria-expanded={show}>
        <Icon className={`size-4 ${tone}`} />
        <span className="font-semibold">{title}</span>
        <span className="rounded-full bg-white/10 px-2 text-[11px] tabular-nums text-white/60">{count}</span>
        <ChevronDown className={`ml-auto size-4 text-white/40 transition ${show ? "rotate-180" : ""}`} />
      </button>
      {show && <div className="mt-2">{children}</div>}
    </section>
  );
}

function ClauseList({ items }: { items: (Clause & { head?: string })[] }) {
  return (
    <ul className="space-y-2">
      {items.map((c, i) => (
        <li key={i} className="rounded-2xl border border-white/10 bg-white/5 p-3">
          {c.head && <p className="text-sm font-semibold text-gold">{c.head}</p>}
          <p className="text-sm text-white/80">{c.plain}</p>
        </li>
      ))}
    </ul>
  );
}

function Quote({ text }: { text: string }) {
  return <p className="ocr-text mt-2 border-l-2 border-white/15 pl-3 text-xs italic text-white/45">“{text}”</p>;
}
