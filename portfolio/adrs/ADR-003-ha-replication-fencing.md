# ADR-003: PostgreSQL 17 HA Replication, Quorum & Fencing

- **Status:** Accepted (Yellow Belt Baseline)
- **Date:** 2026-12-27
- **Estate:** Nordic Meridian Bank (Fictional)
- **Sources:** PostgreSQL 17 Docs (Ch. 26 Replication & Ch. 25.3 PITR); EU DORA Reg. (EU) 2022/2554

## Context
The Core Ledger requires RPO = 0 within the primary metropolitan region without risking split-brain dual-primary divergence during a network partition.

## Options Considered
1. **2-node active-passive with ping-based auto-promotion**: Fails under 1-vs-1 WAN partition; high split-brain probability.
2. **Primary + Sync Standby (AZ-local) + Async DR Standby + 3rd failure-domain witness quorum & hard fencing**: Balances low commit latency against zero-data-loss durability and deterministic leader election.

## Decision
Adopt Option 2. Configure `synchronous_commit = on` with `FIRST 1` (or `ANY 1` across dual AZ standbys), dedicated least-privilege `REPLICATION` role, `max_slot_wal_keep_size` guardrails, and Patroni/DCS quorum backed by hard STONITH fencing. PITR base backups + WAL archive target off-host immutable storage verified via `pgbackrest verify`.

## Consequences
- Positive: Deterministic single-writer invariant; verifiable RPO = 0 locally; auditable PITR recovery markers.
- Negative: Requires 3rd failure-domain witness host and regular timed DR restore drills.
