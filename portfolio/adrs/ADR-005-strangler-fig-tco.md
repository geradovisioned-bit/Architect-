# ADR-005: FinOps 5-Year TCO, Peak TPS Sizing & Strangler-Fig Core Modernization

- **Status:** Proposed — Capstone Architecture Review Board (ARB) Baseline
- **Estate:** Fictional *Nordic Meridian Bank* (all figures, account volumes, and cohort sizes are strictly fictional for offline study)
- **Frameworks Mapped:** EU DORA Regulation (EU) 2022/2554 (applied Jan 17, 2025) · BIS BCBS 239 · PCI DSS v4.0.1
- **Related Artifacts:** `ADR-001` (Double-Entry Ledger), `ADR-002` (Regulatory Matrix), `ADR-003` (HA Replication & Fencing), `ADR-004` (VCF vs KVM/k3s), `RB-002` (DR Failover Drill)

## 1. Context & Problem Statement

*Nordic Meridian Bank*'s fictional legacy core monolith combines deposit accounts, payment orchestration, and card PAN references inside a single release cycle with high annual maintenance costs and opaque risk-data exports. Replacing it with a big-bang weekend cutover risks split-brain balances, regulatory breach, and prolonged outage.

## 2. Decision Summary

1. Adopt an incremental **Strangler-Fig** modernization behind a stateless **Anti-Corruption Layer (ACL)** routing facade.
2. Enforce **single-writer ownership per migrated cohort**—never run naive bidirectional dual writes.
3. Size target compute and storage from **payroll peak TPS + N+1 headroom + multi-year WAL/backup retention**, not average traffic.
4. Track transparent **5-year FinOps TCO** including hardware, DR, storage, networking, power/cooling, 24×7 engineering labor, and switching/exit cost—marking every unquoted vendor fee `[UNVERIFIED]`.

## 3. Peak TPS & Storage Capacity Model (Deterministic Baseline)

Assumptions (fictional study baseline: 30,000,000 payment events/month, 15× payroll burst, 50% safety headroom above peak):

| Metric | Formula | Calculated Baseline |
| :--- | :--- | :--- |
| Average TPS | `30,000,000 / (30 × 86,400)` | **11.57 TPS** |
| Peak Payroll TPS | `11.57 × 15` | **173.6 TPS** |
| Target Sustainable Cluster TPS | `173.6 × 1.5` (keep surviving nodes `<= 67%` load) | **260.4 TPS** |
| Est. Write IOPS (Peak) | `173.6 tx/s × ~8 write ops (journal, entries, outbox, audit, WAL)` | **~1,389 IOPS** (design NVMe for >= 10,000 IOPS headroom) |
| Daily Raw WAL Generation | `(1,000,000 tx/day × 4 KB) / 1,048,576` | **3.81 GB / day** |
| 30-Day Local PITR WAL Reserve (2× safety) | `3.81 GB × 30 × 2` | **~229 GB** (excluding base data, indexes & off-host archive) |

> **Failure Mode Avoided:** Sizing for average load (`12 TPS`) guarantees outage on payroll Friday and leaves zero surviving capacity during single-node maintenance or failover.

## 4. 5-Year FinOps TCO Comparison (Illustrative Template — Unquoted Fees `[UNVERIFIED]`)

| Cost Driver (5-Year Total, Fictional EUR) | Option A: On-Prem KVM + k3s + PG17 | Option B: Licensed Hypervisor Suite (e.g., VCF) | Option C: Managed Public Cloud Multi-AZ |
| :--- | :--- | :--- | :--- |
| Compute, Storage & DR Hardware (incl. refresh reserve) | Placeholder baseline `[UNVERIFIED]` | Placeholder baseline `[UNVERIFIED]` | Included in instance/disk rates `[UNVERIFIED]` |
| Hypervisor / Platform Licenses (5 yrs) | €0 open-source license | Binding vendor quote required `[UNVERIFIED]` | Managed service markup `[UNVERIFIED]` |
| Cross-AZ / Cross-Region Egress & High-IOPS Storage | Internal dark-fiber / DC lease `[UNVERIFIED]` | Internal dark-fiber / DC lease `[UNVERIFIED]` | Variable egress + replication bill `[UNVERIFIED]` |
| 24×7 SRE, DB & Security Staffing (Incremental Labor) | Higher custom-ops staffing need `[UNVERIFIED]` | Lower hypervisor ops, higher renewal risk `[UNVERIFIED]` | Lower infra ops, higher FinOps governance `[UNVERIFIED]` |
| Exit / Switching Rehearsal Cost | Low (OCI + open IaC + PG17) | Moderate–High (migration labor) `[UNVERIFIED]` | High (egress + service parity) `[UNVERIFIED]` |
| **Renewal Shock Sensitivity (+30% License/Rate)** | Low exposure | **High exposure** `[UNVERIFIED]` | Moderate–High exposure `[UNVERIFIED]` |

