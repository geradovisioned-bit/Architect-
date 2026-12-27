#!/usr/bin/env bash
# Prepare offline air-gap bundle on a connected Ubuntu 24.04 machine (<= 25 GB wheels/apt + <= 30 GB Ollama).
# Review URLs and versions before running.
set -euo pipefail
OUT="${1:-./offline_bundle}"
mkdir -p "$OUT"/{wheels,debs,docs,ollama,checksums}

echo "[1/4] Downloading pinned Python wheels..."
pip download -r "$(dirname "$0")/requirements.txt" -d "$OUT/wheels"

echo "[2/4] Downloading Ubuntu 24.04 apt packages (dry-run list written if apt-get absent)..."
if command -v apt-get >/dev/null 2>&1; then
  apt-get -d install -o Dir::Cache::archives="$OUT/debs" python3-venv qemu-system-x86 libvirt-daemon-system nftables postgresql-client tcpdump || true
fi

echo "[3/4] Ollama pull commands (run manually if Ollama installed):"
echo "  OLLAMA_MAX_LOADED_MODELS=1 OLLAMA_NUM_PARALLEL=1 ollama pull qwen3:8b"
echo "  OLLAMA_MAX_LOADED_MODELS=1 OLLAMA_NUM_PARALLEL=1 ollama pull llama3.1:8b"

echo "[3b/4] Copying bundled offline PDF fonts & SVG diagrams (ReportLab needs ZERO extra apt libs)..."
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$OUT/fonts" "$OUT/diagrams"
cp -f "$SCRIPT_DIR"/fonts/*.ttf "$OUT/fonts/" 2>/dev/null || true
cp -f "$SCRIPT_DIR"/diagrams/*.svg "$OUT/diagrams/" 2>/dev/null || true

echo "[4/4] Generating SHA-256 manifest..."
(cd "$OUT" && find wheels debs docs ollama fonts diagrams -type f -print0 | xargs -0 -r sha256sum > checksums/SHA256SUMS)
echo "Offline bundle staged at $OUT"
