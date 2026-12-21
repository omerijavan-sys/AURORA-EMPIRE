import { useCallback, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Activity, ArrowLeft, Ban, BarChart3, CreditCard, Gift, Loader2, RefreshCw, RotateCcw, Search, ShieldCheck, Unlock, Users, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { modelInfo } from "./models";
import { ksh, refreshPlans, usePlans, whenText } from "./plans";
/** The older plans (step 5 moves this screen to credits). */
type PlanId = "free" | "premium" | "pro" | "ultra";

/**
 * Aurora AI's admin panel, for Primegram X admins only. Every action runs in the database (ai_admin_* functions),
 * which checks the admin role itself and keeps a log, so this screen holds no power of its own.
 */
const rpc = supabase.rpc.bind(supabase) as unknown as (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
async function call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await rpc(fn, args);
  if (error) throw new Error(/admins only/i.test(error.message) ? "Only Primegram X admins can do that." : error.message);
  return data as T;
}

export interface Member {
  user_id: string; name: string; username: string; email: string; avatar: string | null; joined: string; admin: boolean;
  plan: PlanId; until: string | null; blocked: boolean; blocked_until: string | null; blocked_note: string | null;
  used_24h: number; last_used: string | null; paid_kes: number;
}
interface Stats {
  members: number; active_24h: number; questions_24h: number; questions_7d: number; by_model_7d: Record<string, number>;
  plans: Record<string, number>; revenue_30d: number; revenue_all: number; payments_30d: number; blocked: number; guest_questions_24h: number;
}
interface Payment { reference: string; user_id: string; name: string; plan: PlanId; amount_kes: number; status: string; created_at: string; paid_at: string | null }
interface LogRow { id: number; action: string; detail: Record<string, unknown> | null; at: string; target: string | null; admin_name: string; target_name: string }

const PLAN_LABEL: Record<string, string> = { free: "Free", premium: "Premium", pro: "Pro", ultra: "Ultra" };
const ACTION: Record<string, string> = { plan_given: "gave a plan to", plan_removed: "removed the plan of", blocked: "blocked", unblocked: "unblocked", usage_reset: "reset the usage of" };
const DAYS: [number, string][] = [[7, "7 days"], [30, "30 days"], [90, "90 days"], [365, "1 year"]];
const BLOCK_DAYS: [number | null, string][] = [[1, "1 day"], [7, "7 days"], [30, "30 days"], [null, "Until I unblock"]];
const btn = "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold disabled:opacity-50";
const input = "w-full rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-sm text-white outline-none placeholder:text-white/35 focus:border-cyan-300/70";
const day = (iso: string | null) => iso ? new Date(iso).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" }) : "";

type Tab = "overview" | "members" | "payments" | "activity";

export default function Admin({ onClose }: { onClose: () => void }) {
  const { mine } = usePlans();
  const [tab, setTab] = useState<Tab>("overview");
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [onClose]);

  return (
    <div className="fixed inset-0 z-[96] overflow-y-auto bg-[#07061a] text-white">
      <div className="safe-area-top sticky top-0 z-10 bg-[#07061a]/90 px-3 pb-2 pt-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <button onClick={onClose} aria-label="Back" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10"><ArrowLeft className="h-4 w-4" /></button>
          <h1 className="flex items-center gap-2 text-lg font-bold"><ShieldCheck className="h-5 w-5 text-emerald-300" />Admin</h1>
        </div>
        <nav className="mt-3 flex gap-1 overflow-x-auto" role="tablist">
          {([["overview", "Overview", BarChart3], ["members", "Members", Users], ["payments", "Payments", CreditCard], ["activity", "Activity", Activity]] as const).map(([id, label, Icon]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
              className={`${btn} shrink-0 ${tab === id ? "bg-gradient-to-r from-cyan-400 to-fuchsia-500 text-black" : "bg-white/10"}`}><Icon className="h-3.5 w-3.5" />{label}</button>
          ))}
        </nav>
      </div>
      <div className="mx-auto max-w-xl space-y-3 px-3 pb-10 pt-2">
        {mine && !mine.admin ? <p className="rounded-2xl bg-white/5 p-4 text-sm">Only Primegram X admins can open this.</p>
          : tab === "overview" ? <Overview onMembers={() => setTab("members")} />
          : tab === "members" ? <Members />
          : tab === "payments" ? <Payments />
          : <Log />}
      </div>
    </div>
  );
}

