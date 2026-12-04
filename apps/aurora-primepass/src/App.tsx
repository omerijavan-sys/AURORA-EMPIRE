import { useEffect, useState } from 'react';
import { CircleDollarSign, Link2, Settings, type LucideIcon } from 'lucide-react';
import { useStudio } from './hooks/useStudio';
import { cryptoAvailable } from './lib/crypto';
import { Brand, Toasts } from './components/ui';
import { Create } from './pages/Create';
import { Earnings } from './pages/Earnings';
import { Account } from './pages/Account';
import { Checkout } from './pages/Checkout';
import { VerifyReceipt } from './pages/VerifyReceipt';

type Tab = 'create' | 'earnings' | 'account';
const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: 'create', label: 'Create', icon: Link2 },
  { id: 'earnings', label: 'Earnings', icon: CircleDollarSign },
  { id: 'account', label: 'Account', icon: Settings },
];

export default function App() {
  const params = new URLSearchParams(location.search);
  const pay = params.get('pay');
  const verify = params.get('verify');
  if (!cryptoAvailable()) return <Blocked />;
  return (
    <>
      {pay ? <Checkout code={pay} /> : verify ? <VerifyReceipt code={verify} /> : <Studio />}
      <Toasts />
    </>
  );
}

function Blocked() {
  return <div className="grid min-h-dvh place-items-center p-6 text-center"><p className="max-w-sm text-sm text-zinc-400">PrimePass needs a secure (https) connection to check link signatures. Open it over https and try again.</p></div>;
}

function Studio() {
  const studio = useStudio();
  const [tab, setTab] = useState<Tab>(() => (TABS.some((t) => t.id === location.hash.slice(1)) ? (location.hash.slice(1) as Tab) : 'create'));
  useEffect(() => { history.replaceState(null, '', `#${tab}`); window.scrollTo({ top: 0 }); if (tab === 'earnings') void studio.refreshOrders(); }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="min-h-dvh">
      <div className="aurora-bg" aria-hidden />
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#050508]/70 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Brand />
          <nav className="glass hidden rounded-full p-1 md:flex" aria-label="Main">
            {TABS.map((t) => (
              <button key={t.id} onClick={() => setTab(t.id)} aria-current={tab === t.id ? 'page' : undefined}
                className={`flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium transition ${tab === t.id ? 'bg-white/15 text-white' : 'text-zinc-400 hover:text-zinc-200'}`}><t.icon className="size-4" />{t.label}</button>
            ))}
          </nav>
          <span className="w-8 md:w-24" />
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pb-32 pt-5 sm:px-6 md:pb-12">
        {!studio.ready ? <div className="glass h-48 animate-pulse rounded-[28px]" aria-busy /> : (
          <div key={tab}>
            {tab === 'create' && <Create studio={studio} />}
            {tab === 'earnings' && <Earnings studio={studio} />}
            {tab === 'account' && <Account studio={studio} />}
          </div>
        )}
      </main>
      <nav className="pb-safe fixed inset-x-3 bottom-3 z-40 md:hidden" aria-label="Main">
        <div className="glass grid grid-cols-3 rounded-[26px] bg-[#0b0b10]/75 p-1.5">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)} aria-current={tab === t.id ? 'page' : undefined}
              className={`flex flex-col items-center gap-1 rounded-[20px] py-2 text-[10px] font-semibold transition ${tab === t.id ? 'bg-white/10 text-violet-200' : 'text-zinc-500'}`}><t.icon className="size-5" />{t.label}</button>
          ))}
        </div>
      </nav>
    </div>
  );
}
