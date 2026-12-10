# Deploy CodeForge Live to Cloudflare Pages + D1 (zero cost)

Everything fits Cloudflare's free tier. Pages hosts the static app; Pages Functions run `/api/sandboxes` (the publishing
ledger); D1 (SQLite) stores published snapshots. Code is never executed on the server.

The app works without any of this: on a plain static host, Publish falls back to links that carry the code in their
`#fragment`.

## 1. One-time setup

```bash
cd apps/codeforge
npx wrangler login
# Already done on 2026-12-10: D1 database codeforge-db (5263f024-ca3d-42a5-bb4a-3d14f695e4b4) exists with schema.sql
# applied, and its id is in wrangler.toml. For a fresh account you would run:
#   npx wrangler d1 create codeforge-db && npm run db:init:remote
npx wrangler pages secret put RATE_SALT      # optional: any long random string (hashes client IPs for rate limiting)
```

## 2. Deploy

Connect the GitHub repo in the Cloudflare dashboard (Workers & Pages → Create → Pages → Connect to Git):

| Setting | Value |
| --- | --- |
| Project name | `codeforge` (matches `name` in `wrangler.toml`) |
| Production branch | `main` |
| Root directory | `apps/codeforge` |
| Build command | `npm run build:pages` |
| Build output directory | `out` |
| Environment variable | `NODE_VERSION = 22` |

Because `wrangler.toml` has `pages_build_output_dir`, Pages treats it as the source of truth, so the `DB` →
`codeforge-db` binding and `PUBLISH_LIMIT_PER_HOUR` apply automatically.

Or deploy from your machine:

```bash
npm run build:pages
npx wrangler pages deploy
```

`functions/` is picked up automatically, `public/_redirects` maps every `/s/<id>` to the viewer page, and
`public/_headers` sets basic security headers (deliberately no CSP: sandboxes inherit it and user apps must be able to
load any CDN; isolation comes from the iframe sandbox).

## 3. Run it locally exactly like production

```bash
npm run db:init:local      # local D1 file under .wrangler/
npm run pages:dev          # http://localhost:8788 with /api on local D1
```

## API

| Method | Path | Notes |
| --- | --- | --- |
| `POST` | `/api/sandboxes` | Body `{ snapshot: { format: "codeforge.snapshot", v: 1, title, runtime: "web" \| "python", files: [{ path, content }] } }`. Max 40 files; the canonical JSON must be ≤ 16 KB (UTF-8 bytes). Returns `201 { id, deleteToken, bytes }`. `PUBLISH_LIMIT_PER_HOUR` per IP (default 20); only well-formed publishes count. |
| `GET` | `/api/sandboxes/:id` | Public read for `/s/<id>`; counts a view. `id` is 8 characters from a 56-letter alphabet. |
| `DELETE` | `/api/sandboxes/:id` | `Authorization: Bearer <deleteToken>`. Only the publishing browser holds the token (the server keeps its SHA-256). |

## Housekeeping

Old rows in `rate_limits` are harmless but can be pruned now and then:

```bash
npx wrangler d1 execute codeforge-db --remote --command "DELETE FROM rate_limits WHERE window < strftime('%s','now')/3600 - 48"
```
