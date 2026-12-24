import { getReady } from '../load';
import { useEffect, useState } from 'react';
import { TIER_NAMES, kes, planName } from '../../shared/plans';
import { androidApp, cancelRenewal, history, refresh, signIn, signInByEmail, signOut, toast, useAccount, verify, type History } from '../account';
import { Plans, day } from './Plans';
import { go } from './route';

const GOOGLE = <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" /><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" /><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" /><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" /></svg>;

export function SignInButtons({ next = '' }: { next?: string }) {
  return (
    <div className="signin">
      <button className="google" onClick={() => signIn(next)}>{GOOGLE}{androidApp && androidApp < 1.2 ? 'Sign in' : 'Continue with Google'}</button>
      <button className="link" onClick={() => { getReady(); signInByEmail(); }}>Use email instead</button>
      <p className="small">The same account as Primegram and Aurora. By signing in you accept the <a href="/terms.html">terms</a> and the <a href="/privacy.html">privacy policy</a>.</p>
    </div>
  );
}

const EXAMPLES = [['shopping-list', 'Shopping List Surprise', 'Lying makes your nose grow'], ['croissant', 'Croissant Catastrophe', 'Saying please makes you float'], ['bragging', 'Leo’s Bragging Brain', 'Bragging makes your head bigger']];

/** What visitors see. */
export function Landing() {
  return (
    <div className="page landing">
      <header className="top"><h1>BlockTown <span>Stories</span></h1><button className="secondary" onClick={() => signIn()}>Sign in</button></header>
      <section className="hero">
        <h2>Type one silly rule. Get a cartoon story for TikTok.</h2>
        <p>“In this town, lying makes your nose grow!” Block characters act it out, with voices, captions and a cliffhanger.</p>
        <SignInButtons />
        <p className="small">Free: 2 videos every day. No card needed.</p>
      </section>
      <section>
        <h2>Made here</h2>
        <div className="examples">
          {EXAMPLES.map(([file, title, rule]) => (
            <figure key={file}><video src={`./examples/${file}.mp4`} poster={`./examples/${file}.webp`} controls playsInline preload="none" /><figcaption><b>{title}</b>{rule}</figcaption></figure>
          ))}
        </div>
      </section>
      <section><h2>Prices</h2><Plans /></section>
      <footer className="small center"><a href="/terms.html">Terms</a> · <a href="/privacy.html">Privacy</a> · <a href="/payments.html">Payments and refunds</a></footer>
    </div>
  );
}

const Page = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="page"><header className="top"><button className="link" onClick={() => go('')}>← BlockTown Stories</button></header><h1>{title}</h1>{children}</div>
);

export const PricingPage = () => <Page title="Plans"><Plans /></Page>;

