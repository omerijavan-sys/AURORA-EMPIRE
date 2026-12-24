import { useState } from 'react';
import { TIER_NAMES } from '../../shared/plans';
import { signOut, useAccount } from '../account';
import { go } from './route';

/** Name, plan and what is left today. */
export function Badge() {
  const { account, arriving } = useAccount();
  const [open, setOpen] = useState(false);
  if (!account) return arriving ? <p className="small" role="status">Signing you in…</p> : null;
  const { profile, plan, left, limit } = account, name = profile?.name ?? 'You';
  return (
    <div className="who">
      <button className="face" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`Account of ${name}`}>{profile?.avatar?.startsWith('https://') ? <img src={profile.avatar} alt="" referrerPolicy="no-referrer" /> : name[0].toUpperCase()}</button>
      <span className="left"><b>{name}</b><small>{limit === null ? 'No limits' : `${left}/${limit} ${plan === 'free' ? 'free ' : ''}videos left today`}</small></span>
      {plan === 'free' ? <button className="badge free" onClick={() => go('pricing')}>Free · Upgrade</button> : <button className={`badge ${plan}`} onClick={() => go('account')}>{TIER_NAMES[plan]}</button>}
      {open && (
        <nav className="menu" onClick={() => setOpen(false)}>
          <button onClick={() => go('account')}>Account and payments</button><button onClick={() => go('pricing')}>Plans</button>
          {account.admin && <button onClick={() => go('admin')}>Admin</button>}<button onClick={signOut}>Sign out</button>
        </nav>
      )}
    </div>
  );
}
