# Aurora Market

Liquid-glass social shopping for Kenya: AI copilot search, Snap to Shop, AI comparison matrix, live drops, and escrow-protected checkout (Paystack: M-Pesa and card) with 6-digit delivery codes, disputes, verified-purchase reviews, a seller studio and an admin console.

- **Front end:** React, TypeScript, Tailwind, Framer Motion, Lucide. `npm install && npm run build` writes the site to `../../market/` (served at `/market/`).
- **Backend:** Primegram's Supabase project (`nrtvvddlnreqskzqksss`). Tables, policies and functions use the `bz_` prefix (built first as "Prime Bazaar").
  - `supabase/functions/` holds the Edge Functions: `bz-checkout` (server-side prices, stock locking, idempotency, Paystack), `bz-paystack-webhook` (HMAC-SHA512, de-duplication, re-verification), `bz-ai` (copilot, photo search, comparison). `bz-mpesa-callback` (direct Daraja) is deployed but unused unless its keys are set.
  - Admins: anyone with Primegram's `admin` role, or listed in `bz_admins`.

## Payments
- Uses `BAZAAR_PAYSTACK_SECRET_KEY` if set, otherwise Primegram's `PAYSTACK_SECRET_KEY`. With an `sk_test_` key the app shows "Test mode".
- Payment is confirmed by the server asking Paystack directly (`verify`), so it works even though the Paystack account's webhook URL points at Primegram. To also receive webhooks, point Paystack at `https://nrtvvddlnreqskzqksss.supabase.co/functions/v1/bz-paystack-webhook` (only one URL per Paystack account).
- With no payment keys at all, checkout offers a clearly labelled simulated payment (`BAZAAR_ALLOW_SIMULATION=off` disables it).
- Refunds after a dispute are marked in the ledger; send the money back from the Paystack dashboard. Seller payouts are sent by an admin, then marked "I've sent it".

## Android app
- `android/` is a small WebView wrapper (package `ke.co.primegramx.auroramarket`) that opens the live store at `https://aurora-empire.vercel.app/market/`, so web updates reach the app without a new APK. Paystack checkout (and bank 3-D Secure pages during payment) stay in the app; other links open in the browser. Photo uploads offer the gallery and, on Android 10+, the system camera — no camera permission.
- Build: `KEYSTORE=/path/to/aurora-market.p12 KEYSTORE_PASS=... ./build-apk.sh` → `../../downloads/aurora-market.apk`. Raise `VERSION_CODE` for each release, sign every update with the same key, and update `data-version` and `data-sha256` on the Prime Store listing.
