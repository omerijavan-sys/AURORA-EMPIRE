# Deploy PrimeStall to Cloudflare Workers + D1

PrimeStall is a Next.js App Router app built with [vinext](https://github.com/cloudflare/vinext) (Next.js on Vite),
so it runs as a single Cloudflare **Worker** (pages, API routes and static assets). D1 stores creators, products,
orders and analytics. Everything fits the free plan (the built Worker is ~340 KiB gzipped).

| Piece | Where |
| --- | --- |
| Worker | `primestall` (name in `wrangler.toml`) |
| D1 database | `primestall-db`, id `b8022d29-e701-49ee-aa61-34f119997370`, created 2026-12-10, `schema.sql` applied |
| Optional R2 bucket | `FILES` binding, commented out in `wrangler.toml` (creators can paste private file links instead) |

## 1. Connect the repo (Workers Builds)

Cloudflare dashboard → **Workers & Pages → Create → Import a repository** → `aurora-empire`:

| Setting | Value |
| --- | --- |
| Project name | `primestall` |
| Root directory / Path | `apps/primestall` |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy --config dist/server/wrangler.json` |
| Build variable | `NODE_VERSION = 22` |

`npm run build` reads `wrangler.toml` and writes the deployable config to `dist/server/wrangler.json`, so the `DB`
binding comes from `wrangler.toml` automatically. Don't use the default `npx wrangler deploy`: the root
`wrangler.toml` points at vinext's entry, not the built Worker.

From a laptop instead: `npm ci && npm run build && npx wrangler deploy --config dist/server/wrangler.json`.

## 2. Secrets (Worker → Settings → Variables and Secrets → type "Secret")

| Name | Value | Without it |
| --- | --- | --- |
| `PAYSTACK_SECRET_KEY` | `sk_test_…` first, `sk_live_…` when you go live | **Mock mode**: checkout shows "Simulate payment", no money moves |
| `DOWNLOAD_SECRET` | any long random string | links are signed with a key derived from the Paystack key |
| `RATE_SALT` | any long random string | IPs are hashed with a fixed salt |

Plain variables already in `wrangler.toml`: `PLATFORM_FEE_BPS` (500 = 5%), `PAYSTACK_FEE_BEARER` (`subaccount` = the
creator pays Paystack's fee; `account` = the platform does). Optional `PUBLIC_BASE_URL` if you put the Worker behind a
custom domain and want Paystack callbacks to use it.

## 3. Paystack dashboard

Settings → API Keys & Webhooks:

- **Webhook URL** (test and live): `https://<your-worker-host>/api/webhooks/paystack`
- Callback URL: leave empty; every checkout sends its own (`/order/<ref>?k=<key>`).
- Kenya accounts: make sure **M-Pesa** (mobile money) and **Cards** are enabled as channels.

## 4. Open it in the Android app and Prime Store

The Android app and the Prime Store "Open" button go to `aurora-empire.vercel.app/primestall/`, a tiny page that
forwards to the Worker. After the first deploy put the Worker's address in `primestall/index.html`
(`var LIVE = "https://primestall.<subdomain>.workers.dev";`). The APK keeps any `*.workers.dev` page and
`checkout.paystack.com` inside the app, so no new APK is needed.

## How payments stay safe

1. `POST /api/checkout/initialize` prices the order **from D1** (product price, discount, add-on, platform fee,
   promoter commission, all integer cents) and stores it as `pending` before Paystack is called. The browser never
   sends a price.
2. Paystack is asked for exactly that amount: hosted checkout for cards (`/transaction/initialize`) or an M-Pesa STK
   push (`/charge`, `mobile_money.provider = "mpesa"`). When the creator has a payout subaccount, the platform keeps
   `transaction_charge = fee + commission` and the rest settles to the creator.
3. `POST /api/webhooks/paystack` checks `x-paystack-signature` (HMAC-SHA512 of the **raw** body with the secret key)
   before parsing anything. It never trusts the payload's amount: it calls `GET /transaction/verify/:reference` and
   compares the verified amount and currency with the stored order. A mismatch marks the order `flagged` and unlocks
   nothing.
4. `pending/failed → paid` is one conditional `UPDATE`, so duplicate or retried webhooks change nothing. Processed
   events are recorded in `webhook_events`.
5. The buyer's order page needs a secret access key (only in their link). Files are served through
   `/api/download/<token>`: HMAC-signed, expire after 24 hours, max 50 downloads per order.
6. Coaching slots are held for 15 minutes at checkout and confirmed on payment (`bookings` primary key stops double
   booking).

`npm test` covers these rules against a real SQLite copy of `schema.sql` and a fake Paystack API.

## Run locally

```bash
npm ci
npm run db:init:local                    # local D1 under .wrangler/
npm run build && npx wrangler dev --config dist/server/wrangler.json   # http://localhost:8787
```

`npm run dev` (Vite with HMR) also works. Without a D1 binding the app falls back to local mode: stores live in the
browser's localStorage and checkout is simulated. `/@demo` always runs in local mode, so nobody pays for sample items.
