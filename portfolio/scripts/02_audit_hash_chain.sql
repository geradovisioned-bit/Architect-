-- Fictional Nordic Meridian Bank — Tamper-Evident Hash-Chained Audit Log (PostgreSQL 17)
-- Run ONLY inside isolated KVM lab VM (e.g., ea-lab-pg01).
-- Never store raw PANs, CVVs, or plaintext OAuth secrets inside redacted_payload.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS audit_chain (
  seq_id BIGSERIAL PRIMARY KEY,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  redacted_payload JSONB NOT NULL,
  prev_hash TEXT NOT NULL,
  row_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

REVOKE UPDATE, DELETE, TRUNCATE ON audit_chain FROM PUBLIC;

-- Verification query (returns any broken link rows; empty result = intact chain):
-- WITH ordered AS (
--   SELECT seq_id, prev_hash, row_hash,
--          LAG(row_hash, 1, 'GENESIS') OVER (ORDER BY seq_id) AS expected_prev
--   FROM audit_chain
-- )
-- SELECT * FROM ordered WHERE prev_hash <> expected_prev;
