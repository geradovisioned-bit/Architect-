-- Fictional Nordic Meridian Bank — Double-Entry Ledger Baseline (PostgreSQL 17)
-- Run ONLY inside isolated KVM lab VM (e.g., ea-lab-pg01).

CREATE TABLE IF NOT EXISTS accounts (
  account_id UUID PRIMARY KEY,
  currency CHAR(3) NOT NULL CHECK (currency = 'EUR'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS journal_entries (
  entry_id UUID PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  posted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ledger_postings (
  posting_id BIGSERIAL PRIMARY KEY,
  entry_id UUID NOT NULL REFERENCES journal_entries(entry_id),
  account_id UUID NOT NULL REFERENCES accounts(account_id),
  amount_cents BIGINT NOT NULL CHECK (amount_cents <> 0),
  direction CHAR(1) NOT NULL CHECK (direction IN ('D', 'C'))
);

CREATE OR REPLACE FUNCTION enforce_balanced_entry() RETURNS trigger AS $$
DECLARE
  net_sum BIGINT;
BEGIN
  SELECT COALESCE(SUM(CASE WHEN direction = 'D' THEN amount_cents ELSE -amount_cents END), 0)
    INTO net_sum
    FROM ledger_postings
    WHERE entry_id = NEW.entry_id;
  IF net_sum <> 0 THEN
    RAISE EXCEPTION 'Unbalanced journal entry %: net_sum=%', NEW.entry_id, net_sum;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_balanced_entry ON ledger_postings;
CREATE CONSTRAINT TRIGGER trg_balanced_entry
  AFTER INSERT ON ledger_postings
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION enforce_balanced_entry();

REVOKE UPDATE, DELETE, TRUNCATE ON ledger_postings FROM PUBLIC;
