# ADR-002: EU Regulatory Baseline Control Mapping

- **Status:** Draft — Baseline
- **Date:** 2026-12-27
- **Estate:** Nordic Meridian Bank (Fictional)
- **Jurisdiction:** EU

## Controls Mapped

| Control | Technical Artifact | Framework Reference | Verification Status |
| :--- | :--- | :--- | :--- |
| Zone Segmentation | `nftables` default-drop inside DMZ/Payments/Core | PCI DSS v4.0.1 (CDE scoping) | Verified (concept) |
| Ledger Lineage | Immutable `entry_id` + external correlation ID | BCBS 239 (Accuracy & lineage) | Verified (concept) |
| Operational Resilience Testing | Timed Active-Passive DR drills + chaos game days | EU DORA Reg. (EU) 2022/2554 (Jan 17, 2025) | Verified (regulation date) |
| Specific National Filing Windows | Local EU NCA reporting template timelines | Member-state DORA transposition | `[UNVERIFIED]` |
| HSM FIPS / Common Criteria Tier | External HSM procurement specification | Payment scheme certification rules | `[UNVERIFIED]` |
