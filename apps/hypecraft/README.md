# HypeCraft

(Formerly Aurora Market.) Liquid-glass social shopping for Kenya: AI copilot search, Snap to Shop, AI comparison matrix, live drops, and escrow-protected checkout (Paystack: M-Pesa and card) with 6-digit delivery codes, disputes, verified-purchase reviews, a seller studio and an admin console.

- **Front end:** React, TypeScript, Tailwind, Framer Motion, Lucide. `npm install && npm run build` writes the site to `../../hypecraft/` (served at `/hypecraft/`). The old `/market/` address forwards there.
- **Backend:** Primegram's Supabase project (`nrtvvddlnreqskzqksss`). Tables, policies and functions use the `bz_` prefix (built first as "Prime Bazaar").
  - `supabase/functions/` holds the Edge Functions: `bz-checkout` (server-side prices, stock locking, idempotency, Paystack, `verify` and `sweep`), `bz-session` (turns a Primegram sign-in into a store session), `bz-paystack-webhook` (HMAC-SHA512, de-duplication, re-verification), `bz-ai` (copilot, photo search, comparison).
  - `supabase/migrations/20261211_hypecraft_launch.sql`: marks the demo sellers (`is_demo`), stops demo items being bought, makes the M-Pesa number optional (Paystack's page asks for it), turns on live order updates and lets admins see refunds due.
  - Admins: anyone with Primegram's `admin` role, or listed in `bz_admins`.

## Sign-in
- **Google:** through Primegram. The store sends people to Aurora AI (`/ai/?return=hypecraft`), which signs them in with Primegram Connect (Google or email) and hands back a Primegram key in `#ae-account=`. `bz-session` checks the key in `connect_sessions` and returns a Supabase session for the same Primegram account. (Supabase only allows Primegram's own addresses as Google sign-in return addresses, so the store can't use Supabase's Google sign-in directly.)
- **Android:** Google doesn't allow sign-in inside apps' web views, so the app opens the same page in the phone's browser with `return=hypecraft-app`; when done it returns with `hypecraft://signin?account=…`, which only the HypeCraft app can receive.
- **Email and password:** Primegram accounts, directly.

## Payments
- Uses `BAZAAR_PAYSTACK_SECRET_KEY` if set, otherwise Primegram's live `PAYSTACK_SECRET_KEY`. With an `sk_test_` key the app shows "Test mode".
- Checkout opens Paystack's secure page (M-Pesa or card). Payment is confirmed by the server asking Paystack directly: when the buyer returns (`?paid=`), and on every visit for recent unconfirmed checkouts (`sweep`). So it works even though the Paystack account's webhook URL points at Primegram. To also receive webhooks, point Paystack at `https://nrtvvddlnreqskzqksss.supabase.co/functions/v1/bz-paystack-webhook` (only one URL per Paystack account).
- A payment that arrives after the checkout expired and its stock was sold is listed under "Refunds due" in the admin console; send it back from the Paystack dashboard. Refunds after a dispute are marked in the ledger the same way. Seller payouts are sent by an admin, then marked "I've sent it".
- Demo listings (sellers with `is_demo`) are shown with a "Demo" label and can't be bought.

## Tests
- `npm test`: the Edge Functions against a pretend Supabase and Paystack (Deno), and the Android app's link handling (Java).
- `npm run e2e`: builds the site and drives it in Chromium (Playwright) with Supabase, Primegram and Paystack pretended: browsing, demo items, Google sign-in on the web and in the app, email sign-in, M-Pesa and card checkout and confirmation, sign-out, the old address, and the seller studio.

## Android app
- `android/` is a small WebView wrapper (package `ke.co.primegramx.hypecraft`) that opens the live store at `https://auroraprime.co.ke/hypecraft/`, so web updates reach the app without a new APK. Paystack checkout (and bank 3-D Secure pages during payment) stay in the app; other links open in the browser. Photo uploads offer the gallery and, on Android 10+, the system camera — no camera permission.
- Build: `KEYSTORE=/path/to/hypecraft-release.p12 KEYSTORE_PASS=... ./build-apk.sh` → `../../downloads/hypecraft.apk`. Raise `VERSION_CODE` for each release, sign every update with the same key (keep it out of the repository), and update `data-version` and `data-sha256` on the Prime Store listing.
