"""Stdlib unit tests for offline_mentor/pdf_export.py ExportPlan guardrails.

Tests hidden-answer default, notes toggle, pending-topic tracking, and empty-tab rejection
without requiring reportlab to be installed globally in this container.
"""
from __future__ import annotations

import unittest

from pdf_export import build_export_plan


class TestPdfExportPlan(unittest.TestCase):
    def setUp(self) -> None:
        self.manifest = {
            "version": "1.0.0",
            "topics": [
                {"id": "LES-101", "phase": "PH-1", "module": "Core Integrity", "title": "Ledger", "estimated_hours": 18},
                {"id": "TOP-104", "phase": "PH-1", "module": "Core Integrity", "title": "ACID", "estimated_hours": 18},
            ],
        }
        self.topics = {
            "LES-101": {
                "id": "LES-101",
                "title": "Double-Entry Ledger",
                "explanation": {
                    "objective": "Verify balanced entries",
                    "sources": [{"title": "PostgreSQL", "status": "[UNVERIFIED]"}],
                },
                "lab_guide": {
                    "steps": [{"command": "psql -c 'SELECT 1;'", "expected_output": "1 (not yet run)"}],
                    "injected_fault": {"fix": "SECRET-FAULT-FIX"},
                },
                "practical": {
                    "brief": "Build fee split",
                    "model_answer": "SECRET-MODEL-ANSWER",
                },
                "practice": {
                    "questions": [
                        {"prompt": "Which type?", "explanation": "SECRET-EXPLANATION"}
                    ]
                },
            }
        }

    def test_hides_answers_and_notes_by_default(self) -> None:
        plan = build_export_plan(
            self.manifest,
            self.topics,
            scope="topic",
            target_id="LES-101",
            tabs=("explanation", "lab", "practical", "practice"),
            notes_by_topic={"LES-101": "MY-PRIVATE-NOTE"},
        )
        joined = "\n".join(plan.text_preview)
        self.assertIn("[UNVERIFIED]", joined)
        self.assertNotIn("SECRET-FAULT-FIX", joined)
        self.assertNotIn("SECRET-MODEL-ANSWER", joined)
        self.assertNotIn("SECRET-EXPLANATION", joined)
        self.assertNotIn("MY-PRIVATE-NOTE", joined)

    def test_includes_answers_and_notes_when_enabled(self) -> None:
        plan = build_export_plan(
            self.manifest,
            self.topics,
            scope="module",
            target_id="Core Integrity",
            tabs=("lab", "practical", "practice"),
            include_answers=True,
            include_notes=True,
            notes_by_topic={"LES-101": "MY-PRIVATE-NOTE"},
        )
        joined = "\n".join(plan.text_preview)
        self.assertIn("SECRET-FAULT-FIX", joined)
        self.assertIn("SECRET-MODEL-ANSWER", joined)
        self.assertIn("SECRET-EXPLANATION", joined)
        self.assertIn("MY-PRIVATE-NOTE", joined)
        self.assertEqual(len(plan.pending_topics), 1)

    def test_rejects_empty_tabs(self) -> None:
        with self.assertRaises(ValueError):
            build_export_plan(
                self.manifest,
                self.topics,
                scope="topic",
                target_id="LES-101",
                tabs=(),
            )


if __name__ == "__main__":
    unittest.main()
