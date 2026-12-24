import { useEffect, useState } from 'react';
import { TIER_NAMES, kes, planName, type Tier } from '../../shared/plans';
import { Refused, admin, toast } from '../account';
import { Forbidden, Page } from './Pages';

interface Stats { users: number; users_today: number; videos_today: number; videos: number; failed_today: number; stories_today: number; revenue: number; revenue_month: number; revenue_today: number; creator: number; studio: number; renewing: number; payments: Array<{ created_at: string; amount: number; plan: string; status: string; channel: string | null; note: string | null; email: string }> }
interface User { id: string; email: string; name: string | null; username: string | null; plan: Tier; expires_at: string | null; used: number; banned: boolean; source: string; created_at: string; admin: boolean; videos: number; paid: number }
interface Failure { created_at: string; title: string; error: string | null; refunded: boolean; plan: string; email: string }
const at = (iso: string) => new Date(iso).toLocaleString('en-KE', { dateStyle: 'short', timeStyle: 'short' });

/** For admins only: the server checks every request and answers 403 to anybody else. */
export default function AdminPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [failed, setFailed] = useState<Failure[] | null>(null);
  const [q, setQ] = useState('');
  const [shut, setShut] = useState(false);
  const [busy, setBusy] = useState(false);
  const trouble = (e: unknown) => { if (e instanceof Refused && e.code === 'forbidden') setShut(true); else toast((e as Error).message); };
  const find = (text = q) => admin<{ users: User[] }>('users', { q: text }).then((r) => setUsers(r.users), trouble);
  const count = () => admin<Stats>('stats').then(setStats, trouble);
  useEffect(() => { void count().then(() => find('')); }, []);
  if (shut) return <Forbidden />;
  if (!stats) return <Page title="Admin"><p>Loading…</p></Page>;
  const act = async (u: User, what: string, args: object, done: string, sure?: string) => {
    if (sure && !confirm(sure)) return;
    setBusy(true);
    try { const r = await admin<{ warning?: string }>(what, { user: u.id, ...args }); toast(r.warning ?? done); await Promise.all([find(), count()]); } catch (e) { trouble(e); } finally { setBusy(false); }
  };
  const grant = (u: User, plan: Tier) => { const days = Number(prompt(`How many days of ${TIER_NAMES[plan]} for ${u.email}?`, '30')); if (days > 0) void act(u, 'grant', { plan, days: Math.round(days) }, `${TIER_NAMES[plan]} given for ${Math.round(days)} days.`); };
  const tiles: Array<[string, string | number, string]> = [
    ['People', stats.users, `${stats.users_today} new today`], ['Videos today', stats.videos_today, `${stats.videos} in all, ${stats.failed_today} failed today`], ['Money this month', kes(stats.revenue_month), `${kes(stats.revenue_today)} today, ${kes(stats.revenue)} in all`],
    ['Active plans', stats.creator + stats.studio, `${stats.creator} Creator, ${stats.studio} Studio, ${stats.renewing} renew by card`], ['Scripts today', stats.stories_today, 'written by the AI'],
  ];
  return (
    <Page title="Admin">
      <div className="tiles">{tiles.map(([name, value, more]) => <div key={name}><small>{name}</small><b>{value}</b><small>{more}</small></div>)}</div>
      <section>
        <h2>People</h2>
        <form className="search" onSubmit={(e) => { e.preventDefault(); void find(); }}><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Email or name" aria-label="Search people" /><button className="secondary">Search</button></form>
        <ul className="list people">
          {users.map((u) => (
            <li key={u.id}>
              <span><b>{u.name ?? u.username ?? 'No name'}</b><small>{u.email}</small><small>{u.videos} videos, {u.used} today · paid {kes(u.paid)} · since {at(u.created_at)} · from {u.source === 'primegram' ? 'Primegram' : 'this app'}</small></span>
              <span className={`badge ${u.admin ? 'admin' : u.plan}`}>{u.admin ? 'Admin' : TIER_NAMES[u.plan]}{u.expires_at && !u.admin && ` until ${new Date(u.expires_at).toLocaleDateString('en-KE')}`}{u.banned && ' · banned'}</span>
              {!u.admin && (
                <div className="acts">
                  <button onClick={() => grant(u, 'creator')} disabled={busy}>Give Creator</button><button onClick={() => grant(u, 'studio')} disabled={busy}>Give Studio</button>
                  {u.plan !== 'free' && <button onClick={() => void act(u, 'revoke', {}, 'The plan was taken away.', `Take the plan away from ${u.email}? A card that renews is stopped too.`)} disabled={busy}>Take plan away</button>}
                  <button onClick={() => void act(u, 'reset', {}, 'Their day starts again.')} disabled={busy}>Reset today</button>
                  {u.banned ? <button onClick={() => void act(u, 'unban', {}, 'They may come back.')} disabled={busy}>Unban</button> : <button className="danger" onClick={() => { const reason = prompt(`Ban ${u.email} from making videos? Why?`); if (reason !== null) void act(u, 'ban', { reason }, 'Banned here. Their Primegram account is not touched.'); }} disabled={busy}>Ban</button>}
                </div>
              )}
            </li>
          ))}
          {!users.length && <li>Nobody found. People appear here after they have opened BlockTown Stories once.</li>}
        </ul>
      </section>
      <section>
        <h2>Failed exports</h2>
        {!failed ? <button className="secondary" onClick={() => void admin<{ failed: Failure[] }>('failed').then((r) => setFailed(r.failed), trouble)}>Show</button>
          : <ul className="list">{failed.map((f, i) => <li key={i}><span><b>{f.title || 'Untitled'}</b><small>{f.error ?? 'No reason given'}</small><small>{at(f.created_at)} · {f.email} · {f.plan}</small></span><small>{f.refunded ? 'given back' : 'counted'}</small></li>)}{!failed.length && <li>None.</li>}</ul>}
      </section>
      <section>
        <h2>Last payments</h2>
        <ul className="list">{stats.payments.map((p, i) => <li key={i}><span><b>{planName(p.plan)}</b><small>{p.email}</small><small>{at(p.created_at)}{p.channel && ` · ${p.channel.replace('_', ' ')}`}{p.note && ` · ${p.note}`}</small></span><span>{kes(p.amount)}<small className={p.status}>{p.status}</small></span></li>)}{!stats.payments.length && <li>None yet.</li>}</ul>
      </section>
    </Page>
  );
}
