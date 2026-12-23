import { useCallback, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Activity, ArrowLeft, Ban, BarChart3, Coins, CreditCard, Gift, Loader2, Minus, Plus, RefreshCw, RotateCcw, Search, ShieldCheck, ThumbsDown, ThumbsUp, Unlock, Users, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { credits, ksh, planName, refreshPlans, usePlans, whenText, type PlanId } from "./plans";
import { GROUPS, groupLabel } from "./models";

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

const PLANS: PlanId[] = ["free", "lite", "pro", "ultra", "max"];
const PAID: Exclude<PlanId, "free">[] = ["lite", "pro", "ultra", "max"];

export interface Member {
  user_id: string; name: string; username: string; email: string; avatar: string | null; joined: string; admin: boolean;
  plan: PlanId; subscription_status: string; subscription_end_date: string | null; next_credit_reset: string | null;
  credits_balance: number; topup_credits: number; available: number;
  blocked: boolean; blocked_until: string | null; blocked_note: string | null;
  used_30d: number; last_used: string | null; paid_kes: number;
}
interface Stats {
  members: number; paid_members: number; users_by_plan: Record<string, number>;
  active_24h: number; messages_24h: number; credits_used_24h: number; credits_used_30d: number;
  revenue_all: number; revenue_30d: number; revenue_plans_30d: number; revenue_topups_30d: number; revenue_by_plan_30d: Record<string, number>;
  payments_30d: number; credits_by_model_30d: Record<string, number>; messages_by_model_30d: Record<string, number>;
  topup_credits_outstanding: number; blocked: number;
}
interface AdminModel { id: string; name: string; provider: string; kind: string; min_plan: PlanId; credits: number; enabled: boolean; used_30d: number; source?: "manual" | "sync"; has_key?: boolean }
interface ProviderSync { provider: string; has_key: boolean; ok: boolean; models: number; error: string | null; synced_at: string | null }
interface Payment { reference: string; user_id: string; name: string; kind: "plan" | "topup"; plan: string | null; credits: number; amount_kes: number; status: string; channel: string | null; created_at: string; paid_at: string | null }
interface Use { id: number; kind: string; model: string | null; amount: number; long: boolean; plan: string | null; refunded: boolean; note: string | null; at: string }
interface LogRow { id: number; action: string; detail: Record<string, unknown> | null; at: string; target: string | null; admin_name: string; target_name: string }

const ACTION: Record<string, string> = {
  credits_added: "changed the credits of", credits_reset: "reset the credits of", credit_plan_set: "set the plan of", model_set: "changed a model",
  blocked: "blocked", unblocked: "unblocked",
  plan_given: "gave an old plan to", plan_removed: "removed the old plan of", usage_reset: "reset the old usage of",
};
const DAYS: [number, string][] = [[7, "7 days"], [30, "30 days"], [90, "90 days"], [365, "1 year"]];
const AMOUNTS = [100, 500, 1000, 5000];
const BLOCK_DAYS: [number | null, string][] = [[1, "1 day"], [7, "7 days"], [30, "30 days"], [null, "Until I unblock"]];
const btn = "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold disabled:opacity-50";
const input = "w-full rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-sm text-white outline-none placeholder:text-white/35 focus:border-cyan-300/70";
const day = (iso: string | null) => iso ? new Date(iso).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" }) : "";
const num = (n: number) => Number(n ?? 0).toLocaleString("en-KE");

type Tab = "overview" | "members" | "payments" | "activity" | "feedback";
interface Feedback { good: number; bad: number; items: { id: number; rating: 1 | -1; model: string; question: string; answer: string; note: string; at: string; name: string }[] }

export default function Admin({ onClose }: { onClose: () => void }) {
  const { mine } = usePlans();
  const [tab, setTab] = useState<Tab>("overview");
  const [planFilter, setPlanFilter] = useState<PlanId | null>(null);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [onClose]);

  return (
    <div className="fixed inset-0 z-[96] overflow-y-auto bg-[#07061a] text-white">
      <div className="safe-area-top sticky top-0 z-10 bg-[#07061a]/90 px-3 pb-2 pt-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <button onClick={onClose} aria-label="Back" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10"><ArrowLeft className="h-4 w-4" /></button>
          <h1 className="flex items-center gap-2 text-lg font-bold"><ShieldCheck className="h-5 w-5 text-emerald-300" />Admin</h1>
        </div>
        <nav className="mt-3 flex gap-1 overflow-x-auto" role="tablist">
          {([["overview", "Overview", BarChart3], ["members", "Members", Users], ["payments", "Payments", CreditCard], ["activity", "Activity", Activity], ["feedback", "Feedback", ThumbsUp]] as const).map(([id, label, Icon]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => { if (id === "members") setPlanFilter(null); setTab(id); }}
              className={`${btn} shrink-0 ${tab === id ? "bg-gradient-to-r from-cyan-400 to-fuchsia-500 text-black" : "bg-white/10"}`}><Icon className="h-3.5 w-3.5" />{label}</button>
          ))}
        </nav>
      </div>
      <div className="mx-auto max-w-xl space-y-3 px-3 pb-10 pt-2">
        {mine && !mine.admin ? <p className="rounded-2xl bg-white/5 p-4 text-sm">Only Primegram X admins can open this.</p>
          : tab === "overview" ? <Overview onPlan={(p) => { setPlanFilter(p); setTab("members"); }} />
          : tab === "members" ? <Members plan={planFilter} onPlan={setPlanFilter} />
          : tab === "payments" ? <Payments />
          : tab === "feedback" ? <FeedbackList />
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
  const load = useCallback(async () => {
    setBusy(true); setError(null);
    try { setData(await fn()); } catch (e) { setError(e instanceof Error ? e.message : "Couldn't load that"); } finally { setBusy(false); }
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);
  return { data, setData, error, busy, load };
}

const Card = ({ children, className = "" }: { children: ReactNode; className?: string }) => <section className={`rounded-2xl bg-white/5 p-4 ${className}`}>{children}</section>;
const Loading = ({ error, retry }: { error: string | null; retry: () => void }) => error
  ? <Card><p className="text-sm text-rose-300">{error}</p><button onClick={retry} className={`${btn} mt-2 bg-white/10`}><RefreshCw className="h-3.5 w-3.5" />Try again</button></Card>
  : <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-white/60" /></div>;
const Stat = ({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) => (
  <div className="rounded-2xl bg-white/5 p-3"><p className="text-[11px] text-white/55">{label}</p><p className="text-xl font-bold">{value}</p>{sub && <p className="text-[11px] text-white/45">{sub}</p>}</div>
);
const Bar = ({ value, top }: { value: number; top: number }) => (
  <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-fuchsia-500" style={{ width: `${Math.max(0, Math.min(1, value / Math.max(1, top))) * 100}%` }} /></div>
);

function Overview({ onPlan }: { onPlan: (p: PlanId) => void }) {
  const stats = useLoad(() => call<Stats>("ai_admin_credit_stats"));
  const models = useLoad(() => call<AdminModel[]>("ai_admin_models"));
  const s = stats.data;
  if (!s) return <Loading error={stats.error} retry={stats.load} />;
  const byPlan = PLANS.map((p) => [p, Number(s.users_by_plan?.[p] ?? 0)] as const);
  const topPlan = Math.max(1, ...byPlan.map(([, n]) => n));
  const list = [...(models.data ?? [])].filter((m) => m.used_30d > 0).sort((a, b) => b.used_30d - a.used_30d).slice(0, 20);
  const topModel = Math.max(1, ...list.map((m) => m.used_30d));
  const reload = () => { void stats.load(); void models.load(); };

  return <>
    <div className="flex justify-end"><button onClick={reload} disabled={stats.busy} className={`${btn} bg-white/10`}><RefreshCw className={`h-3.5 w-3.5 ${stats.busy ? "animate-spin" : ""}`} />Refresh</button></div>
    <div className="grid grid-cols-2 gap-2">
      <Stat label="Revenue, 30 days" value={ksh(s.revenue_30d)} sub={`Plans ${ksh(s.revenue_plans_30d)} · top-ups ${ksh(s.revenue_topups_30d)}`} />
      <Stat label="Revenue, all time" value={ksh(s.revenue_all)} sub={`${num(s.payments_30d)} payment${s.payments_30d === 1 ? "" : "s"} in 30 days`} />
      <Stat label="Members" value={num(s.members)} sub={`${num(s.paid_members)} on a paid plan · ${num(s.active_24h)} active today`} />
      <Stat label="Credits used today" value={num(s.credits_used_24h)} sub={`${num(s.messages_24h)} messages · ${num(s.credits_used_30d)} in 30 days`} />
    </div>

    <Card>
      <h2 className="mb-2 text-sm font-semibold">Members by plan</h2>
      <ul className="space-y-1.5">{byPlan.map(([p, n]) => (
        <li key={p}><button onClick={() => onPlan(p)} className="w-full text-left text-xs">
          <div className="flex justify-between"><span>{planName(p)}{s.revenue_by_plan_30d?.[p] ? <span className="text-white/45"> · {ksh(s.revenue_by_plan_30d[p])} in 30 days</span> : null}</span><span className="text-white/60">{num(n)}</span></div>
          <Bar value={n} top={topPlan} />
        </button></li>
      ))}</ul>
      <p className="mt-2 text-[11px] text-white/45">{num(s.topup_credits_outstanding)} top-up credits are waiting to be used. Tap a plan to see its members.</p>
    </Card>

    <Card>
      <h2 className="text-sm font-semibold">Credits used per model, 30 days</h2>
      <p className="mb-2 text-[11px] text-white/45">The 20 most used. Refunds for failed answers are taken off.</p>
      {!models.data ? <Loading error={models.error} retry={models.load} /> : !list.length ? <p className="text-xs text-white/50">No credits used yet.</p> : <ul className="space-y-2">{list.map((m) => (
        <li key={m.id} className="text-xs">
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate">{m.name}<span className="text-white/45"> · {groupLabel(m.provider)}{s.messages_by_model_30d?.[m.id] ? ` · ${num(s.messages_by_model_30d[m.id])} messages` : ""}</span></span>
            <span className="shrink-0 text-white/70">{num(m.used_30d)}</span>
          </div>
          <Bar value={m.used_30d} top={topModel} />
        </li>
      ))}</ul>}
    </Card>

    <PickerHealthCard />

    <ModelsCard models={models} onChanged={() => void refreshPlans(true)} />

    {s.blocked > 0 && <Card><p className="text-sm"><Ban className="mr-1 inline h-4 w-4 text-rose-300" />{s.blocked} member{s.blocked === 1 ? " is" : "s are"} blocked from Aurora AI.</p></Card>}
  </>;
}

/** The model picker's models and whether each answered its last test (one short question, every 6 hours or on demand). */
function PickerHealthCard() {
  const h = useLoad(() => call<{ tested_at: string | null; models: { id: string; name: string; featured: number; min_plan: PlanId; credits: number; ok: boolean | null; ms: number | null; error: string | null }[] }>("ai_admin_model_health"));
  const [testing, setTesting] = useState(false);
  const test = async () => {
    setTesting(true);
    try {
      const { data, error } = await supabase.functions.invoke("aurora-ai-models", { body: { action: "test" } });
      if (error) {
        let msg = error.message;
        try { const b = await (error as { context?: Response }).context?.json(); if (b?.error) msg = b.error; } catch { /* keep the first message */ }
        throw new Error(msg);
      }
      const r = (data as { results?: { ok: boolean }[] }).results ?? [];
      toast.success(`${r.filter((x) => x.ok).length} of ${r.length} models answered.`);
      await h.load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "That didn't work"); }
    finally { setTesting(false); }
  };
  const list = h.data?.models ?? [];
  return (
    <Card>
      <div className="mb-1 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Model picker</h2>
        <button onClick={() => void test()} disabled={testing} className={`${btn} bg-white/10`}><RefreshCw className={`h-3.5 w-3.5 ${testing ? "animate-spin" : ""}`} />{testing ? "Testing…" : "Test them now"}</button>
      </div>
      <p className="mb-2 text-[11px] text-white/45">Each one gets one short question every 6 hours{h.data?.tested_at ? `, last ${whenText(h.data.tested_at)}` : ""}. Members don't see the result: a model that doesn't answer hands over to Aurora Auto, and their credits go back.</p>
      {!h.data ? <Loading error={h.error} retry={h.load} /> : <ul className="space-y-1 text-xs">{list.map((m) => (
        <li key={m.id} className="flex items-start gap-2">
          <span className={`mt-0.5 h-2 w-2 shrink-0 rounded-full ${m.ok === null ? "bg-white/30" : m.ok ? "bg-emerald-400" : "bg-rose-400"}`} aria-label={m.ok === null ? "Not tested" : m.ok ? "Answered" : "No answer"} />
          <span className="min-w-0 flex-1"><span>{m.featured}. {m.name}</span><span className="text-white/45"> · {planName(m.min_plan)} · {m.credits} credit{m.credits === 1 ? "" : "s"}{m.ok && m.ms ? ` · ${(m.ms / 1000).toFixed(1)}s` : ""}</span>
            {m.ok === false && m.error && <span className="block break-words text-[10px] text-rose-200/80">{m.error}</span>}</span>
        </li>
      ))}</ul>}
    </Card>
  );
}

/**
 * Every model, grouped by maker like the app's picker: switch one on or off, change its plan or credits, and read the
 * providers' lists again (aurora-ai-models). A model read from a provider starts with a plan and credits from its
 * name or price; what you set here is kept when the lists are read again.
 */
function ModelsCard({ models, onChanged }: { models: { data: AdminModel[] | null; error: string | null; load: () => Promise<void>; setData: (f: (l: AdminModel[] | null) => AdminModel[] | null) => void }; onChanged: () => void }) {
  const status = useLoad(() => call<{ finished_at: string | null; providers: ProviderSync[] }>("ai_admin_model_providers"));
  const [group, setGroup] = useState("aurora");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const all = models.data ?? [];
  const groups = [...GROUPS.map((g) => g.id), ...all.map((m) => m.provider)].filter((p, i, a) => a.indexOf(p) === i && all.some((m) => m.provider === p));
  const query = q.trim().toLowerCase();
  const shown = query ? all.filter((m) => `${m.name} ${m.id} ${groupLabel(m.provider)}`.toLowerCase().includes(query)) : all.filter((m) => m.provider === group);
  const st = status.data?.providers.find((p) => p.provider === group);
  const patch = (r: Partial<AdminModel> & { id: string }) => models.setData((l) => l?.map((x) => x.id === r.id ? { ...x, ...r } : x) ?? null);

  const save = async (m: AdminModel, what: "toggle" | "plan" | "credits", value?: string) => {
    if (what === "credits") {
      const n = Math.round(Number(value));
      if (!value || !Number.isFinite(n) || n < 0 || n > 1000 || n === m.credits) return;
    }
    if (what === "toggle" && !m.enabled && !window.confirm(`Switch ${m.name} on? Members on ${planName(m.min_plan)} and up will see it straight away.`)) return;
    setBusy(m.id);
    try {
      if (what === "plan") patch(await call<AdminModel>("ai_admin_set_model_plan", { p_model: m.id, p_plan: value }));
      else if (what === "credits") patch(await call<AdminModel>("ai_admin_set_model", { p_model: m.id, p_credits: Math.round(Number(value)) }));
      else patch(await call<AdminModel>("ai_admin_set_model", { p_model: m.id, p_enabled: !m.enabled }));
      toast.success(`${m.name} saved.`);
      onChanged();
    } catch (e) { toast.error(e instanceof Error ? e.message : "That didn't work"); }
    finally { setBusy(null); }
  };
  const refresh = async () => {
    setSyncing(true);
    try {
      const { data, error } = await supabase.functions.invoke("aurora-ai-models", { body: { action: "sync" } });
      if (error) {
        let msg = error.message;
        try { const b = await (error as { context?: Response }).context?.json(); if (b?.error) msg = b.error; } catch { /* keep the first message */ }
        throw new Error(msg);
      }
      const r = data as { providers: { provider: string; has_key: boolean; ok: boolean; models: number }[] };
      const read = r.providers.filter((p) => p.ok).map((p) => `${groupLabel(p.provider)} ${p.models}`).join(", ");
      toast.success(read ? `Read the lists: ${read}.` : "No provider list could be read.");
      await Promise.all([models.load(), status.load()]); onChanged();
    } catch (e) { toast.error(e instanceof Error ? e.message : "That didn't work"); }
    finally { setSyncing(false); }
  };

  return (
    <Card>
      <div className="mb-1 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Models</h2>
        <button onClick={() => void refresh()} disabled={syncing} className={`${btn} bg-white/10`}><RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />{syncing ? "Reading…" : "Read providers' lists"}</button>
      </div>
      <p className="mb-2 text-[11px] text-white/45">Every chat model your AI keys reach, read again every 12 hours{status.data?.finished_at ? `, last ${whenText(status.data.finished_at)}` : ""}. A model that's off is hidden from members. New ones start with a plan and credits from their name or price; your changes are kept.</p>
      {!models.data ? <Loading error={models.error} retry={models.load} /> : <>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search models" aria-label="Search models" className={`${input} mb-2`} />
        {!query && <div className="-mx-4 mb-2 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">{groups.map((g) => (
          <button key={g} onClick={() => setGroup(g)} aria-pressed={g === group}
            className={`${btn} shrink-0 ${g === group ? "bg-cyan-300/20 text-white" : "bg-white/10 text-white/70"}`}>{groupLabel(g)} {all.filter((m) => m.provider === g && m.enabled).length}/{all.filter((m) => m.provider === g).length}</button>
        ))}</div>}
        {!query && st && (!st.has_key ? <p className="mb-2 text-[11px] text-amber-200">No {groupLabel(group)} key is set on the server, so its models are hidden from members.</p>
          : !st.ok ? <p className="mb-2 text-[11px] text-amber-200">The last read of {groupLabel(group)}'s list failed{st.error ? ` (${st.error})` : ""}; its models stay as they were.</p> : null)}
        <ul className="max-h-[28rem] space-y-1.5 overflow-y-auto">{shown.map((m) => (
          <li key={m.id} className="flex items-center gap-2 text-xs">
            <span className="min-w-0 flex-1"><span className={`block truncate ${m.enabled ? "" : "text-white/45"}`}>{m.name}</span>
              <span className="block truncate text-[10px] text-white/40">{query ? `${groupLabel(m.provider)} · ` : ""}{m.source === "sync" ? "from the provider's list" : "Aurora AI's pick"}{m.has_key === false ? " · no key" : ""}</span></span>
            <select value={m.min_plan} disabled={busy === m.id} onChange={(e) => void save(m, "plan", e.target.value)} aria-label={`${m.name} plan`}
              className="shrink-0 rounded-lg border border-white/15 bg-[#0d0b24] px-1.5 py-1 text-[11px]">{PLANS.map((p) => <option key={p} value={p}>{planName(p)}</option>)}</select>
            <input key={`${m.id}-${m.credits}`} type="number" min={0} max={1000} defaultValue={m.credits} disabled={busy === m.id} aria-label={`${m.name} credits a message`}
              onBlur={(e) => void save(m, "credits", e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
              className="w-14 shrink-0 rounded-lg border border-white/15 bg-white/10 px-1.5 py-1 text-right text-[11px]" />
            <button onClick={() => void save(m, "toggle")} disabled={busy === m.id} aria-pressed={m.enabled} aria-label={`${m.name} ${m.enabled ? "on" : "off"}`}
              className={`${btn} shrink-0 px-2 py-0.5 ${m.enabled ? "bg-emerald-400/25 text-emerald-200" : "bg-white/10 text-white/60"}`}>
              {busy === m.id ? <Loader2 className="h-3 w-3 animate-spin" /> : m.enabled ? "On" : "Off"}</button>
          </li>
        ))}{!shown.length && <li className="py-4 text-center text-xs text-white/50">No model matches.</li>}</ul>
      </>}
    </Card>
  );
}

function Members({ plan, onPlan }: { plan: PlanId | null; onPlan: (p: PlanId | null) => void }) {
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Member | null>(null);
  useEffect(() => { const t = setTimeout(() => setQuery(q.trim()), 350); return () => clearTimeout(t); }, [q]);
  const { data, error, load } = useLoad(() => call<Member[]>("ai_admin_credit_users", { p_plan: plan, p_query: query, p_limit: 80 }), [plan, query]);
  return <>
    <label className="relative block">
      <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-white/40" />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, username, email or id" aria-label="Search members" className={`${input} pl-9`} />
    </label>
    <div className="flex gap-1 overflow-x-auto">
      {([null, ...PLANS] as (PlanId | null)[]).map((p) => (
        <button key={p ?? "all"} onClick={() => onPlan(p)} aria-pressed={plan === p}
          className={`${btn} shrink-0 ${plan === p ? "bg-cyan-300 text-black" : "bg-white/10"}`}>{p ? planName(p) : "All"}</button>
      ))}
    </div>
    {!data ? <Loading error={error} retry={load} />
      : !data.length ? <p className="py-6 text-center text-sm text-white/55">No members{plan ? ` on ${planName(plan)}` : ""}{query ? ` match “${query}”` : ""}.</p>
      : <ul className="space-y-1.5">{data.map((m) => (
        <li key={m.user_id}>
          <button onClick={() => setOpen(m)} className="flex w-full items-center gap-3 rounded-2xl bg-white/5 p-3 text-left active:bg-white/10">
            <Avatar m={m} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{m.name || m.username || m.email || "Member"}{m.admin && <ShieldCheck className="ml-1 inline h-3.5 w-3.5 text-emerald-300" aria-label="admin" />}</span>
              <span className="block truncate text-[11px] text-white/50">{credits(m.available)} left{m.last_used ? ` · active ${whenText(m.last_used)}` : ""}</span>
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
  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${plan === "free" ? "bg-white/10 text-white/70" : "bg-fuchsia-500/25 text-fuchsia-100"}`}>{planName(plan)}</span>
);

/** The account fields every ai_admin_* change gives back. */
interface AccountBack { plan: PlanId; credits_balance: number; topup_credits: number; available: number; until?: string | null; subscription_end_date?: string | null }

/** One member: their plan, credits and the actions an admin can take. */
function MemberSheet({ m, onClose, onChanged }: { m: Member; onClose: () => void; onChanged: (m: Member) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [amount, setAmount] = useState("500");
  const [creditNote, setCreditNote] = useState("");
  const [resetNote, setResetNote] = useState("");
  const [plan, setPlan] = useState<Exclude<PlanId, "free">>(m.plan === "free" ? "pro" : m.plan);
  const [days, setDays] = useState(30);
  const [note, setNote] = useState("");
  const [blockDays, setBlockDays] = useState<number | null>(7);
  const [reason, setReason] = useState("");
  const history = useLoad(() => call<Use[]>("ai_admin_credit_history", { p_user: m.user_id, p_limit: 20 }), [m.user_id]);
  const who = m.name || m.username || m.email || "this member";
  const n = Math.floor(Number(amount));
  const okAmount = Number.isFinite(n) && n > 0 && n <= 1_000_000;

  const act = async (key: string, fn: string, args: Record<string, unknown>, done: (r: AccountBack) => Partial<Member>, msg: (r: AccountBack) => string) => {
    setBusy(key);
    try {
      const r = (await call<AccountBack>(fn, { p_user: m.user_id, ...args })) ?? ({} as AccountBack);
      toast.success(msg(r));
      onChanged({ ...m, ...done(r) });
      void history.load();
      void refreshPlans(true); // in case it was the admin's own account
    } catch (e) { toast.error(e instanceof Error ? e.message : "That didn't work"); }
    finally { setBusy(null); }
  };
  const account = (r: AccountBack): Partial<Member> => ({
    plan: r.plan ?? m.plan, credits_balance: Number(r.credits_balance ?? m.credits_balance), topup_credits: Number(r.topup_credits ?? m.topup_credits),
    available: Number(r.available ?? m.available), subscription_end_date: r.subscription_end_date ?? r.until ?? m.subscription_end_date,
  });
  const addCredits = (sign: 1 | -1) => {
    if (!okAmount) return void toast.error("Choose 1 to 1,000,000 credits.");
    if (sign < 0 && !window.confirm(`Take up to ${credits(n)} of ${who}'s top-up credits away?`)) return;
    void act(sign > 0 ? "add" : "take", "ai_admin_add_credits", { p_credits: sign * n, p_note: creditNote.trim() },
      account, (r) => `${who} now has ${credits(Number(r.topup_credits))} in top-ups.`);
  };
  const periodName = m.plan === "free" ? "today's 50 daily credits" : `this month's ${planName(m.plan)} credits`;
  const reset = () => window.confirm(`Reset ${who}'s credits? This gives back ${periodName} now, as if the reset had just happened. Top-up credits stay as they are.`) &&
    act("reset", "ai_admin_reset_credits", { p_note: resetNote.trim() },
      account, (r) => `${who}'s credits are reset: ${num(Number(r.available))} available now.`);
  const give = () => window.confirm(`Give ${who} Aurora AI ${planName(plan)} for ${DAYS.find(([d]) => d === days)?.[1]}, free of charge? It starts now with the plan's full credits and replaces ${planName(m.plan)}.`) &&
    act("plan", "ai_admin_set_credit_plan", { p_plan: plan, p_days: days, p_note: note.trim() },
      account, () => `${who} has Aurora AI ${planName(plan)} now.`);
  const remove = () => window.confirm(`Move ${who} from ${planName(m.plan)} to Free? Their plan credits go straight away, without a refund. Top-up credits stay.`) &&
    act("remove", "ai_admin_set_credit_plan", { p_plan: "free" }, account, () => `${who} is on Free now.`);
  const block = () => window.confirm(`Block ${who} from Aurora AI ${blockDays ? `for ${blockDays} day${blockDays === 1 ? "" : "s"}` : "until you unblock them"}? They can still use Primegram X.`) &&
    act("block", "ai_admin_block", { p_reason: reason.trim(), p_days: blockDays },
      (r) => ({ blocked: true, blocked_until: r.until ?? null, blocked_note: reason.trim() || null }), () => `${who} is blocked from Aurora AI.`);
  const unblock = () => act("unblock", "ai_admin_unblock", {}, () => ({ blocked: false, blocked_until: null, blocked_note: null }), () => `${who} can use Aurora AI again.`);

  return (
    <div className="fixed inset-0 z-[110] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={`Manage ${who}`} onClick={(e) => e.stopPropagation()}
        className="safe-area-bottom max-h-[92vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-t-3xl border border-white/10 bg-[#0d0b24] p-4 text-white sm:rounded-3xl">
        <div className="flex items-start gap-3">
          <Avatar m={m} />
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-bold">{who}{m.admin && <span className="ml-1 text-xs font-semibold text-emerald-300">admin</span>}</h2>
            <p className="truncate text-[11px] text-white/55">{m.username ? `@${m.username} · ` : ""}{m.email}</p>
            <p className="text-[11px] text-white/45">Joined {day(m.joined)}{m.last_used ? ` · last message ${whenText(m.last_used)}` : " · no messages yet"}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10"><X className="h-4 w-4" /></button>
        </div>

        <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
          <div className="rounded-xl bg-white/5 p-2"><p className="text-[10px] text-white/50">Plan</p><p className="text-sm font-bold">{planName(m.plan)}</p>{m.plan !== "free" && m.subscription_end_date && <p className="text-[10px] text-white/45">to {day(m.subscription_end_date)}</p>}</div>
          <div className="rounded-xl bg-white/5 p-2"><p className="text-[10px] text-white/50">Credits left</p><p className="text-sm font-bold">{num(m.available)}</p><p className="text-[10px] text-white/45">{num(m.topup_credits)} top-up</p></div>
          <div className="rounded-xl bg-white/5 p-2"><p className="text-[10px] text-white/50">Used, 30 days</p><p className="text-sm font-bold">{num(m.used_30d)}</p><p className="text-[10px] text-white/45">credits</p></div>
          <div className="rounded-xl bg-white/5 p-2"><p className="text-[10px] text-white/50">Paid</p><p className="text-sm font-bold">{ksh(Number(m.paid_kes))}</p></div>
        </div>
        {m.admin && <p className="text-[11px] text-white/45">Admins use every model without spending credits.</p>}

        {m.blocked && (
          <div className="rounded-2xl border border-rose-400/30 bg-rose-500/10 p-3 text-sm">
            <p className="font-semibold text-rose-200">Blocked {m.blocked_until ? `until ${whenText(m.blocked_until)}` : "until unblocked"}</p>
            {m.blocked_note && <p className="text-xs text-white/70">Reason: {m.blocked_note}</p>}
            <button onClick={unblock} disabled={!!busy} className={`${btn} mt-2 bg-emerald-400 text-black`}>{busy === "unblock" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Unlock className="h-3.5 w-3.5" />}Unblock</button>
          </div>
        )}

        <section className="space-y-2 rounded-2xl bg-white/5 p-3">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Coins className="h-4 w-4 text-amber-300" />Add credits</h3>
          <p className="text-[11px] text-white/50">Added as top-up credits, which never expire. Taking away stops at 0.</p>
          <div className="flex flex-wrap gap-1.5">{AMOUNTS.map((a) => (
            <button key={a} onClick={() => setAmount(String(a))} aria-pressed={n === a} className={`${btn} ${n === a ? "bg-amber-300 text-black" : "bg-white/10"}`}>{num(a)}</button>))}</div>
          <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" aria-label="Credits" placeholder="Credits" className={input} />
          <input value={creditNote} onChange={(e) => setCreditNote(e.target.value)} maxLength={200} placeholder="Note for the log (optional), e.g. refund for an outage" className={input} />
          <div className="flex flex-wrap gap-2">
            <button onClick={() => addCredits(1)} disabled={!!busy || !okAmount} className={`${btn} bg-amber-300 text-black`}>{busy === "add" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}Add {okAmount ? num(n) : ""}</button>
            {m.topup_credits > 0 && <button onClick={() => addCredits(-1)} disabled={!!busy || !okAmount} className={`${btn} bg-white/10`}>{busy === "take" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Minus className="h-3.5 w-3.5" />}Take away</button>}
          </div>
        </section>

        <section className="space-y-2 rounded-2xl bg-white/5 p-3">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold"><RotateCcw className="h-4 w-4 text-cyan-300" />Reset credits</h3>
          <p className="text-[11px] text-white/50">{m.plan === "free" ? "Gives back today's 50 daily credits now, without waiting for midnight." : `Fills ${planName(m.plan)}'s monthly credits back up now. The next monthly reset date stays the same.`} Top-up credits aren't touched.</p>
          <input value={resetNote} onChange={(e) => setResetNote(e.target.value)} maxLength={200} placeholder="Note for the log (optional), e.g. lost credits in an outage" className={input} />
          <button onClick={reset} disabled={!!busy} className={`${btn} bg-cyan-300 text-black`}>{busy === "reset" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}Reset credits</button>
        </section>

        <section className="space-y-2 rounded-2xl bg-white/5 p-3">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Gift className="h-4 w-4 text-fuchsia-300" />Give a plan</h3>
          <p className="text-[11px] text-white/50">Free of charge. It starts now with the plan's full credits and replaces the plan they have.</p>
          <div className="flex flex-wrap gap-1.5">{PAID.map((p) => (
            <button key={p} onClick={() => setPlan(p)} aria-pressed={plan === p} className={`${btn} ${plan === p ? "bg-fuchsia-400 text-black" : "bg-white/10"}`}>{planName(p)}</button>))}</div>
          <div className="flex flex-wrap gap-1.5">{DAYS.map(([d, l]) => (
            <button key={d} onClick={() => setDays(d)} aria-pressed={days === d} className={`${btn} ${days === d ? "bg-cyan-300 text-black" : "bg-white/10"}`}>{l}</button>))}</div>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="Note for the log (optional), e.g. competition prize" className={input} />
          <div className="flex flex-wrap gap-2">
            <button onClick={give} disabled={!!busy} className={`${btn} bg-gradient-to-r from-cyan-400 to-fuchsia-500 text-black`}>{busy === "plan" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Gift className="h-3.5 w-3.5" />}Give {planName(plan)} for {DAYS.find(([d]) => d === days)?.[1]}</button>
            {m.plan !== "free" && <button onClick={remove} disabled={!!busy} className={`${btn} bg-white/10`}>{busy === "remove" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Move to Free</button>}
          </div>
        </section>

        {!m.admin ? (
          <section className="space-y-2 rounded-2xl bg-white/5 p-3">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Ban className="h-4 w-4 text-rose-300" />{m.blocked ? "Change the block" : "Block from Aurora AI"}</h3>
            <p className="text-[11px] text-white/50">They can't send Aurora anything while blocked, and see the reason. Their Primegram X account isn't affected.</p>
            <div className="flex flex-wrap gap-1.5">{BLOCK_DAYS.map(([d, l]) => (
              <button key={l} onClick={() => setBlockDays(d)} aria-pressed={blockDays === d} className={`${btn} ${blockDays === d ? "bg-rose-300 text-black" : "bg-white/10"}`}>{l}</button>))}</div>
            <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Reason they will see (optional)" className={input} />
            <button onClick={block} disabled={!!busy} className={`${btn} bg-rose-500 text-white`}>{busy === "block" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Ban className="h-3.5 w-3.5" />}{m.blocked ? "Update block" : "Block"}</button>
          </section>
        ) : <p className="text-[11px] text-white/45">Admins can't be blocked.</p>}

        <section className="space-y-1.5 rounded-2xl bg-white/5 p-3">
          <h3 className="text-sm font-semibold">Recent credits</h3>
          {!history.data ? <Loading error={history.error} retry={history.load} />
            : !history.data.length ? <p className="text-xs text-white/55">No credit use yet.</p>
            : <ul className="space-y-1">{history.data.map((u) => (
              <li key={u.id} className="flex justify-between gap-2 text-xs">
                <span className="min-w-0 truncate">{creditLabel(u)}<span className="text-white/45"> · {whenText(u.at)}</span></span>
                <span className={`shrink-0 font-semibold ${u.amount < 0 ? "text-white/80" : "text-emerald-300"}`}>{u.amount > 0 ? "+" : ""}{num(u.amount)}</span>
              </li>
            ))}</ul>}
        </section>
        <p className="select-all break-all text-[10px] text-white/30">{m.user_id}</p>
      </div>
    </div>
  );
}

function creditLabel(u: Use): string {
  switch (u.kind) {
    case "charge": return `${u.model ?? "Message"}${u.long ? " (long chat)" : ""}${u.refunded ? ", refunded" : ""}`;
    case "refund": return `Refund${u.model ? ` for ${u.model}` : ""}`;
    case "plan": return `${planName(u.plan ?? "")} credits`;
    case "reset": return "Monthly credits";
    case "expire": return "Plan credits ended";
    case "topup": return "Top-up";
    case "admin": return u.note ? `Admin: ${u.note}` : "Admin change";
    default: return u.kind;
  }
}

function Payments() {
  const [status, setStatus] = useState<string | null>(null);
  const { data, error, load } = useLoad(() => call<Payment[]>("ai_admin_credit_payments", { p_limit: 100, p_status: status }), [status]);
  return <>
    <div className="flex gap-1 overflow-x-auto">
      {([[null, "All"], ["paid", "Paid"], ["pending", "Pending"], ["failed", "Failed"], ["abandoned", "Abandoned"]] as [string | null, string][]).map(([s, l]) => (
        <button key={l} onClick={() => setStatus(s)} aria-pressed={status === s} className={`${btn} shrink-0 ${status === s ? "bg-cyan-300 text-black" : "bg-white/10"}`}>{l}</button>
      ))}
    </div>
    {!data ? <Loading error={error} retry={load} />
      : !data.length ? <p className="py-6 text-center text-sm text-white/55">No {status ?? ""} payments yet.</p>
      : <ul className="space-y-1.5">{data.map((p) => (
        <li key={p.reference} className="flex items-center gap-3 rounded-2xl bg-white/5 p-3">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">{p.name || "Member"}</span>
            <span className="block truncate text-[11px] text-white/50">{p.kind === "plan" ? `${planName(p.plan ?? "")} plan` : `Top-up, ${credits(p.credits)}`} · {whenText(p.paid_at ?? p.created_at)}{p.channel ? ` · ${p.channel.replace(/_/g, " ")}` : ""}</span>
            <span className="block truncate text-[10px] text-white/35">{p.reference}</span>
          </span>
          <span className="shrink-0 text-right">
            <span className="block text-sm font-bold">{ksh(Number(p.amount_kes))}</span>
            <span className={`text-[10px] font-bold ${p.status === "paid" ? "text-emerald-300" : p.status === "pending" ? "text-amber-300" : "text-rose-300"}`}>{p.status}</span>
          </span>
        </li>
      ))}</ul>}
  </>;
}

function Log() {
  const { data, error, load } = useLoad(() => call<LogRow[]>("ai_admin_activity", { p_limit: 100 }));
  if (!data) return <Loading error={error} retry={load} />;
  if (!data.length) return <p className="py-6 text-center text-sm text-white/55">Nothing yet. Every credit change, plan given, block and model switch shows up here.</p>;
  return <ul className="space-y-1.5">{data.map((l) => {
    const d = l.detail ?? {};
    const extra = l.action === "credits_added" ? ` (${Number(d.credits) > 0 ? "+" : ""}${num(Number(d.credits))} credits)`
      : l.action === "credit_plan_set" ? (d.plan === "free" ? " to Free" : ` to ${planName(String(d.plan))} for ${d.days} days`)
      : l.action === "model_set" ? `: ${String(d.model)} ${d.enabled ? "on" : "off"}, ${d.credits} credits`
      : l.action === "blocked" ? (d.until ? ` until ${whenText(String(d.until))}` : " until unblocked") : "";
    const why = (d.note ?? d.reason) as string | undefined;
    return <li key={l.id} className="rounded-2xl bg-white/5 p-3 text-sm">
      <p><b>{l.admin_name || "An admin"}</b> {ACTION[l.action] ?? l.action}{l.target ? <> <b>{l.target_name || "a member"}</b></> : null}{extra}</p>
      {why && <p className="text-xs text-white/60">“{why}”</p>}
      <p className="text-[11px] text-white/45">{whenText(l.at)}</p>
    </li>;
  })}</ul>;
}

/** Good and Bad on Aurora's answers, newest first, with the start of the question and answer. */
function FeedbackList() {
  const { data, error, load } = useLoad(() => call<Feedback>("ai_admin_feedback", { p_limit: 100 }));
  const [only, setOnly] = useState<0 | 1 | -1>(0);
  if (!data) return <Loading error={error} retry={load} />;
  const items = data.items.filter((f) => !only || f.rating === only);
  return <>
    <div className="grid grid-cols-2 gap-2">
      <button onClick={() => setOnly(only === 1 ? 0 : 1)} aria-pressed={only === 1} className={`rounded-2xl p-3 text-left ${only === 1 ? "bg-emerald-400/20" : "bg-white/5"}`}><p className="flex items-center gap-1 text-[11px] text-white/55"><ThumbsUp className="h-3 w-3" />Good, 30 days</p><p className="text-xl font-bold">{num(data.good)}</p></button>
      <button onClick={() => setOnly(only === -1 ? 0 : -1)} aria-pressed={only === -1} className={`rounded-2xl p-3 text-left ${only === -1 ? "bg-rose-400/20" : "bg-white/5"}`}><p className="flex items-center gap-1 text-[11px] text-white/55"><ThumbsDown className="h-3 w-3" />Bad, 30 days</p><p className="text-xl font-bold">{num(data.bad)}</p></button>
    </div>
    {!items.length ? <p className="py-6 text-center text-sm text-white/55">No ratings yet. Members rate answers with the thumbs under each one.</p>
      : <ul className="space-y-1.5">{items.map((f) => (
        <li key={f.id} className="rounded-2xl bg-white/5 p-3 text-sm">
          <p className="flex items-center gap-1.5">{f.rating === 1 ? <ThumbsUp className="h-3.5 w-3.5 text-emerald-300" /> : <ThumbsDown className="h-3.5 w-3.5 text-rose-300" />}<b>{f.name || "A member"}</b><span className="text-white/50">· {f.model || "Aurora"}</span></p>
          {f.question && <p className="mt-1 line-clamp-2 text-xs text-white/70">Q: {f.question}</p>}
          {f.answer && <p className="mt-0.5 line-clamp-3 text-xs text-white/50">A: {f.answer}</p>}
          {f.note && <p className="mt-0.5 text-xs text-white/70">“{f.note}”</p>}
          <p className="mt-1 text-[11px] text-white/45">{whenText(f.at)}</p>
        </li>))}</ul>}
  </>;
}
