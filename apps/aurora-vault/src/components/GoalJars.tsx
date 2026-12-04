import { useState } from 'react';
import { CalendarClock, Lock, LockOpen, PiggyBank, Plus, Server, ShieldCheck, Smartphone, Trash2, Zap } from 'lucide-react';
import type { Vault, Notify } from '../hooks/useVault';
import type { StkStatusResult } from '../services/mpesaDaraja';
import { normalizeKenyanPhone } from '../services/mpesaDaraja';
import type { Goal, GoalColor } from '../types';
import { fmtDate, ksh, todayISODate } from '../utils/format';
import { CardHeader, EmptyState, GlassCard, GOAL_COLORS, Modal, ProgressRing } from './ui';

export function isUnlocked(g: Goal): boolean {
  return g.lockUntil ? todayISODate() >= g.lockUntil : g.saved >= g.target;
}

const TEMPLATES: { name: string; target: number; color: GoalColor; months: number; icon: typeof Server }[] = [
  { name: 'Server Upgrade', target: 45_000, color: 'cyan', months: 3, icon: Server },
  { name: 'Emergency Fund', target: 100_000, color: 'emerald', months: 6, icon: ShieldCheck },
];

export function GoalJars({ vault, notify }: { vault: Vault; notify: Notify }) {
  const [creating, setCreating] = useState<Partial<Goal> | null>(null);
  const [depositFor, setDepositFor] = useState<Goal | null>(null);
  const totalSaved = vault.goals.reduce((s, g) => s + g.saved, 0);
  const totalTarget = vault.goals.reduce((s, g) => s + g.target, 0);

  return (
    <div className="space-y-4">
      <GlassCard>
        <CardHeader
          icon={PiggyBank}
          title="Goal Lock Jars"
          subtitle="Locked savings funded by M-Pesa STK Push"
          action={<button className="btn-primary" onClick={() => setCreating({})}><Plus className="size-4" /> New jar</button>}
        />
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="glass-inset rounded-2xl p-3.5">
            <p className="label">Locked total</p>
            <p className="tabular text-xl font-bold text-emerald-300">{ksh(totalSaved)}</p>
            <p className="text-[11px] text-zinc-500">of {ksh(totalTarget)} across {vault.goals.length} jars</p>
          </div>
          <label className="glass-inset block rounded-2xl p-3.5 sm:col-span-2">
            <span className="label flex items-center gap-1.5"><Smartphone className="size-3" /> M-Pesa number for STK prompts</span>
            <input
              className="w-full bg-transparent text-lg font-semibold tabular outline-none placeholder:text-zinc-600"
              placeholder="07XX XXX XXX"
              inputMode="tel"
              defaultValue={vault.settings.phone}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (v && !normalizeKenyanPhone(v)) notify('That does not look like a Safaricom number', 'error');
                else void vault.updateSettings({ phone: v });
              }}
            />
          </label>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {TEMPLATES.map((t) => (
            <button key={t.name} className="btn-ghost !py-2 text-xs" onClick={() => setCreating({ name: t.name, target: t.target, color: t.color, lockUntil: todayISODate(t.months * 30), autoSavePercent: 10 })}>
              <t.icon className="size-3.5" /> {t.name}
            </button>
          ))}
        </div>
      </GlassCard>

      {!vault.goals.length ? (
        <EmptyState icon={Lock} title="No jars yet" hint="Create a jar like “Server Upgrade” and lock funds until a date, or until you hit the target." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {vault.goals.map((g) => <JarCard key={g.id} goal={g} vault={vault} onDeposit={() => setDepositFor(g)} />)}
        </div>
      )}

      {creating && <CreateJar initial={creating} onClose={() => setCreating(null)} vault={vault} />}
      {depositFor && <DepositModal goal={depositFor} onClose={() => setDepositFor(null)} vault={vault} notify={notify} />}
    </div>
  );
}

