import { useState } from 'react';
import { PRICES, TIERS, TIER_NAMES, kes, type PlanId, type Tier } from '../../shared/plans';
import { checkout, signIn, toast, useAccount } from '../account';

export const Mpesa = () => <b className="mpesa">M-PESA</b>;
export const day = (iso: string) => new Date(iso).toLocaleDateString('en-KE', { day: 'numeric', month: 'long', year: 'numeric' });

/** The price list, and paying. Used on the pricing page, the front page and in the upgrade window. */
export function Plans({ compact = false }: { compact?: boolean }) {
  const { account, signedIn } = useAccount();
  const [per, setPer] = useState<'week' | 'month'>('month');
  const [chosen, setChosen] = useState<PlanId | null>(null);
  const [busy, setBusy] = useState(false);
  const pay = async (method: 'mpesa' | 'card') => {
    setBusy(true);
    try { location.assign((await checkout(chosen!, method)).url); setTimeout(() => setBusy(false), 4000); }
    catch (e) { toast((e as Error).message); setBusy(false); }
  };
  if (chosen) {
    const p = PRICES[chosen];
    return (
      <div className="pay">
        <h3>{TIER_NAMES[p.tier]}: {kes(p.kes)} for 1 {p.per}</h3>
        <button className="paywith" onClick={() => void pay('mpesa')} disabled={busy}><Mpesa /><span>Pay once with your phone. It does not renew by itself.</span></button>
        <button className="paywith" onClick={() => void pay('card')} disabled={busy}><b>Card</b><span>Renews every {p.per}. Cancel any time on your account page.</span></button>
        <p className="small">{busy ? 'Opening Paystack…' : 'You pay on Paystack’s secure page. We never see your PIN or card number.'}</p>
        <button className="link" onClick={() => setChosen(null)} disabled={busy}>Back to the plans</button>
      </div>
    );
  }
  const shown = compact ? TIERS.filter((t) => t.tier !== 'free') : TIERS;
  const idOf = (tier: Tier): PlanId => (tier === 'studio' ? 'studio_month' : per === 'week' ? 'creator_week' : 'creator_month');
  return (
    <div className="plans">
      <div className="toggle" role="group" aria-label="Pay by week or month">
        {(['week', 'month'] as const).map((x) => <button key={x} aria-pressed={per === x} onClick={() => setPer(x)}>{x === 'week' ? 'Weekly' : 'Monthly'}</button>)}
      </div>
      <div className="cards">
        {shown.map(({ tier, line, points }) => {
          const price = tier === 'free' ? null : PRICES[idOf(tier)], mine = account?.plan === tier;
          return (
            <article key={tier} className={`card ${tier}`}>
              <h3>{TIER_NAMES[tier]}{mine && <span className="badge">Your plan</span>}</h3>
              <p className="small">{line}</p>
              <p className="price"><b>{kes(price?.kes ?? 0)}</b>{price && ` / ${price.per}`}{tier === 'studio' && per === 'week' && <small>monthly only</small>}</p>
              <ul>{points.map((p) => <li key={p}>{p}</li>)}</ul>
              {tier === 'free'
                ? !signedIn && <button className="secondary" onClick={() => signIn()}>Start for free</button>
                : <button className={tier === 'creator' ? 'primary' : 'secondary'} disabled={!!account?.admin} onClick={() => (signedIn ? setChosen(idOf(tier)) : signIn('pricing'))}>{account?.admin ? 'Included for admins' : mine ? 'Add more time' : `Get ${TIER_NAMES[tier]}`}</button>}
            </article>
          );
        })}
      </div>
      <p className="small center">Pay with <Mpesa /> or card, through Paystack. Prices in Kenyan shillings.</p>
    </div>
  );
}

/** Not an error: a way on. */
export function Upgrade({ title, text, onClose }: { title: string; text: string; onClose: () => void }) {
  return (
    <div className="shade" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="window" role="dialog" aria-modal="true" aria-label={title}>
        <button className="close" onClick={onClose} aria-label="Close">✕</button>
        <h2>{title}</h2>
        <p>{text}</p>
        <Plans compact />
      </div>
    </div>
  );
}
