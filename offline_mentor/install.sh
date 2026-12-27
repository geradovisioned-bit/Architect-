#!/usr/bin/env bash
# Hardened installer for Offline Banking Enterprise Architect Mentor (Ubuntu 24.04)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
python3 -m venv "$ROOT/.venv"
if [[ -d "$ROOT/wheels" ]]; then
  "$ROOT/.venv/bin/pip" install --no-index --find-links="$ROOT/wheels" -r "$ROOT/requirements.txt"
else
  "$ROOT/.venv/bin/pip" install -r "$ROOT/requirements.txt"
fi
mkdir -p "$ROOT/data/uploads" "$ROOT/data/backups" "$ROOT/fonts" "$ROOT/diagrams"
chmod 700 "$ROOT/data/uploads" "$ROOT/data/backups"
echo "Bundled fonts count: $(ls -1 "$ROOT/fonts"/*.ttf 2>/dev/null | wc -l)"
echo "Install complete. Start offline with: ./start.sh"
