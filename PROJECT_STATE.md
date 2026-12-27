# PROJECT_STATE.md — Meridian Mentor (Offline Banking EA)

## Profile & Baseline Decisions
- **Host OS:** Ubuntu 24.04 LTS (defaults)
- **Hardware:** 32 cores, 64 GB RAM, 1 TB SSD (CPU-only, no GPU)
- **Hypervisor / Lab Runtime:** KVM / QEMU + Linux `ip netns`
- **Regulatory Baseline:** EU (`DORA` Regulation (EU) 2022/2554 applied Jan 17, 2025; `BCBS 239`; `PCI DSS v4.0.1`)
- **Language / Users:** English, single user

## Stage Completion Status

| Stage | Description | Status | Notes |
| :--- | :--- | :--- | :--- |
| 1 | Skeleton (UI, SQLite schema, STATUS, backup/restore, YAML validator) | Complete | Live web console + `offline_mentor/` scripts |
| 2 | Scoring, gating & quiz engine (integer 75%, 3x pool, belt lock, disputes) | Complete | Python + TS unit tests verify 74/100 fail & 75/100 pass |
| 3 | Model connection (localhost-only Ollama, RAM/thread guardrails, fallback) | Complete | SSRF loopback check; `"AI feedback, verify it"` wrapper |
| 4 | MODE 1 Blueprint & approval/re-lock gate | Complete | 1,200 hrs across 4 phases + 1 TB SSD budget |
| 5 | 3 complete sample lessons (`LES-101/102/103`) + White Belt exam | Complete | Isolated lab cmds, injected mistakes, 3x distinct pools |
| 6 | Modes 2–7 (Resources, Belts, 30-Day, RPG, Socratic, Skill Stack) | Complete | 5 MB allowlist upload guard, 2-stuck hint lock, 3 underrated sources |
| 7 | Offline bundle scripts & clean-room manifest | Scripts Ready | Clean-room air-gapped VM install must be executed locally on Ubuntu host |
| 8A | Yellow Belt / Phase 2 (`LES-201/202/203`, `EXAM-BELT-YELLOW`, ADR-003, audit SQL) | Complete | 6 total lessons, 102 total quiz Qs |
| 8B | Green Belt (`LES-301/302/303`, `EXAM-BELT-GREEN`, ADR-004, k3s NetPol YAML) | Complete | 9 total lessons, 153 total quiz Qs (all 12 quizzes at strict 3x ratio) |
| 8C | Brown Belt (`LES-401/402/403`, `EXAM-BELT-BROWN`, RB-002 DR drill/chaos runbook) | Complete | 12 total lessons, 204 total quiz Qs (all 16 quizzes at strict 3x ratio) |
| 8D | Black Belt (`LES-501/502/503`, `EXAM-BELT-BLACK`, `ADR-005` FinOps/Strangler-Fig/ARB) | Complete | 15 total lessons, 255 total quiz Qs (all 20 quizzes at strict 3x ratio); full 5-belt curriculum complete |

## Known `[UNVERIFIED]` Items
- Specific national EU NCA DORA incident-reporting templates and deadlines
- LFCS, Broadcom VCP-VCF Architect, and ArchiMate/CISM/FinOps current exam fees
- Broadcom Learning & Coursera current annual subscription pricing
- Exact ISO 20022 PDF chapter citations & CIS Kubernetes Benchmark revision number
- External URLs for YouTube / underrated blogs (`RES-013`–`RES-016`) not live-checked
- Clean-room offline container reinstall (requires host Docker/KVM network-isolated run)
