# PRIMEPASS · PrimegramX × Aurora Empire

Instant checkout links and storefronts for creators (beatmakers, developers, designers, local drops).
Paste your M-Pesa or Paystack details, add what you sell, and share one link. The buyer pays from their phone.

**Stack:** React 18 · Vite 6 · TypeScript (strict) · Tailwind CSS v4 · Lucide React · `lz-string`. About 83 KB gzipped.

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # signing, tamper detection, milestones, receipts
npm run build    # typecheck + production build in dist/
```

Open **Create**, tap **Load examples**, fill the seller profile, then tap **Preview** on a link.

## Honest limits

- **Payments are simulated until you connect a server.** With no `VITE_PAYMENTS_PROXY_URL` set, no money moves.
  Checkout shows a *Test mode* badge, and every receipt says **TEST MODE · NO MONEY MOVED** and is not proof of payment.
- **Links are signed, not secret.** Each link is signed with the seller's own key (ECDSA P-256, WebCrypto), so a changed
  price or payout number is detected and checkout refuses to open. Signing proves the link is unchanged and which key made it.
  It does not prove who the seller is. Buyers compare the **Seller ID** (e.g. `PP-7F3A-91C2-0B8E`) with the one on the
  seller's Primegram profile.
- **A download URL inside a link is readable by anyone holding the link**, paid or not. The builder warns about this.
  Hiding the file behind payment needs a server that checks the payment first.
- **Earnings are per device.** Orders are recorded where the buyer paid. Sellers can add a buyer's receipt link, which is accepted
  only for their own seller ID and only if its checksum matches. Cross-device tracking needs your payments server plus Supabase.
- **Receipt checksums catch accidents, not forgery.** In live mode a seller must confirm the M-Pesa or Paystack reference in
  their own statement before handing anything over.
- The signing key lives in the browser. **Back it up** in Account, because clearing site data creates a new seller ID.

## How a link works

`https://primegramx.co.ke/pay?pay=<lz-string(JSON{ p: payload, k: publicKey, s: signature })>`

- 1 item opens straight to checkout. 2 or more open a storefront.
- Decoding is strict: size limits, a schema check, https-only download links, and everything rendered as text.
- Services use milestones (percentages that sum to 100). The buyer pays one milestone at a time.
- USD items paid by M-Pesa are charged in KSh at the seller's own rate, shown to the buyer before paying.

`/pay` needs to serve this app. `vercel.json` has the rewrite. Receipts and previews use whatever address the app is opened on.

## Going live

Deploy a small server that talks to Daraja and Paystack, then set `VITE_PAYMENTS_PROXY_URL`. **Never put Daraja or Paystack
secret keys in `VITE_*` variables**, because those ship to every visitor.

| Method | Path | Body or query | Returns |
| --- | --- | --- | --- |
| POST | `/mpesa/stk-push` | `phone, amountKes, reference, seller{kind,number,account?}, description` | `{ checkoutRequestId }` |
| GET | `/mpesa/status?id=` | | `{ state: pending\|success\|cancelled\|failed, message, receipt? }` |
| POST | `/paystack/initialize` | `amount, currency, email, reference, subaccount?, callbackUrl` | `{ authorizationUrl }` |
| GET | `/paystack/verify?reference=` | | `{ state, message, providerRef? }` |

The server must confirm payment from Safaricom's callback and Paystack's webhook, not from anything the browser sends.
The live Daraja and Paystack paths in `src/services/payments.ts` are written to this contract but have **not** been run against the
real services. Test with Daraja sandbox and Paystack test keys first.

## Supabase (optional)

`SCHEMA_SQL` in `src/lib/supabase.ts` creates `sellers` and `orders` with row-level security. Sellers read only their own orders. Live
orders are meant to be inserted by your payment server (service role) from the provider callbacks. The browser can only add `test` rows.

## Layout

```
src/lib/crypto.ts        ECDSA signing, seller ID
src/lib/payLink.ts       encode/decode, validation, milestones, FX
src/lib/receipt.ts       receipt codes, canvas PNG, QR
src/lib/orders.ts        local order store + signing key storage
src/lib/supabase.ts      SCHEMA_SQL + SupabaseOrderStore
src/services/payments.ts M-Pesa Daraja and Paystack adapters (simulator + live)
src/pages/               Create, Checkout, Earnings, Account, VerifyReceipt
```
