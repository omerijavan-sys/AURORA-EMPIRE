import { Suspense, lazy, useEffect } from 'react';
import { dismiss, nextPage, refresh, signOut, useAccount, useToasts } from '../account';
import { getReady, loadStudio } from '../load';
import { AccountPage, Landing, Page, PaymentPage, PricingPage, SignInButtons } from './Pages';
import { PAGES, go, useRoute } from './route';

// The studio is big (3D and video); visitors do not need it.
const Studio = lazy(loadStudio);
const AdminPage = lazy(() => import('./AdminPage'));

export function Shell() {
  const { signedIn, arriving, account, trouble } = useAccount(), page = useRoute(), toasts = useToasts();
  useEffect(() => {
    void refresh();
    const next = PAGES.find((p) => p === nextPage());
    if (next && signedIn) go(next);
  }, []);
  // The interface does not wait for the account: the server decides about every video anyway.
  const unreachable = !account && !!trouble, known = signedIn && !account?.banned && !unreachable;
  useEffect(() => {
    if (signedIn) {
      // The account goes first: on a slow connection the big files would hold it up.
      void loadStudio().catch(() => undefined);
      if (account) return getReady();
      if (arriving) return;
      const late = setTimeout(getReady, 4000);
      return () => clearTimeout(late);
    }
    // Visitors look around first; the small part of the studio can arrive meanwhile.
    if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
    const timer = setTimeout(() => void loadStudio().catch(() => undefined), 2500);
    return () => clearTimeout(timer);
  }, [signedIn, arriving, !account]);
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
              : unreachable && <div className="page"><h1>We cannot reach your account</h1><p>{trouble}</p><button className="primary" onClick={() => void refresh()}>Try again</button><button className="link" onClick={signOut}>Sign out</button></div>}
      </Suspense>
      <div className="toasts" role="status">{toasts.map((t) => <p key={t.id} className="toast">{t.text}<button className="link" onClick={() => dismiss(t.id)} aria-label="Close message">✕</button></p>)}</div>
    </>
  );
}

