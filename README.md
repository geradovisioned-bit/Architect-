# Meridian Mentor — Offline Banking Enterprise Architect Mentor (Hardened Edition)

A fully offline-capable mentor, curriculum designer, and deterministic examiner designed for an IT Systems Administrator transitioning to Banking Enterprise IT Architect in 12 months (~1,200 hours, EU regulatory baseline).

## Quick Start (Live Web Console)
- Development server: `npm run dev` (Express + Node 22 built-in SQLite at `data/mentor.db`, port `3000`)
- Production build: `npm run build`

## Quick Start (Standalone Python / Streamlit Offline Edition on Ubuntu 24.04)
```bash
cd offline_mentor
./install.sh
./start.sh   # Strictly bound to 127.0.0.1:8501, gatherUsageStats=false
```

## Automated Unit Tests
```bash
PYTHONPATH=offline_mentor python3 -m unittest discover -s offline_mentor/tests -v
```
Tests verify exact integer boundary grading (`74/100` fails, `75/100` passes), small-quiz math (`2/3` fails, `3/4` passes), distinct retest pool rotation, sequential belt locking, and immutable dispute logging.

## Local CPU-Only Ollama Benchmark & Guardrails
Recommended models (<=16 GB RAM combined, leaving >=48 GB for KVM labs):
- `qwen3:8b` (~5.2 GB Q4_K_M, Apache 2.0)
- `llama3.1:8b` (~4.9 GB Q4_K_M, Llama 3.1 Community License)

Measure real tokens/sec on your CPU:
```bash
OLLAMA_NUM_PARALLEL=1 OLLAMA_MAX_LOADED_MODELS=1 ollama run qwen3:8b --verbose \
  "Explain the transactional outbox pattern in 4 bullet points."
```

## Hardened Backup & Restore
```bash
./offline_mentor/backup.sh
# Stop app first, then:
./offline_mentor/restore.sh offline_mentor/data/backups/mentor-bundle-<timestamp>.tar.gz
```
