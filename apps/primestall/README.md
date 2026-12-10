# PrimeStall

A mobile-first creator storefront and instant checkout (link in bio + store), for Kenya first: M-Pesa STK push and
cards through Paystack, with automatic platform fee and affiliate splits.

- `/@username`: the public store. Four product types: digital downloads, 1:1 bookings with a slot picker, paid
  community access, and click-tracked affiliate links. Tapping a product opens a slide-up checkout with discount
  codes and an order bump.
- `/dashboard`: claim a username, build the store with a live phone preview, see conversion, gross revenue, net
  payout and top links, generate promoter links, view and export orders, and set up the payout account.
- `/order/<ref>?k=<key>`: the buyer's page; unlocks downloads (signed, expiring links), the booking and invites once
  Paystack confirms the payment.

Next.js App Router + TypeScript + Tailwind v4, built with vinext for Cloudflare Workers, D1 for data.
Deploy steps, secrets and the payment security model: [DEPLOY-CLOUDFLARE.md](DEPLOY-CLOUDFLARE.md).

```bash
npm ci
npm run typecheck && npm test && npm run build
```

| Path | What's there |
| --- | --- |
| `app/` | Pages and API route handlers |
| `components/` | Storefront, checkout drawer, order page, dashboard panels |
| `lib/money.ts` | All money math in integer minor units |
| `lib/server/checkout.ts` | Initialize, verify, webhook, fulfilment, downloads |
| `lib/client/` | One backend interface: the Worker API, or localStorage (mock) when no database is bound |
| `schema.sql` | D1 tables |
| `test/` | Node tests, including the payment rules against a fake Paystack |

Without `PAYSTACK_SECRET_KEY` the app runs mock payments; without a D1 binding it runs entirely in the browser.
