# ADR-004: Broadcom VCF vs Proxmox VE vs KVM/QEMU + k3s

- **Status:** Accepted (Green Belt Baseline)
- **Date:** 2026-12-27
- **Estate:** Nordic Meridian Bank (Fictional)
- **Sources:** EUR-Lex Regulation (EU) 2022/2554 (DORA); Proxmox VE Admin Guide; libvirt/KVM & k3s Docs

## Context
Nordic Meridian Bank must document a credible hypervisor/container platform strategy mitigating vendor lock-in and ICT concentration risk under EU DORA while keeping Tier-0 core ledgers operationally predictable.

## Comparison Matrix

| Criterion | Broadcom VCF | Proxmox VE | Raw KVM/QEMU + k3s |
| :--- | :--- | :--- | :--- |
| Integrated SDDC UI/Tooling | High (vSphere/NSX/vSAN) | Medium-High (Cluster UI) | Low (IaC/Ansible driven) |
| Recurring License Exposure | High (`[UNVERIFIED]` exact quote) | Optional support sub (`[UNVERIFIED]`) | Zero license fee (staffing cost remains) |
| Exit Portability | Medium-Low (proprietary NSX/vSAN APIs) | High (KVM/qcow2/LXC) | Very High (open OCI/qcow2/libvirt) |
| In-House Skill Requirement | Lower (widely taught) | Moderate | Higher (Linux SRE & CNI) |

## Decision
Adopt a **risk-tiered hybrid target**: keep stateless payment APIs and gateways on hardened `k3s` inside open KVM/OCI templates to prove portability and exit readiness first, run Tier-0 Core PostgreSQL VMs on dedicated low-latency storage with automated IaC, and retain an active phased migration playbook rather than a big-bang cutover.
