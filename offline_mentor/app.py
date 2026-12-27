"""Streamlit Offline Banking Enterprise Architect Mentor (Hardened Edition).
Bound strictly to 127.0.0.1 with gatherUsageStats=false and zero remote calls.
Run via: ./start.sh
"""
from __future__ import annotations

import pathlib
import sqlite3
import yaml
import streamlit as st

from engine import init_sqlite, grade_quiz, record_white_belt_attempt, select_next_pool, log_dispute
from ollama_client import ask_advisory_feedback

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
CONTENT_DIR = REPO_ROOT / "content"
DB_PATH = REPO_ROOT / "offline_mentor" / "data" / "mentor.db"
DB_PATH.parent.mkdir(parents=True, exist_ok=True)


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    init_sqlite(conn)
    return conn


def load_yaml(name: str):
    path = CONTENT_DIR / name
    with path.open("r", encoding="utf-8") as fh:
        return yaml.safe_load(fh)


st.set_page_config(page_title="Meridian Mentor — Offline Banking EA", layout="wide")
conn = get_conn()
approved = conn.execute("SELECT value FROM app_settings WHERE key='blueprint_approved'").fetchone()["value"] == "1"

st.title("Meridian Mentor — Offline Banking Enterprise Architect")
st.caption("Localhost-only (127.0.0.1) · SQLite · Zero telemetry · Ollama optional")

mode = st.sidebar.selectbox(
    "Select Mode",
    [
        "MODE 1: Blueprint",
        "MODE 2: Resources",
        "MODE 3: Belts & Exams",
        "MODE 4: 30-Day Apprenticeship",
        "MODE 5: RPG Scenarios",
        "MODE 6: Socratic Coach",
        "MODE 7: Skill Stack",
        "STATUS & Disputes",
    ],
)

if mode != "MODE 1: Blueprint" and mode != "STATUS & Disputes" and not approved:
    st.warning("Modes 2–7 are locked until you approve the Blueprint in MODE 1.")
    st.stop()

if mode == "MODE 1: Blueprint":
    bp = load_yaml("blueprint.yaml")
    st.subheader(bp["title"])
    col1, col2 = st.columns(2)
    with col1:
        st.write(f"Hardware: {bp['profile']['hardware']}")
        st.write(f"Jurisdiction: {bp['profile']['jurisdiction']}")
    with col2:
        if st.button("Approve Blueprint & Unlock Modes 2–7" if not approved else "Re-Lock Modes 2–7"):
            new_val = "0" if approved else "1"
            conn.execute("UPDATE app_settings SET value=? WHERE key='blueprint_approved'", (new_val,))
            conn.commit()
            st.rerun()
    st.dataframe(
        [
            {
                "Phase": f"Phase {p['number']}: {p['title']}",
                "Duration": p["duration_months"],
                "Total Hrs": p["total_hours"],
                "Lab Hrs": p["lab_hours"],
                "Lessons": p["lesson_count"],
                "Milestone": p["milestone"],
            }
            for p in bp["phases"]
        ],
        use_container_width=True,
    )
elif mode == "STATUS & Disputes":
    belts = conn.execute("SELECT * FROM belt_progress").fetchall()
    disputes = conn.execute("SELECT * FROM disputes").fetchall()
    st.subheader("Belt Gating State")
    st.table([dict(r) for r in belts])
    st.subheader("Immutable Dispute Log")
    st.table([dict(r) for r in disputes])
else:
    st.info(f"{mode} loaded from versioned YAML in {CONTENT_DIR}. For full interactive UI, run the primary web console on port 3000 or expand Streamlit panels as needed.")
