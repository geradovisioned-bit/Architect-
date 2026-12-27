# RB-002: DR Failover Drill, Chaos Game-Day Log & EU DORA Traceability

> **Scope:** Fictional *Nordic Meridian Bank* isolated lab estate (`ea-lab-pg01` / `ea-lab-pg02` and `meridian-pay` Linux network namespace). Never execute chaos injection or failover commands against production or host networking interfaces.

## 1. Service Tier Classification (Active-Passive vs Active-Active)

| Service Tier | Topology | CAP Trade-off (On Partition) | Target RTO | Target RPO | Primary Rationale |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Core Double-Entry Ledger (`ledger-db`) | **Active-Passive** (sync standby + STONITH quorum) | **CP** (Consistency over Availability) | `<= 15 min` | `0 tx` (RPO = 0) | Prevents split-brain double posting and preserves balanced ledger invariants. |
| Payment Clearing & Settlement Engine | **Active-Passive** (warm standby) | **CP** (idempotency keys required) | `<= 15 min` | `0 tx` (RPO = 0) | Avoids duplicate SEPA/ISO 20022 outbound instructions during failover. |
| Fraud Scoring & Velocity Engine | **Active-Active** (multi-zone stateless) | **AP** (graceful fallback rules) | `<= 2 min` | `<= 30 s` | Keeps card/payment screening resilient; degrades conservatively on stale cache. |
| Customer Read-Only Balance API | **Active-Active** (read replicas + cache) | **AP** (eventual consistency badge) | `<= 2 min` | `<= 5 s` | Read path serves recent snapshots with explicit `as_of` timestamp during cutover. |
| Audit Hash-Chain Log Sink | **Active-Passive** (append-only WORM replica) | **CP** (strict sequence integrity) | `<= 30 min` | `0 records` | Preserves tamper-evident cryptographic chaining across failover boundaries. |
| Identity / OIDC Token Broker | **Active-Active** (multi-AZ replicated store) | **AP** for token validation / **CP** for revocation | `<= 5 min` | `<= 10 s` | Maintains session continuity while enforcing strict key/revocation checks. |

## 2. Pre-Cutover Verification Checklist (Isolated KVM Lab)

Run inside the isolated KVM lab (`192.168.122.21` primary, `192.168.122.22` standby) before triggering failover:

```bash
# 1. Dry-run UTC clock baseline & runbook presence check
date -u '+[DRY-RUN] Drill clock baseline UTC: %Y-%m-%dT%H:%M:%SZ' && test -f portfolio/runbooks/RB-002-dr-failover-drill.md

# 2. Record drill start timestamp and verify zero replication lag on synchronous standby
date -u '+DRILL_START=%Y-%m-%dT%H:%M:%SZ'
ssh labuser@192.168.122.21 "psql -d postgres -c 'SELECT application_name, sync_state, write_lsn, flush_lsn, replay_lsn FROM pg_stat_replication;'"

# 3. Record post-failover promotion timestamp and confirm standby exited recovery
date -u '+DRILL_RECOVERED=%Y-%m-%dT%H:%M:%SZ'
ssh labuser@192.168.122.22 "psql -d meridian_ledger_lab -c 'SELECT pg_is_in_recovery();'"

# 4. Verify double-entry zero-sum ledger invariant after cutover
ssh labuser@192.168.122.22 "psql -d meridian_ledger_lab -c 'SELECT COALESCE(SUM(debit_cents - credit_cents), 0) AS net_imbalance FROM ledger_entries;'"
```

Expected pre/post signals:
- `sync_state = 'sync'` and `write_lsn == replay_lsn` prior to controlled cutover.
- `pg_is_in_recovery()` returns `f` on promoted standby (`ea-lab-pg02`).
- `net_imbalance = 0` confirming balanced double-entry postings.

## 3. Timed DR Failover Drill Record Template

