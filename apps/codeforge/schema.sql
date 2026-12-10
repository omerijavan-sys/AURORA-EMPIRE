-- CodeForge Live publishing ledger (Cloudflare D1 / SQLite).
--   sandboxes:   published project snapshots (canonical JSON, at most 16 KB each), served at /s/<id>
--   rate_limits: fixed-window publish counters per hashed client IP
--
-- Apply:  npx wrangler d1 execute codeforge-db --remote --file=./schema.sql

CREATE TABLE IF NOT EXISTS sandboxes (
  id           TEXT PRIMARY KEY,                 -- 8 characters, e.g. k7Qm2xRt
  title        TEXT NOT NULL,
  runtime      TEXT NOT NULL,                    -- 'web' | 'python'
  data         TEXT NOT NULL,                    -- canonical snapshot JSON (validated on insert, <= 16384 bytes)
  bytes        INTEGER NOT NULL,
  delete_hash  TEXT NOT NULL,                    -- SHA-256 of the publisher's delete token
  views        INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS rate_limits (
  ip_hash      TEXT NOT NULL,
  bucket       TEXT NOT NULL,                    -- 'publish'
  window       INTEGER NOT NULL,                 -- unix hour
  count        INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (ip_hash, bucket, window)
);
