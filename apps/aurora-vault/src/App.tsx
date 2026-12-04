import { useCallback, useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, CircleAlert, Cloud, HardDrive, Info, LayoutDashboard, MessageSquareText, PiggyBank, type LucideIcon } from 'lucide-react';
import { useVault, type Notify } from './hooks/useVault';
import { Dashboard } from './components/Dashboard';
import { SmsParser } from './components/SmsParser';
import { GoalJars } from './components/GoalJars';
import { Ledger } from './components/Ledger';

type Tab = 'dashboard' | 'parse' | 'jars' | 'ledger';
const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
  { id: 'parse', label: 'SMS Parser', icon: MessageSquareText },
  { id: 'jars', label: 'Goal Jars', icon: PiggyBank },
  { id: 'ledger', label: 'Ledger', icon: BookOpen },
];

interface Toast { id: number; message: string; tone: 'success' | 'error' | 'info' }

function initialTab(): Tab {
  const h = window.location.hash.slice(1) as Tab;
  return TABS.some((t) => t.id === h) ? h : 'dashboard';
}

export default function App() {
  const [tab, setTabState] = useState<Tab>(initialTab);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const notify = useCallback<Notify>((message, tone = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, message, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const vault = useVault(notify);

  const setTab = useCallback((t: Tab) => {
    setTabState(t);
    history.replaceState(null, '', `#${t}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onHash = () => setTabState(initialTab());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  return (
    <div className="min-h-dvh">
      <div className="aurora-bg" aria-hidden />

      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#050508]/70 backdrop-blur-xl" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-9 rounded-xl ring-1 ring-white/10" />
            <div className="leading-tight">
              <h1 className="bg-gradient-to-r from-emerald-300 to-cyan-300 bg-clip-text text-[15px] font-extrabold tracking-[0.18em] text-transparent">AURORA VAULT</h1>
              <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-zinc-500">Aurora Empire</p>
            </div>
          </div>
          <nav className="glass hidden rounded-full p-1 md:flex" aria-label="Main">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                aria-current={tab === t.id ? 'page' : undefined}
                className={`flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium transition ${tab === t.id ? 'bg-white/15 text-white' : 'text-zinc-400 hover:text-zinc-200'}`}
              >
                <t.icon className="size-4" /> {t.label}
              </button>
            ))}
          </nav>
          <span className="glass-inset flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium text-zinc-400" title={vault.driver === 'local' ? 'Data is stored only on this device' : 'Synced to Supabase'}>
            {vault.driver === 'local' ? <HardDrive className="size-3.5" /> : <Cloud className="size-3.5 text-cyan-300" />}
            {vault.driver === 'local' ? 'On-device' : 'Cloud sync'}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-32 pt-5 sm:px-6 md:pb-12">
        {vault.loading ? (
          <div className="grid gap-4 lg:grid-cols-5" aria-busy>
            {[0, 1, 2].map((i) => <div key={i} className={`glass h-48 animate-pulse rounded-[28px] ${i === 0 ? 'lg:col-span-3' : 'lg:col-span-2'}`} />)}
          </div>
        ) : (
          <div key={tab}>
            {tab === 'dashboard' && <Dashboard vault={vault} notify={notify} onGoParse={() => setTab('parse')} />}
            {tab === 'parse' && <SmsParser vault={vault} notify={notify} onImported={() => setTab('dashboard')} />}
            {tab === 'jars' && <GoalJars vault={vault} notify={notify} />}
            {tab === 'ledger' && <Ledger vault={vault} notify={notify} />}
          </div>
        )}
      </main>

      {/* Mobile tab bar */}
      <nav className="pb-safe fixed inset-x-3 bottom-3 z-40 md:hidden" aria-label="Main">
        <div className="glass grid grid-cols-4 rounded-[26px] bg-[#0b0b10]/70 p-1.5">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              aria-current={tab === t.id ? 'page' : undefined}
              className={`flex flex-col items-center gap-1 rounded-[20px] py-2 text-[10px] font-semibold transition ${tab === t.id ? 'bg-white/10 text-emerald-300' : 'text-zinc-500'}`}
            >
              <t.icon className="size-5" />
              {t.label}
            </button>
          ))}
        </div>
      </nav>

      <div className="pointer-events-none fixed inset-x-0 top-16 z-50 flex flex-col items-center gap-2 px-4" aria-live="polite">
        {toasts.map((t) => {
          const Icon = t.tone === 'success' ? CheckCircle2 : t.tone === 'error' ? CircleAlert : Info;
          const tone = t.tone === 'success' ? 'text-emerald-300' : t.tone === 'error' ? 'text-rose-300' : 'text-cyan-300';
          return (
            <div key={t.id} className="glass animate-rise pointer-events-auto flex max-w-md items-center gap-2.5 rounded-2xl bg-[#0b0b10]/80 px-4 py-3 text-sm">
              <Icon className={`size-4 shrink-0 ${tone}`} />
              <span className="text-zinc-200">{t.message}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
