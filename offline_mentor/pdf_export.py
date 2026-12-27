"""Offline PDF exporter for Meridian Mentor Learn pages.

Uses pinned pure-Python ReportLab (`reportlab==4.3.1`) with bundled local fonts
under `offline_mentor/fonts/`. Needs ZERO internet access and ZERO extra C/GTK/Pango
OS apt packages (unlike WeasyPrint, which requires libpango/libcairo/libgdk-pixbuf).

Can also run `build_export_plan(...)` with pure Python stdlib for testing hidden-answer
and missing-section logic in minimal environments.
"""
from __future__ import annotations

import datetime as dt
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Mapping, Sequence

ALLOWED_TABS = ("explanation", "lab", "practical", "practice")
FONT_DIR = Path(__file__).resolve().parent / "fonts"


@dataclass(frozen=True)
class ExportPlan:
    scope: str
    target_id: str
    title: str
    content_version: str
    export_date_utc: str
    tabs: tuple[str, ...]
    include_answers: bool
    include_notes: bool
    authored_topics: tuple[dict[str, Any], ...]
    pending_topics: tuple[dict[str, Any], ...]
    text_preview: tuple[str, ...]


def build_export_plan(
    manifest: Mapping[str, Any],
    topics_by_id: Mapping[str, dict[str, Any]],
    *,
    scope: str,
    target_id: str,
    tabs: Sequence[str],
    include_answers: bool = False,
    include_notes: bool = False,
    notes_by_topic: Mapping[str, str] | None = None,
) -> ExportPlan:
    """Validate export options and collect content without leaking hidden answers by default."""
    selected_tabs = tuple(t for t in tabs if t in ALLOWED_TABS)
    if not selected_tabs:
        raise ValueError("Select at least one valid tab: explanation, lab, practical, practice.")

    all_entries = manifest.get("topics", [])
    if scope == "topic":
        matched = [t for t in all_entries if t["id"] == target_id]
        title = f"{target_id}: {matched[0]['title']}" if matched else target_id
    elif scope == "module":
        matched = [t for t in all_entries if t["module"] == target_id]
        title = f"Module: {target_id}"
    elif scope == "phase":
        matched = [t for t in all_entries if t["phase"] == target_id]
        title = f"Phase Guide: {target_id}"
    else:
        raise ValueError(f"Unsupported scope: {scope}")

    if not matched:
        raise ValueError(f"No topics found for {scope}='{target_id}'.")

    authored: list[dict[str, Any]] = []
    pending: list[dict[str, Any]] = []
    for entry in matched:
        full = topics_by_id.get(entry["id"])
        if full:
            authored.append(full)
        else:
            pending.append(entry)

    if not authored:
        raise ValueError(f"No authored Learn topics exist yet for {scope}='{target_id}'.")

    notes = notes_by_topic or {}
    preview: list[str] = [title, f"Version {manifest.get('version', '1.0.0')}"]
    for t in authored:
        preview.append(t["title"])
        if "explanation" in selected_tabs:
            preview.append(t["explanation"]["objective"])
            for s in t["explanation"]["sources"]:
                preview.append(f"{s['title']} {s['status']}")
        if "lab" in selected_tabs:
            for step in t["lab_guide"]["steps"]:
                preview.append(step["command"])
                preview.append(step["expected_output"])
            if include_answers:
                preview.append(t["lab_guide"]["injected_fault"]["fix"])
        if "practical" in selected_tabs:
            preview.append(t["practical"]["brief"])
            if include_answers:
                preview.append(t["practical"]["model_answer"])
        if "practice" in selected_tabs:
            for q in t["practice"]["questions"]:
                preview.append(q["prompt"])
                if include_answers:
                    preview.append(q["explanation"])
        if include_notes and notes.get(t["id"], "").strip():
            preview.append(notes[t["id"]].strip())

    return ExportPlan(
        scope=scope,
        target_id=target_id,
        title=title,
        content_version=str(manifest.get("version", "1.0.0")),
        export_date_utc=dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d"),
        tabs=selected_tabs,
        include_answers=bool(include_answers),
        include_notes=bool(include_notes),
        authored_topics=tuple(authored),
        pending_topics=tuple(pending),
        text_preview=tuple(preview),
    )


