-- Yape Transfer Service - Initial Schema
-- Challenge 2: Distributed Wallet Transfer Saga

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================
-- WALLETS (Write side)
-- ============================================================
CREATE TABLE IF NOT EXISTS wallets (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id      VARCHAR(100) NOT NULL,
  balance_cents NUMERIC(20,0) NOT NULL DEFAULT 0
                CONSTRAINT chk_wallet_balance_non_negative CHECK (balance_cents >= 0),
  blocked_cents NUMERIC(20,0) NOT NULL DEFAULT 0
                CONSTRAINT chk_wallet_blocked_non_negative CHECK (blocked_cents >= 0),
  currency      CHAR(3) NOT NULL,
  country       CHAR(2) NOT NULL,
  status        VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
                CONSTRAINT chk_wallet_status CHECK (status IN ('ACTIVE','BLOCKED','SUSPENDED')),
  version       INTEGER NOT NULL DEFAULT 0,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wallets_owner ON wallets(owner_id);

-- Seed wallets for testing
INSERT INTO wallets (id, owner_id, balance_cents, currency, country) VALUES
  ('11111111-1111-1111-1111-111111111111', 'user-peru-001',   100000, 'PEN', 'PE'),
  ('22222222-2222-2222-2222-222222222222', 'user-mexico-001',  50000, 'MXN', 'MX'),
  ('33333333-3333-3333-3333-333333333333', 'user-peru-002',   200000, 'PEN', 'PE'),
  ('44444444-4444-4444-4444-444444444444', 'user-mexico-002',  10000, 'MXN', 'MX')
ON CONFLICT (id) DO NOTHING;

-- ============================================================
-- TRANSFERS (Write side)
-- ============================================================
CREATE TABLE IF NOT EXISTS transfers (
  id                      UUID PRIMARY KEY,
  source_wallet_id        UUID NOT NULL,
  destination_wallet_id   UUID NOT NULL,
  amount_cents            NUMERIC(20,0) NOT NULL,
  source_currency         CHAR(3) NOT NULL,
  destination_currency    CHAR(3) NOT NULL,
  source_country          CHAR(2) NOT NULL,
  destination_country     CHAR(2) NOT NULL,
  status                  VARCHAR(30) NOT NULL DEFAULT 'PENDING',
  exchange_rate           NUMERIC(20,8),
  idempotency_key         VARCHAR(255) NOT NULL,
  correlation_id          VARCHAR(100) NOT NULL,
  requested_by            VARCHAR(100) NOT NULL DEFAULT 'anonymous',
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at            TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_transfers_idempotency ON transfers(idempotency_key);
CREATE INDEX IF NOT EXISTS idx_transfers_source_wallet    ON transfers(source_wallet_id);
CREATE INDEX IF NOT EXISTS idx_transfers_destination_wallet ON transfers(destination_wallet_id);
CREATE INDEX IF NOT EXISTS idx_transfers_status           ON transfers(status);
CREATE INDEX IF NOT EXISTS idx_transfers_created_at       ON transfers(created_at DESC);

-- ============================================================
-- SAGA INSTANCES
-- ============================================================
CREATE TABLE IF NOT EXISTS saga_instances (
  id                      UUID PRIMARY KEY,
  status                  VARCHAR(30) NOT NULL DEFAULT 'PENDING',
  current_step            VARCHAR(30) NOT NULL DEFAULT 'CREATE',
  retry_count             INTEGER NOT NULL DEFAULT 0,
  step_history            JSONB NOT NULL DEFAULT '[]',
  compensation_context    JSONB,
  fx_timeout_at           TIMESTAMPTZ,
  country                 CHAR(2) NOT NULL DEFAULT 'PE',
  correlation_id          VARCHAR(100) NOT NULL,
  last_processed_event_id VARCHAR(100),
  version                 INTEGER NOT NULL DEFAULT 0,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_saga_status ON saga_instances(status)
  WHERE status NOT IN ('COMPLETED','FAILED','REVERSED');

-- ============================================================
-- PROCESSED EVENTS (Idempotency store)
-- ============================================================
CREATE TABLE IF NOT EXISTS processed_events (
  event_id        VARCHAR(100) NOT NULL,
  consumer_group  VARCHAR(100) NOT NULL,
  processed_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reversed        BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (event_id, consumer_group)
);

CREATE INDEX IF NOT EXISTS idx_processed_events_date ON processed_events(processed_at);

-- ============================================================
-- OUTBOX EVENTS (Transactional Outbox pattern)
-- ============================================================
CREATE TABLE IF NOT EXISTS outbox_events (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  topic           VARCHAR(200) NOT NULL,
  partition_key   VARCHAR(100) NOT NULL,
  payload         JSONB NOT NULL,
  status          VARCHAR(20) NOT NULL DEFAULT 'PENDING'
                  CONSTRAINT chk_outbox_status CHECK (status IN ('PENDING','PUBLISHED','FAILED')),
  retry_count     INTEGER NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at    TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_outbox_pending ON outbox_events(created_at ASC)
  WHERE status = 'PENDING';

-- ============================================================
-- TRANSFER READ MODEL (CQRS read side)
-- ============================================================
CREATE TABLE IF NOT EXISTS transfer_read_model (
  transfer_id             UUID PRIMARY KEY,
  status                  VARCHAR(30) NOT NULL DEFAULT 'PENDING',
  source_wallet_id        UUID NOT NULL,
  destination_wallet_id   UUID NOT NULL,
  amount_cents            NUMERIC(20,0) NOT NULL,
  source_currency         CHAR(3) NOT NULL,
  destination_currency    CHAR(3) NOT NULL,
  exchange_rate           NUMERIC(20,8),
  source_country          CHAR(2) NOT NULL,
  destination_country     CHAR(2) NOT NULL,
  current_step            VARCHAR(30) NOT NULL DEFAULT 'CREATE',
  step_history            JSONB NOT NULL DEFAULT '[]',
  failure_reason          TEXT,
  compensated             BOOLEAN NOT NULL DEFAULT FALSE,
  receipt_id              UUID,
  saga_events             JSONB NOT NULL DEFAULT '[]',
  created_at              TIMESTAMPTZ NOT NULL,
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at            TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_read_model_status     ON transfer_read_model(status);
CREATE INDEX IF NOT EXISTS idx_read_model_src_wallet ON transfer_read_model(source_wallet_id);
CREATE INDEX IF NOT EXISTS idx_read_model_updated    ON transfer_read_model(updated_at DESC);
