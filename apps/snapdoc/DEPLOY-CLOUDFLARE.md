# Deploy SnapDoc Studio to Cloudflare Pages + D1 (zero cost)

Everything fits Cloudflare's free tier. Pages hosts the static app; one Pages Function serves `/api/docs` (optional
sync); D1 (SQLite) stores it. **Document images are never uploaded**: only text-only records (title, OCR text,
receipt/contract analysis), end-to-end encrypted in the browser, reach D1. A record is capped at 96 KB.

The app works fully without any of this. Scanning, OCR, analysis, PDF, signatures, the encrypted vault and CSV export
all run in the browser. Without `/api`, sync says "Cloud sync isn't available on this copy" and every change waits in
the local vault (with deletions queued in localStorage) until a sync can reach the server.

## 1. One-time setup

```bash
cd apps/snapdoc
npx wrangler login
# Already done on 2026-12-10: D1 database snapdoc-db (5c8fa80c-9a57-4562-9740-7ed63162a4e0) exists with schema.sql
# applied, and its id is in wrangler.toml. For a fresh account you would run:
#   npx wrangler d1 create snapdoc-db && npm run db:init:remote
npx wrangler pages secret put RATE_SALT      # optional: any long random string (hashes client IPs for rate limiting)
```

## 2. Deploy

Either connect the GitHub repo in the Cloudflare dashboard (Workers & Pages → Create → Pages → Connect to Git):

| Setting | Value |
| --- | --- |
| Project name | `snapdoc` (matches `name` in `wrangler.toml`) |
| Production branch | `main` |
| Root directory | `apps/snapdoc` |
| Build command | `npm run build:pages` |
| Build output directory | `out` |
| Environment variable | `NODE_VERSION = 22` |

Because `wrangler.toml` has `pages_build_output_dir`, Pages treats it as the source of truth, so the `DB` →
`snapdoc-db` binding applies automatically.

Or deploy from your machine:

```bash
npm run build:pages
npx wrangler pages deploy
```

`functions/` is picked up automatically. No file in `out/` is near the 25 MiB Pages limit: the build is about 1.6 MB.
tesseract.js's worker, WASM core and English model load from jsDelivr at run time (pinned versions in
`src/lib/ocr/engine.ts`) and are cached by the service worker and IndexedDB, so OCR works offline after the first scan.

## 3. Let the AURORA EMPIRE site copy sync too (optional)

The copy at `/snapdoc/` on auroraprime.co.ke / aurora-empire.vercel.app (and the Android app, which opens it) has no
`/api`. To let it sync through this deployment, rebuild that copy with the Pages URL:

```bash
NEXT_PUBLIC_SYNC_API=https://<your-project>.pages.dev npm run export
```

`/api/docs` already allows those two origins via CORS (`functions/_lib/cors.ts`); add others with the
`ALLOWED_ORIGINS` variable (comma-separated).

## 4. Run it locally exactly like production

```bash
npm run db:init:local      # local D1 file under .wrangler/
npm run pages:dev          # http://localhost:8788 with /api on local D1
```

## API

| Method | Path | Notes |
| --- | --- | --- |
| `GET` | `/api/docs?vault=&cursor=` | Encrypted records stored after `cursor` (server time), 200 per page. |
| `POST` | `/api/docs` | Body `{ vault, items: [{ id, ciphertext, updatedAt, deleted? }] }`, max 10 items × 96 KB. Last write wins by `updatedAt`. 5,000 records per vault. `SYNC_LIMIT_PER_HOUR` per IP (default 600). |

## Security model

- **Vault at rest**: every record and page image is sealed with AES-256-GCM before IndexedDB. The data key is created on
  the device. With a passcode, it is wrapped with PBKDF2-SHA256 (310,000 rounds) and only held in memory after unlock.
- **Sync**: the sync code (120 random bits) never leaves the user's devices. The browser derives
  `vaultId = SHA-256("snapdoc-sync-id:" + code)` and an AES-256-GCM key via HKDF. D1 holds only ciphertext and the hash.
  Anyone with the code can read and write that vault, so the app tells users to keep it private.