def render_pdf_bytes(plan: ExportPlan, glossary_by_id: Mapping[str, dict[str, Any]], notes_by_topic: Mapping[str, str] | None = None) -> bytes:
    """Render an offline PDF using pinned ReportLab (`reportlab==4.3.1`) and bundled TTF fonts."""
    from io import BytesIO
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.platypus import (
        PageBreak,
        Paragraph,
        Preformatted,
        SimpleDocTemplate,
        Spacer,
        Table,
        TableStyle,
    )

    sans_path = FONT_DIR / "DejaVuSans.ttf"
    sans_bold_path = FONT_DIR / "DejaVuSans-Bold.ttf"
    mono_path = FONT_DIR / "JetBrainsMono-Regular.ttf"
    pdfmetrics.registerFont(TTFont("MeridianSans", str(sans_path)))
    pdfmetrics.registerFont(TTFont("MeridianSans-Bold", str(sans_bold_path)))
    pdfmetrics.registerFont(TTFont("MeridianMono", str(mono_path)))

    h1 = ParagraphStyle("H1", fontName="MeridianSans-Bold", fontSize=18, leading=22, textColor=colors.HexColor("#0f172a"), spaceAfter=6)
    h2 = ParagraphStyle("H2", fontName="MeridianSans-Bold", fontSize=12, leading=16, textColor=colors.HexColor("#0b3b66"), spaceBefore=10, spaceAfter=4)
    body = ParagraphStyle("Body", fontName="MeridianSans", fontSize=9, leading=13, textColor=colors.HexColor("#334155"), spaceAfter=4)
    code_style = ParagraphStyle("Code", fontName="MeridianMono", fontSize=7.2, leading=10, textColor=colors.HexColor("#0f172a"), backColor=colors.HexColor("#f1f5f9"), borderPadding=6, wordWrap="CJK")

    buf = BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=48, rightMargin=48, topMargin=52, bottomMargin=48, title=plan.title)
    story: list[Any] = []

    # Cover
    story.append(Spacer(1, 70))
    story.append(Paragraph("Meridian Mentor — Offline Banking EA", h2))
    story.append(Paragraph(plan.title, h1))
    story.append(Paragraph(f"Version v{plan.content_version} · Exported {plan.export_date_utc} (UTC)", body))
    story.append(Paragraph(f"Tabs: {', '.join(plan.tabs)} · Answers: {'INCLUDED' if plan.include_answers else 'EXCLUDED (default)'} · Notes: {'INCLUDED' if plan.include_notes else 'Excluded'}", body))
    story.append(PageBreak())

    # Contents
    story.append(Paragraph("Contents", h1))
    for t in plan.authored_topics:
        story.append(Paragraph(f"• {t['id']} — {t['title']} ({t['estimated_hours']} h)", body))
    if plan.pending_topics:
        story.append(Paragraph(f"• {len(plan.pending_topics)} pending topic(s) not yet authored", body))
    story.append(PageBreak())

    notes = notes_by_topic or {}
    for t in plan.authored_topics:
        story.append(Paragraph(f"{t['id']} — {t['title']}", h1))
        if "explanation" in plan.tabs:
            story.append(Paragraph("1. Explanation", h2))
            story.append(Paragraph(t["explanation"]["objective"], body))
            story.append(Paragraph(t["explanation"]["why_bank_cares"], body))
            for c in t["explanation"]["concepts"]:
                story.append(Paragraph(f"<b>{c['heading']}</b>: {c['body']}", body))
            for tid in t["explanation"]["key_terms"]:
                g = glossary_by_id.get(tid)
                if g:
                    story.append(Paragraph(f"<b>{g['term']}</b>: {g['short_definition']}", body))
            for s in t["explanation"]["sources"]:
                story.append(Paragraph(f"{s['title']} [{s['cost']} · {s['status']}] — {s['url']}", body))

        if "lab" in plan.tabs:
            story.append(Paragraph("2. Lab Guide", h2))
            story.append(Paragraph(f"<b>Isolation:</b> {t['lab_guide']['isolation_warning']}", body))
            for st in t["lab_guide"]["steps"]:
                story.append(Paragraph(f"<b>Step {st['step']}: {st['title']}</b>", body))
                story.append(Preformatted(st["command"], code_style, maxLineLength=92))
                story.append(Paragraph(f"Expected output: {st['expected_output']}", body))
            story.append(Paragraph(f"<b>Fault Drill:</b> {t['lab_guide']['injected_fault']['title']}", body))
            if plan.include_answers:
                story.append(Paragraph(f"Fix: {t['lab_guide']['injected_fault']['fix']}", body))
            else:
                story.append(Paragraph("Fix hidden (default export leaves answers out).", body))

        if "practical" in plan.tabs:
            story.append(Paragraph("3. Practical Task", h2))
            story.append(Paragraph(t["practical"]["brief"], body))
            rows = [["Criterion", "Points"]] + [[r["criterion"], str(r["points"])] for r in t["practical"]["rubric"]]
            tbl = Table(rows, colWidths=[410, 70])
            tbl.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eef1f5")), ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#dce2ea")), ("FONTNAME", (0, 0), (-1, 0), "MeridianSans-Bold"), ("FONTNAME", (0, 1), (-1, -1), "MeridianSans"), ("FONTSIZE", (0, 0), (-1, -1), 8)]))
            story.append(tbl)
            if plan.include_answers:
                story.append(Preformatted(t["practical"]["model_answer"], code_style, maxLineLength=92))
            else:
                story.append(Paragraph("Model answer omitted (default export leaves answers out).", body))

        if "practice" in plan.tabs:
            story.append(Paragraph("4. Practice Questions", h2))
            for pool in ("primary", "retest"):
                story.append(Paragraph(pool.title() + " Set", body))
                for idx, q in enumerate([x for x in t["practice"]["questions"] if x["pool"] == pool], 1):
                    story.append(Paragraph(f"{idx}. [{q['kind']}] {q['prompt']}", body))
                    for oi, opt in enumerate(q["options"]):
                        mark = " [CORRECT]" if (plan.include_answers and oi == q["correct_index"]) else ""
                        story.append(Paragraph(f"&nbsp;&nbsp;{chr(65 + oi)}) {opt}{mark}", body))
                    if plan.include_answers:
                        story.append(Paragraph(f"<i>Explanation:</i> {q['explanation']}", body))

        if plan.include_notes:
            note = notes.get(t["id"], "").strip()
            story.append(Paragraph("Personal Notes", h2))
            story.append(Paragraph(note or "No personal notes saved.", body))

        story.append(PageBreak())

    def draw_chrome(canvas: Any, _doc: Any) -> None:
        if canvas.getPageNumber() == 1:
            return
        canvas.saveState()
        canvas.setFont("MeridianMono", 7)
        canvas.setFillColor(colors.HexColor("#64748b"))
        canvas.drawString(48, A4[1] - 26, f"Meridian Mentor · v{plan.content_version} · {plan.export_date_utc}")
        canvas.drawRightString(A4[0] - 48, 24, f"Page {canvas.getPageNumber()}")
        canvas.restoreState()

    doc.build(story, onLaterPages=draw_chrome)
    return buf.getvalue()
