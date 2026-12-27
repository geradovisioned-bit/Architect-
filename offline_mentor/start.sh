#!/usr/bin/env bash
# Start Streamlit UI strictly bound to 127.0.0.1 with telemetry disabled.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
export STREAMLIT_BROWSER_GATHER_USAGE_STATS=false
export OLLAMA_MAX_LOADED_MODELS=1
export OLLAMA_NUM_PARALLEL=1
exec "$ROOT/.venv/bin/streamlit" run "$ROOT/app.py" \
  --server.address 127.0.0.1 \
  --server.port 8501 \
  --server.headless true \
  --browser.gatherUsageStats false
