-- Payment Settlement Pipeline - Database Schema

CREATE TABLE IF NOT EXISTS payments (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  amount      DECIMAL(18,2) NOT NULL CHECK (amount > 0),
  currency    VARCHAR(3) NOT NULL,
  country     VARCHAR(2) NOT NULL,
  status      VARCHAR(10) NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'settled', 'failed')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);

CREATE TABLE IF NOT EXISTS outbox_events (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  aggregate_id  UUID NOT NULL,
  topic         VARCHAR(255) NOT NULL,
  payload       JSONB NOT NULL,
  published     BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT fk_outbox_payment
    FOREIGN KEY (aggregate_id) REFERENCES payments(id)
);

CREATE INDEX IF NOT EXISTS idx_outbox_unpublished ON outbox_events(published, created_at)
  WHERE published = FALSE;

CREATE TABLE IF NOT EXISTS ledger_entries (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id      UUID NOT NULL,
  debit_account   VARCHAR(100),
  credit_account  VARCHAR(100),
  amount          DECIMAL(18,2) NOT NULL,
  currency        VARCHAR(3) NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT fk_ledger_payment
    FOREIGN KEY (payment_id) REFERENCES payments(id)
);

CREATE INDEX IF NOT EXISTS idx_ledger_payment ON ledger_entries(payment_id);

CREATE TABLE IF NOT EXISTS fraud_results (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id  UUID NOT NULL,
  risk_score  VARCHAR(10) NOT NULL CHECK (risk_score IN ('low','medium','high')),
  approved    BOOLEAN NOT NULL,
  evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT fk_fraud_payment
    FOREIGN KEY (payment_id) REFERENCES payments(id)
);

CREATE INDEX IF NOT EXISTS idx_fraud_payment ON fraud_results(payment_id);

CREATE TABLE IF NOT EXISTS consumer_acks (
  event_id       UUID NOT NULL,
  consumer_name  VARCHAR(50) NOT NULL,
  processed_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  PRIMARY KEY (event_id, consumer_name)
);
