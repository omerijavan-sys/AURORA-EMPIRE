-- SnapDoc Studio optional cloud sync (Cloudflare D1 / SQLite). Document IMAGES are NEVER stored here.
--   doc_records: text-only document records (title, OCR text, receipt/contract fields), end-to-end encrypted in the
--                browser with a key derived from the user's sync code. The server holds ciphertext only.
--
-- Apply:  npx wrangler d1 execute snapdoc-db --remote --file=./schema.sql

CREATE TABLE IF NOT EXISTS doc_records (
  vault_id     TEXT NOT NULL,                    -- SHA-256 of the user's sync code (the code itself never reaches the server)
  doc_id       TEXT NOT NULL,                    -- document id
  ciphertext   TEXT NOT NULL,                    -- base64url(iv ‖ AES-256-GCM(gzip(json))), '' when deleted
  updated_at   INTEGER NOT NULL,                 -- client ms timestamp; last write wins
  deleted      INTEGER NOT NULL DEFAULT 0,
  stored_at    INTEGER NOT NULL,                 -- server time in µs (ms × 1000 + n); pull cursor, immune to device clock skew
  PRIMARY KEY (vault_id, doc_id)
);

CREATE INDEX IF NOT EXISTS idx_doc_records_cursor ON doc_records (vault_id, stored_at);

-- Fixed-window request limits per hashed client IP (abuse protection for the open endpoint).
CREATE TABLE IF NOT EXISTS rate_limits (
  ip_hash      TEXT NOT NULL,
  bucket       TEXT NOT NULL,                    -- 'docs'
  window       INTEGER NOT NULL,                 -- unix hour
  count        INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (ip_hash, bucket, window)
);
