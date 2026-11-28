ALTER TABLE wallets DROP CONSTRAINT IF EXISTS wallets_currency_check;
ALTER TABLE wallets ADD CONSTRAINT wallets_currency_check CHECK (currency IN ('IDR','USD','SGD','MYR','EUR','GBP','JPY','CNY','KRW','AUD','CAD','CHF','THB','HKD','PHP','INR'));
ALTER TABLE wallets ALTER COLUMN opening_balance TYPE NUMERIC(24,6) USING opening_balance::numeric;
ALTER TABLE transactions ALTER COLUMN amount TYPE NUMERIC(24,6) USING amount::numeric;
ALTER TABLE transactions ADD COLUMN currency TEXT NOT NULL DEFAULT 'IDR';
ALTER TABLE transactions ADD COLUMN to_amount NUMERIC(24,6);
ALTER TABLE transactions ADD COLUMN to_currency TEXT;
ALTER TABLE transactions ADD COLUMN exchange_rate NUMERIC(24,12);
UPDATE transactions t SET currency = w.currency FROM wallets w WHERE t.wallet_id = w.id;
-- Backfill every legacy transfer first. Older app versions only allowed IDR wallets.
UPDATE transactions
SET currency = 'IDR', to_currency = 'IDR', to_amount = amount, exchange_rate = 1
WHERE transaction_type = 'transfer';
-- If a matching pair of wallets exists, use their stored currencies.
UPDATE transactions t SET currency = fw.currency, to_currency = tw.currency, to_amount = t.amount, exchange_rate = 1
FROM wallets fw, wallets tw
WHERE t.transaction_type = 'transfer' AND t.from_wallet_id = fw.id AND t.to_wallet_id = tw.id;

ALTER TABLE transactions ADD CONSTRAINT transactions_currency_check
  CHECK (currency IN ('IDR','USD','SGD','MYR','EUR','GBP','JPY','CNY','KRW','AUD','CAD','CHF','THB','HKD','PHP','INR'));
ALTER TABLE transactions ADD CONSTRAINT transactions_to_currency_check
  CHECK (to_currency IS NULL OR to_currency IN ('IDR','USD','SGD','MYR','EUR','GBP','JPY','CNY','KRW','AUD','CAD','CHF','THB','HKD','PHP','INR'));
-- Transfer field consistency is enforced by the transaction service.

CREATE TABLE currency_rates (
  id BIGSERIAL PRIMARY KEY,
  user_id TEXT NOT NULL,
  base_currency TEXT NOT NULL DEFAULT 'IDR' CHECK (base_currency = 'IDR'),
  quote_currency TEXT NOT NULL CHECK (quote_currency IN ('USD','SGD','MYR','EUR','GBP','JPY','CNY','KRW','AUD','CAD','CHF','THB','HKD','PHP','INR')),
  rate NUMERIC(24,12) NOT NULL CHECK (rate > 0),
  rate_date DATE NOT NULL,
  provider TEXT NOT NULL DEFAULT 'Frankfurter',
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, base_currency, quote_currency)
);
CREATE INDEX idx_currency_rates_user_fetched ON currency_rates(user_id, fetched_at DESC);