> **Governance Rule:** Replace every `[UNVERIFIED]` cell with binding written procurement quotes, hardware depreciation schedules, and fully loaded FTE salary ranges before presenting final numbers to the Board. Never count open-source `$0 / €0` software license price as total cost of ownership.

## 5. Strangler-Fig Phased Migration Plan

| Wave | Scope | Authoritative Writer | Entry / Exit Gate | Rollback Trigger |
| :--- | :--- | :--- | :--- | :--- |
| **Wave 0** | Stateless ACL routing facade + cohort registry + audit hash chain | Legacy Core (100%) | Read-only latency `< 10 ms` p99; zero PANs in ACL logs | Disable routing flag -> direct Legacy path |
| **Wave 1** | Read-only shadow traffic parity (`balances`, `statements`) | Legacy Core (100%) | 30 days continuous shadow reconciliation diff = **0 cents** | Stop shadow mirror (zero customer impact) |
| **Wave 2** | Canary Cohort: internal staff & low-complexity test accounts | Single-Writer = New Core (staff cohort only) | Zero duplicate postings, zero ledger imbalance, DR drill passed | Flip cohort pointer back to Legacy after delta replay |
| **Wave 3** | Progressive retail deposit cohorts (1% -> 10% -> 50% -> 100%) | Single-Writer per account shard | Automated daily reconciliation = **0 cents** + DORA evidence log | Halt wave immediately if diff > €0.00 or p99 breach |
| **Wave 4** | Legacy retirement & WORM archival of statutory history | New Core (100%) | Zero live traffic for 90 days + checksummed archive retrieval test | Re-activate warm read-only archive query |

## 6. Regulatory Control Traceability (DORA · BCBS 239 · PCI DSS v4.0.1)

- **EU DORA (Regulation (EU) 2022/2554, applied Jan 17, 2025):** Phased waves contain operational blast radius; exit strategy protects against ICT third-party concentration risk; timed failover evidence references `RB-002-dr-failover-drill.md`. Exact national NCA filing templates/windows remain `[UNVERIFIED]`.
- **BCBS 239 (Risk Data Aggregation & Reporting):** Immutable append-only double-entry postings (`01_double_entry_ledger.sql`) plus SHA-256 chained audit records (`02_audit_hash_chain.sql`) replace fragile manual spreadsheets with deterministic end-to-end risk data lineage.
- **PCI DSS v4.0.1 (CDE Scope Minimization):** Cardholder PANs are tokenized at the edge; the ACL, New Core, and Risk Warehouse handle surrogate tokens only, backed by default-deny namespace segmentation (`03_k3s_netpol_deny_all.yaml`). Specific auditor chapter interpretations remain `[UNVERIFIED]`.

## 7. Rejected Alternatives

1. **Big-Bang Weekend Core Cutover:** Rejected due to uncontained blast radius, irreversible rollback complexity, and unacceptable regulator outage risk.
2. **Bidirectional Dual Writes:** Rejected because partial timeouts and schema differences inevitably cause silent balance divergence without a single authoritative writer.
3. **Average-TPS Single-Node Sizing:** Rejected due to payroll burst saturation and single-point-of-failure exposure.

## 8. Capstone ARB Defense Checklist

- [ ] Can explain why **Active-Passive CP** protects the core ledger over naive global Active-Active.
- [ ] Can walk through exact peak TPS (`173.6`), target capacity (`260.4`), and WAL reserve (`~229 GB`) math live.
- [ ] Discloses every unquoted vendor fee and jurisdiction-specific legal detail as `[UNVERIFIED]`.
- [ ] Demonstrates rollback trigger (`diff > €0.00` halts wave expansion immediately) and cohort single-writer ownership.
- [ ] Maps one set of concrete controls across **EU DORA**, **BCBS 239**, and **PCI DSS v4.0.1**.
