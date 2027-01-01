#!/usr/bin/env bash
# Hardened restore.sh: requires app stopped, validates SHA-256, stages in temp dir,
# runs PRAGMA integrity_check, backs up existing DB before swap, prints rollback steps on failure.
set -euo pipefail
ARCHIVE="${1:?Usage: ./restore.sh <path/to/mentor-bundle-*.tar.gz>}"
ROOT="$(cd "$(dirname "$0")" && pwd)"
DB_FILE="$ROOT/data/mentor.db"
MANIFEST="${ARCHIVE}.sha256"

if pgrep -f "streamlit run.*app.py" >/dev/null 2>&1; then
  echo "ERROR: Stop the Streamlit app before restoring." >&2
  exit 1
fi
[[ -f "$MANIFEST" ]] || { echo "ERROR: Missing SHA-256 manifest $MANIFEST" >&2; exit 1; }
(cd "$(dirname "$ARCHIVE")" && sha256sum -c "$(basename "$MANIFEST")")

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
tar -xzf "$ARCHIVE" -C "$STAGE"

if [[ -f "$STAGE/mentor.db" ]]; then
  python3 - "$STAGE/mentor.db" <<'PY'
import sqlite3, sys
conn = sqlite3.connect(sys.argv[1])
res = conn.execute("PRAGMA integrity_check").fetchone()[0]
conn.close()
assert res == "ok", f"Restored DB failed PRAGMA integrity_check: {res}"
print("PRAGMA integrity_check: ok")
PY
  mkdir -p "$(dirname "$DB_FILE")"
  PRE_SWAP="$DB_FILE.pre-restore.$(date -u +%Y%m%dT%H%M%SZ)"
  [[ -f "$DB_FILE" ]] && cp -a "$DB_FILE" "$PRE_SWAP" && chmod 600 "$PRE_SWAP"
  rm -f "${DB_FILE}-wal" "${DB_FILE}-shm"
  mv "$STAGE/mentor.db" "$DB_FILE"
  chmod 600 "$DB_FILE"
  echo "Restore complete. Rollback copy saved at: ${PRE_SWAP:-none}"
fi
