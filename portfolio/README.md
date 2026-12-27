# Nordic Meridian Bank — Enterprise Architecture Portfolio (Fictional)

> All entities, IBANs, IP subnets, and metrics in this portfolio are strictly fictional for offline study.

## Directory Layout

- `diagrams/nordic-meridian-c4.svg` — Offline C4 Container & Zone Segmentation Diagram (DMZ -> Payments -> Core -> HSM/Backup)
- `adrs/ADR-001-double-entry-ledger.md` — Immutable append-only double-entry ledger decision record
- `adrs/ADR-002-eu-regulatory-mapping.md` — Baseline EU DORA / BCBS 239 / PCI DSS v4.0.1 control mapping (`[UNVERIFIED]` items flagged)
- `adrs/ADR-003-ha-replication-fencing.md` — PostgreSQL 17 sync replication, 3-domain quorum, and STONITH fencing ADR
- `adrs/ADR-004-vcf-vs-kvm-k3s.md` — Broadcom VCF vs Proxmox VE vs KVM/k3s exit-strategy comparison ADR
- `adrs/ADR-005-strangler-fig-tco.md` — FinOps 5-year TCO, peak TPS capacity math, Strangler-Fig migration & ARB defense ADR
- `scripts/01_double_entry_ledger.sql` — PostgreSQL 17 balanced posting DDL with deferred constraint trigger
- `scripts/02_audit_hash_chain.sql` — Tamper-evident hash-chained audit log DDL + integrity verification query
- `scripts/03_k3s_netpol_deny_all.yaml` — Default-deny Ingress/Egress Kubernetes NetworkPolicy + narrow CoreDNS rule
- `scripts/netns-zone-lab.sh` — Isolated Linux network namespace zone lab with dry-run & rollback
- `runbooks/RB-001-incident-triage.md` — Banking IT Incident Triage & Evidence Preservation Runbook
- `runbooks/RB-002-dr-failover-drill.md` — Active-Passive DR Failover Drill, `tc-netem` Chaos Game-Day Log & EU DORA Traceability

## Completeness Checklist

- [x] Fictional bank boundary & C4 offline SVG diagram
- [x] ADR-001: Append-only double-entry ledger integrity
- [x] ADR-002: Regulatory control mapping starter matrix
- [x] ADR-003: HA PostgreSQL replication + quorum/fencing ADR (Yellow Belt)
- [x] ADR-004: Broadcom VCF vs Proxmox vs KVM/k3s comparison ADR (Green Belt)
- [x] Isolated `ip-netns` + `nftables` zone segmentation script with rollback
- [x] PostgreSQL double-entry posting DDL, audit hash-chain SQL & k3s NetworkPolicy YAML
- [x] Phase 3: Timed DR failover report & chaos game-day log (`RB-002-dr-failover-drill.md`, Stage 8C — Brown Belt)
- [x] Phase 4: 5-year TCO workbook & Strangler-Fig migration cutover plan (`ADR-005-strangler-fig-tco.md`, Stage 8D — Black Belt)
