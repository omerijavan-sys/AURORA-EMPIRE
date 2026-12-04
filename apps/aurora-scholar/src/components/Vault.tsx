import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { FORMULAS, GROUP_LABEL, searchFormulas } from '../data/formulas';
import type { FormulaGroup } from '../data/formulas';
import { Math } from './Tex';

const GROUPS: (FormulaGroup | 'all')[] = ['all', 'constants', 'physics', 'mathematics', 'chemistry'];

export function Vault({ autoFocus = false, onClose }: { autoFocus?: boolean; onClose?: () => void }) {
  const [q, setQ] = useState('');
  const [group, setGroup] = useState<FormulaGroup | 'all'>('all');
  const list = useMemo(() => searchFormulas(FORMULAS.filter((f) => group === 'all' || f.group === group), q), [q, group]);
  const sections = useMemo(() => {
    const m = new Map<string, typeof list>();
    for (const f of list) m.set(f.section, [...(m.get(f.section) ?? []), f]);
    return [...m.entries()];
  }, [list]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
          <input className="field !pl-9" placeholder="Search: ohm, mole, g, avogadro, chain rule" value={q} onChange={(e) => setQ(e.target.value)} autoFocus={autoFocus} inputMode="search" autoComplete="off" spellCheck={false} />
        </div>
        {onClose && (
          <button className="chip !p-2.5" onClick={onClose} aria-label="Close formula vault"><X size={16} /></button>
        )}
      </div>
      <div className="no-scrollbar -mx-1 mt-2.5 flex gap-2 overflow-x-auto px-1">
        {GROUPS.map((g) => (
          <button key={g} className="chip shrink-0" onClick={() => setGroup(g)} style={group === g ? { borderColor: '#8b7bff', background: 'rgba(139,123,255,0.18)' } : undefined}>
            {g === 'all' ? 'All' : GROUP_LABEL[g]}
          </button>
        ))}
        <span className="chip shrink-0 text-white/40">{list.length}</span>
      </div>
      <div className="mt-3 min-h-0 flex-1 space-y-4 overflow-y-auto pb-4">
        {sections.length === 0 && <p className="py-10 text-center text-[13px] text-white/45">No match. Try another word.</p>}
        {sections.map(([section, items]) => (
          <section key={section}>
            <h3 className="mb-1.5 text-[11px] font-bold tracking-[0.14em] text-white/45">{section.toUpperCase()}</h3>
            <div className="space-y-2">
              {items.map((f) => (
                <div key={f.id} className="glass !rounded-2xl px-3.5 py-3">
                  <div className="text-[12px] font-semibold text-white/65">{f.name}</div>
                  <div className="math-line mt-1 text-[17px]"><Math tex={f.tex} /></div>
                  {f.note && <div className="mt-1 text-[11.5px] leading-snug text-white/45">{f.note}</div>}
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