| Metric / Milestone | Target | Measured (UTC ISO 8601 / Value) | Pass / Gap |
| :--- | :--- | :--- | :--- |
| Drill ID | — | `DR-DRILL-YYYY-MM-DD-01` | Template |
| Pre-Cutover Replication LSN | `write_lsn = replay_lsn` | `PENDING_LAB_RUN` | Pending |
| `DRILL_START` (Failure injected / cutover triggered) | — | `YYYY-MM-DDTHH:MM:SSZ` | Pending |
| `DRILL_DETECTED` (Alert / quorum loss observed) | `<= 2 min` | `YYYY-MM-DDTHH:MM:SSZ` | Pending |
| `DRILL_PROMOTED` (`pg_is_in_recovery() = f`) | `<= 10 min` | `YYYY-MM-DDTHH:MM:SSZ` | Pending |
| `DRILL_RECOVERED` (Ledger sum check = `0`, app smoke OK) | `RTO <= 15 min` | `YYYY-MM-DDTHH:MM:SSZ` | Pending |
| Measured Wall-Clock **RTO** | `<= 15 min` | `___ min ___ sec` | Pending |
| Measured Data Loss **RPO** (committed tx delta vs LSN) | `0 tx` | `___ tx` | Pending |
| Post-Drill Fencing Check (old primary fenced) | Confirmed | `YES / NO` | Pending |

> **Evidence Rule:** Never substitute whiteboard estimates for timed drill measurements. Attach raw command outputs, SHA-256 log digests, and remediation owners with due dates for any gap.

## 4. Isolated Chaos Game-Day Plan (`tc-netem` in `meridian-pay` Netns)

- **Steady-State Hypothesis:** Under 150 ms ± 25 ms jitter and 2% packet loss between the payment caller and ledger zone inside `meridian-pay`, client requests enforce finite deadlines, exponential backoff with randomized jitter, circuit breakers, and idempotency keys—preventing thundering-herd retries and zero duplicate ledger postings.
- **Blast Radius Boundary:** Strictly inside Linux network namespace `meridian-pay` on interface `veth-pay`. Host interfaces are never touched.
- **Dry-Run & Injection (isolated namespace only):**
  ```bash
  # Dry-run print
  echo "[DRY-RUN] sudo ip netns exec meridian-pay tc qdisc add dev veth-pay root netem delay 150ms 25ms loss 2%"

  # Execute inside isolated netns only
  sudo ip netns exec meridian-pay tc qdisc add dev veth-pay root netem delay 150ms 25ms loss 2%
  ```
- **Abort Criteria:** Immediately revert if namespace synthetic traffic shows duplicate idempotency keys, imbalanced ledger sum (`!= 0`), or host CPU/memory contention.
- **Mandatory Rollback Command:**
  ```bash
  sudo ip netns exec meridian-pay tc qdisc del dev veth-pay root
  ```
- **Rollback Verification:**
  ```bash
  sudo ip netns exec meridian-pay tc qdisc show dev veth-pay
  ```
- **Post-Drill VM Restore:** Revert `ea-lab-pg01` snapshot and re-sync the standby replica after exporting drill evidence logs.

## 5. EU DORA Operational Resilience Traceability

- **Baseline Regulation:** EU Digital Operational Resilience Act — Regulation (EU) 2022/2554 (application date: **January 17, 2025**; source: `https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX%3A32022R2554`).
- **Evidence Mapped by This Runbook:**
  - ICT risk management & continuity procedures (documented tier RTO/RPO classification and fencing checks).
  - Digital operational resilience testing (scheduled isolated failover drills and chaos fault-injection game days with logged outcomes and remediation tracking).
  - Major ICT-related incident readiness (standardized UTC ISO 8601 detection/promotion/recovery timeline template and immutable evidence hashes).
- **`[UNVERIFIED]` Jurisdiction-Specific Items (Verify Before Real Compliance Filing):**
  - National Competent Authority (NCA) specific incident-reporting portal URLs, XML/JSON filing schemas, and local escalation contacts `[UNVERIFIED]`.
  - Exact statutory classification thresholds and hour-by-hour initial/intermediate/final filing windows under applicable RTS/ITS for the target member state `[UNVERIFIED]`.
  - Whether threat-led penetration testing (TLPT) applies to a specific entity's materiality designation `[UNVERIFIED]`.
