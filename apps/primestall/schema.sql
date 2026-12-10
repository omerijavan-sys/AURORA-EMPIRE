-- PrimeStall D1 schema (binding DB). Every amount is an INTEGER in minor units (cents): KES 1,500.00 = 150000.
-- Apply: npx wrangler d1 execute primestall-db --remote --file=./schema.sql   (safe to re-run)

CREATE TABLE IF NOT EXISTS creators (
  id            TEXT PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  token_hash    TEXT NOT NULL UNIQUE,          -- SHA-256 of the creator key; the key itself is never stored
  profile_json  TEXT NOT NULL,                 -- display name, bio, avatar, socials, theme (public)
  currency      TEXT NOT NULL DEFAULT 'KES',
  subaccount    TEXT,                          -- Paystack subaccount_code that receives the creator's split
  payout_label  TEXT,                          -- e.g. "Equity Bank ••4821" (shown in the dashboard only)
  created_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  id            TEXT PRIMARY KEY,
  creator_id    TEXT NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  type          TEXT NOT NULL CHECK (type IN ('download','coaching','community','link')),
  position      INTEGER NOT NULL DEFAULT 0,
  active        INTEGER NOT NULL DEFAULT 1,
  price_minor   INTEGER NOT NULL DEFAULT 0 CHECK (price_minor >= 0),
  public_json   TEXT NOT NULL,                 -- what buyers may see
  secret_json   TEXT NOT NULL DEFAULT '{}',    -- file URL / R2 key, meeting link, invite link: revealed only after payment
  updated_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS products_creator ON products (creator_id, position);

CREATE TABLE IF NOT EXISTS discounts (
  id            TEXT PRIMARY KEY,
  creator_id    TEXT NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  code          TEXT NOT NULL COLLATE NOCASE,
  kind          TEXT NOT NULL CHECK (kind IN ('percent','amount')),
  value         INTEGER NOT NULL CHECK (value > 0),   -- percent: basis points (2000 = 20%); amount: minor units
  product_id    TEXT,                                -- NULL = any product
  max_uses      INTEGER,
  expires_at    INTEGER,
  active        INTEGER NOT NULL DEFAULT 1,
  UNIQUE (creator_id, code)
);

CREATE TABLE IF NOT EXISTS affiliates (
  id             TEXT PRIMARY KEY,
  creator_id     TEXT NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  code           TEXT NOT NULL UNIQUE,
  name           TEXT NOT NULL,
  email          TEXT,
  commission_bps INTEGER NOT NULL CHECK (commission_bps BETWEEN 0 AND 9000),
  active         INTEGER NOT NULL DEFAULT 1,
  created_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS affiliates_creator ON affiliates (creator_id);

CREATE TABLE IF NOT EXISTS orders (
  reference         TEXT PRIMARY KEY,          -- our id, also the Paystack transaction reference
  access_hash       TEXT NOT NULL,             -- SHA-256 of the buyer's access key (in their order link only)
  creator_id        TEXT NOT NULL,
  product_id        TEXT NOT NULL,
  product_title     TEXT NOT NULL,             -- snapshot, so old orders still read well if the product is deleted
  buyer_email       TEXT NOT NULL,
  buyer_name        TEXT,
  buyer_phone       TEXT,
  method            TEXT NOT NULL,             -- mpesa | card | free | mock
  mode              TEXT NOT NULL,             -- live | test | mock
  currency          TEXT NOT NULL,
  subtotal_minor    INTEGER NOT NULL,
  discount_minor    INTEGER NOT NULL DEFAULT 0,
  bump_minor        INTEGER NOT NULL DEFAULT 0,
  total_minor       INTEGER NOT NULL,          -- the ONLY amount a payment is checked against
  platform_fee_minor INTEGER NOT NULL,
  affiliate_minor   INTEGER NOT NULL DEFAULT 0,
  creator_net_minor INTEGER NOT NULL,
  discount_code     TEXT,
  affiliate_id      TEXT,
  slot_start        INTEGER,                   -- coaching bookings (ms since epoch, UTC)
  status            TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','failed','flagged')),
  status_note       TEXT,
  paystack_id       TEXT,
  channel           TEXT,
  downloads         INTEGER NOT NULL DEFAULT 0,
  verified_at       INTEGER,                   -- last time we asked Paystack (throttles polling)
  created_at        INTEGER NOT NULL,
  paid_at           INTEGER
);
CREATE INDEX IF NOT EXISTS orders_creator ON orders (creator_id, created_at);
CREATE INDEX IF NOT EXISTS orders_affiliate ON orders (affiliate_id);

-- One row per coaching slot: UNIQUE stops double booking. Pending checkouts hold a slot for 15 minutes.
CREATE TABLE IF NOT EXISTS bookings (
  product_id   TEXT NOT NULL,
  slot_start   INTEGER NOT NULL,
  order_ref    TEXT NOT NULL,
  status       TEXT NOT NULL CHECK (status IN ('held','confirmed')),
  held_until   INTEGER NOT NULL,
  PRIMARY KEY (product_id, slot_start)
);

-- Paystack webhook deliveries already processed (idempotency on retries).
CREATE TABLE IF NOT EXISTS webhook_events (
  id           TEXT PRIMARY KEY,
  received_at  INTEGER NOT NULL
);

-- Store analytics: page views, product clicks, checkout starts.
CREATE TABLE IF NOT EXISTS events (
  creator_id   TEXT NOT NULL,
  product_id   TEXT,
  affiliate_id TEXT,
  kind         TEXT NOT NULL CHECK (kind IN ('view','click','checkout')),
  day          TEXT NOT NULL,                  -- YYYY-MM-DD (UTC)
  created_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS events_creator_day ON events (creator_id, day);

CREATE TABLE IF NOT EXISTS rate_limits (
  ip_hash  TEXT NOT NULL,
  bucket   TEXT NOT NULL,
  window   INTEGER NOT NULL,
  count    INTEGER NOT NULL,
  PRIMARY KEY (ip_hash, bucket, window)
);
