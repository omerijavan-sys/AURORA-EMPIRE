import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getRepository } from '../services/storage';
import { stkPushAndWait, type StkStatusResult } from '../services/mpesaDaraja';
import type { ParsedTransaction } from '../utils/mpesaParser';
import { DEFAULT_SETTINGS, type Contribution, type Goal, type Settings, type Transaction } from '../types';
import { uid } from '../utils/format';

export type Notify = (message: string, tone?: 'success' | 'error' | 'info') => void;

export function useVault(notify: Notify) {
  const repo = useMemo(() => getRepository(), []);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const goalsRef = useRef(goals);
  goalsRef.current = goals;

  const run = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
      try {
        return await fn();
      } catch (e) {
        notify((e as Error).message || 'Something went wrong', 'error');
        return undefined;
      }
    },
    [notify],
  );

  const reloadTx = useCallback(async () => setTransactions(await repo.getTransactions()), [repo]);

  useEffect(() => {
    run(async () => {
      const [t, g, s] = await Promise.all([repo.getTransactions(), repo.getGoals(), repo.getSettings()]);
      setTransactions(t);
      setGoals(g);
      setSettings(s);
    }).finally(() => setLoading(false));
  }, [repo, run]);

  const persistGoal = useCallback(
    async (goal: Goal) => {
      setGoals((gs) => (gs.some((g) => g.id === goal.id) ? gs.map((g) => (g.id === goal.id ? goal : g)) : [...gs, goal]));
      await repo.saveGoal(goal);
    },
    [repo],
  );

  /** STK Push into a jar. Records a pending contribution, then settles it. */
  const contribute = useCallback(
    async (goalId: string, amount: number, method: Contribution['method'] = 'stk', onUpdate?: (s: StkStatusResult) => void) => {
      const goal = goalsRef.current.find((g) => g.id === goalId);
      if (!goal) return false;
      const contribution: Contribution = { id: uid(), amount, date: new Date().toISOString(), reference: '', method, status: 'pending' };
      const result = await run(() =>
        stkPushAndWait({ phone: settings.phone, amount, accountReference: goal.name, transactionDesc: 'Goal Lock' }, onUpdate),
      );
      if (!result) return false;
      const latest = goalsRef.current.find((g) => g.id === goalId) ?? goal;
      const ok = result.status === 'success';
      const settled: Contribution = { ...contribution, status: ok ? 'success' : 'failed', reference: result.mpesaReceipt ?? result.checkoutRequestId };
      await run(() =>
        persistGoal({ ...latest, saved: ok ? latest.saved + amount : latest.saved, contributions: [settled, ...latest.contributions].slice(0, 50) }),
      );
      if (ok) notify(`Locked KSh ${amount.toLocaleString()} into ${goal.name}${result.simulated ? ' (simulated STK)' : ''}`, 'success');
      else notify(`STK Push ${result.status}: ${result.resultDesc}`, 'error');
      return ok;
    },
    [notify, persistGoal, run, settings.phone],
  );

  const importTransactions = useCallback(
    async (parsed: ParsedTransaction[]) => {
      const now = new Date().toISOString();
      const txs: Transaction[] = parsed.map((p) => ({ ...p, id: uid(), createdAt: now }));
      const res = await run(() => repo.upsertTransactions(txs));
      if (!res) return null;
      await reloadTx();

      // Goal Lock automation: auto-save a % of every new inflow.
      const inflow = res.inserted.filter((t) => t.type === 'Inflow').reduce((s, t) => s + t.amount, 0);
      const autoGoals = goalsRef.current.filter((g) => g.autoSavePercent > 0 && g.saved < g.target);
      if (inflow > 0 && autoGoals.length) {
        if (!settings.phone) {
          notify('Add your M-Pesa number in Jars → settings to enable auto Goal Lock', 'info');
        } else {
          for (const g of autoGoals) {
            const amt = Math.min(Math.round((inflow * g.autoSavePercent) / 100), Math.ceil(g.target - g.saved));
            if (amt >= 1) void contribute(g.id, amt, 'auto-stk');
          }
        }
      }
      return res;
    },
    [contribute, notify, reloadTx, repo, run, settings.phone],
  );

  const addManual = useCallback(
    async (tx: Omit<Transaction, 'id' | 'createdAt' | 'code' | 'source'>) => {
      const code = `MAN${Date.now().toString(36).toUpperCase().slice(-7)}`;
      return importTransactions([{ ...tx, code, source: 'manual' }]);
    },
    [importTransactions],
  );

  const updateTransaction = useCallback(
    async (tx: Transaction) => {
      setTransactions((ts) => ts.map((t) => (t.id === tx.id ? tx : t)));
      await run(() => repo.updateTransaction(tx));
    },
    [repo, run],
  );

  const deleteTransaction = useCallback(
    async (id: string) => {
      setTransactions((ts) => ts.filter((t) => t.id !== id));
      await run(() => repo.deleteTransaction(id));
    },
    [repo, run],
  );

  const clearTransactions = useCallback(async () => {
    await run(() => repo.clearTransactions());
    setTransactions([]);
  }, [repo, run]);

  const createGoal = useCallback(
    async (g: Pick<Goal, 'name' | 'target' | 'lockUntil' | 'color' | 'autoSavePercent'>) => {
      const goal: Goal = { ...g, id: uid(), saved: 0, contributions: [], createdAt: new Date().toISOString() };
      await run(() => persistGoal(goal));
      notify(`Jar "${goal.name}" created`, 'success');
    },
    [notify, persistGoal, run],
  );

  const updateGoal = useCallback((goal: Goal) => run(() => persistGoal(goal)), [persistGoal, run]);

  const deleteGoal = useCallback(
    async (id: string) => {
      setGoals((gs) => gs.filter((g) => g.id !== id));
      await run(() => repo.deleteGoal(id));
    },
    [repo, run],
  );

  /** Release an unlocked jar's funds (record only — payout is a B2C call on your server). */
  const releaseGoal = useCallback(
    async (id: string) => {
      const g = goalsRef.current.find((x) => x.id === id);
      if (!g || g.saved <= 0) return;
      const c: Contribution = { id: uid(), amount: -g.saved, date: new Date().toISOString(), reference: 'RELEASE', method: 'withdrawal', status: 'success' };
      await run(() => persistGoal({ ...g, saved: 0, contributions: [c, ...g.contributions] }));
      notify(`Released KSh ${g.saved.toLocaleString()} from ${g.name}`, 'success');
    },
    [notify, persistGoal, run],
  );

  const updateSettings = useCallback(
    async (patch: Partial<Settings>) => {
      const next = { ...settings, ...patch };
      setSettings(next);
      await run(() => repo.saveSettings(next));
    },
    [repo, run, settings],
  );

  return {
    driver: repo.driver,
    loading,
    transactions,
    goals,
    settings,
    importTransactions,
    addManual,
    updateTransaction,
    deleteTransaction,
    clearTransactions,
    createGoal,
    updateGoal,
    deleteGoal,
    releaseGoal,
    contribute,
    updateSettings,
  };
}

export type Vault = ReturnType<typeof useVault>;
