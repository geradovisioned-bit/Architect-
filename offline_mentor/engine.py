"""Deterministic scoring, pool rotation, belt gating, and dispute rules.
Pure Python stdlib — the LLM NEVER computes scores, XP, or gating state.
"""
from __future__ import annotations

import secrets
import sqlite3
from dataclasses import dataclass
from typing import Dict, List, Optional, Sequence, Tuple

POOL_ORDER = ("primary", "retest_a", "retest_b")


@dataclass(frozen=True)
class GradeResult:
    score_correct: int
    score_total: int
    score_pct: float
    passed: bool


def grade_quiz(score_correct: int, score_total: int, pass_mark_pct: int = 75) -> GradeResult:
    """Exact integer cross-multiplication grading: 74/100 fails, 75/100 passes."""
    if score_total <= 0:
        return GradeResult(0, 0, 0.0, False)
    clamped = max(0, min(score_correct, score_total))
    passed = (clamped * 100) >= (score_total * pass_mark_pct)
    pct = round((clamped * 10000) / score_total) / 100.0
    return GradeResult(clamped, score_total, pct, passed)


def select_next_pool(last_pool: Optional[str]) -> str:
    if not last_pool or last_pool not in POOL_ORDER:
        return POOL_ORDER[0]
    return POOL_ORDER[(POOL_ORDER.index(last_pool) + 1) % len(POOL_ORDER)]


def shuffle_copy(items: Sequence) -> List:
    copy = list(items)
    for i in range(len(copy) - 1, 0, -1):
        j = secrets.randbelow(i + 1)
        copy[i], copy[j] = copy[j], copy[i]
    return copy


def validate_quiz_bank_ratio(draw_count: int, total_questions: int) -> Tuple[bool, str]:
    needed = draw_count * 3
    if total_questions < needed:
        return False, f"Requires >= {needed} questions (3x draw_count={draw_count}), found {total_questions}"
    return True, "OK"


def init_sqlite(conn: sqlite3.Connection) -> None:
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS app_settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS belt_progress (
            belt_id TEXT PRIMARY KEY,
            status TEXT NOT NULL CHECK (status IN ('LOCKED','OPEN','PASSED')),
            best_score_pct REAL NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS quiz_attempts (
            attempt_id TEXT PRIMARY KEY,
            quiz_id TEXT NOT NULL,
            pool_used TEXT NOT NULL,
            score_correct INTEGER NOT NULL,
            score_total INTEGER NOT NULL,
            score_pct REAL NOT NULL,
            passed INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS disputes (
            dispute_id TEXT PRIMARY KEY,
            item_id TEXT NOT NULL,
            attempt_id TEXT NOT NULL,
            original_score TEXT NOT NULL,
            rationale TEXT NOT NULL,
            cited_source TEXT NOT NULL,
            status TEXT NOT NULL CHECK (status IN ('Open','Kept','Adjusted','Question-Fixed'))
        );
        """
    )
    conn.execute("INSERT OR IGNORE INTO app_settings (key, value) VALUES ('blueprint_approved', '0')")
    conn.execute("INSERT OR IGNORE INTO belt_progress VALUES ('BELT-WHITE', 'OPEN', 0)")
    conn.execute("INSERT OR IGNORE INTO belt_progress VALUES ('BELT-YELLOW', 'LOCKED', 0)")
    conn.commit()


def record_white_belt_attempt(
    conn: sqlite3.Connection,
    attempt_id: str,
    pool_used: str,
    correct: int,
    total: int,
    pass_mark_pct: int = 75,
) -> GradeResult:
    grade = grade_quiz(correct, total, pass_mark_pct)
    conn.execute(
        "INSERT INTO quiz_attempts VALUES (?, 'EXAM-BELT-WHITE', ?, ?, ?, ?, ?)",
        (attempt_id, pool_used, grade.score_correct, grade.score_total, grade.score_pct, 1 if grade.passed else 0),
    )
    if grade.passed:
        conn.execute(
            "UPDATE belt_progress SET status='PASSED', best_score_pct=MAX(best_score_pct, ?) WHERE belt_id='BELT-WHITE'",
            (grade.score_pct,),
        )
        conn.execute(
            "UPDATE belt_progress SET status='OPEN' WHERE belt_id='BELT-YELLOW' AND status='LOCKED'"
        )
    else:
        conn.execute(
            "UPDATE belt_progress SET best_score_pct=MAX(best_score_pct, ?) WHERE belt_id='BELT-WHITE' AND status!='PASSED'",
            (grade.score_pct,),
        )
    conn.commit()
    return grade


def log_dispute(
    conn: sqlite3.Connection,
    dispute_id: str,
    item_id: str,
    attempt_id: str,
    original_score: str,
    rationale: str,
    cited_source: str,
) -> None:
    """Append-only immutable dispute log. NEVER alters quiz_attempts or belt_progress."""
    conn.execute(
        "INSERT INTO disputes VALUES (?, ?, ?, ?, ?, ?, 'Open')",
        (dispute_id, item_id, attempt_id, original_score, rationale, cited_source),
    )
    conn.commit()
