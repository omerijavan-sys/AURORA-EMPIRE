-- VeriPulse public hash ledger (Cloudflare D1 / SQLite).
-- Zero media storage: only hashes, public keys, signatures and the small signed payload are kept. Never image or audio bytes.
--
-- Apply:  npx wrangler d1 execute veripulse-ledger --remote --file=./schema.sql

CREATE TABLE IF NOT EXISTS proofs (
  id              TEXT PRIMARY KEY,                -- VeriPulse Proof ID, e.g. VP-7K2M-Q9XRT
  sha256_hash     TEXT UNIQUE NOT NULL,            -- 64 hex chars; UNIQUE also gives the lookup index
  public_key_jwk  TEXT NOT NULL,                   -- {"kty":"EC","crv":"P-256","x":…,"y":…}
  signature       TEXT NOT NULL,                   -- ES256 (P1363 r‖s) base64url
  media_type      TEXT NOT NULL,                   -- MIME type, e.g. image/png
  captured_at     TEXT NOT NULL,                   -- ISO-8601 with milliseconds
  device_summary  TEXT,                            -- short, human-readable device line
  trust_score     INTEGER,                         -- 100 for live captures; NULL when unknown
  verified_count  INTEGER DEFAULT 1,               -- bumped on each public certificate lookup
  payload         TEXT NOT NULL,                   -- canonical signed payload JSON, so anyone can re-check the signature
  live_capture    INTEGER NOT NULL DEFAULT 0,      -- 1 = captured live in VeriPulse, 0 = sealed/imported file
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_proofs_created_at ON proofs (created_at);

-- Fixed-window publish limits per hashed client IP (abuse protection for the open POST endpoint).
CREATE TABLE IF NOT EXISTS publish_rate (
  ip_hash   TEXT NOT NULL,
  window    INTEGER NOT NULL,                      -- unix hour
  count     INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (ip_hash, window)
);
