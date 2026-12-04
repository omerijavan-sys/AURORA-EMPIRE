import type { Goal, Settings, Transaction } from '../types';

const DAY = 86_400_000;

export const isInflow = (t: Transaction) => t.type === 'Inflow';

export function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export interface Totals {
  inflow: number;
  outflow: number;
  fees: number;
  net: number;
  count: number;
}

export function totals(txs: Transaction[]): Totals {
  let inflow = 0;
  let outflow = 0;
  let fees = 0;
  for (const t of txs) {
    if (isInflow(t)) inflow += t.amount;
    else outflow += t.amount;
    fees += t.cost;
  }
  return { inflow, outflow, fees, net: inflow - outflow - fees, count: txs.length };
}

export function inRange(txs: Transaction[], from: Date, to: Date = new Date()): Transaction[] {
  const a = from.getTime();
  const b = to.getTime();
  return txs.filter((t) => {
    const x = new Date(t.date).getTime();
    return x >= a && x <= b;
  });
}

export interface DayFlow {
  key: string;
  label: string;
  inflow: number;
  outflow: number;
}

export function dailyFlow(txs: Transaction[], days = 7, now = new Date()): DayFlow[] {
  const today = startOfDay(now);
  const buckets: DayFlow[] = [];
  const index = new Map<number, DayFlow>();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today.getTime() - i * DAY);
    const b: DayFlow = {
      key: d.toISOString(),
      label: i === 0 ? 'Today' : d.toLocaleDateString('en-KE', { weekday: 'short' }),
      inflow: 0,
      outflow: 0,
    };
    buckets.push(b);
    index.set(startOfDay(d).getTime(), b);
  }
  for (const t of txs) {
    const b = index.get(startOfDay(new Date(t.date)).getTime());
    if (!b) continue;
    if (isInflow(t)) b.inflow += t.amount;
    else b.outflow += t.amount + t.cost;
  }
  return buckets;
}

export interface CategorySpend {
  category: string;
  amount: number;
  count: number;
  share: number;
}

export function topCategories(txs: Transaction[], limit = 5): CategorySpend[] {
  const map = new Map<string, { amount: number; count: number }>();
  let total = 0;
  for (const t of txs) {
    if (isInflow(t)) continue;
    const v = t.amount + t.cost;
    total += v;
    const cur = map.get(t.category) ?? { amount: 0, count: 0 };
    cur.amount += v;
    cur.count += 1;
    map.set(t.category, cur);
  }
  return [...map.entries()]
    .map(([category, v]) => ({ category, ...v, share: total ? v.amount / total : 0 }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, limit);
}

/** Most recent M-Pesa balance reported by an SMS, if any. */
export function latestMpesaBalance(txs: Transaction[]): { amount: number; date: string } | null {
  let best: Transaction | null = null;
  for (const t of txs) {
    if (t.balanceAfter === undefined) continue;
    if (!best || t.date > best.date) best = t;
  }
  return best ? { amount: best.balanceAfter!, date: best.date } : null;
}

export function lockedInJars(goals: Goal[]): number {
  return goals.reduce((s, g) => s + g.saved, 0);
}

export interface Runway {
  cash: number;
  cashSource: 'manual' | 'mpesa' | 'net';
  locked: number;
  liquid: number;
  dailyBurn: number;
  dailyIncome: number;
  netDaily: number;
  runwayDays: number; // Infinity when burn is 0
  runoutDate: Date | null;
  windowDays: number;
}

export function computeRunway(txs: Transaction[], goals: Goal[], settings: Settings, now = new Date()): Runway {
  const windowDays = settings.burnWindow;
  const from = new Date(startOfDay(now).getTime() - (windowDays - 1) * DAY);
  const t = totals(inRange(txs, from, now));
  const dailyBurn = (t.outflow + t.fees) / windowDays;
  const dailyIncome = t.inflow / windowDays;

  const mpesa = latestMpesaBalance(txs);
  let cash: number;
  let cashSource: Runway['cashSource'];
  if (settings.cashOverride !== null) {
    cash = settings.cashOverride;
    cashSource = 'manual';
  } else if (mpesa) {
    cash = mpesa.amount;
    cashSource = 'mpesa';
  } else {
    cash = totals(txs).net;
    cashSource = 'net';
  }
  const locked = lockedInJars(goals);
  // M-Pesa balance doesn't include money already moved into jars; a manual figure might. Keep jars separate.
  const liquid = Math.max(0, cash);
  const runwayDays = dailyBurn > 0 ? liquid / dailyBurn : Infinity;
  const runoutDate = Number.isFinite(runwayDays) ? new Date(now.getTime() + runwayDays * DAY) : null;
  return { cash, cashSource, locked, liquid, dailyBurn, dailyIncome, netDaily: dailyIncome - dailyBurn, runwayDays, runoutDate, windowDays };
}
