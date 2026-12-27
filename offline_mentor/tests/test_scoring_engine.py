"""Automated unit tests for deterministic scoring, 100-item fixtures,
small-quiz boundary math, belt locking, retest-pool separation, and immutable disputes.
"""
from __future__ import annotations

import sqlite3
import unittest

from engine import (
    grade_quiz,
    init_sqlite,
    log_dispute,
    record_white_belt_attempt,
    select_next_pool,
    shuffle_copy,
    validate_quiz_bank_ratio,
)


class TestHardenedScoringEngine(unittest.TestCase):
    def setUp(self) -> None:
        self.conn = sqlite3.connect(":memory:")
        init_sqlite(self.conn)

    def tearDown(self) -> None:
        self.conn.close()

    def test_100_item_synthetic_fixture_exact_boundary(self) -> None:
        """Proves 74/100 fails and 75/100 passes with zero rounding drift."""
        fail_74 = grade_quiz(74, 100, pass_mark_pct=75)
        self.assertFalse(fail_74.passed)
        self.assertEqual(fail_74.score_pct, 74.0)

        pass_75 = grade_quiz(75, 100, pass_mark_pct=75)
        self.assertTrue(pass_75.passed)
        self.assertEqual(pass_75.score_pct, 75.0)

        # Verify 120-item bank (4x30) boundary too
        self.assertFalse(grade_quiz(89, 120, 75).passed)  # 74.17%
        self.assertTrue(grade_quiz(90, 120, 75).passed)   # 75.00%

    def test_small_quiz_boundary_math(self) -> None:
        self.assertFalse(grade_quiz(2, 3, 75).passed)  # 66.67%
        self.assertTrue(grade_quiz(3, 3, 75).passed)   # 100%
        self.assertFalse(grade_quiz(5, 8, 75).passed)  # 62.5%
        self.assertTrue(grade_quiz(6, 8, 75).passed)   # 75.0%
        self.assertFalse(grade_quiz(0, 0, 75).passed)  # zero-division guard

    def test_retest_pool_separation_and_ratio(self) -> None:
        p1 = select_next_pool(None)
        p2 = select_next_pool(p1)
        p3 = select_next_pool(p2)
        self.assertEqual(p1, "primary")
        self.assertNotEqual(p1, p2)
        self.assertNotEqual(p2, p3)
        self.assertEqual(select_next_pool(p3), "primary")

        ok, _ = validate_quiz_bank_ratio(draw_count=8, total_questions=24)
        self.assertTrue(ok)
        bad, msg = validate_quiz_bank_ratio(draw_count=8, total_questions=23)
        self.assertFalse(bad)
        self.assertIn("24", msg)

    def test_shuffle_preserves_members(self) -> None:
        src = list(range(100))
        out = shuffle_copy(src)
        self.assertEqual(sorted(out), src)
        self.assertEqual(len(out), 100)

    def test_belt_locking_and_dispute_never_bypasses_gate(self) -> None:
        # Attempt 1 fails White Belt (74/100)
        res = record_white_belt_attempt(self.conn, "ATT-1", "primary", 74, 100, 75)
        self.assertFalse(res.passed)
        yellow = self.conn.execute(
            "SELECT status FROM belt_progress WHERE belt_id='BELT-YELLOW'"
        ).fetchone()[0]
        self.assertEqual(yellow, "LOCKED")

        # Logging a dispute NEVER unlocks Yellow Belt or rewrites score
        log_dispute(
            self.conn,
            "DSP-1",
            "WB-P1",
            "ATT-1",
            "74/100",
            "Question ambiguous between two options",
            "PostgreSQL 17 Docs Ch.13",
        )
        yellow_after_dispute = self.conn.execute(
            "SELECT status FROM belt_progress WHERE belt_id='BELT-YELLOW'"
        ).fetchone()[0]
        self.assertEqual(yellow_after_dispute, "LOCKED")

        # Attempt 2 from distinct retest pool passes White Belt (75/100)
        next_pool = select_next_pool("primary")
        self.assertEqual(next_pool, "retest_a")
        res2 = record_white_belt_attempt(self.conn, "ATT-2", next_pool, 75, 100, 75)
        self.assertTrue(res2.passed)
        yellow_unlocked = self.conn.execute(
            "SELECT status FROM belt_progress WHERE belt_id='BELT-YELLOW'"
        ).fetchone()[0]
        self.assertEqual(yellow_unlocked, "OPEN")


if __name__ == "__main__":
    unittest.main()
