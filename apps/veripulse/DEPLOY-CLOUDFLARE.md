# Deploy VeriPulse to Cloudflare Pages + D1 (zero cost)

Everything fits Cloudflare's free tier: Pages hosts the static app, Pages Functions run `/api/proofs`, and D1 (SQLite)
stores the ledger. Only hashes, public keys, signatures and the small signed payload are stored, never media.

## 1. One-time setup

```bash
cd apps/veripulse
npx wrangler login
# Already done on 2026-12-10: D1 database veripulse-db (ef2bf5fd-d50d-44dc-8ee4-8f061a461da9) exists with schema.sql applied,
# and its id is in wrangler.toml. For a fresh account you would run:
#   npx wrangler d1 create veripulse-db && npm run db:init:remote
npx wrangler pages secret put RATE_SALT        # any long random string (hashes client IPs for rate limiting)
```

## 2. Deploy

Either connect the GitHub repo in the Cloudflare dashboard (Workers & Pages → Create → Pages → Connect to Git):

| Setting | Value |
| --- | --- |
| Root directory | `apps/veripulse` |
| Build command | `npm run build:pages` |
| Build output directory | `out` |
| Environment variable | `NODE_VERSION = 22` |

Name the Pages project `veripulse` (matching `name` in `wrangler.toml`). Because `wrangler.toml` has
`pages_build_output_dir`, Pages uses it as the source of truth, so the `DB` → `veripulse-db` binding is applied
automatically; no dashboard binding step is needed.

Or deploy from your machine:

```bash
npm run build:pages
npx wrangler pages deploy
```

`functions/` is picked up automatically, and `public/_redirects` maps every `/verify/<id>` to the certificate page.

## 3. Run it locally exactly like production

```bash
npm run db:init:local      # local D1 file under .wrangler/
npm run pages:dev          # http://localhost:8788 with /api/proofs on local D1
```

## How the fallbacks work

| Where it runs | Ledger | Share link |
| --- | --- | --- |
| Cloudflare Pages with `DB` bound | D1 (public, permanent) | `/verify/VP-XXXX-XXXXX` |
| `wrangler pages dev` without a D1 binding | in-memory store (until restart) | `/verify/VP-XXXX-XXXXX` |
| `next dev`, any static host, offline | this browser's localStorage | `/verify/?id=…#p=<signed receipt>` |

In the last mode the signed receipt travels inside the link's `#fragment` (never sent to any server), so the certificate
page can still re-check the ECDSA signature in the visitor's browser.

## API

| Method | Path | Notes |
| --- | --- | --- |
| `POST` | `/api/proofs` | Body `{ receipt, trustScore? }`, JSON only, max 16 KB. The server re-verifies the ECDSA signature and key fingerprint, rejects future timestamps, caps publishes per IP per hour (`PUBLISH_LIMIT_PER_HOUR`). `201` new, `200` already registered, `409` same file already registered under another ID (returns that proof), `422` bad signature, `429` rate-limited. |
| `GET` | `/api/proofs/:id` | Certificate lookup; increments `verified_count`. |
| `GET` | `/api/proofs?sha256=…` | Find a proof by file hash (used by Verify Media); doesn't count. |

Trust score: live captures are stored as 100. For sealed/imported files the publisher's forensic score is stored capped at
99 and labelled as their estimate. `verified_count` counts certificate page views, so treat it as popularity, not proof.
