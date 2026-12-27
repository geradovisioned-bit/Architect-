"""Localhost-only Ollama advisory client with graceful offline fallback."""
from __future__ import annotations

import json
import urllib.parse
import urllib.request
from typing import Dict, Optional, Tuple


ALLOWED_HOSTS = {"127.0.0.1", "localhost", "::1"}


def validate_localhost_url(endpoint: str) -> Tuple[bool, str]:
    parsed = urllib.parse.urlparse(endpoint.strip())
    if parsed.scheme not in ("http", "https"):
        return False, "Only http:// or https:// localhost URLs allowed."
    if (parsed.hostname or "").lower() not in ALLOWED_HOSTS:
        return False, f"Rejected non-localhost host: {parsed.hostname}"
    return True, endpoint.strip().rstrip("/")


def ask_advisory_feedback(
    endpoint: str,
    model: str,
    prompt: str,
    num_ctx: int = 4096,
    num_thread: int = 16,
    timeout: int = 8,
) -> Dict[str, Optional[str]]:
    ok, result = validate_localhost_url(endpoint)
    if not ok:
        return {"available": "0", "label": "AI feedback, verify it", "feedback": None, "notice": result}

    clamped_ctx = max(4096, min(8192, int(num_ctx)))
    clamped_threads = max(1, min(16, int(num_thread)))
    payload = json.dumps(
        {
            "model": model,
            "stream": False,
            "options": {"num_ctx": clamped_ctx, "num_thread": clamped_threads, "temperature": 0.2},
            "system": "Give 3 short qualitative bullets. Never assign numeric scores, pass/fail, or belt unlocks.",
            "prompt": prompt[:4000],
        }
    ).encode("utf-8")

    req = urllib.request.Request(
        f"{result}/api/generate",
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            return {
                "available": "1",
                "label": "AI feedback, verify it",
                "feedback": data.get("response", "").strip(),
                "notice": "Generated on 127.0.0.1. Non-authoritative.",
            }
    except Exception:
        return {
            "available": "0",
            "label": "AI feedback, verify it",
            "feedback": None,
            "notice": "Ollama stopped or unreachable. Core lessons, quizzes, and SQLite progress remain fully usable.",
        }
