# ADR-001: Append-Only Double-Entry Ledger Storage

- **Status:** Accepted (White Belt Baseline)
- **Date:** 2026-12-27
- **Estate:** Nordic Meridian Bank (Fictional)
- **Sources:** PostgreSQL 17 Documentation (Ch. 13 Concurrency Control); BIS BCBS 239

## Context
Banking account balances must conserve value across concurrent transfers, crashes, and regulatory audits. Updating a single mutable balance column in place destroys forensic lineage and risks floating-point rounding drift.

## Options Considered
1. **Mutable balance column (`DOUBLE PRECISION`)**: Simple reads, but loses history, fails reconciliation on errors, and suffers binary rounding drift.
2. **Append-only `ledger_postings` (`BIGINT` minor units) with deferred zero-sum constraint trigger**: Higher write discipline, guarantees exact integer conservation and full audit history.

## Decision
Adopt Option 2. All monetary amounts are stored as non-zero `BIGINT` minor units (e.g., EUR cents) inside immutable `ledger_postings` rows tied to a `journal_entries` record. `UPDATE`, `DELETE`, and `TRUNCATE` are revoked from application roles. Corrections require compensating reversal entries referencing the original `entry_id`.

## Consequences
- Positive: Deterministic reconciliation (`SUM = 0` per entry and currency), clear BCBS 239 lineage, tamper resistance.
- Negative: Fast balance queries require periodic indexed snapshot/materialized rollups reconciled back to the posting journal.