/** Loads something from the server, with a reload. */
function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(async () => {
    setBusy(true); setError(null);
    try { setData(await fn()); } catch (e) { setError(e instanceof Error ? e.message : "Couldn't load that"); } finally { setBusy(false); }
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);
  return { data, error, busy, load };
}

const Card = ({ children, className = "" }: { children: ReactNode; className?: string }) => <section className={`rounded-2xl bg-white/5 p-4 ${className}`}>{children}</section>;
const Loading = ({ error, retry }: { error: string | null; retry: () => void }) => error
  ? <Card><p className="text-sm text-rose-300">{error}</p><button onClick={retry} className={`${btn} mt-2 bg-white/10`}><RefreshCw className="h-3.5 w-3.5" />Try again</button></Card>
  : <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-white/60" /></div>;
const Stat = ({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) => (
  <div className="rounded-2xl bg-white/5 p-3"><p className="text-[11px] text-white/55">{label}</p><p className="text-xl font-bold">{value}</p>{sub && <p className="text-[11px] text-white/45">{sub}</p>}</div>
);

function Overview({ onMembers }: { onMembers: () => void }) {
  const { data: s, error, busy, load } = useLoad(() => call<Stats>("ai_admin_stats"));
  if (!s) return <Loading error={error} retry={load} />;
  const models = Object.entries(s.by_model_7d ?? {}).sort((a, b) => b[1] - a[1]);
  const top = Math.max(1, ...models.map(([, n]) => n));
  const paying = Object.values(s.plans ?? {}).reduce((a, b) => a + b, 0);
  return <>
    <div className="flex justify-end"><button onClick={load} disabled={busy} className={`${btn} bg-white/10`}><RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />Refresh</button></div>
    <div className="grid grid-cols-2 gap-2">
      <Stat label="Members" value={s.members.toLocaleString()} sub={`${s.active_24h.toLocaleString()} used Aurora today`} />
      <Stat label="Questions today" value={s.questions_24h.toLocaleString()} sub={`${s.questions_7d.toLocaleString()} this week · ${s.guest_questions_24h.toLocaleString()} from guests today`} />
      <Stat label="Revenue, 30 days" value={ksh(s.revenue_30d)} sub={`${s.payments_30d} payment${s.payments_30d === 1 ? "" : "s"} · ${ksh(s.revenue_all)} in all`} />
      <Stat label="On a plan" value={paying.toLocaleString()} sub={(["premium", "pro", "ultra"] as const).map((p) => `${PLAN_LABEL[p]} ${s.plans?.[p] ?? 0}`).join(" · ")} />
    </div>
    <Card>
      <h2 className="mb-2 text-sm font-semibold">Questions by model, last 7 days</h2>
      {models.length ? <ul className="space-y-1.5">{models.map(([m, n]) => (
        <li key={m} className="text-xs"><div className="flex justify-between"><span>{modelInfo(m).name}</span><span className="text-white/60">{n.toLocaleString()}</span></div>
          <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-fuchsia-500" style={{ width: `${(n / top) * 100}%` }} /></div></li>
      ))}</ul> : <p className="text-xs text-white/55">No questions from members this week yet.</p>}
    </Card>
    {s.blocked > 0 && <Card><p className="text-sm"><Ban className="mr-1 inline h-4 w-4 text-rose-300" />{s.blocked} member{s.blocked === 1 ? " is" : "s are"} blocked from Aurora AI.</p>
      <button onClick={onMembers} className={`${btn} mt-2 bg-white/10`}>See members</button></Card>}
  </>;
}

function Members() {
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Member | null>(null);
  useEffect(() => { const t = setTimeout(() => setQuery(q.trim()), 350); return () => clearTimeout(t); }, [q]);
  const { data, error, load } = useLoad(() => call<Member[]>("ai_admin_users", { p_query: query, p_limit: 60 }), [query]);
  return <>
    <label className="relative block">
      <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-white/40" />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, username, email or id" aria-label="Search members" className={`${input} pl-9`} />
    </label>
    {!data ? <Loading error={error} retry={load} />
      : !data.length ? <p className="py-6 text-center text-sm text-white/55">No members match “{query}”.</p>
      : <ul className="space-y-1.5">{data.map((m) => (
        <li key={m.user_id}>
          <button onClick={() => setOpen(m)} className="flex w-full items-center gap-3 rounded-2xl bg-white/5 p-3 text-left active:bg-white/10">
            <Avatar m={m} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{m.name || m.username || m.email || "Member"}{m.admin && <ShieldCheck className="ml-1 inline h-3.5 w-3.5 text-emerald-300" aria-label="admin" />}</span>
              <span className="block truncate text-[11px] text-white/50">{m.username ? `@${m.username} · ` : ""}{m.email}</span>
            </span>
            <span className="flex shrink-0 flex-col items-end gap-1">
              <PlanTag plan={m.plan} />
              {m.blocked && <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold text-rose-200">Blocked</span>}
            </span>
          </button>
        </li>
      ))}</ul>}
    {open && <MemberSheet m={open} onClose={() => setOpen(null)} onChanged={(m) => { setOpen(m); void load(); }} />}
  </>;
}

const Avatar = ({ m }: { m: Member }) => m.avatar
  ? <img src={m.avatar} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" />
  : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-sm font-bold">{(m.name || m.username || m.email || "?")[0]?.toUpperCase()}</span>;
const PlanTag = ({ plan }: { plan: string }) => (
  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${plan === "free" ? "bg-white/10 text-white/70" : "bg-fuchsia-500/25 text-fuchsia-100"}`}>{PLAN_LABEL[plan] ?? plan}</span>
);

/** One member: their plan, usage and the actions an admin can take. */
function MemberSheet({ m, onClose, onChanged }: { m: Member; onClose: () => void; onChanged: (m: Member) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [plan, setPlan] = useState<PlanId>(m.plan === "free" ? "premium" : m.plan);
  const [days, setDays] = useState(30);
  const [note, setNote] = useState("");
  const [blockDays, setBlockDays] = useState<number | null>(7);
  const [reason, setReason] = useState("");
  const who = m.name || m.username || m.email || "this member";

  const act = async (key: string, fn: string, args: Record<string, unknown>, done: (r: Record<string, unknown>) => Partial<Member>, msg: (r: Record<string, unknown>) => string) => {
    setBusy(key);
    try {
      const r = (await call<Record<string, unknown>>(fn, { p_user: m.user_id, ...args })) ?? {};
      toast.success(msg(r));
      onChanged({ ...m, ...done(r) });
      void refreshPlans(true); // in case it was the admin's own account
    } catch (e) { toast.error(e instanceof Error ? e.message : "That didn't work"); }
    finally { setBusy(null); }
  };
  const give = () => act("plan", "ai_admin_set_plan", { p_plan: plan, p_days: days, p_note: note.trim() || null },
    (r) => ({ plan, until: (r.until as string) ?? null }), (r) => `${who} has Aurora AI ${PLAN_LABEL[plan]} until ${day((r.until as string) ?? null)}.`);
  const remove = () => window.confirm(`Remove ${who}'s ${PLAN_LABEL[m.plan]} plan? They go back to Free straight away, without a refund.`) &&
    act("remove", "ai_admin_set_plan", { p_plan: "free" }, () => ({ plan: "free", until: null }), () => `${who} is back on Free.`);
  const block = () => window.confirm(`Block ${who} from Aurora AI ${blockDays ? `for ${blockDays} day${blockDays === 1 ? "" : "s"}` : "until you unblock them"}? They can still use Primegram X.`) &&
    act("block", "ai_admin_block", { p_reason: reason.trim() || null, p_days: blockDays },
      (r) => ({ blocked: true, blocked_until: (r.until as string) ?? null, blocked_note: reason.trim() || null }), () => `${who} is blocked from Aurora AI.`);
  const unblock = () => act("unblock", "ai_admin_unblock", {}, () => ({ blocked: false, blocked_until: null, blocked_note: null }), () => `${who} can use Aurora AI again.`);
  const reset = () => window.confirm(`Clear ${who}'s usage, so their plan's full allowance is available again now?`) &&
    act("reset", "ai_admin_reset_usage", {}, () => ({ used_24h: 0 }), (r) => `Usage cleared (${Number(r.cleared ?? 0)} question${Number(r.cleared) === 1 ? "" : "s"}).`);

  return (
    <div className="fixed inset-0 z-[110] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={`Manage ${who}`} onClick={(e) => e.stopPropagation()}
        className="safe-area-bottom max-h-[92vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-t-3xl border border-white/10 bg-[#0d0b24] p-4 text-white sm:rounded-3xl">
        <div className="flex items-start gap-3">
          <Avatar m={m} />
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-bold">{who}{m.admin && <span className="ml-1 text-xs font-semibold text-emerald-300">admin</span>}</h2>
            <p className="truncate text-[11px] text-white/55">{m.username ? `@${m.username} · ` : ""}{m.email}</p>
            <p className="text-[11px] text-white/45">Joined {day(m.joined)}{m.last_used ? ` · last asked ${whenText(m.last_used)}` : " · hasn't asked yet"}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10"><X className="h-4 w-4" /></button>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-white/5 p-2"><p className="text-[10px] text-white/50">Plan</p><p className="text-sm font-bold">{PLAN_LABEL[m.plan]}</p>{m.until && <p className="text-[10px] text-white/45">to {day(m.until)}</p>}</div>
          <div className="rounded-xl bg-white/5 p-2"><p className="text-[10px] text-white/50">Used, 24 h</p><p className="text-sm font-bold">{Number(m.used_24h).toLocaleString()}</p><p className="text-[10px] text-white/45">units</p></div>
          <div className="rounded-xl bg-white/5 p-2"><p className="text-[10px] text-white/50">Paid</p><p className="text-sm font-bold">{ksh(Number(m.paid_kes))}</p></div>
        </div>

        {m.blocked && (
          <div className="rounded-2xl border border-rose-400/30 bg-rose-500/10 p-3 text-sm">
            <p className="font-semibold text-rose-200">Blocked {m.blocked_until ? `until ${whenText(m.blocked_until)}` : "until unblocked"}</p>
            {m.blocked_note && <p className="text-xs text-white/70">Reason: {m.blocked_note}</p>}
            <button onClick={unblock} disabled={!!busy} className={`${btn} mt-2 bg-emerald-400 text-black`}>{busy === "unblock" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Unlock className="h-3.5 w-3.5" />}Unblock</button>
          </div>
        )}

        <section className="space-y-2 rounded-2xl bg-white/5 p-3">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Gift className="h-4 w-4 text-fuchsia-300" />Give a plan</h3>
          <p className="text-[11px] text-white/50">Free of charge. Giving the plan they already have adds the days to it.</p>
          <div className="flex flex-wrap gap-1.5">{(["premium", "pro", "ultra"] as const).map((p) => (
            <button key={p} onClick={() => setPlan(p)} aria-pressed={plan === p} className={`${btn} ${plan === p ? "bg-fuchsia-400 text-black" : "bg-white/10"}`}>{PLAN_LABEL[p]}</button>))}</div>
          <div className="flex flex-wrap gap-1.5">{DAYS.map(([d, l]) => (
            <button key={d} onClick={() => setDays(d)} aria-pressed={days === d} className={`${btn} ${days === d ? "bg-cyan-300 text-black" : "bg-white/10"}`}>{l}</button>))}</div>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="Note for the log (optional), e.g. competition prize" className={input} />
          <div className="flex flex-wrap gap-2">
            <button onClick={give} disabled={!!busy} className={`${btn} bg-gradient-to-r from-cyan-400 to-fuchsia-500 text-black`}>{busy === "plan" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Gift className="h-3.5 w-3.5" />}Give {PLAN_LABEL[plan]} for {DAYS.find(([d]) => d === days)?.[1]}</button>
            {m.plan !== "free" && !m.admin && <button onClick={remove} disabled={!!busy} className={`${btn} bg-white/10`}>{busy === "remove" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Remove plan</button>}
          </div>
        </section>

        <section className="space-y-2 rounded-2xl bg-white/5 p-3">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold"><RotateCcw className="h-4 w-4 text-cyan-300" />Usage</h3>
          <p className="text-[11px] text-white/50">Clears what they've used, so their full allowance is available again now.</p>
          <button onClick={reset} disabled={!!busy} className={`${btn} bg-white/10`}>{busy === "reset" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}Reset usage</button>
        </section>

        {!m.admin ? (
          <section className="space-y-2 rounded-2xl bg-white/5 p-3">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Ban className="h-4 w-4 text-rose-300" />{m.blocked ? "Change the block" : "Block from Aurora AI"}</h3>
            <p className="text-[11px] text-white/50">They can't ask Aurora anything while blocked, and see the reason. Their Primegram X account isn't affected.</p>
            <div className="flex flex-wrap gap-1.5">{BLOCK_DAYS.map(([d, l]) => (
              <button key={l} onClick={() => setBlockDays(d)} aria-pressed={blockDays === d} className={`${btn} ${blockDays === d ? "bg-rose-300 text-black" : "bg-white/10"}`}>{l}</button>))}</div>
            <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Reason they will see (optional)" className={input} />
            <button onClick={block} disabled={!!busy} className={`${btn} bg-rose-500 text-white`}>{busy === "block" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Ban className="h-3.5 w-3.5" />}{m.blocked ? "Update block" : "Block"}</button>
          </section>
        ) : <p className="text-[11px] text-white/45">Admins can't be blocked.</p>}
        <p className="select-all break-all text-[10px] text-white/30">{m.user_id}</p>
      </div>
    </div>
  );
}

function Payments() {
  const { data, error, load } = useLoad(() => call<Payment[]>("ai_admin_payments", { p_limit: 100 }));
  if (!data) return <Loading error={error} retry={load} />;
  if (!data.length) return <p className="py-6 text-center text-sm text-white/55">No plan payments yet.</p>;
  return <ul className="space-y-1.5">{data.map((p) => (
    <li key={p.reference} className="flex items-center gap-3 rounded-2xl bg-white/5 p-3">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{p.name || "Member"}</span>
        <span className="block truncate text-[11px] text-white/50">{PLAN_LABEL[p.plan] ?? p.plan} · {whenText(p.paid_at ?? p.created_at)} · {p.reference}</span>
      </span>
      <span className="shrink-0 text-right">
        <span className="block text-sm font-bold">{ksh(Number(p.amount_kes))}</span>
        <span className={`text-[10px] font-bold ${p.status === "paid" ? "text-emerald-300" : p.status === "pending" ? "text-amber-300" : "text-rose-300"}`}>{p.status}</span>
      </span>
    </li>
  ))}</ul>;
}

function Log() {
  const { data, error, load } = useLoad(() => call<LogRow[]>("ai_admin_activity", { p_limit: 100 }));
  if (!data) return <Loading error={error} retry={load} />;
  if (!data.length) return <p className="py-6 text-center text-sm text-white/55">Nothing yet. Every plan given, block and reset shows up here.</p>;
  return <ul className="space-y-1.5">{data.map((l) => {
    const d = l.detail ?? {};
    const extra = l.action === "plan_given" ? ` ${PLAN_LABEL[String(d.plan)] ?? d.plan} for ${d.days} days` : l.action === "blocked" ? (d.until ? ` until ${whenText(String(d.until))}` : " until unblocked") : "";
    const why = (d.note ?? d.reason) as string | undefined;
    return <li key={l.id} className="rounded-2xl bg-white/5 p-3 text-sm">
      <p><b>{l.admin_name || "An admin"}</b> {ACTION[l.action] ?? l.action} <b>{l.target_name || "a member"}</b>{extra}</p>
      {why && <p className="text-xs text-white/60">“{why}”</p>}
      <p className="text-[11px] text-white/45">{whenText(l.at)}</p>
    </li>;
  })}</ul>;
}
