# Deploy EchoVault to Cloudflare Pages + D1 (zero cost)

Everything fits Cloudflare's free tier. Pages hosts the static app; Pages Functions run `/api/notes` (shared study
notes) and `/api/sync` (encrypted sync); D1 (SQLite) stores both. **Audio is never uploaded**: only text-only shared
notes and end-to-end-encrypted sync blobs reach D1.

The app works without any of this: on a plain static host, Share Notes falls back to links that carry the notes in their
`#fragment`, and sync shows "needs the Cloudflare deployment".

## 1. One-time setup

```bash
cd apps/echovault
npx wrangler login
# Already done on 2026-12-10: D1 database echovault-db (f707b79e-835c-48f1-ba41-a0932a7fc6e7) exists with schema.sql
# applied, and its id is in wrangler.toml. For a fresh account you would run:
#   npx wrangler d1 create echovault-db && npm run db:init:remote
npx wrangler pages secret put RATE_SALT      # optional: any long random string (hashes client IPs for rate limiting)
```

## 2. Deploy

Either connect the GitHub repo in the Cloudflare dashboard (Workers & Pages → Create → Pages → Connect to Git):

| Setting | Value |
| --- | --- |
| Project name | `echovault` (matches `name` in `wrangler.toml`) |
| Root directory | `apps/echovault` |
| Build command | `npm run build:pages` |
| Build output directory | `out` |
| Environment variable | `NODE_VERSION = 22` |

Because `wrangler.toml` has `pages_build_output_dir`, Pages treats it as the source of truth, so the `DB` →
`echovault-db` binding applies automatically once the real `database_id` is in the file.

Or deploy from your machine:

```bash
npm run build:pages
npx wrangler pages deploy
```

`functions/` is picked up automatically, and `public/_redirects` maps every `/notes/<id>` to the shared-notes page.
No file in `out/` is near the 25 MiB Pages limit: transformers.js and ONNX Runtime's WASM load from jsDelivr at run
time and the Whisper weights come from the Hugging Face Hub, all cached by the browser after the first run.

## 3. Run it locally exactly like production

```bash
npm run db:init:local      # local D1 file under .wrangler/
npm run pages:dev          # http://localhost:8788 with /api on local D1
```

## API

| Method | Path | Notes |
| --- | --- | --- |
| `POST` | `/api/notes` | Body `{ data }`: gzip + base64url of the notes JSON (max 64 KB packed, 96 KB unpacked). The server decompresses with a hard cap and validates the shape before storing. Returns `201 { id, deleteToken }`. `SHARE_LIMIT_PER_HOUR` per IP (default 20). |
| `GET` | `/api/notes/:id` | Public read for `/notes/<id>`; counts a view. |
| `DELETE` | `/api/notes/:id` | `Authorization: Bearer <deleteToken>`. Only the sharing browser holds the token (the server keeps its SHA-256). |
| `GET` | `/api/sync?vault=&cursor=` | Encrypted rows stored after `cursor` (server time), 200 per page. |
| `POST` | `/api/sync` | Body `{ vault, items: [{ id, ciphertext, updatedAt, deleted? }] }`, max 10 items × 128 KB. Last write wins by `updatedAt`. 2,000 items per vault. `SYNC_LIMIT_PER_HOUR` per IP (default 600). |

## Sync security model

The sync code (120 random bits, shown as `XXXX-XXXX-XXXX-XXXX-XXXX-XXXX`) never leaves the user's devices. The browser
derives `vaultId = SHA-256("echovault-sync-id:" + code)` and an AES-256-GCM key via HKDF. Each session is gzipped and
encrypted before upload, so D1 holds only ciphertext and a hash. Anyone who has the code can read and write that vault,
so the app tells users to keep it private.

## How the fallbacks work

| Where it runs | Share Notes | Sync |
| --- | --- | --- |
| Cloudflare Pages with `DB` bound | D1, link `/notes/EV-XXXXXXXXXX/`, can unshare | works |
| `wrangler pages dev` without D1 | in-memory (until restart) | in-memory |
| `next dev`, any static host, offline | link `/notes/?id=…#d=<compressed notes>` (never sent to a server) | shows an error, local vault unaffected |