function JarCard({ goal: g, vault, onDeposit }: { goal: Goal; vault: Vault; onDeposit: () => void }) {
  const [confirmDel, setConfirmDel] = useState(false);
  const pct = g.target > 0 ? g.saved / g.target : 0;
  const unlocked = isUnlocked(g);
  const col = GOAL_COLORS[g.color];
  const daysLeft = g.lockUntil ? Math.max(0, Math.ceil((new Date(g.lockUntil).getTime() - Date.now()) / 86_400_000)) : null;
  const remaining = Math.max(0, g.target - g.saved);
  const perDay = daysLeft && daysLeft > 0 ? remaining / daysLeft : null;
  const last = g.contributions.find((c) => c.status !== 'pending');

  return (
    <GlassCard as="article" className="flex flex-col">
      <div className="flex items-start gap-4">
        <ProgressRing value={pct} color={g.color} size={92}>
          <div className="text-center">
            <p className="tabular text-lg font-bold leading-none">{Math.round(pct * 100)}%</p>
            {unlocked ? <LockOpen className={`mx-auto mt-1 size-3.5 ${col.text}`} /> : <Lock className="mx-auto mt-1 size-3.5 text-zinc-500" />}
          </div>
        </ProgressRing>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-base font-semibold">{g.name}</h3>
          <p className="tabular mt-0.5 text-sm text-zinc-300">
            {ksh(g.saved)} <span className="text-zinc-600">/ {ksh(g.target)}</span>
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 ${unlocked ? 'bg-emerald-400/10 text-emerald-300' : 'bg-white/5 text-zinc-400'}`}>
              <CalendarClock className="size-3" />
              {g.lockUntil ? (unlocked ? 'Unlocked' : `${daysLeft}d · ${fmtDate(g.lockUntil)}`) : unlocked ? 'Target hit' : 'Until target'}
            </span>
            {g.autoSavePercent > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-cyan-400/10 px-2 py-0.5 text-cyan-300">
                <Zap className="size-3" /> {g.autoSavePercent}% of inflows
              </span>
            )}
          </div>
        </div>
      </div>
      {perDay !== null && remaining > 0 && (
        <p className="mt-4 text-xs text-zinc-500">
          Save <span className="tabular font-semibold text-zinc-300">{ksh(Math.ceil(perDay))}/day</span> to hit the target by the unlock date.
        </p>
      )}
      {last && (
        <p className="mt-1 truncate text-[11px] text-zinc-600">
          Last: {last.amount > 0 ? '+' : ''}{ksh(last.amount)} · {last.status} · {last.reference}
        </p>
      )}
      <div className="mt-auto grid grid-cols-[1fr_auto] gap-2 pt-4">
        {unlocked && g.saved > 0 ? (
          <button className="btn-ghost" onClick={() => vault.releaseGoal(g.id)}><LockOpen className="size-4" /> Release funds</button>
        ) : (
          <button className="btn-primary" onClick={onDeposit} disabled={g.saved >= g.target}><Lock className="size-4" /> Lock funds</button>
        )}
        {confirmDel ? (
          <button className="btn-danger" onClick={() => vault.deleteGoal(g.id)}>Confirm</button>
        ) : (
          <button
            className="btn-ghost !px-3"
            title={g.saved > 0 && !unlocked ? 'Locked jars with funds cannot be deleted' : 'Delete jar'}
            disabled={g.saved > 0 && !unlocked}
            onClick={() => setConfirmDel(true)}
            aria-label="Delete jar"
          >
            <Trash2 className="size-4" />
          </button>
        )}
      </div>
    </GlassCard>
  );
}

function CreateJar({ initial, onClose, vault }: { initial: Partial<Goal>; onClose: () => void; vault: Vault }) {
  const [name, setName] = useState(initial.name ?? '');
  const [target, setTarget] = useState(initial.target?.toString() ?? '');
  const [lockMode, setLockMode] = useState<'date' | 'target'>(initial.lockUntil === null ? 'target' : 'date');
  const [lockUntil, setLockUntil] = useState(initial.lockUntil ?? todayISODate(90));
  const [color, setColor] = useState<GoalColor>(initial.color ?? 'emerald');
  const [auto, setAuto] = useState(initial.autoSavePercent ?? 0);
  const t = Number(target.replace(/,/g, ''));
  const valid = name.trim() && t > 0 && (lockMode === 'target' || lockUntil > todayISODate());

  const save = async () => {
    if (!valid) return;
    await vault.createGoal({ name: name.trim(), target: Math.round(t), lockUntil: lockMode === 'date' ? lockUntil : null, color, autoSavePercent: auto });
    onClose();
  };

  return (
    <Modal open onClose={onClose} title="New Goal Lock jar">
      <div className="space-y-3">
        <label className="block">
          <span className="label">Jar name</span>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="Server Upgrade" autoFocus />
        </label>
        <label className="block">
          <span className="label">Target (KSh)</span>
          <input className="field tabular" inputMode="numeric" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="45,000" />
        </label>
        <div>
          <span className="label">Lock rule</span>
          <div className="grid grid-cols-2 gap-2">
            {(['date', 'target'] as const).map((m) => (
              <button key={m} onClick={() => setLockMode(m)} className={`rounded-2xl px-3 py-2 text-xs font-semibold ${lockMode === m ? 'bg-white text-obsidian' : 'glass-inset text-zinc-400'}`}>
                {m === 'date' ? 'Until a date' : 'Until target is hit'}
              </button>
            ))}
          </div>
          {lockMode === 'date' && <input type="date" className="field mt-2" min={todayISODate(1)} value={lockUntil} onChange={(e) => setLockUntil(e.target.value)} />}
        </div>
        <label className="block">
          <span className="label">Auto Goal Lock: {auto}% of each new inflow</span>
          <input type="range" min={0} max={50} step={5} value={auto} onChange={(e) => setAuto(Number(e.target.value))} className="w-full accent-emerald-400" />
        </label>
        <div>
          <span className="label">Colour</span>
          <div className="flex gap-2.5">
            {(Object.keys(GOAL_COLORS) as GoalColor[]).map((c) => (
              <button key={c} onClick={() => setColor(c)} aria-label={c} className={`size-8 rounded-full ${GOAL_COLORS[c].swatch} transition ${color === c ? 'ring-2 ring-white ring-offset-2 ring-offset-[#0b0b10]' : 'opacity-60'}`} />
            ))}
          </div>
        </div>
        <button className="btn-primary w-full" disabled={!valid} onClick={save}>Create jar</button>
      </div>
    </Modal>
  );
}

function DepositModal({ goal, onClose, vault, notify }: { goal: Goal; onClose: () => void; vault: Vault; notify: Notify }) {
  const remaining = Math.max(1, Math.ceil(goal.target - goal.saved));
  const [amount, setAmount] = useState(String(Math.min(remaining, 1000)));
  const [status, setStatus] = useState<StkStatusResult | null>(null);
  const [busy, setBusy] = useState(false);
  const amt = Number(amount);
  const phoneOk = !!normalizeKenyanPhone(vault.settings.phone);

  const send = async () => {
    if (!phoneOk) return notify('Add your M-Pesa number on the Jars screen first', 'error');
    setBusy(true);
    const ok = await vault.contribute(goal.id, Math.round(amt), 'stk', setStatus);
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <Modal open onClose={busy ? () => {} : onClose} title={`Lock funds · ${goal.name}`}>
      <div className="space-y-4">
        <label className="block">
          <span className="label">Amount (KSh)</span>
          <input className="field tabular text-lg" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ''))} disabled={busy} />
        </label>
        <div className="flex flex-wrap gap-2">
          {[500, 1000, 2500, remaining].filter((v, i, a) => v <= remaining && a.indexOf(v) === i).map((v) => (
            <button key={v} className="btn-ghost !py-1.5 text-xs" onClick={() => setAmount(String(v))} disabled={busy}>
              {v === remaining ? `Fill ${ksh(v)}` : ksh(v)}
            </button>
          ))}
        </div>
        <div className="glass-inset flex items-center gap-3 rounded-2xl p-3.5 text-xs">
          <Smartphone className="size-5 shrink-0 text-emerald-300" />
          <div>
            <p className="font-semibold text-zinc-200">{phoneOk ? `STK Push to ${vault.settings.phone}` : 'No M-Pesa number set'}</p>
            <p className="text-zinc-500">{status ? status.resultDesc : 'You will be asked for your M-PESA PIN on your phone.'}</p>
          </div>
        </div>
        <button className="btn-primary w-full" disabled={busy || !(amt >= 1) || amt > remaining || !phoneOk} onClick={send}>
          {busy ? 'Waiting for PIN…' : `Send STK Push · ${ksh(amt || 0)}`}
        </button>
        {!import.meta.env.VITE_DARAJA_PROXY_URL && <p className="text-center text-[11px] text-zinc-600">Simulator mode — set VITE_DARAJA_PROXY_URL for live Daraja.</p>}
      </div>
    </Modal>
  );
}
