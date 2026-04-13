-- Wallets de prueba para validación e2e
-- wallet-a: balance 100.00 PEN (10000 centavos)
-- wallet-b: balance 50.00 PEN  (5000 centavos)

CREATE TABLE IF NOT EXISTS wallets (
  id UUID PRIMARY KEY,
  balance BIGINT NOT NULL,
  currency CHAR(3) NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO wallets (id, balance, currency, version)
VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 10000, 'PEN', 1),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 5000,  'PEN', 1)
ON CONFLICT (id) DO NOTHING;
