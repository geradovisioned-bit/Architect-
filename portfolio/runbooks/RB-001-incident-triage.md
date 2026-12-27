# RB-001: Banking IT Incident Triage & Evidence Preservation

1. **Stabilize without destroying evidence:** Snapshot volatile logs and isolate compromised namespaces/bastions (`ip netns` or hypervisor VLAN quarantine) before wiping.
2. **Never patch live financial rows manually:** Freeze outbound relays if duplicates occur; reconcile via immutable reference IDs and compensating journal entries.
3. **Preserve timeline:** Record UTC detection time, containment time, affected customer/account count, and root-cause hypothesis for DORA major-incident evaluation (exact NCA reporting thresholds `[UNVERIFIED]`).
4. **Verify backups offline:** Before restoring, validate SHA-256 checksums and run `PRAGMA integrity_check` or ledger zero-sum checks in an isolated VM.
5. **Postmortem & ADR update:** Document preventive guardrail changes and bump corresponding versioned YAML/runbook files.
