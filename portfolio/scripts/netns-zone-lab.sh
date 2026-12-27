#!/usr/bin/env bash
# Isolated Banking Zone Lab (DMZ -> Payments -> Core) using Linux network namespaces.
# NEVER mutates host nftables, host CA store, or host routes.
# Usage: ./netns-zone-lab.sh [--dry-run | --apply | --rollback]

set -euo pipefail
MODE="${1:---dry-run}"

NAMESPACES=(meridian-rtr meridian-dmz meridian-pay meridian-core)

case "$MODE" in
  --dry-run)
    echo "[DRY-RUN] Would create isolated namespaces: ${NAMESPACES[*]}"
    echo "[DRY-RUN] Would apply default-drop nftables rules strictly inside meridian-rtr."
    echo "[DRY-RUN] Host firewall untouched."
    ;;
  --apply)
    for ns in "${NAMESPACES[@]}"; do
      sudo ip netns add "$ns" 2>/dev/null || true
    done
    sudo ip netns exec meridian-rtr nft -f - <<'NFT'
table inet meridian_fw {
  chain forward {
    type filter hook forward priority 0; policy drop;
    ct state established,related accept
    ip saddr 10.10.1.0/24 ip daddr 10.10.2.0/24 tcp dport 8443 accept
    ip saddr 10.10.2.0/24 ip daddr 10.10.3.0/24 tcp dport 5432 accept
    log prefix "meridian-drop: " counter drop
  }
}
NFT
    echo "Applied isolated zone policy inside meridian-rtr."
    ;;
  --rollback)
    for ns in "${NAMESPACES[@]}"; do
      sudo ip netns del "$ns" 2>/dev/null || true
    done
    echo "Removed all meridian-* isolated namespaces."
    ;;
  *)
    echo "Usage: $0 [--dry-run | --apply | --rollback]" >&2
    exit 1
    ;;
esac
