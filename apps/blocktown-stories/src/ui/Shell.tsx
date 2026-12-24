import { Suspense, lazy, useEffect } from 'react';
import { dismiss, nextPage, refresh, signOut, useAccount, useToasts } from '../account';
import { AccountPage, Landing, Page, PaymentPage, PricingPage, SignInButtons } from './Pages';
import { PAGES, go, useRoute } from './route';

// The studio is big (3D and video); visitors do not need it.
const Studio = lazy(() => import('./App'));
const AdminPage = lazy(() => import('./AdminPage'));

export function Shell() {
  const { signedIn, account, trouble } = useAccount(), page = useRoute(), toasts = useToasts();
  useEffect(() => {
    void refresh();
    const next = PAGES.find((p) => p === nextPage());
    if (next && window.AuroraAccount.get()) go(next);
  }, []);
  const known = signedIn && account && !account.banned;
  const over = page === 'pricing' ? <PricingPage /> : page === 'payment' ? <PaymentPage />
    : page === 'admin' ? (signedIn ? <AdminPage /> : <Page title="Admin"><SignInButtons next="admin" /></Page>)
      : page === 'account' ? (signedIn ? <AccountPage /> : <Page title="Your account"><SignInButtons next="account" /></Page>) : null;
  return (
    <>
      <Suspense fallback={<p className="wait">Opening BlockTown…</p>}>
        {/* The studio stays alive under the other pages: a video may be in the making. */}
        {known && <div className="under" hidden={!!over}><Studio /></div>}
        {over ? <div className="over">{over}</div>
          : !signedIn ? <Landing />
            : account?.banned ? <div className="page"><h1>This account cannot make videos</h1><p>Write to <a href="mailto:support@auroraprime.co.ke">support@auroraprime.co.ke</a> if you think this is a mistake.</p><button className="secondary" onClick={signOut}>Sign out</button></div>
              : !account && (trouble ? <div className="page"><h1>We cannot reach your account</h1><p>{trouble}</p><button className="primary" onClick={() => void refresh()}>Try again</button><button className="link" onClick={signOut}>Sign out</button></div> : <p className="wait">Opening your account…</p>)}
      </Suspense>
      <div className="toasts" role="status">{toasts.map((t) => <p key={t.id} className="toast">{t.text}<button className="link" onClick={() => dismiss(t.id)} aria-label="Close message">✕</button></p>)}</div>
    </>
  );
}

