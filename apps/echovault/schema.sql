-- EchoVault optional cloud features (Cloudflare D1 / SQLite). Audio is NEVER stored here.
--   shared_notes: text-only study notes published with "Share Notes" (gzip + base64url JSON)
--   sync_items:   end-to-end encrypted note summaries; the server holds ciphertext only
--
-- Apply:  npx wrangler d1 execute echovault-db --remote --file=./schema.sql

CREATE TABLE IF NOT EXISTS shared_notes (
  id           TEXT PRIMARY KEY,                 -- EV-XXXXXXXXXX
  title        TEXT NOT NULL,
  data         TEXT NOT NULL,                    -- gzip + base64url of the SharedNotes JSON (validated on insert)
  bytes        INTEGER NOT NULL,
  delete_hash  TEXT NOT NULL,                    -- SHA-256 of the sharer's delete token
  views        INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS sync_items (
  vault_id     TEXT NOT NULL,                    -- SHA-256 of the user's sync code (the code itself never reaches the server)
  item_id      TEXT NOT NULL,                    -- session id
  ciphertext   TEXT NOT NULL,                    -- base64url(iv ‖ AES-256-GCM(gzip(json))), '' when deleted
  updated_at   INTEGER NOT NULL,                 -- client ms timestamp; last write wins
  deleted      INTEGER NOT NULL DEFAULT 0,
  stored_at    INTEGER NOT NULL,                 -- server time in µs (ms × 1000 + n); pull cursor, immune to device clock skew
  PRIMARY KEY (vault_id, item_id)
);

CREATE INDEX IF NOT EXISTS idx_sync_items_cursor ON sync_items (vault_id, stored_at);

-- Fixed-window request limits per hashed client IP (abuse protection for the open endpoints).
CREATE TABLE IF NOT EXISTS rate_limits (
  ip_hash      TEXT NOT NULL,
  bucket       TEXT NOT NULL,                    -- 'share' | 'sync'
  window       INTEGER NOT NULL,                 -- unix hour
  count        INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (ip_hash, bucket, window)
);