export function AccountPage() {
  const { account } = useAccount();
  const [past, setPast] = useState<History | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void refresh(); history().then(setPast, (e) => toast(e.message)); }, []);
  if (!account) return <Page title="Your account"><p>Loading…</p></Page>;
  const { subscription: card, expires_at: until, plan } = account, ended = plan === 'free' && until;
  const stop = async () => {
    if (!confirm('Stop renewing? You keep your plan until the time you paid for is up.')) return;
    setBusy(true);
    try { await cancelRenewal(); toast('Your card will not be charged again.'); } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Page title="Your account">
      <section className="box">
        <div className="row"><b>{account.profile?.name}</b><button className="link" onClick={signOut}>Sign out</button></div>
        <p className="plan"><span className={`badge ${plan}`}>{TIER_NAMES[plan]}</span>{account.admin ? ' Everything, for ever, for free.' : plan !== 'free' && until ? ` until ${day(until)}` : ended ? ` Your plan ended on ${day(until)}. Your videos and series are still here.` : ''}</p>
        <p className="small">{account.limit === null ? `${account.used} videos today, no limit.` : `${account.left} of ${account.limit} videos left today. New ones at midnight, Nairobi time.`}</p>
        {card?.status === 'active' && <><p className="small">Your card{card.card && ` ending in ${card.card}`} renews {planName(card.plan)}{card.next_payment_at && ` on ${day(card.next_payment_at)}`}.</p><button className="secondary" onClick={() => void stop()} disabled={busy}>Cancel renewal</button></>}
        {card?.status === 'past_due' && <p className="notice warn">Your last card payment did not go through. Pay again below to keep your plan.</p>}
        {card?.status === 'cancelled' && plan !== 'free' && <p className="small">Renewal is off. Your card will not be charged again.</p>}
      </section>
      {!account.admin && <section><h2>{plan === 'free' ? 'Get more' : 'Add time or change plan'}</h2><Plans compact /></section>}
      <section>
        <h2>Payments</h2>
        {past && !past.payments.length && <p className="small">None yet.</p>}
        <ul className="list">{past?.payments.map((p) => <li key={p.reference}><span><b>{planName(p.plan)}</b><small>{day(p.created_at)} · {p.reference}</small></span><span>{kes(p.amount)}<small className={p.status}>{p.status}</small></span></li>)}</ul>
      </section>
      <section>
        <h2>Videos you made</h2>
        <p className="small">The files are on your device. This is only the list.</p>
        <ul className="list">{past?.videos.map((v, i) => <li key={i}><span><b>{v.title || 'Untitled'}</b><small>{new Date(v.created_at).toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' })}</small></span><small className={v.status}>{v.refunded ? 'given back' : v.status}</small></li>)}</ul>
      </section>
    </Page>
  );
}

type Outcome = 'checking' | 'paid' | 'pending' | 'failed' | 'cancelled' | 'unknown';
/** Where Paystack sends people back to. The server asks Paystack; this page only waits for the answer. */
export function PaymentPage() {
  const { signedIn } = useAccount();
  const [state, setState] = useState<{ outcome: Outcome; plan?: string }>({ outcome: 'checking' });
  const [round, setRound] = useState(0);
  useEffect(() => {
    const q = new URLSearchParams(location.search), reference = q.get('reference') ?? q.get('trxref') ?? '';
    let alive = true, tries = 0;
    const look = async () => {
      tries++;
      try {
        const r = await verify(reference, q.get('cancelled') === '1' && !round);
        if (!alive) return;
        setState({ outcome: r.status === 'pending' && tries < 30 ? 'checking' : r.status, plan: r.plan });
        if (r.status === 'paid') void refresh();
        if (r.status !== 'pending') return;
      } catch { if (alive && tries >= 30) return setState({ outcome: 'pending' }); }
      if (alive && tries < 30) setTimeout(() => void look(), 4000);
    };
    if (/^vid_[0-9a-f]{32}$/.test(reference)) void look(); else setState({ outcome: 'unknown' });
    return () => { alive = false; };
  }, [round]);
  const back = signedIn ? <button className="primary" onClick={() => go('')}>Make a video</button> : <p>You can close this page and go back to the BlockTown Stories app.</p>;
  const { outcome, plan } = state;
  return (
    <Page title={{ checking: 'Checking your payment…', paid: 'Thank you! Your plan is on 🎉', pending: 'We are still waiting for your payment', failed: 'The payment did not go through', cancelled: 'Payment cancelled', unknown: 'We do not know this payment' }[outcome]}>
      <section className={`box outcome ${outcome}`} role="status">
        {outcome === 'checking' && <p>With M-PESA this can take a minute. Enter your PIN on your phone if you have not done so.</p>}
        {outcome === 'paid' && <><p>{plan ? planName(plan) : 'Your plan'} is active now.</p>{back}</>}
        {outcome === 'pending' && <><p>If you have paid, do not pay again. Your plan turns on by itself as soon as Paystack tells us, even if you close this page.</p><button className="secondary" onClick={() => { setState({ outcome: 'checking' }); setRound(round + 1); }}>Check again</button></>}
        {outcome === 'failed' && <><p>Nothing was added to your account. You can try again, or pay another way.</p><button className="primary" onClick={() => go('pricing')}>Try again</button></>}
        {outcome === 'cancelled' && <><p>You were not charged.</p><button className="secondary" onClick={() => go('pricing')}>See the plans</button></>}
        {outcome === 'unknown' && <p>Write to <a href="mailto:support@auroraprime.co.ke">support@auroraprime.co.ke</a> with your M-PESA code or Paystack reference if you were charged.</p>}
      </section>
    </Page>
  );
}

export function Forbidden() {
  return <Page title="403: admins only"><p>Your account may not open this page.</p></Page>;
}
export { Page };
