#!/usr/bin/env bash
# Hardened online SQLite backup + content + portfolio archive with SHA-256 manifest & chmod 600.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$ROOT/.." && pwd)"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_DIR="$ROOT/data/backups"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

DB_FILE="$ROOT/data/mentor.db"
if [[ -f "$DB_FILE" ]]; then
  python3 - "$DB_FILE" "$STAGE/mentor.db" <<'PY'
import sqlite3, sys
src = sqlite3.connect(sys.argv[1])
dst = sqlite3.connect(sys.argv[2])
src.backup(dst)
res = dst.execute("PRAGMA integrity_check").fetchone()[0]
dst.close(); src.close()
assert res == "ok", f"Backup integrity_check failed: {res}"
PY
fi

cp -a "$REPO_ROOT/content" "$STAGE/content"
cp -a "$REPO_ROOT/portfolio" "$STAGE/portfolio"

ARCHIVE="$BACKUP_DIR/mentor-bundle-${STAMP}.tar.gz"
tar -czf "$ARCHIVE" -C "$STAGE" .
chmod 600 "$ARCHIVE"
(cd "$BACKUP_DIR" && sha256sum "$(basename "$ARCHIVE")" > "$(basename "$ARCHIVE").sha256")
chmod 600 "$ARCHIVE.sha256"
tar -tzf "$ARCHIVE" > /dev/null
echo "Verified backup created: $ARCHIVE"
