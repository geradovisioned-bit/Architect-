import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';
import type { LearnGlossary, LearnTopic, LoadedLearnContent } from './learnLoader.ts';

export type PdfScope = 'topic' | 'module' | 'phase';
export type PdfTab = 'explanation' | 'lab' | 'practical' | 'practice';

export interface PdfExportOptions {
  scope: PdfScope;
  targetId: string;
  tabs: PdfTab[];
  includeAnswers: boolean;
  includeNotes: boolean;
  notesByTopic: Map<string, string>;
}

export interface PdfExportPlan {
  scope: PdfScope;
  targetId: string;
  title: string;
  subtitle: string;
  contentVersion: string;
  exportDateUtc: string;
  tabs: PdfTab[];
  includeAnswers: boolean;
  includeNotes: boolean;
  authoredTopics: LearnTopic[];
  pendingTopics: Array<{ id: string; title: string; module: string; phase: string; estimated_hours: number }>;
  renderedTextPreview: string[];
}

const FONT_DIR = path.resolve(process.cwd(), 'offline_mentor', 'fonts');
const FONT_SANS = path.join(FONT_DIR, 'DejaVuSans.ttf');
const FONT_SANS_BOLD = path.join(FONT_DIR, 'DejaVuSans-Bold.ttf');
const FONT_MONO = path.join(FONT_DIR, 'JetBrainsMono-Regular.ttf');
const FONT_MONO_BOLD = path.join(FONT_DIR, 'JetBrainsMono-Bold.ttf');

export function buildPdfExportPlan(
  learnContent: LoadedLearnContent,
  options: PdfExportOptions
): PdfExportPlan {
  const validTabs: PdfTab[] = ['explanation', 'lab', 'practical', 'practice'];
  const tabs = options.tabs.filter((t): t is PdfTab => validTabs.includes(t));
  if (tabs.length === 0) {
    throw new Error('Select at least one tab to include in the PDF.');
  }

  let matchedManifest = learnContent.manifest.topics;
  let title = 'Meridian Mentor Study Guide';
  let subtitle = '';

  if (options.scope === 'topic') {
    matchedManifest = learnContent.manifest.topics.filter((t) => t.id === options.targetId);
    if (matchedManifest.length === 0) {
      throw new Error(`Unknown topic ID: ${options.targetId}`);
    }
    title = `${matchedManifest[0].id}: ${matchedManifest[0].title}`;
    subtitle = `Single Topic · ${matchedManifest[0].phase} · ${matchedManifest[0].module}`;
  } else if (options.scope === 'module') {
    matchedManifest = learnContent.manifest.topics.filter((t) => t.module === options.targetId);
    if (matchedManifest.length === 0) {
      throw new Error(`Unknown module: ${options.targetId}`);
    }
    title = `Module: ${options.targetId}`;
    subtitle = `${matchedManifest.length} planned topics in module`;
  } else if (options.scope === 'phase') {
    matchedManifest = learnContent.manifest.topics.filter((t) => t.phase === options.targetId);
    if (matchedManifest.length === 0) {
      throw new Error(`Unknown phase: ${options.targetId}`);
    }
    title = `Phase Guide: ${options.targetId}`;
    subtitle = `${matchedManifest.length} planned topics in phase`;
  }

  const authoredTopics: LearnTopic[] = [];
  const pendingTopics: PdfExportPlan['pendingTopics'] = [];
  for (const m of matchedManifest) {
    const full = learnContent.topics.get(m.id);
    if (full) authoredTopics.push(full);
    else {
      pendingTopics.push({
        id: m.id,
        title: m.title,
        module: m.module,
        phase: m.phase,
        estimated_hours: m.estimated_hours,
      });
    }
  }

  if (authoredTopics.length === 0) {
    throw new Error(
      `No authored Learn topics exist yet for ${options.scope} '${options.targetId}'.`
    );
  }

  // Build text manifest for automated verification checks (hidden answers, [UNVERIFIED], notes)
  const preview: string[] = [title, subtitle, `Version ${learnContent.manifest.version}`];
  for (const topic of authoredTopics) {
    preview.push(topic.title, topic.version);
    if (tabs.includes('explanation')) {
      preview.push(topic.explanation.objective, topic.explanation.why_bank_cares);
      for (const s of topic.explanation.sources) preview.push(s.title, s.status);
    }
    if (tabs.includes('lab')) {
      for (const st of topic.lab_guide.steps) preview.push(st.command, st.expected_output);
      if (options.includeAnswers) preview.push(topic.lab_guide.injected_fault.fix);
    }
    if (tabs.includes('practical')) {
      preview.push(topic.practical.brief);
      if (options.includeAnswers) preview.push(topic.practical.model_answer);
    }
    if (tabs.includes('practice')) {
      for (const q of topic.practice.questions) {
        preview.push(q.prompt);
        if (options.includeAnswers) preview.push(q.explanation);
      }
    }
    if (options.includeNotes) {
      const note = options.notesByTopic.get(topic.id)?.trim();
      if (note) preview.push(note);
    }
  }

  return {
    scope: options.scope,
    targetId: options.targetId,
    title,
    subtitle,
    contentVersion: learnContent.manifest.version,
    exportDateUtc: new Date().toISOString().slice(0, 10),
    tabs,
    includeAnswers: Boolean(options.includeAnswers),
    includeNotes: Boolean(options.includeNotes),
    authoredTopics,
    pendingTopics,
    renderedTextPreview: preview,
  };
}

function drawDoubleEntryVectorDiagram(doc: PDFKit.PDFDocument, x: number, y: number, w: number) {
  const h = 165;
  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke('#ffffff', '#dce2ea');
  doc.font('SansBold').fontSize(9.5).fillColor('#0f172a').text('Double-Entry Transfer Flow (Fictional Nordic Meridian Bank)', x + 12, y + 10);
  doc.font('Sans').fontSize(7.5).fillColor('#475569').text('One atomic SQL transaction · Integer EUR cents (BIGINT) · Zero-sum check runs at COMMIT', x + 12, y + 23);

  const boxY = y + 44;
  const boxH = 62;
  const gap = 14;
  const boxW = (w - 24 - gap * 3) / 4;

  const boxes = [
    { title: '1. BEGIN TX', lines: ['Transfer EUR 500.00', '50000 cents', 'ref: PAY-2026-0001'], stroke: '#0b3b66', fill: '#f7f8fa' },
    { title: '2. journal_entries', lines: ['1 header row', 'entry_id: UUID', 'UNIQUE(reference)'], stroke: '#475569', fill: '#f7f8fa' },
    { title: '3. ledger_postings', lines: ['D Acct B  +50000', 'C Acct A  -50000', 'BIGINT minor units'], stroke: '#475569', fill: '#f7f8fa' },
    { title: '4. Defer Check', lines: ['SUM(D - C) == 0?', '0 -> COMMIT', '!= 0 -> ROLLBACK'], stroke: '#0b3b66', fill: '#eef4fa' },
  ];

  boxes.forEach((b, i) => {
    const bx = x + 12 + i * (boxW + gap);
    doc.roundedRect(bx, boxY, boxW, boxH, 4).fillAndStroke(b.fill, b.stroke);
    doc.font('SansBold').fontSize(7.5).fillColor(i === 0 || i === 3 ? '#0b3b66' : '#0f172a').text(b.title, bx + 6, boxY + 8, { width: boxW - 12 });
    b.lines.forEach((ln, li) => {
      doc.font(li === 2 ? 'Mono' : 'Sans').fontSize(6.5).fillColor(li === 2 ? '#64748b' : '#0f172a').text(ln, bx + 6, boxY + 23 + li * 11, { width: boxW - 12 });
    });
    if (i < 3) {
      const ax1 = bx + boxW;
      const ax2 = ax1 + gap;
      const ay = boxY + boxH / 2;
      doc.moveTo(ax1, ay).lineTo(ax2 - 3, ay).strokeColor('#0b3b66').lineWidth(1.2).stroke();
      doc.moveTo(ax2 - 4, ay - 3).lineTo(ax2, ay).lineTo(ax2 - 4, ay + 3).fill('#0b3b66');
    }
  });

  doc.roundedRect(x + 12, y + 118, w - 24, 36, 4).fillAndStroke('#f7f8fa', '#dce2ea');
  doc.font('SansBold').fontSize(7.2).fillColor('#0f172a').text('Append-Only Guardrails', x + 20, y + 124);
  doc.font('Mono').fontSize(6.5).fillColor('#475569').text('REVOKE UPDATE, DELETE, TRUNCATE ON ledger_postings FROM PUBLIC;', x + 20, y + 134, { width: w - 40 });
  doc.font('Sans').fontSize(6.5).fillColor('#475569').text('Fix errors only by inserting a NEW compensating reversal entry linked to the original entry_id.', x + 20, y + 144, { width: w - 40 });
  doc.restore();
}

function drawOutboxVectorDiagram(doc: PDFKit.PDFDocument, x: number, y: number, w: number) {
  const h = 165;
  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke('#ffffff', '#dce2ea');
  doc.font('SansBold').fontSize(9.5).fillColor('#0f172a').text('Transactional Outbox & Idempotency Flow (Nordic Meridian Bank)', x + 12, y + 10);
  doc.font('Sans').fontSize(7.5).fillColor('#475569').text('No dual writes · One atomic DB commit · Relay uses SKIP LOCKED · Receiver checks key + SHA-256 hash', x + 12, y + 23);

  const boxY = y + 44;
  const boxH = 62;
  const gap = 14;
  const boxW = (w - 24 - gap * 3) / 4;
  const boxes = [
    { title: '1. Payment API', lines: ['POST /transfers', 'key: pay-9001', 'sha256: a4f2..9c'], stroke: '#0b3b66', fill: '#f7f8fa' },
    { title: '2. One ACID TX', lines: ['ledger_postings', 'payment_outbox', 'UNIQUE(key)'], stroke: '#0b3b66', fill: '#eef4fa' },
    { title: '3. Relay Worker', lines: ['Polls PENDING', 'FOR UPDATE', 'SKIP LOCKED'], stroke: '#475569', fill: '#f7f8fa' },
    { title: '4. Consumer', lines: ['pacs.008 rail', 'Same hash -> replay', 'Diff hash -> 409'], stroke: '#047857', fill: '#ecfdf5' },
  ];
  boxes.forEach((b, i) => {
    const bx = x + 12 + i * (boxW + gap);
    doc.roundedRect(bx, boxY, boxW, boxH, 4).fillAndStroke(b.fill, b.stroke);
    doc.font('SansBold').fontSize(7.5).fillColor(i === 3 ? '#047857' : i <= 1 ? '#0b3b66' : '#0f172a').text(b.title, bx + 6, boxY + 8, { width: boxW - 12 });
    b.lines.forEach((ln, li) => {
      doc.font(li === 2 ? 'Mono' : 'Sans').fontSize(6.5).fillColor('#334155').text(ln, bx + 6, boxY + 23 + li * 11, { width: boxW - 12 });
    });
    if (i < 3) {
      const ax1 = bx + boxW;
      const ax2 = ax1 + gap;
      const ay = boxY + boxH / 2;
      doc.moveTo(ax1, ay).lineTo(ax2 - 3, ay).strokeColor('#0b3b66').lineWidth(1.2).stroke();
      doc.moveTo(ax2 - 4, ay - 3).lineTo(ax2, ay).lineTo(ax2 - 4, ay + 3).fill('#0b3b66');
    }
  });
  doc.roundedRect(x + 12, y + 118, w - 24, 36, 4).fillAndStroke('#f7f8fa', '#dce2ea');
  doc.font('SansBold').fontSize(7.2).fillColor('#0f172a').text('Failure Safety Formula', x + 20, y + 124);
  doc.font('Mono').fontSize(6.5).fillColor('#0b3b66').text('At-least-once relay delivery + idempotent receiver = effectively-once payment', x + 20, y + 134, { width: w - 40 });
  doc.font('Sans').fontSize(6.5).fillColor('#475569').text('Crash after publish before marking SENT? Safe retry with same idempotency_key deduplicates cleanly.', x + 20, y + 144, { width: w - 40 });
  doc.restore();
}

function drawNetnsZonesVectorDiagram(doc: PDFKit.PDFDocument, x: number, y: number, w: number) {
  const h = 165;
  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke('#ffffff', '#dce2ea');
  doc.font('SansBold').fontSize(9.5).fillColor('#0f172a').text('Three-Zone Banking Segmentation (Isolated Linux ip netns)', x + 12, y + 10);
  doc.font('Sans').fontSize(7.5).fillColor('#475569').text('Host firewall untouched · Rules live strictly inside meridian-rtr · Default policy: DROP', x + 12, y + 23);

  const zW = (w - 56) / 3;
  // DMZ
  doc.roundedRect(x + 12, y + 42, zW, 66, 4).fillAndStroke('#fef2f2', '#b91c1c');
  doc.font('SansBold').fontSize(7.8).fillColor('#b91c1c').text('Zone 1: DMZ', x + 19, y + 50);
  doc.font('Mono').fontSize(6.5).fillColor('#0f172a').text('meridian-dmz · 10.10.1.0/24', x + 19, y + 63);
  doc.font('Sans').fontSize(6.5).fillColor('#475569').text('Untrusted edge gateway\nNo direct Core access', x + 19, y + 76, { width: zW - 14 });
  // RTR
  const rx = x + 28 + zW;
  doc.roundedRect(rx, y + 42, zW, 66, 4).fillAndStroke('#eef4fa', '#0b3b66');
  doc.font('SansBold').fontSize(7.8).fillColor('#0b3b66').text('meridian-rtr (nftables)', rx + 7, y + 50);
  doc.font('Mono').fontSize(6.1).fillColor('#0f172a').text('policy drop;\nALLOW est,related\nALLOW .1->.2:8443\nALLOW .2->.3:5432', rx + 7, y + 62, { width: zW - 14 });
  // Pay & Core stacked on right
  const rightX = x + 44 + zW * 2;
  doc.roundedRect(rightX, y + 42, zW, 30, 4).fillAndStroke('#fffbeb', '#b45309');
  doc.font('SansBold').fontSize(7.2).fillColor('#92400e').text('Pay: 10.10.2.0/24 (:8443)', rightX + 7, y + 53, { width: zW - 14 });
  doc.roundedRect(rightX, y + 78, zW, 30, 4).fillAndStroke('#ecfdf5', '#047857');
  doc.font('SansBold').fontSize(7.2).fillColor('#047857').text('Core: 10.10.3.0/24 (:5432)', rightX + 7, y + 89, { width: zW - 14 });

  // Arrows
  doc.moveTo(x + 12 + zW, y + 75).lineTo(rx - 2, y + 75).strokeColor('#0b3b66').lineWidth(1.2).stroke();
  doc.moveTo(rx + zW, y + 57).lineTo(rightX - 2, y + 57).strokeColor('#047857').lineWidth(1.2).stroke();
  doc.moveTo(rx + zW, y + 93).lineTo(rightX - 2, y + 93).strokeColor('#0b3b66').lineWidth(1.2).stroke();

  doc.roundedRect(x + 12, y + 118, w - 24, 36, 4).fillAndStroke('#f7f8fa', '#dce2ea');
  doc.font('SansBold').fontSize(7.2).fillColor('#b91c1c').text('BLOCKED: DMZ -> Core (10.10.1.0/24 -> 10.10.3.0/24:5432) logged as meridian-drop', x + 20, y + 125, { width: w - 40 });
  doc.font('Mono').fontSize(6.5).fillColor('#475569').text('Always prefix commands with: sudo ip netns exec meridian-rtr', x + 20, y + 139, { width: w - 40 });
  doc.restore();
}

function drawWriteSkewVectorDiagram(doc: PDFKit.PDFDocument, x: number, y: number, w: number) {
  const h = 165;
  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke('#ffffff', '#dce2ea');
  doc.font('SansBold').fontSize(9.5).fillColor('#0f172a').text('MVCC Write Skew: Broken Snapshot vs Safe Isolation', x + 12, y + 10);
  doc.font('Sans').fontSize(7.5).fillColor('#475569').text('Account A = EUR 100.00 (10000 cents) · Two parallel EUR 80.00 (8000 cents) withdrawals', x + 12, y + 23);

  const colW = (w - 36) / 2;
  // Left unsafe
  doc.roundedRect(x + 12, y + 42, colW, 74, 4).fillAndStroke('#fef2f2', '#b91c1c');
  doc.font('SansBold').fontSize(7.5).fillColor('#b91c1c').text('UNSAFE: READ COMMITTED / REPEATABLE READ', x + 19, y + 49, { width: colW - 14 });
  doc.font('Mono').fontSize(6.2).fillColor('#0f172a').text('t1 TX-1 reads SUM = 10000 (>=8000)\nt2 TX-2 reads SUM = 10000 (>=8000)\nt3 TX-1 INSERT -8000 -> COMMIT\nt4 TX-2 INSERT -8000 -> COMMIT', x + 19, y + 63, { width: colW - 14, lineGap: 2 });
  doc.font('SansBold').fontSize(6.8).fillColor('#b91c1c').text('Result: -EUR 60.00 illegal overdraft', x + 19, y + 103, { width: colW - 14 });

  // Right safe
  const rx = x + 24 + colW;
  doc.roundedRect(rx, y + 42, colW, 74, 4).fillAndStroke('#ecfdf5', '#047857');
  doc.font('SansBold').fontSize(7.5).fillColor('#047857').text('SAFE: SERIALIZABLE (SSI) / Sorted FOR UPDATE', rx + 7, y + 49, { width: colW - 14 });
  doc.font('Mono').fontSize(6.2).fillColor('#0f172a').text('t1 TX-1 reads 10000 (SIReadLock)\nt2 TX-2 reads 10000 (SIReadLock)\nt3 TX-1 INSERT -8000 -> COMMIT (2000)\nt4 TX-2 COMMIT aborted -> 40001', rx + 7, y + 63, { width: colW - 14, lineGap: 2 });
  doc.font('SansBold').fontSize(6.8).fillColor('#047857').text('Result: Retry sees EUR 20, rejects safely', rx + 7, y + 103, { width: colW - 14 });

  doc.roundedRect(x + 12, y + 124, w - 24, 30, 4).fillAndStroke('#f7f8fa', '#dce2ea');
  doc.font('Sans').fontSize(6.8).fillColor('#334155').text('REPEATABLE READ stops non-repeatable reads, NOT write skew. Use SERIALIZABLE (+ retry on SQLSTATE 40001) or lock parent accounts in sorted account_id order.', x + 20, y + 132, { width: w - 40 });
  doc.restore();
}

function drawIndexingLocksVectorDiagram(doc: PDFKit.PDFDocument, x: number, y: number, w: number) {
  const h = 158;
  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke('#ffffff', '#dce2ea');
  doc.font('SansBold').fontSize(9.5).fillColor('#0f172a').text('Lock Ordering & Deadlock Prevention (PostgreSQL 17)', x + 12, y + 10);
  doc.font('Sans').fontSize(7.5).fillColor('#475569').text('Opposing transfers A -> B and B -> A · Ascending ORDER BY account_id breaks cycles', x + 12, y + 23);

  const colW = (w - 36) / 2;
  doc.roundedRect(x + 12, y + 40, colW, 74, 4).fillAndStroke('#fef2f2', '#b91c1c');
  doc.font('SansBold').fontSize(7.5).fillColor('#b91c1c').text('UNSAFE: Caller Order Locks', x + 19, y + 48, { width: colW - 14 });
  doc.font('Mono').fontSize(6.3).fillColor('#0f172a').text('TX-1 (A->B): locks A, waits for B\nTX-2 (B->A): locks B, waits for A\nCycle: TX-1 -> B -> TX-2 -> A', x + 19, y + 63, { width: colW - 14, lineGap: 2.5 });
  doc.font('SansBold').fontSize(6.8).fillColor('#b91c1c').text('Result: SQLSTATE 40P01 Deadlock!', x + 19, y + 99, { width: colW - 14 });

  const rx = x + 24 + colW;
  doc.roundedRect(rx, y + 40, colW, 74, 4).fillAndStroke('#ecfdf5', '#047857');
  doc.font('SansBold').fontSize(7.5).fillColor('#047857').text('SAFE: Sorted account_id Order', rx + 7, y + 48, { width: colW - 14 });
  doc.font('Mono').fontSize(6.3).fillColor('#0f172a').text('TX-1 (A->B): ORDER BY id -> A, B\nTX-2 (B->A): waits on A first\nTX-1 commits -> TX-2 proceeds', rx + 7, y + 63, { width: colW - 14, lineGap: 2.5 });
  doc.font('SansBold').fontSize(6.8).fillColor('#047857').text('Result: Zero circular wait cycle', rx + 7, y + 99, { width: colW - 14 });

  doc.roundedRect(x + 12, y + 122, w - 24, 26, 4).fillAndStroke('#f7f8fa', '#dce2ea');
  doc.font('Sans').fontSize(6.8).fillColor('#334155').text('Index rule: Composite B-tree (account_id, created_at DESC) + partial index WHERE status = \'PENDING\' keep locks brief.', x + 20, y + 131, { width: w - 40 });
  doc.restore();
}

function drawIso20022VectorDiagram(doc: PDFKit.PDFDocument, x: number, y: number, w: number) {
  const h = 152;
  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke('#ffffff', '#dce2ea');
  doc.font('SansBold').fontSize(9.5).fillColor('#0f172a').text('ISO 20022 Core Message Flow (Nordic Meridian Bank)', x + 12, y + 10);
  doc.font('Sans').fontSize(7.5).fillColor('#475569').text('Linked by EndToEndId + UETR across initiation, status reply, and end-of-day reconciliation', x + 12, y + 23);

  const bW = (w - 56) / 3;
  const cols = [
    { t: '1. pacs.008 (Instruction)', lines: ['FI-to-FI Credit Transfer', 'Dbtr -> Cdtr IBAN', 'IntrBkSttlmAmt Ccy="EUR"', 'UETR + EndToEndId'], f: '#eef4fa', s: '#0b3b66', c: '#0b3b66' },
    { t: '2. pacs.002 (Status)', lines: ['Payment Status Report', 'ACSC = Settled & Credited', 'RJCT = Rejected + Reason', 'OrgnlEndToEndId link'], f: '#fffbeb', s: '#b45309', c: '#92400e' },
    { t: '3. camt.053 (Statement)', lines: ['Bank-to-Cust Statement', 'OPBD = Opening Booked', 'CLBD = Closing Booked', 'Matches ledger_postings'], f: '#ecfdf5', s: '#047857', c: '#047857' },
  ];
  cols.forEach((b, i) => {
    const bx = x + 12 + i * (bW + 16);
    doc.roundedRect(bx, y + 42, bW, 74, 4).fillAndStroke(b.f, b.s);
    doc.font('SansBold').fontSize(7.6).fillColor(b.c).text(b.t, bx + 7, y + 49, { width: bW - 14 });
    b.lines.forEach((ln, li) => {
      doc.font(li === 0 ? 'Sans' : 'Mono').fontSize(6.3).fillColor('#334155').text(ln, bx + 7, y + 63 + li * 11, { width: bW - 14 });
    });
    if (i < 2) {
      const ax1 = bx + bW;
      doc.moveTo(ax1, y + 79).lineTo(ax1 + 14, y + 79).strokeColor('#0b3b66').lineWidth(1.2).stroke();
    }
  });
  doc.roundedRect(x + 12, y + 122, w - 24, 22, 4).fillAndStroke('#f7f8fa', '#dce2ea');
  doc.font('Sans').fontSize(6.5).fillColor('#475569').text('Validate against official XSD with XXE disabled; convert amounts via Decimal -> BIGINT cents [UNVERIFIED exact PDF sections].', x + 20, y + 129, { width: w - 40 });
  doc.restore();
}

function drawClearingSettlementVectorDiagram(doc: PDFKit.PDFDocument, x: number, y: number, w: number) {
  const h = 152;
  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke('#ffffff', '#dce2ea');
  doc.font('SansBold').fontSize(9.5).fillColor('#0f172a').text('Clearing vs Settlement: Batch DNS vs RTGS Rails', x + 12, y + 10);
  doc.font('Sans').fontSize(7.5).fillColor('#475569').text('Clearing computes obligations · Settlement moves real funds irreversibly (settlement finality)', x + 12, y + 23);

  doc.roundedRect(x + 12, y + 40, w - 24, 42, 4).fillAndStroke('#fffbeb', '#b45309');
  doc.font('SansBold').fontSize(7.6).fillColor('#92400e').text('Path A: Deferred Net Settlement (DNS / Batch Clearing)', x + 20, y + 47);
  doc.font('Mono').fontSize(6.4).fillColor('#334155').text('Collect (A->B 100, B->A 70) -> Cut-Off (late = T+1) -> Net (A owes 30) -> Settle Net (saves cash)', x + 20, y + 62, { width: w - 40 });

  doc.roundedRect(x + 12, y + 90, w - 24, 42, 4).fillAndStroke('#ecfdf5', '#047857');
  doc.font('SansBold').fontSize(7.6).fillColor('#047857').text('Path B: Real-Time Gross Settlement (RTGS, e.g. T2 / TARGET2 concept)', x + 20, y + 97);
  doc.font('Mono').fontSize(6.4).fillColor('#334155').text('Individual Gross Order (100) -> Central Bank Liquidity (higher cash) -> Immediate Finality', x + 20, y + 112, { width: w - 40 });

  doc.font('Sans').fontSize(6.5).fillColor('#64748b').text('Track pending cleared items separately from settled balances using Nostro / Vostro clearing accounts.', x + 12, y + 139, { width: w - 24 });
  doc.restore();
}

function drawNetnsVethVrfVectorDiagram(doc: PDFKit.PDFDocument, x: number, y: number, w: number) {
  const h = 152;
  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke('#ffffff', '#dce2ea');
  doc.font('SansBold').fontSize(9.5).fillColor('#0f172a').text('Namespaces, veth Pairs & VRF Routing (Ubuntu 24.04)', x + 12, y + 10);
  doc.font('Sans').fontSize(7.5).fillColor('#475569').text('Isolated virtual stacks linked by veth cables · Host routing table never modified', x + 12, y + 23);

  const bW = (w - 64) / 3;
  const cols = [
    { t: 'ns-client', lines: ['lo: 127.0.0.1 (UP)', 'veth-c: 10.20.1.2/24', 'default via 10.20.1.1'], f: '#f7f8fa', s: '#0b3b66', c: '#0b3b66' },
    { t: 'ns-router (ip_forward=1)', lines: ['veth-r1: 10.20.1.1/24', 'veth-r2: 10.20.2.1/24', 'VRF: separate L3 tables'], f: '#eef4fa', s: '#0b3b66', c: '#0b3b66' },
    { t: 'ns-server', lines: ['lo: 127.0.0.1 (UP)', 'veth-s: 10.20.2.2/24', 'default via 10.20.2.1'], f: '#ecfdf5', s: '#047857', c: '#047857' },
  ];
  cols.forEach((b, i) => {
    const bx = x + 12 + i * (bW + 20);
    doc.roundedRect(bx, y + 42, bW, 68, 4).fillAndStroke(b.f, b.s);
    doc.font('SansBold').fontSize(7.6).fillColor(b.c).text(b.t, bx + 7, y + 49, { width: bW - 14 });
    b.lines.forEach((ln, li) => {
      doc.font('Mono').fontSize(6.3).fillColor('#334155').text(ln, bx + 7, y + 65 + li * 12, { width: bW - 14 });
    });
    if (i < 2) {
      doc.moveTo(bx + bW, y + 76).lineTo(bx + bW + 20, y + 76).strokeColor('#0b3b66').lineWidth(1.4).stroke();
    }
  });
  doc.roundedRect(x + 12, y + 118, w - 24, 24, 4).fillAndStroke('#f7f8fa', '#dce2ea');
  doc.font('Sans').fontSize(6.6).fillColor('#334155').text('1) Bring up lo and both veth ends.   2) Enable ip_forward=1 strictly inside ns-router.   3) Add return routes on both ends.', x + 20, y + 126, { width: w - 40 });
  doc.restore();
}

function drawNftablesNatLoggingVectorDiagram(doc: PDFKit.PDFDocument, x: number, y: number, w: number) {
  const h = 152;
  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke('#ffffff', '#dce2ea');
  doc.font('SansBold').fontSize(9.5).fillColor('#0f172a').text('Stateful nftables Hooks, NAT & Rate-Limited Drop Logging', x + 12, y + 10);
  doc.font('Sans').fontSize(7.5).fillColor('#475569').text('Isolated router namespace · Syntax dry-check with: nft -c -f <file>', x + 12, y + 23);

  const bW = (w - 56) / 3;
  doc.roundedRect(x + 12, y + 42, bW, 70, 4).fillAndStroke('#f7f8fa', '#475569');
  doc.font('SansBold').fontSize(7.5).fillColor('#0f172a').text('1. Prerouting (nat -100)', x + 19, y + 50, { width: bW - 14 });
  doc.font('Sans').fontSize(6.5).fillColor('#334155').text('Optional DNAT before routing.\nconntrack tracks sessions.', x + 19, y + 66, { width: bW - 14, lineGap: 2 });

  const mx = x + 28 + bW;
  doc.roundedRect(mx, y + 42, bW, 70, 4).fillAndStroke('#eef4fa', '#0b3b66');
  doc.font('SansBold').fontSize(7.5).fillColor('#0b3b66').text('2. Forward (policy drop)', mx + 7, y + 50, { width: bW - 14 });
  doc.font('Mono').fontSize(6).fillColor('#334155').text('est,related accept\ninvalid drop\nexplicit allow rules\nlimit 5/min log\ncounter drop', mx + 7, y + 62, { width: bW - 14, lineGap: 1.5 });

  const rx = x + 44 + bW * 2;
  doc.roundedRect(rx, y + 42, bW, 70, 4).fillAndStroke('#ecfdf5', '#047857');
  doc.font('SansBold').fontSize(7.5).fillColor('#047857').text('3. Postrouting (nat 100)', rx + 7, y + 50, { width: bW - 14 });
  doc.font('Mono').fontSize(6.2).fillColor('#334155').text('masquerade (dynamic IP)\nsnat to <ip> (static IP)', rx + 7, y + 66, { width: bW - 14, lineGap: 2.5 });

  doc.moveTo(x + 12 + bW, y + 77).lineTo(mx, y + 77).strokeColor('#0b3b66').lineWidth(1.2).stroke();
  doc.moveTo(mx + bW, y + 77).lineTo(rx, y + 77).strokeColor('#0b3b66').lineWidth(1.2).stroke();
  doc.roundedRect(x + 12, y + 120, w - 24, 22, 4).fillAndStroke('#f7f8fa', '#dce2ea');
  doc.font('Sans').fontSize(6.5).fillColor('#475569').text('Put limit rate on the log rule ONLY, then put counter drop on the next separate rule so drop counts stay exact.', x + 20, y + 127, { width: w - 40 });
  doc.restore();
}

function drawPkiHierarchyVectorDiagram(doc: PDFKit.PDFDocument, x: number, y: number, w: number) {
  const h = 156;
  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke('#ffffff', '#dce2ea');
  doc.font('SansBold').fontSize(9.5).fillColor('#0f172a').text('Internal X.509 PKI Hierarchy (Three-Tier Trust Chain)', x + 12, y + 10);
  doc.font('Sans').fontSize(7.5).fillColor('#475569').text('Keep Root CA offline · Never install lab CAs into your host OS trust store', x + 12, y + 23);

  doc.roundedRect(x + 110, y + 38, w - 220, 30, 4).fillAndStroke('#0b3b66', '#0b3b66');
  doc.font('SansBold').fontSize(7.8).fillColor('#ffffff').text('Tier 1: Offline Root CA (10 yr · CA:TRUE · signs Tier 2 only)', x + 118, y + 49, { width: w - 236, align: 'center' });

  doc.moveTo(x + w / 2, y + 68).lineTo(x + w / 2, y + 78).strokeColor('#0b3b66').lineWidth(1.5).stroke();

  doc.roundedRect(x + 80, y + 78, w - 160, 30, 4).fillAndStroke('#eef4fa', '#0b3b66');
  doc.font('SansBold').fontSize(7.6).fillColor('#0b3b66').text('Tier 2: Issuing Intermediate CA (2-3 yr · CA:TRUE, pathlen:0)', x + 88, y + 89, { width: w - 176, align: 'center' });

  const bW = (w - 48) / 3;
  const leaves = [
    { t: 'Server Leaf (90d)', s: 'CA:FALSE · SAN · serverAuth', f: '#ecfdf5', st: '#047857', c: '#047857' },
    { t: 'Client Leaf (mTLS)', s: 'CA:FALSE · clientAuth', f: '#ecfdf5', st: '#047857', c: '#047857' },
    { t: 'CRL Revocation List', s: 'Revoked serials signed by CA', f: '#fffbeb', st: '#b45309', c: '#92400e' },
  ];
  leaves.forEach((lf, i) => {
    const lx = x + 12 + i * (bW + 12);
    doc.moveTo(x + w / 2, y + 108).lineTo(lx + bW / 2, y + 118).strokeColor('#64748b').lineWidth(1).stroke();
    doc.roundedRect(lx, y + 118, bW, 28, 4).fillAndStroke(lf.f, lf.st);
    doc.font('SansBold').fontSize(7).fillColor(lf.c).text(lf.t, lx + 6, y + 124, { width: bW - 12 });
    doc.font('Mono').fontSize(5.9).fillColor('#334155').text(lf.s, lx + 6, y + 135, { width: bW - 12 });
  });
  doc.restore();
}

function drawTls13MtlsVectorDiagram(doc: PDFKit.PDFDocument, x: number, y: number, w: number) {
  const h = 158;
  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke('#ffffff', '#dce2ea');
  doc.font('SansBold').fontSize(9.5).fillColor('#0f172a').text('TLS 1.3 & mTLS 1-RTT Handshake (Mutual Identity)', x + 12, y + 10);
  doc.font('Sans').fontSize(7.5).fillColor('#475569').text('Both endpoints verify X.509 leaf certificates · Ephemeral ECDHE provides Perfect Forward Secrecy (PFS)', x + 12, y + 23);

  const colL = x + 18;
  const colR = x + w - 128;
  const boxW = 110;
  doc.roundedRect(colL, y + 38, boxW, 24, 4).fillAndStroke('#eef4fa', '#0b3b66');
  doc.font('SansBold').fontSize(7.5).fillColor('#0b3b66').text('Client (Gateway)', colL + 6, y + 46, { width: boxW - 12, align: 'center' });
  doc.roundedRect(colR, y + 38, boxW, 24, 4).fillAndStroke('#ecfdf5', '#047857');
  doc.font('SansBold').fontSize(7.5).fillColor('#047857').text('Server (Ledger API)', colR + 6, y + 46, { width: boxW - 12, align: 'center' });

  doc.moveTo(colL + boxW / 2, y + 62).lineTo(colL + boxW / 2, y + 132).strokeColor('#94a3b8').dash(3, { space: 2 }).lineWidth(1).stroke();
  doc.moveTo(colR + boxW / 2, y + 62).lineTo(colR + boxW / 2, y + 132).strokeColor('#94a3b8').dash(3, { space: 2 }).lineWidth(1).stroke();
  doc.undash();

  const x1 = colL + boxW / 2;
  const x2 = colR + boxW / 2;
  const midW = x2 - x1 - 12;
  const drawMsg = (my: number, toRight: boolean, color: string, label: string) => {
    doc.moveTo(toRight ? x1 + 4 : x2 - 4, my).lineTo(toRight ? x2 - 6 : x1 + 6, my).strokeColor(color).lineWidth(1.2).stroke();
    doc.font('Mono').fontSize(6.1).fillColor('#0f172a').text(label, x1 + 6, my - 9, { width: midW, align: 'center' });
  };
  drawMsg(y + 78, true, '#0b3b66', '1. ClientHello + key_share (ECDHE)');
  drawMsg(y + 96, false, '#047857', '2. ServerHello + Cert + CertificateRequest');
  drawMsg(y + 114, true, '#b45309', '3. Client Cert + CertificateVerify + Finished');
  drawMsg(y + 130, true, '#047857', '4. Encrypted Banking Payload (AEAD 1-RTT)');

  doc.roundedRect(x + 12, y + 138, w - 24, 14, 3).fillAndStroke('#fffbeb', '#fde68a');
  doc.font('Sans').fontSize(6.2).fillColor('#92400e').text('Failure forensic clue: alert "unknown ca" or "certificate required" means client leaf missing or wrong CA bundle.', x + 18, y + 142, { width: w - 36, align: 'center' });
  doc.restore();
}

function drawHsmPkcs11VectorDiagram(doc: PDFKit.PDFDocument, x: number, y: number, w: number) {
  const h = 156;
  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke('#ffffff', '#dce2ea');
  doc.font('SansBold').fontSize(9.5).fillColor('#0f172a').text('HSM Key Custody & PKCS#11 Boundary (Non-Exportable Keys)', x + 12, y + 10);
  doc.font('Sans').fontSize(7.5).fillColor('#475569').text('Signing requests cross PKCS#11 · Private key bytes never leave the HSM trust boundary', x + 12, y + 23);

  const bW = (w - 54) / 3;
  const appX = x + 12;
  const apiX = appX + bW + 15;
  const hsmX = apiX + bW + 15;

  doc.roundedRect(appX, y + 40, bW, 74, 4).fillAndStroke('#f8fafc', '#cbd5e1');
  doc.font('SansBold').fontSize(7.6).fillColor('#0f172a').text('Payment Service', appX + 8, y + 48, { width: bW - 16 });
  doc.font('Sans').fontSize(6.6).fillColor('#334155').text('Builds digest / hash\nNo raw key in RAM\nNo key on disk', appX + 8, y + 63, { width: bW - 16, lineGap: 3 });

  doc.roundedRect(apiX, y + 40, bW, 74, 4).fillAndStroke('#eef4fa', '#0b3b66');
  doc.font('SansBold').fontSize(7.6).fillColor('#0b3b66').text('PKCS#11 Interface', apiX + 8, y + 48, { width: bW - 16 });
  doc.font('Mono').fontSize(6.2).fillColor('#334155').text('C_Login(UserPIN)\nC_Sign(handle, hash)\nAudit log every call', apiX + 8, y + 63, { width: bW - 16, lineGap: 3 });

  doc.roundedRect(hsmX, y + 40, bW, 74, 4).fillAndStroke('#fef2f2', '#b91c1c');
  doc.font('SansBold').fontSize(7.6).fillColor('#991b1b').text('HSM / SoftHSM Lab', hsmX + 8, y + 48, { width: bW - 16 });
  doc.font('Mono').fontSize(6.1).fillColor('#7f1d1d').text('CKA_EXTRACTABLE=false\nCKA_SENSITIVE=true\nReturns signature only', hsmX + 8, y + 63, { width: bW - 16, lineGap: 3 });

  doc.moveTo(appX + bW, y + 77).lineTo(apiX, y + 77).strokeColor('#0b3b66').lineWidth(1.2).stroke();
  doc.moveTo(apiX + bW, y + 77).lineTo(hsmX, y + 77).strokeColor('#b91c1c').lineWidth(1.2).stroke();

  doc.roundedRect(x + 12, y + 122, w - 24, 24, 4).fillAndStroke('#f7f8fa', '#dce2ea');
  doc.font('Sans').fontSize(6.4).fillColor('#475569').text('Dual-control split: Security Officer (SO) manages token init & roles; Crypto User performs signing only. SoftHSM simulates API flow only — NOT FIPS 140-3 hardware.', x + 18, y + 129, { width: w - 36 });
  doc.restore();
}

function drawC4DiagramsVectorDiagram(doc: PDFKit.PDFDocument, x: number, y: number, w: number) {
  const h = 156;
  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke('#ffffff', '#dce2ea');
  doc.font('SansBold').fontSize(9.5).fillColor('#0f172a').text('C4 Model Zoom Levels: Level 1 Context vs Level 2 Container', x + 12, y + 10);
  doc.font('Sans').fontSize(7.5).fillColor('#475569').text('Label every edge with protocol, direction & auth · Draw explicit trust boundaries for audits', x + 12, y + 23);

  const half = (w - 36) / 2;
  const lx = x + 12;
  const rx = lx + half + 12;

  // Left: Level 1 Context
  doc.roundedRect(lx, y + 38, half, 94, 4).fillAndStroke('#f8fafc', '#cbd5e1');
  doc.font('SansBold').fontSize(7.5).fillColor('#0b3b66').text('Level 1 · System Context', lx + 8, y + 45);
  doc.roundedRect(lx + 10, y + 60, half - 20, 20, 3).fillAndStroke('#eef4fa', '#0b3b66');
  doc.font('Sans').fontSize(6.3).fillColor('#0f172a').text('Retail Customer / Clearing Operator', lx + 14, y + 67, { width: half - 28, align: 'center' });
  doc.moveTo(lx + half / 2, y + 80).lineTo(lx + half / 2, y + 90).strokeColor('#0b3b66').lineWidth(1).stroke();
  doc.roundedRect(lx + 10, y + 90, half - 20, 32, 3).fillAndStroke('#0b3b66', '#0b3b66');
  doc.font('SansBold').fontSize(7).fillColor('#ffffff').text('Payments Core System', lx + 14, y + 98, { width: half - 28, align: 'center' });
  doc.font('Sans').fontSize(5.8).fillColor('#cbd5e1').text('Single box · External systems around it', lx + 14, y + 109, { width: half - 28, align: 'center' });

  // Right: Level 2 Container inside trust boundary
  doc.roundedRect(rx, y + 38, half, 94, 4).fillAndStroke('#fef2f2', '#dc2626');
  doc.font('SansBold').fontSize(7.5).fillColor('#991b1b').text('Level 2 · Containers (Trust Boundary)', rx + 8, y + 45);
  const cW = (half - 28) / 2;
  doc.roundedRect(rx + 8, y + 64, cW, 56, 3).fillAndStroke('#ecfdf5', '#047857');
  doc.font('SansBold').fontSize(6.5).fillColor('#047857').text('API Gateway', rx + 11, y + 73, { width: cW - 6, align: 'center' });
  doc.font('Mono').fontSize(5.5).fillColor('#334155').text('DMZ Zone\nTLS 1.3 mTLS', rx + 11, y + 87, { width: cW - 6, align: 'center', lineGap: 2 });

  doc.roundedRect(rx + 20 + cW, y + 64, cW, 56, 3).fillAndStroke('#eef4fa', '#0b3b66');
  doc.font('SansBold').fontSize(6.5).fillColor('#0b3b66').text('Ledger DB', rx + 23 + cW, y + 73, { width: cW - 6, align: 'center' });
  doc.font('Mono').fontSize(5.5).fillColor('#334155').text('PostgreSQL\nCore Zone', rx + 23 + cW, y + 87, { width: cW - 6, align: 'center', lineGap: 2 });

  doc.moveTo(rx + 8 + cW, y + 92).lineTo(rx + 20 + cW, y + 92).strokeColor('#0b3b66').lineWidth(1.2).stroke();

  doc.roundedRect(x + 12, y + 137, w - 24, 14, 3).fillAndStroke('#f7f8fa', '#dce2ea');
  doc.font('Sans').fontSize(6.2).fillColor('#475569').text('Offline SVG + text source-of-truth stays diffable in Git with zero external diagram SaaS dependencies.', x + 18, y + 141, { width: w - 36, align: 'center' });
  doc.restore();
}

function drawMadrStrideVectorDiagram(doc: PDFKit.PDFDocument, x: number, y: number, w: number) {
  const h = 156;
  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke('#ffffff', '#dce2ea');
  doc.font('SansBold').fontSize(9.5).fillColor('#0f172a').text('MADR Decisions Paired with STRIDE Threat Modeling', x + 12, y + 10);
  doc.font('Sans').fontSize(7.5).fillColor('#475569').text('Record WHY in Git (never overwrite — supersede) · Check all 6 STRIDE lenses across every boundary', x + 12, y + 23);

  const half = (w - 36) / 2;
  const lx = x + 12;
  const rx = lx + half + 12;

  doc.roundedRect(lx, y + 38, half, 94, 4).fillAndStroke('#f8fafc', '#0b3b66');
  doc.font('SansBold').fontSize(7.4).fillColor('#0b3b66').text('1. MADR in Git', lx + 8, y + 45);
  const steps = ['Context + Banking SLA', 'Options (2–3 honest choices)', 'Decision + Status (Proposed/Accepted)', 'Bad + Good Consequences'];
  steps.forEach((s, i) => {
    const sy = y + 59 + i * 17;
    doc.roundedRect(lx + 8, sy, half - 16, 14, 2).fillAndStroke(i === 2 ? '#ecfdf5' : '#eef4fa', i === 2 ? '#047857' : '#cbd5e1');
    doc.font('Sans').fontSize(6.1).fillColor('#0f172a').text(s, lx + 12, sy + 4, { width: half - 24 });
  });

  doc.roundedRect(rx, y + 38, half, 94, 4).fillAndStroke('#fef2f2', '#b91c1c');
  doc.font('SansBold').fontSize(7.4).fillColor('#991b1b').text('2. STRIDE (Per Boundary)', rx + 8, y + 45);
  const items = [
    ['S · Spoofing', 'mTLS'],
    ['T · Tampering', 'Hash/MAC'],
    ['R · Repudiation', 'Audit Log'],
    ['I · Info Discl.', 'TLS/Vault'],
    ['D · DoS', 'Rate Limit'],
    ['E · Priv. Escal.', 'Least Priv.'],
  ];
  const cw = (half - 22) / 2;
  items.forEach(([k, v], i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const ix = rx + 8 + col * (cw + 6);
    const iy = y + 60 + row * 22;
    doc.roundedRect(ix, iy, cw, 18, 2).fillAndStroke('#ffffff', '#b91c1c');
    doc.font('SansBold').fontSize(5.7).fillColor('#991b1b').text(k, ix + 4, iy + 3, { width: cw - 8 });
    doc.font('Sans').fontSize(5.4).fillColor('#334155').text(`Fix: ${v}`, ix + 4, iy + 10, { width: cw - 8 });
  });

  doc.roundedRect(x + 12, y + 137, w - 24, 14, 3).fillAndStroke('#f7f8fa', '#dce2ea');
  doc.font('Sans').fontSize(6.2).fillColor('#475569').text('Link every high-risk STRIDE finding to a mitigation owner, automated verification test, and ADR ID.', x + 18, y + 141, { width: w - 36, align: 'center' });
  doc.restore();
}

function drawPgReplicationVectorDiagram(doc: PDFKit.PDFDocument, x: number, y: number, w: number) {
  const h = 156;
  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke('#ffffff', '#dce2ea');
  doc.font('SansBold').fontSize(9.5).fillColor('#0f172a').text('PostgreSQL 17 Sync Replication & Split-Brain Fencing', x + 12, y + 10);
  doc.font('Sans').fontSize(7.5).fillColor('#475569').text('RPO = 0 uses synchronous WAL flush · Split-brain prevention needs odd quorum (2/3) + hard fencing', x + 12, y + 23);

  const bW = (w - 54) / 3;
  const pX = x + 12;
  const sX = pX + bW + 15;
  const wX = sX + bW + 15;

  doc.roundedRect(pX, y + 40, bW, 64, 4).fillAndStroke('#eef4fa', '#0b3b66');
  doc.font('SansBold').fontSize(7.5).fillColor('#0b3b66').text('Primary · pg01 (RW)', pX + 8, y + 48, { width: bW - 16 });
  doc.font('Mono').fontSize(5.9).fillColor('#334155').text('192.168.122.21\nsynchronous_commit=on\nFIRST 1 (pg02_sync)', pX + 8, y + 62, { width: bW - 16, lineGap: 2.5 });

  doc.roundedRect(sX, y + 40, bW, 64, 4).fillAndStroke('#ecfdf5', '#047857');
  doc.font('SansBold').fontSize(7.5).fillColor('#047857').text('Standby · pg02 (RO)', sX + 8, y + 48, { width: bW - 16 });
  doc.font('Mono').fontSize(5.9).fillColor('#064e3b').text('192.168.122.22\nslot: standby_pg02\nsync_state = sync', sX + 8, y + 62, { width: bW - 16, lineGap: 2.5 });

  doc.roundedRect(wX, y + 40, bW, 64, 4).fillAndStroke('#fffbeb', '#b45309');
  doc.font('SansBold').fontSize(7.5).fillColor('#92400e').text('3rd-Site Witness', wX + 8, y + 48, { width: bW - 16 });
  doc.font('Sans').fontSize(6.2).fillColor('#78350f').text('Odd Quorum (2 of 3)\nHolds leader lease\nBlocks minority promote', wX + 8, y + 62, { width: bW - 16, lineGap: 2.5 });

  doc.moveTo(pX + bW, y + 65).lineTo(sX, y + 65).strokeColor('#0b3b66').lineWidth(1.2).stroke();
  doc.moveTo(sX, y + 79).lineTo(pX + bW, y + 79).strokeColor('#047857').lineWidth(1.2).stroke();
  doc.moveTo(sX + bW, y + 72).lineTo(wX, y + 72).strokeColor('#b45309').lineWidth(1).dash(2, { space: 2 }).stroke();
  doc.undash();

  doc.roundedRect(x + 12, y + 112, w - 24, 16, 3).fillAndStroke('#fef2f2', '#b91c1c');
  doc.font('SansBold').fontSize(6.3).fillColor('#991b1b').text('No leader lease = Fence / stop old primary BEFORE new primary opens writes', x + 18, y + 117, { width: w - 36, align: 'center' });

  doc.roundedRect(x + 12, y + 133, w - 24, 17, 3).fillAndStroke('#f7f8fa', '#dce2ea');
  doc.font('Sans').fontSize(6.1).fillColor('#475569').text('A 2-node ping failover script cannot prove which side is isolated. Bound slot WAL with max_slot_wal_keep_size.', x + 18, y + 138, { width: w - 36, align: 'center' });
  doc.restore();
}

function drawPitrWalVectorDiagram(doc: PDFKit.PDFDocument, x: number, y: number, w: number) {
  const h = 156;
  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke('#ffffff', '#dce2ea');
  doc.font('SansBold').fontSize(9.5).fillColor('#0f172a').text('Point-in-Time Recovery (PITR) Timeline with WAL Archiving', x + 12, y + 10);
  doc.font('Sans').fontSize(7.5).fillColor('#475569').text('Full base backup + continuous off-host WAL archive lets you stop cleanly before bad batch data', x + 12, y + 23);

  const axisY = y + 66;
  doc.moveTo(x + 18, axisY).lineTo(x + w - 18, axisY).strokeColor('#0b3b66').lineWidth(1.5).stroke();

  doc.roundedRect(x + 16, y + 40, 88, 22, 3).fillAndStroke('#0b3b66', '#0b3b66');
  doc.font('SansBold').fontSize(6.4).fillColor('#ffffff').text('Base Backup 02:00', x + 20, y + 48, { width: 80, align: 'center' });

  ['WAL 001', 'WAL 002', 'WAL 003'].forEach((lbl, i) => {
    const wx = x + 120 + i * 58;
    doc.roundedRect(wx, y + 46, 48, 16, 2).fillAndStroke('#eef4fa', '#0b3b66');
    doc.font('Mono').fontSize(6).fillColor('#0b3b66').text(lbl, wx + 4, y + 51, { width: 40, align: 'center' });
  });

  const rpX = x + 312;
  doc.moveTo(rpX, y + 38).lineTo(rpX, y + 84).strokeColor('#047857').lineWidth(1.5).dash(3, { space: 2 }).stroke();
  doc.undash();
  doc.roundedRect(rpX - 36, y + 72, 96, 18, 3).fillAndStroke('#ecfdf5', '#047857');
  doc.font('SansBold').fontSize(5.9).fillColor('#047857').text('pre_batch_20261227', rpX - 32, y + 78, { width: 88, align: 'center' });

  const bbX = x + w - 104;
  doc.roundedRect(bbX, y + 42, 88, 20, 3).fillAndStroke('#fef2f2', '#b91c1c');
  doc.font('SansBold').fontSize(6.2).fillColor('#991b1b').text('X Bad Batch 14:22', bbX + 4, y + 49, { width: 80, align: 'center' });

  const half = (w - 36) / 2;
  doc.roundedRect(x + 12, y + 98, half, 32, 4).fillAndStroke('#f8fafc', '#0b3b66');
  doc.font('SansBold').fontSize(6.6).fillColor('#0b3b66').text('Off-Host Immutable Backup Repo', x + 18, y + 105, { width: half - 12 });
  doc.font('Mono').fontSize(5.7).fillColor('#475569').text("NEVER archive_command = '/bin/true'", x + 18, y + 116, { width: half - 12 });

  const rx = x + 24 + half;
  doc.roundedRect(rx, y + 98, half, 32, 4).fillAndStroke('#ecfdf5', '#047857');
  doc.font('SansBold').fontSize(6.6).fillColor('#047857').text('Isolated Guest · ea-lab-restore01', rx + 8, y + 105, { width: half - 16 });
  doc.font('Mono').fontSize(5.7).fillColor('#064e3b').text('Promote + net_cents = 0 + log RTO', rx + 8, y + 116, { width: half - 16 });

  doc.moveTo(x + 12 + half, y + 114).lineTo(rx, y + 114).strokeColor('#047857').lineWidth(1.2).stroke();

  doc.roundedRect(x + 12, y + 135, w - 24, 15, 3).fillAndStroke('#fffbeb', '#fde68a');
  doc.font('Sans').fontSize(6.1).fillColor('#92400e').text('DORA rule: An untested backup is not evidence — verify checksums and run real isolated restores.', x + 18, y + 140, { width: w - 36, align: 'center' });
  doc.restore();
}

function drawOauthPkceAuditVectorDiagram(doc: PDFKit.PDFDocument, x: number, y: number, w: number) {
  const h = 156;
  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke('#ffffff', '#dce2ea');
  doc.font('SansBold').fontSize(9.5).fillColor('#0f172a').text('OAuth 2.1 + PKCE (S256) & Hash-Chained Audit Log', x + 12, y + 10);
  doc.font('Sans').fontSize(7.5).fillColor('#475569').text('Bind auth codes to SHA-256 verifier · Detect edited audit rows immediately via prev_hash chain', x + 12, y + 23);

  const half = (w - 36) / 2;
  const lx = x + 12;
  const rx = lx + half + 12;

  doc.roundedRect(lx, y + 38, half, 94, 4).fillAndStroke('#f8fafc', '#0b3b66');
  doc.font('SansBold').fontSize(7.3).fillColor('#0b3b66').text('1. Auth Code + PKCE (S256)', lx + 8, y + 45);
  doc.font('Mono').fontSize(5.9).fillColor('#0f172a').text('1) Client -> Auth: challenge=SHA256(v)\n2) Auth -> Client: one-time code\n3) Client -> Token: code + raw v', lx + 8, y + 62, { width: half - 16, lineGap: 4 });
  doc.roundedRect(lx + 8, y + 106, half - 16, 18, 2).fillAndStroke('#fef2f2', '#b91c1c');
  doc.font('Sans').fontSize(5.8).fillColor('#991b1b').text('Ban implicit flow & method=plain', lx + 12, y + 112, { width: half - 24, align: 'center' });

  doc.roundedRect(rx, y + 38, half, 94, 4).fillAndStroke('#f8fafc', '#047857');
  doc.font('SansBold').fontSize(7.3).fillColor('#047857').text('2. Hash-Chained Audit Table', rx + 8, y + 45);
  const bw = (half - 28) / 3;
  [['#1', 'GENESIS', 'a1f9'], ['#2', 'a1f9', '7c02'], ['#3', '7c02', 'e4b8']].forEach(([n, p, hh], i) => {
    const bx = rx + 8 + i * (bw + 6);
    doc.roundedRect(bx, y + 60, bw, 40, 2).fillAndStroke('#ffffff', '#047857');
    doc.font('SansBold').fontSize(6).fillColor('#047857').text(n, bx + 4, y + 64, { width: bw - 8 });
    doc.font('Mono').fontSize(5.2).fillColor('#475569').text(`p:${p}\nh:${hh}`, bx + 4, y + 75, { width: bw - 8, lineGap: 2 });
  });
  doc.font('Mono').fontSize(5.3).fillColor('#064e3b').text('REVOKE UPDATE, DELETE, TRUNCATE ON audit_chain', rx + 8, y + 109, { width: half - 16 });

  doc.roundedRect(x + 12, y + 137, w - 24, 14, 3).fillAndStroke('#f7f8fa', '#dce2ea');
  doc.font('Sans').fontSize(6.1).fillColor('#475569').text('RFC 9700 + PCI DSS v4.0.1: never log PAN, CVV, bearer tokens, or PKCE verifiers. Anchor chain tips off-host.', x + 18, y + 141, { width: w - 36, align: 'center' });
  doc.restore();
}

function drawSagaCompensationVectorDiagram(doc: PDFKit.PDFDocument, x: number, y: number, w: number) {
  const h = 156;
  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke('#ffffff', '#dce2ea');
  doc.font('SansBold').fontSize(9.5).fillColor('#0f172a').text('Saga Orchestration & Compensating Journal Entries', x + 12, y + 10);
  doc.font('Sans').fontSize(7.5).fillColor('#475569').text('Undo partial transfers with NEW idempotent reversing entries — never DELETE committed rows', x + 12, y + 23);

  const bW = (w - 54) / 3;
  const x1 = x + 12;
  const x2 = x1 + bW + 15;
  const x3 = x2 + bW + 15;

  doc.roundedRect(x1, y + 40, bW, 40, 4).fillAndStroke('#eef4fa', '#0b3b66');
  doc.font('SansBold').fontSize(6.8).fillColor('#0b3b66').text('1. Hold €500 (J-101)', x1 + 6, y + 48, { width: bW - 12 });
  doc.font('Sans').fontSize(5.9).fillColor('#047857').text('Committed locally', x1 + 6, y + 61, { width: bW - 12 });

  doc.roundedRect(x2, y + 40, bW, 40, 4).fillAndStroke('#eef4fa', '#0b3b66');
  doc.font('SansBold').fontSize(6.8).fillColor('#0b3b66').text('2. Fee Hold €2 (J-102)', x2 + 6, y + 48, { width: bW - 12 });
  doc.font('Sans').fontSize(5.9).fillColor('#047857').text('Committed locally', x2 + 6, y + 61, { width: bW - 12 });

  doc.roundedRect(x3, y + 40, bW, 40, 4).fillAndStroke('#fef2f2', '#b91c1c');
  doc.font('SansBold').fontSize(6.8).fillColor('#991b1b').text('3. Clearing RJCT', x3 + 6, y + 48, { width: bW - 12 });
  doc.font('Sans').fontSize(5.9).fillColor('#b91c1c').text('Trigger COMPENSATING', x3 + 6, y + 61, { width: bW - 12 });

  doc.moveTo(x1 + bW, y + 60).lineTo(x2, y + 60).strokeColor('#0b3b66').lineWidth(1.2).stroke();
  doc.moveTo(x2 + bW, y + 60).lineTo(x3, y + 60).strokeColor('#0b3b66').lineWidth(1.2).stroke();

  doc.roundedRect(x1, y + 90, bW, 38, 4).fillAndStroke('#fffbeb', '#b45309');
  doc.font('SansBold').fontSize(6.5).fillColor('#92400e').text('Comp J-104 (+€500)', x1 + 6, y + 97, { width: bW - 12 });
  doc.font('Mono').fontSize(5.5).fillColor('#78350f').text('reverses J-101', x1 + 6, y + 110, { width: bW - 12 });

  doc.roundedRect(x2, y + 90, bW, 38, 4).fillAndStroke('#fffbeb', '#b45309');
  doc.font('SansBold').fontSize(6.5).fillColor('#92400e').text('Comp J-103 (-€2)', x2 + 6, y + 97, { width: bW - 12 });
  doc.font('Mono').fontSize(5.5).fillColor('#78350f').text('reverses J-102', x2 + 6, y + 110, { width: bW - 12 });

  doc.roundedRect(x3, y + 90, bW, 38, 4).fillAndStroke('#ecfdf5', '#047857');
  doc.font('SansBold').fontSize(6.5).fillColor('#047857').text('4 immutable rows', x3 + 6, y + 97, { width: bW - 12 });
  doc.font('Mono').fontSize(5.5).fillColor('#064e3b').text('Net = €0.00', x3 + 6, y + 110, { width: bW - 12 });

  doc.roundedRect(x + 12, y + 135, w - 24, 15, 3).fillAndStroke('#f7f8fa', '#dce2ea');
  doc.font('Sans').fontSize(6.1).fillColor('#475569').text('On timeout, enter PENDING_INQUIRY first — never blind-refund an uncertain payment. Every step needs UNIQUE idempotency key.', x + 18, y + 140, { width: w - 36, align: 'center' });
  doc.restore();
}

function drawEodReconVectorDiagram(doc: PDFKit.PDFDocument, x: number, y: number, w: number) {
  const h = 156;
  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke('#ffffff', '#dce2ea');
  doc.font('SansBold').fontSize(9.5).fillColor('#0f172a').text('End-of-Day Reconciliation & Duplicate-Payment Triage', x + 12, y + 10);
  doc.font('Sans').fontSize(7.5).fillColor('#475569').text('Full-union match on UETR + currency + integer cents comparing internal ledger vs external camt.053', x + 12, y + 23);

  const cW = (w - 54) / 3;
  const lx = x + 12;
  const mx = lx + cW + 15;
  const rx = mx + cW + 15;

  doc.roundedRect(lx, y + 40, cW, 39, 4).fillAndStroke('#eef4fa', '#0b3b66');
  doc.font('SansBold').fontSize(6.9).fillColor('#0b3b66').text('Internal Core Ledger', lx + 6, y + 49, { width: cW - 12 });
  doc.font('Mono').fontSize(5.7).fillColor('#334155').text('ledger_postings (UETR)', lx + 6, y + 61, { width: cW - 12 });

  doc.roundedRect(lx, y + 87, cW, 39, 4).fillAndStroke('#eef4fa', '#0b3b66');
  doc.font('SansBold').fontSize(6.9).fillColor('#0b3b66').text('External Clearing Bank', lx + 6, y + 96, { width: cW - 12 });
  doc.font('Mono').fontSize(5.7).fillColor('#334155').text('camt.053 statement', lx + 6, y + 108, { width: cW - 12 });

  doc.roundedRect(mx, y + 54, cW, 56, 4).fillAndStroke('#0b3b66', '#0b3b66');
  doc.font('SansBold').fontSize(7.4).fillColor('#ffffff').text('EOD Recon Matcher', mx + 6, y + 66, { width: cW - 12, align: 'center' });
  doc.font('Mono').fontSize(5.5).fillColor('#cbd5e1').text('UNION keys + COUNT(*)\n+ exact amount_cents', mx + 6, y + 82, { width: cW - 12, align: 'center', lineGap: 2 });

  doc.roundedRect(rx, y + 38, cW, 27, 3).fillAndStroke('#ecfdf5', '#047857');
  doc.font('SansBold').fontSize(6.2).fillColor('#047857').text('1. MATCHED (1:1 exact)', rx + 6, y + 48, { width: cW - 12 });

  doc.roundedRect(rx, y + 70, cW, 27, 3).fillAndStroke('#fffbeb', '#b45309');
  doc.font('SansBold').fontSize(6.2).fillColor('#92400e').text('2. BREAK / TIMING (Queue)', rx + 6, y + 80, { width: cW - 12 });

  doc.roundedRect(rx, y + 102, cW, 27, 3).fillAndStroke('#fef2f2', '#b91c1c');
  doc.font('SansBold').fontSize(6.2).fillColor('#991b1b').text('3. DUPLICATE UETR (CRIT)', rx + 6, y + 112, { width: cW - 12 });

  doc.moveTo(lx + cW, y + 60).lineTo(mx, y + 74).strokeColor('#0b3b66').lineWidth(1.2).stroke();
  doc.moveTo(lx + cW, y + 106).lineTo(mx, y + 90).strokeColor('#0b3b66').lineWidth(1.2).stroke();
  doc.moveTo(mx + cW, y + 82).lineTo(rx, y + 82).strokeColor('#0b3b66').lineWidth(1.2).stroke();

  doc.roundedRect(x + 12, y + 135, w - 24, 15, 3).fillAndStroke('#f7f8fa', '#dce2ea');
  doc.font('Sans').fontSize(6.1).fillColor('#475569').text('Four-eyes control: never auto-clear or delete breaks; close only with reversing entries or partner recall.', x + 18, y + 140, { width: w - 36, align: 'center' });
  doc.restore();
}

function drawSepaInstantTipsVectorDiagram(doc: PDFKit.PDFDocument, x: number, y: number, w: number) {
  const h = 156;
  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke('#ffffff', '#dce2ea');
  doc.font('SansBold').fontSize(9.5).fillColor('#0f172a').text('SEPA Instant (SCT Inst) & TIPS — 24/7/365 Real-Time Flow', x + 12, y + 10);
  doc.font('Sans').fontSize(7.5).fillColor('#475569').text('Atomic settlement in central bank money · Never mint a new UETR on timeout — send pacs.028', x + 12, y + 23);

  const bW = (w - 54) / 3;
  const x1 = x + 12;
  const x2 = x1 + bW + 15;
  const x3 = x2 + bW + 15;

  doc.roundedRect(x1, y + 40, bW, 64, 4).fillAndStroke('#eef4fa', '#0b3b66');
  doc.font('SansBold').fontSize(7.2).fillColor('#0b3b66').text('Originator Bank', x1 + 6, y + 48, { width: bW - 12 });
  doc.font('Sans').fontSize(6.0).fillColor('#334155').text('1. Reserve funds\n2. Screen sanctions\n3. Send pacs.008', x1 + 6, y + 62, { width: bW - 12, lineGap: 2.5 });

  doc.roundedRect(x2, y + 40, bW, 64, 4).fillAndStroke('#0b3b66', '#0b3b66');
  doc.font('SansBold').fontSize(7.4).fillColor('#ffffff').text('TIPS (Eurosystem)', x2 + 6, y + 48, { width: bW - 12, align: 'center' });
  doc.font('Sans').fontSize(5.9).fillColor('#cbd5e1').text('Prefunded Central\nBank Liquidity\nAtomic Settlement', x2 + 6, y + 63, { width: bW - 12, align: 'center', lineGap: 2.5 });

  doc.roundedRect(x3, y + 40, bW, 64, 4).fillAndStroke('#ecfdf5', '#047857');
  doc.font('SansBold').fontSize(7.2).fillColor('#047857').text('Beneficiary Bank', x3 + 6, y + 48, { width: bW - 12 });
  doc.font('Sans').fontSize(6.0).fillColor('#064e3b').text('4. Check IBAN\n5. Reply ACSC/RJCT\n6. Credit payee', x3 + 6, y + 62, { width: bW - 12, lineGap: 2.5 });

  doc.moveTo(x1 + bW, y + 65).lineTo(x2, y + 65).strokeColor('#0b3b66').lineWidth(1.2).stroke();
  doc.moveTo(x2 + bW, y + 65).lineTo(x3, y + 65).strokeColor('#0b3b66').lineWidth(1.2).stroke();
  doc.moveTo(x3, y + 81).lineTo(x2 + bW, y + 81).strokeColor('#047857').lineWidth(1.2).stroke();
  doc.moveTo(x2, y + 81).lineTo(x1 + bW, y + 81).strokeColor('#047857').lineWidth(1.2).stroke();

  doc.roundedRect(x + 12, y + 112, w - 24, 18, 3).fillAndStroke('#fffbeb', '#b45309');
  doc.font('SansBold').fontSize(6.2).fillColor('#92400e').text('Timeout? Keep funds reserved -> PENDING_INQUIRY -> send pacs.028 using SAME UETR', x + 18, y + 118, { width: w - 36, align: 'center' });
  doc.roundedRect(x + 12, y + 135, w - 24, 15, 3).fillAndStroke('#f7f8fa', '#dce2ea');
  doc.font('Sans').fontSize(6.0).fillColor('#475569').text('Exact EPC Rulebook caps, seconds timeout & fees are marked [UNVERIFIED] offline — check live official PDFs.', x + 18, y + 140, { width: w - 36, align: 'center' });
  doc.restore();
}

function drawQuorumWatchdogVectorDiagram(doc: PDFKit.PDFDocument, x: number, y: number, w: number) {
  const h = 156;
  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke('#ffffff', '#dce2ea');
  doc.font('SansBold').fontSize(9.5).fillColor('#0f172a').text('Quorum Consensus, 3rd-Site Witness & Watchdog Fencing', x + 12, y + 10);
  doc.font('Sans').fontSize(7.5).fillColor('#475569').text('Odd 3-domain quorum breaks ties · Kernel watchdog resets old primary strictly BEFORE TTL expires', x + 12, y + 23);

  const leftW = (w - 42) * 0.36;
  const rightW = (w - 42) * 0.64;
  const lx = x + 12;
  const rx = lx + leftW + 18;

  doc.roundedRect(lx, y + 38, leftW, 90, 4).fillAndStroke('#fef2f2', '#b91c1c');
  doc.font('SansBold').fontSize(7.0).fillColor('#991b1b').text('Minority (1/3 Votes)', lx + 6, y + 46, { width: leftW - 12, align: 'center' });
  doc.font('Mono').fontSize(5.9).fillColor('#7f1d1d').text('DC-A · Old Primary\nLease EXPIRED', lx + 6, y + 61, { width: leftW - 12, align: 'center', lineGap: 2 });
  doc.roundedRect(lx + 8, y + 92, leftW - 16, 26, 3).fillAndStroke('#991b1b', '#991b1b');
  doc.font('SansBold').fontSize(6.2).fillColor('#ffffff').text('Watchdog Reset (25s)\nHalt before 30s TTL!', lx + 12, y + 98, { width: leftW - 24, align: 'center', lineGap: 1.5 });

  doc.roundedRect(rx, y + 38, rightW, 90, 4).fillAndStroke('#ecfdf5', '#047857');
  doc.font('SansBold').fontSize(7.0).fillColor('#047857').text('Majority Partition (2/3 Votes — Quorum Held)', rx + 8, y + 46, { width: rightW - 16, align: 'center' });
  const mw = (rightW - 28) / 2;
  doc.roundedRect(rx + 8, y + 60, mw, 58, 3).fillAndStroke('#ffffff', '#047857');
  doc.font('SansBold').fontSize(6.5).fillColor('#047857').text('DC-B · pg02 (Vote 1)', rx + 12, y + 69, { width: mw - 8, align: 'center' });
  doc.font('Sans').fontSize(5.8).fillColor('#064e3b').text('Promotes safely at 31s\nZero overlap window', rx + 12, y + 85, { width: mw - 8, align: 'center', lineGap: 2 });

  doc.roundedRect(rx + 20 + mw, y + 60, mw, 58, 3).fillAndStroke('#fffbeb', '#b45309');
  doc.font('SansBold').fontSize(6.5).fillColor('#92400e').text('DC-C · Witness (Vote 2)', rx + 24 + mw, y + 69, { width: mw - 8, align: 'center' });
  doc.font('Sans').fontSize(5.8).fillColor('#78350f').text('Tiny etcd voter only\nNo DB copy needed', rx + 24 + mw, y + 85, { width: mw - 8, align: 'center', lineGap: 2 });

  doc.roundedRect(x + 12, y + 135, w - 24, 15, 3).fillAndStroke('#f7f8fa', '#dce2ea');
  doc.font('Mono').fontSize(6.0).fillColor('#0b3b66').text('Safety rule: ttl (30s) > loop_wait (10s) + retry_timeout (10s) AND watchdog (25s) < ttl (30s)', x + 18, y + 140, { width: w - 36, align: 'center' });
  doc.restore();
}

function drawPatroniRewindVectorDiagram(doc: PDFKit.PDFDocument, x: number, y: number, w: number) {
  const h = 156;
  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke('#ffffff', '#dce2ea');
  doc.font('SansBold').fontSize(9.5).fillColor('#0f172a').text('Patroni Failover Timelines & pg_rewind Fast Re-Sync', x + 12, y + 10);
  doc.font('Sans').fontSize(7.5).fillColor('#475569').text('Promotion bumps Timeline 1 -> 2 · pg_rewind copies only diverged blocks instead of full basebackup', x + 12, y + 23);

  // Timeline 1 line
  doc.moveTo(x + 18, y + 64).lineTo(x + 180, y + 64).strokeColor('#0b3b66').lineWidth(2.5).stroke();
  doc.font('SansBold').fontSize(6.6).fillColor('#0b3b66').text('Shared History · Timeline 1', x + 22, y + 48);

  // Fork dot
  doc.circle(x + 180, y + 64, 5).fill('#b45309');
  doc.font('SansBold').fontSize(6.0).fillColor('#92400e').text('Fork Point', x + 158, y + 46);

  // Diverged TL1 branch
  doc.moveTo(x + 185, y + 64).lineTo(x + 315, y + 64).strokeColor('#b91c1c').lineWidth(2).dash(4, { space: 3 }).stroke();
  doc.undash();
  doc.roundedRect(x + 198, y + 71, 114, 24, 3).fillAndStroke('#fef2f2', '#b91c1c');
  doc.font('Sans').fontSize(5.7).fillColor('#991b1b').text('Old pg01 (TL 1)\nSmall diverged tail', x + 202, y + 75, { width: 106, align: 'center', lineGap: 1.5 });

  // New TL2 branch
  doc.moveTo(x + 180, y + 69).lineTo(x + 205, y + 112).lineTo(x + w - 20, y + 112).strokeColor('#047857').lineWidth(2.5).stroke();
  doc.roundedRect(x + 215, y + 98, 175, 24, 3).fillAndStroke('#ecfdf5', '#047857');
  doc.font('SansBold').fontSize(6.1).fillColor('#047857').text('New Primary pg02 · Timeline 2 (RW)', x + 220, y + 106, { width: 165, align: 'center' });

  // pg_rewind box
  const bx = x + 332;
  const bw = x + w - 12 - bx;
  doc.roundedRect(bx, y + 42, bw, 48, 4).fillAndStroke('#eef4fa', '#0b3b66');
  doc.font('SansBold').fontSize(6.8).fillColor('#0b3b66').text('pg_rewind', bx + 6, y + 49, { width: bw - 12, align: 'center' });
  doc.font('Sans').fontSize(5.7).fillColor('#334155').text('Copies changed blocks\nRejoins pg01 on TL 2', bx + 6, y + 62, { width: bw - 12, align: 'center', lineGap: 2 });

  doc.roundedRect(x + 12, y + 133, w - 24, 16, 3).fillAndStroke('#fffbeb', '#fde68a');
  doc.font('Sans').fontSize(6.1).fillColor('#92400e').text('Prerequisite: enable wal_log_hints = on OR initdb --data-checksums. Stop target pg01 before running pg_rewind.', x + 18, y + 138, { width: w - 36, align: 'center' });
  doc.restore();
}

function drawBackupCorruptionRpo0VectorDiagram(doc: PDFKit.PDFDocument, x: number, y: number, w: number) {
  const h = 156;
  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke('#ffffff', '#dce2ea');
  doc.font('SansBold').fontSize(9.5).fillColor('#0f172a').text('Backup Corruption Testing & RPO = 0 Verification', x + 12, y + 10);
  doc.font('Sans').fontSize(7.5).fillColor('#475569').text('Checksummed pages -> pgBackRest verify -> isolated 1-byte flip test -> external canary RPO = 0 proof', x + 12, y + 23);

  const gap = 10;
  const bw = (w - 24 - gap * 3) / 4;
  const boxes = [
    { title: '1. Primary DB', sub: 'data_checksums=on\nremote_apply\nCommit LSN logged', bg: '#eef4fa', bd: '#0b3b66', fg: '#0b3b66' },
    { title: '2. Backup Repo', sub: 'pgbackrest verify\nSHA-256 manifest\nWAL gap check', bg: '#fffbeb', bd: '#b45309', fg: '#92400e' },
    { title: '3. Fault Sandbox', sub: 'Copy ONLY!\nFlip 1 byte\nAlert MUST fire', bg: '#fef2f2', bd: '#b91c1c', fg: '#991b1b' },
    { title: '4. RPO = 0 Proof', sub: 'Canary tx_id diff\nSUM(amount) == 0\n0 lost commits', bg: '#ecfdf5', bd: '#047857', fg: '#047857' },
  ];
  boxes.forEach((b, i) => {
    const bx = x + 12 + i * (bw + gap);
    doc.roundedRect(bx, y + 44, bw, 76, 4).fillAndStroke(b.bg, b.bd);
    doc.font('SansBold').fontSize(7.0).fillColor(b.fg).text(b.title, bx + 4, y + 54, { width: bw - 8, align: 'center' });
    doc.font('Mono').fontSize(5.7).fillColor('#1e293b').text(b.sub, bx + 4, y + 71, { width: bw - 8, align: 'center', lineGap: 2.5 });
    if (i < 3) {
      doc.moveTo(bx + bw + 1, y + 82).lineTo(bx + bw + gap - 1, y + 82).strokeColor('#0b3b66').lineWidth(1.4).stroke();
    }
  });

  doc.roundedRect(x + 12, y + 132, w - 24, 16, 3).fillAndStroke('#f7f8fa', '#dce2ea');
  doc.font('Sans').fontSize(6.1).fillColor('#0b3b66').text('Never mutate live backups or host DBs — run negative corruption drills strictly on isolated test copies.', x + 18, y + 137, { width: w - 36, align: 'center' });
  doc.restore();
}

function drawOauthRfc9700VectorDiagram(doc: PDFKit.PDFDocument, x: number, y: number, w: number) {
  const h = 156;
  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke('#ffffff', '#dce2ea');
  doc.font('SansBold').fontSize(9.5).fillColor('#0f172a').text('OAuth 2.0 Security BCP (RFC 9700) — Threats vs Controls', x + 12, y + 10);
  doc.font('Sans').fontSize(7.5).fillColor('#475569').text('Mandatory controls replacing deprecated grants, weak redirects, and multi-IdP mix-up risks', x + 12, y + 23);

  const cw1 = w * 0.34;
  const cw2 = w * 0.66 - 30;
  const rows = [
    ['1. Implicit & ROPC Grants', 'Disable both — use Auth Code + PKCE (S256) only'],
    ['2. Auth Code Interception', 'Enforce PKCE S256; single-use codes <= 60 seconds'],
    ['3. Wildcard / Open Redirect', 'Exact string match on redirect_uri; remove open redirects'],
    ['4. Mix-Up & Refresh Replay', 'Validate iss (RFC 9207) + Refresh Rotation / DPoP / mTLS'],
  ];
  rows.forEach((r, idx) => {
    const ry = y + 42 + idx * 21;
    doc.roundedRect(x + 12, ry, cw1, 17, 3).fillAndStroke('#fef2f2', '#fca5a5');
    doc.font('SansBold').fontSize(6.2).fillColor('#991b1b').text(r[0], x + 17, ry + 5.5, { width: cw1 - 10 });
    doc.roundedRect(x + 18 + cw1, ry, cw2, 17, 3).fillAndStroke('#ecfdf5', '#a7f3d0');
    doc.font('Sans').fontSize(6.2).fillColor('#065f46').text(r[1], x + 23 + cw1, ry + 5.5, { width: cw2 - 10 });
  });

  doc.roundedRect(x + 12, y + 132, w - 24, 16, 3).fillAndStroke('#eef4fa', '#cbd5e1');
  doc.font('Sans').fontSize(6.1).fillColor('#0b3b66').text('Always enforce state (CSRF), exact aud/iss/alg JWT checks, and HTTPS/TLS 1.3 on all OAuth endpoints.', x + 18, y + 137, { width: w - 36, align: 'center' });
  doc.restore();
}

function drawSenderConstrainedVectorDiagram(doc: PDFKit.PDFDocument, x: number, y: number, w: number) {
  const h = 156;
  doc.save();
  doc.roundedRect(x, y, w, h, 6).fillAndStroke('#ffffff', '#dce2ea');
  doc.font('SansBold').fontSize(9.5).fillColor('#0f172a').text('Sender-Constrained Tokens: Bearer vs mTLS / DPoP', x + 12, y + 10);
  doc.font('Sans').fontSize(7.5).fillColor('#475569').text('Binding tokens via JWT cnf thumbprint stops stolen-token replay with HTTP 401', x + 12, y + 23);

  const pw = (w - 34) / 2;
  // Left: Bearer
  doc.roundedRect(x + 12, y + 40, pw, 86, 4).fillAndStroke('#fef2f2', '#b91c1c');
  doc.font('SansBold').fontSize(7.2).fillColor('#991b1b').text('Bearer Token (Unbound — Like Cash)', x + 18, y + 48, { width: pw - 12, align: 'center' });
  doc.font('Mono').fontSize(5.9).fillColor('#7f1d1d').text('Authorization: Bearer <jwt>\nNo "cnf" claim in token\nAttacker replays -> 200 OK (FRAUD)', x + 18, y + 67, { width: pw - 12, align: 'center', lineGap: 3.5 });

  // Right: Sender-constrained
  const rx = x + 22 + pw;
  doc.roundedRect(rx, y + 40, pw, 86, 4).fillAndStroke('#ecfdf5', '#047857');
  doc.font('SansBold').fontSize(7.2).fillColor('#047857').text('Sender-Constrained (Key-Bound)', rx + 6, y + 48, { width: pw - 12, align: 'center' });
  doc.font('Mono').fontSize(5.8).fillColor('#064e3b').text('mTLS (RFC 8705): cnf.x5t#S256\nDPoP (RFC 9449): cnf.jkt + htm/htu/ath\nAttacker (no key) -> 401 Unauthorized', rx + 6, y + 67, { width: pw - 12, align: 'center', lineGap: 3.5 });

  doc.roundedRect(x + 12, y + 132, w - 24, 16, 3).fillAndStroke('#eef4fa', '#cbd5e1');
  doc.font('Sans').fontSize(6.1).fillColor('#0b3b66').text('Rule of thumb: mTLS for server-to-server banking APIs · DPoP for SPAs/mobile · Zero silent Bearer fallback.', x + 18, y + 137, { width: w - 36, align: 'center' });
  doc.restore();
}

export async function generateLearnPdfBuffer(
  learnContent: LoadedLearnContent,
  options: PdfExportOptions
): Promise<{ buffer: Buffer; plan: PdfExportPlan; filename: string }> {
  const plan = buildPdfExportPlan(learnContent, options);
  const glossaryMap = new Map<string, LearnGlossary['terms'][number]>(
    learnContent.glossary.terms.map((g) => [g.id, g])
  );

  // Use compression off=false? Standard PDF compression on keeps file crisp & compact.
  const doc = new PDFDocument({
    size: 'A4',
    margin: 48,
    bufferPages: true,
    info: {
      Title: plan.title,
      Author: 'Meridian Mentor (Offline Banking EA)',
      Subject: `Banking EA Study Pack v${plan.contentVersion}`,
    },
  });

  if (!fs.existsSync(FONT_SANS) || !fs.existsSync(FONT_MONO)) {
    throw new Error('Bundled offline TTF fonts missing under offline_mentor/fonts/.');
  }
  doc.registerFont('Sans', FONT_SANS);
  doc.registerFont('SansBold', FONT_SANS_BOLD);
  doc.registerFont('Mono', FONT_MONO);
  doc.registerFont('MonoBold', FONT_MONO_BOLD);

  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));

  const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const ensureSpace = (needed: number) => {
    if (doc.y + needed > doc.page.height - doc.page.margins.bottom - 24) {
      doc.addPage();
    }
  };

  const sectionHeading = (text: string) => {
    ensureSpace(34);
    doc.moveDown(0.6);
    doc.font('SansBold').fontSize(12).fillColor('#0b3b66').text(text, { width: pageWidth });
    const lineY = doc.y + 2;
    doc.moveTo(doc.page.margins.left, lineY).lineTo(doc.page.margins.left + pageWidth, lineY).strokeColor('#dce2ea').lineWidth(0.8).stroke();
    doc.y = lineY + 8;
  };

  const subHeading = (text: string) => {
    ensureSpace(22);
    doc.moveDown(0.35);
    doc.font('SansBold').fontSize(9.5).fillColor('#0f172a').text(text, { width: pageWidth });
    doc.moveDown(0.15);
  };

  const bodyText = (text: string, color = '#334155') => {
    doc.font('Sans').fontSize(8.8).fillColor(color).text(text, { width: pageWidth, lineGap: 2 });
    doc.moveDown(0.25);
  };

  const codeBox = (code: string, label?: string) => {
    const clean = code.replace(/\t/g, '  ');
    doc.font('Mono').fontSize(7.2);
    const measured = doc.heightOfString(clean, { width: pageWidth - 18, lineGap: 1.5 });
    const totalH = measured + (label ? 24 : 14);
    ensureSpace(Math.min(totalH, 220));
    if (label) {
      doc.font('SansBold').fontSize(7.5).fillColor('#475569').text(label, { width: pageWidth });
      doc.moveDown(0.15);
    }
    const startY = doc.y;
    // Handle very tall code blocks safely without clipping across page boundaries
    const fitsHere = startY + measured + 14 <= doc.page.height - doc.page.margins.bottom - 20;
    if (fitsHere) {
      doc.roundedRect(doc.page.margins.left, startY, pageWidth, measured + 14, 4).fillAndStroke('#f1f5f9', '#cbd5e1');
      doc.font('Mono').fontSize(7.2).fillColor('#0f172a').text(clean, doc.page.margins.left + 9, startY + 7, {
        width: pageWidth - 18,
        lineGap: 1.5,
      });
      doc.y = startY + measured + 20;
    } else {
      doc.font('Mono').fontSize(7.2).fillColor('#0f172a').text(clean, doc.page.margins.left + 6, doc.y, {
        width: pageWidth - 12,
        lineGap: 1.5,
      });
      doc.moveDown(0.4);
    }
  };

  // --- Page 1: Cover Page ---
  doc.rect(0, 0, doc.page.width, 110).fill('#0b3b66');
  doc.font('SansBold').fontSize(11).fillColor('#cbd5e1').text('MERIDIAN MENTOR · OFFLINE BANKING EA', 48, 38);
  doc.font('SansBold').fontSize(24).fillColor('#ffffff').text('Study Pack & Lab Manual', 48, 56);

  doc.y = 165;
  doc.font('SansBold').fontSize(20).fillColor('#0f172a').text(plan.title, { width: pageWidth });
  doc.moveDown(0.4);
  doc.font('Sans').fontSize(11.5).fillColor('#475569').text(plan.subtitle, { width: pageWidth });

  doc.moveDown(2);
  const metaRows: Array<[string, string]> = [
    ['Content version', `v${plan.contentVersion}`],
    ['Export date (UTC)', plan.exportDateUtc],
    ['Included tabs', plan.tabs.map((t) => t.charAt(0).toUpperCase() + t.slice(1)).join(', ')],
    ['Authored topics included', String(plan.authoredTopics.length)],
    ['Pending topics (not yet written)', String(plan.pendingTopics.length)],
    ['Answers / solutions', plan.includeAnswers ? 'INCLUDED (solutions, explanations & fault fix shown)' : 'EXCLUDED (default — self-test safe)'],
    ['Personal notes', plan.includeNotes ? 'INCLUDED from local SQLite' : 'Excluded'],
    ['Data notice', 'Fictional Nordic Meridian Bank estate only · [UNVERIFIED] marks preserved'],
  ];

  let my = doc.y;
  for (const [k, v] of metaRows) {
    doc.rect(48, my, pageWidth, 24).fillAndStroke('#f7f8fa', '#e2e8f0');
    doc.font('SansBold').fontSize(8.5).fillColor('#0f172a').text(k, 58, my + 7, { width: 170 });
    doc.font('Sans').fontSize(8.5).fillColor('#334155').text(v, 232, my + 7, { width: pageWidth - 194 });
    my += 24;
  }

  doc.y = doc.page.height - 110;
  doc.font('Sans').fontSize(8).fillColor('#64748b').text(
    'Generated completely offline with bundled local fonts and vector diagrams. Reading a study guide never counts as passing — only passing tests at >=75% does.',
    48,
    doc.y,
    { width: pageWidth, lineGap: 2 }
  );

  // --- Page 2: Table of Contents (placeholder filled after body layout) ---
  doc.addPage();
  const tocPageIndex = doc.bufferedPageRange().count - 1;
  const tocEntries: Array<{ label: string; pageNum: number }> = [];

  // --- Body Pages ---
  for (const topic of plan.authoredTopics) {
    doc.addPage();
    const startPageNum = doc.bufferedPageRange().count;
    tocEntries.push({ label: `${topic.id} — ${topic.title}`, pageNum: startPageNum });

    doc.font('Sans').fontSize(8).fillColor('#64748b').text(
      `${topic.id} · v${topic.version} · ${topic.phase} · ${topic.belt} · ${topic.module} · ${topic.estimated_hours} h (${topic.lab_hours} h lab) · Status: ${topic.status}`
    );
    doc.moveDown(0.2);
    doc.font('SansBold').fontSize(17).fillColor('#0f172a').text(topic.title, { width: pageWidth });
    doc.moveDown(0.3);

    if (plan.tabs.includes('explanation')) {
      tocEntries.push({ label: `   Explanation`, pageNum: doc.bufferedPageRange().count });
      sectionHeading('1. Explanation');
      subHeading('Objective');
      bodyText(topic.explanation.objective);

      subHeading('Prerequisites');
      for (const p of topic.explanation.prerequisites) bodyText(`• ${p}`);

      subHeading('Why a Bank Cares');
      bodyText(topic.explanation.why_bank_cares);

      subHeading('Step-by-Step Concepts');
      for (const c of topic.explanation.concepts) {
        doc.font('SansBold').fontSize(9).fillColor('#0f172a').text(c.heading, { width: pageWidth });
        bodyText(c.body);
      }

      // Diagram (native vector diagrams for authored topics)
      ensureSpace(190);
      if (topic.id === 'LES-101') {
        drawDoubleEntryVectorDiagram(doc, doc.page.margins.left, doc.y + 4, pageWidth);
        doc.y += 176;
      } else if (topic.id === 'LES-102') {
        drawOutboxVectorDiagram(doc, doc.page.margins.left, doc.y + 4, pageWidth);
        doc.y += 176;
      } else if (topic.id === 'LES-103') {
        drawNetnsZonesVectorDiagram(doc, doc.page.margins.left, doc.y + 4, pageWidth);
        doc.y += 176;
      } else if (topic.id === 'TOP-104') {
        drawWriteSkewVectorDiagram(doc, doc.page.margins.left, doc.y + 4, pageWidth);
        doc.y += 176;
      } else if (topic.id === 'TOP-105') {
        drawIndexingLocksVectorDiagram(doc, doc.page.margins.left, doc.y + 4, pageWidth);
        doc.y += 168;
      } else if (topic.id === 'TOP-106') {
        drawIso20022VectorDiagram(doc, doc.page.margins.left, doc.y + 4, pageWidth);
        doc.y += 162;
      } else if (topic.id === 'TOP-107') {
        drawClearingSettlementVectorDiagram(doc, doc.page.margins.left, doc.y + 4, pageWidth);
        doc.y += 162;
      } else if (topic.id === 'TOP-108') {
        drawNetnsVethVrfVectorDiagram(doc, doc.page.margins.left, doc.y + 4, pageWidth);
        doc.y += 162;
      } else if (topic.id === 'TOP-109') {
        drawNftablesNatLoggingVectorDiagram(doc, doc.page.margins.left, doc.y + 4, pageWidth);
        doc.y += 162;
      } else if (topic.id === 'TOP-110') {
        drawPkiHierarchyVectorDiagram(doc, doc.page.margins.left, doc.y + 4, pageWidth);
        doc.y += 166;
      } else if (topic.id === 'TOP-111') {
        drawTls13MtlsVectorDiagram(doc, doc.page.margins.left, doc.y + 4, pageWidth);
        doc.y += 168;
      } else if (topic.id === 'TOP-112') {
        drawHsmPkcs11VectorDiagram(doc, doc.page.margins.left, doc.y + 4, pageWidth);
        doc.y += 166;
      } else if (topic.id === 'TOP-113') {
        drawC4DiagramsVectorDiagram(doc, doc.page.margins.left, doc.y + 4, pageWidth);
        doc.y += 166;
      } else if (topic.id === 'TOP-114') {
        drawMadrStrideVectorDiagram(doc, doc.page.margins.left, doc.y + 4, pageWidth);
        doc.y += 166;
      } else if (topic.id === 'LES-201') {
        drawPgReplicationVectorDiagram(doc, doc.page.margins.left, doc.y + 4, pageWidth);
        doc.y += 166;
      } else if (topic.id === 'LES-202') {
        drawPitrWalVectorDiagram(doc, doc.page.margins.left, doc.y + 4, pageWidth);
        doc.y += 166;
      } else if (topic.id === 'LES-203') {
        drawOauthPkceAuditVectorDiagram(doc, doc.page.margins.left, doc.y + 4, pageWidth);
        doc.y += 166;
      } else if (topic.id === 'TOP-204') {
        drawSagaCompensationVectorDiagram(doc, doc.page.margins.left, doc.y + 4, pageWidth);
        doc.y += 166;
      } else if (topic.id === 'TOP-205') {
        drawEodReconVectorDiagram(doc, doc.page.margins.left, doc.y + 4, pageWidth);
        doc.y += 166;
      } else if (topic.id === 'TOP-206') {
        drawSepaInstantTipsVectorDiagram(doc, doc.page.margins.left, doc.y + 4, pageWidth);
        doc.y += 166;
      } else if (topic.id === 'TOP-207') {
        drawQuorumWatchdogVectorDiagram(doc, doc.page.margins.left, doc.y + 4, pageWidth);
        doc.y += 166;
      } else if (topic.id === 'TOP-208') {
        drawPatroniRewindVectorDiagram(doc, doc.page.margins.left, doc.y + 4, pageWidth);
        doc.y += 166;
      } else if (topic.id === 'TOP-209') {
        drawBackupCorruptionRpo0VectorDiagram(doc, doc.page.margins.left, doc.y + 4, pageWidth);
        doc.y += 166;
      } else if (topic.id === 'TOP-210') {
        drawOauthRfc9700VectorDiagram(doc, doc.page.margins.left, doc.y + 4, pageWidth);
        doc.y += 166;
      } else if (topic.id === 'TOP-211') {
        drawSenderConstrainedVectorDiagram(doc, doc.page.margins.left, doc.y + 4, pageWidth);
        doc.y += 166;
      } else {
        doc.roundedRect(doc.page.margins.left, doc.y + 4, pageWidth, 34, 4).fillAndStroke('#f7f8fa', '#dce2ea');
        doc.font('Sans').fontSize(8).fillColor('#475569').text(`Diagram asset: ${topic.explanation.diagram_path}`, doc.page.margins.left + 10, doc.y + 15);
        doc.y += 44;
      }
      doc.font('Sans').fontSize(7.5).fillColor('#64748b').text(topic.explanation.diagram_caption, { width: pageWidth });
      doc.moveDown(0.4);

      subHeading(`Worked Example: ${topic.explanation.worked_example.title}`);
      bodyText(topic.explanation.worked_example.scenario);
      topic.explanation.worked_example.steps.forEach((s, idx) => bodyText(`${idx + 1}. ${s}`));

      subHeading('Common Mistakes');
      for (const m of topic.explanation.common_mistakes) bodyText(`• ${m}`);

      subHeading('Key Terms (Plain English)');
      for (const tid of topic.explanation.key_terms) {
        const g = glossaryMap.get(tid);
        if (!g) continue;
        ensureSpace(22);
        doc.font('SansBold').fontSize(8).fillColor('#0f172a').text(`${g.term}: `, { continued: true, width: pageWidth });
        doc.font('Sans').fillColor('#334155').text(g.short_definition, { width: pageWidth });
        doc.moveDown(0.15);
      }

      subHeading('Summary');
      for (const s of topic.explanation.summary) bodyText(`• ${s}`);

      subHeading('Sources');
      for (const src of topic.explanation.sources) {
        ensureSpace(26);
        doc.font('SansBold').fontSize(8).fillColor('#0f172a').text(`${src.title} [${src.cost} · ${src.status}]`, { width: pageWidth });
        doc.font('Mono').fontSize(7).fillColor('#64748b').text(src.url, { width: pageWidth });
        doc.moveDown(0.2);
      }
    }

    if (plan.tabs.includes('lab')) {
      tocEntries.push({ label: `   Lab guide`, pageNum: doc.bufferedPageRange().count });
      sectionHeading('2. Lab Guide');
      doc.roundedRect(doc.page.margins.left, doc.y, pageWidth, 26, 4).fillAndStroke('#fffbeb', '#fde68a');
      doc.font('SansBold').fontSize(7.5).fillColor('#92400e').text(`Isolation warning: ${topic.lab_guide.isolation_warning}`, doc.page.margins.left + 8, doc.y + 7, { width: pageWidth - 16 });
      doc.y += 34;

      bodyText(`Purpose: ${topic.lab_guide.purpose}`);
      bodyText(`Time needed: ${topic.lab_guide.time_needed}`);
      bodyText(`Hardware: ${topic.lab_guide.environment.hardware}`);
      subHeading('Software');
      for (const sw of topic.lab_guide.environment.software) bodyText(`• ${sw}`);

      subHeading('Setup');
      for (const s of topic.lab_guide.setup) bodyText(`• ${s}`);

      subHeading('Numbered Steps');
      for (const st of topic.lab_guide.steps) {
        codeBox(st.command, `Step ${st.step}: ${st.title}`);
        bodyText(`Expected output: ${st.expected_output}`, '#475569');
      }

      subHeading('Verification');
      codeBox(topic.lab_guide.verification.command);
      bodyText(`Expected: ${topic.lab_guide.verification.expected_output}`, '#475569');

      subHeading('Rollback');
      codeBox(topic.lab_guide.rollback.command);
      bodyText(topic.lab_guide.rollback.note, '#475569');

      subHeading(`Injected Fault Drill: ${topic.lab_guide.injected_fault.title}`);
      codeBox(topic.lab_guide.injected_fault.broken_snippet);
      bodyText(`Symptom: ${topic.lab_guide.injected_fault.symptom}`);
      bodyText(`Diagnosis prompt: ${topic.lab_guide.injected_fault.diagnosis_prompt}`);
      if (plan.includeAnswers) {
        bodyText(`Fix (Answer Included): ${topic.lab_guide.injected_fault.fix}`, '#047857');
      } else {
        bodyText('Fix hidden (default export leaves answers out).', '#64748b');
      }
    }

    if (plan.tabs.includes('practical')) {
      tocEntries.push({ label: `   Practical`, pageNum: doc.bufferedPageRange().count });
      sectionHeading('3. Practical Task');
      subHeading(topic.practical.title);
      bodyText(topic.practical.brief);

      subHeading('Constraints');
      for (const c of topic.practical.constraints) bodyText(`• ${c}`);

      subHeading('Deliverables');
      for (const d of topic.practical.deliverables) bodyText(`• ${d}`);

      subHeading('Scoring Rubric (Total: 100 points)');
      let ry = doc.y;
      const colPts = 65;
      const colCrit = pageWidth - colPts;
      doc.rect(doc.page.margins.left, ry, colCrit, 18).fillAndStroke('#eef1f5', '#dce2ea');
      doc.rect(doc.page.margins.left + colCrit, ry, colPts, 18).fillAndStroke('#eef1f5', '#dce2ea');
      doc.font('SansBold').fontSize(8).fillColor('#0f172a').text('Criterion', doc.page.margins.left + 6, ry + 5, { width: colCrit - 12 });
      doc.text('Points', doc.page.margins.left + colCrit + 6, ry + 5, { width: colPts - 12, align: 'right' });
      ry += 18;
      for (const r of topic.practical.rubric) {
        const rh = Math.max(20, doc.heightOfString(r.criterion, { width: colCrit - 12 }) + 10);
        if (ry + rh > doc.page.height - doc.page.margins.bottom - 24) {
          doc.addPage();
          ry = doc.y;
        }
        doc.rect(doc.page.margins.left, ry, colCrit, rh).stroke('#dce2ea');
        doc.rect(doc.page.margins.left + colCrit, ry, colPts, rh).stroke('#dce2ea');
        doc.font('Sans').fontSize(8).fillColor('#0f172a').text(r.criterion, doc.page.margins.left + 6, ry + 5, { width: colCrit - 12 });
        doc.font('Mono').text(String(r.points), doc.page.margins.left + colCrit + 6, ry + 5, { width: colPts - 12, align: 'right' });
        ry += rh;
      }
      doc.y = ry + 10;

      if (plan.includeAnswers) {
        subHeading('Model Answer (Included)');
        codeBox(topic.practical.model_answer);
      } else {
        bodyText('Model answer omitted (default export leaves answers out).', '#64748b');
      }
    }

    if (plan.tabs.includes('practice')) {
      tocEntries.push({ label: `   Practice questions`, pageNum: doc.bufferedPageRange().count });
      sectionHeading(`4. Practice Questions (Pass mark: ${topic.practice.pass_mark_pct}%)`);
      for (const pool of ['primary', 'retest'] as const) {
        subHeading(pool === 'primary' ? 'Primary Set (10 Questions)' : 'Retest Set (10 Distinct Questions)');
        const qs = topic.practice.questions.filter((q) => q.pool === pool);
        qs.forEach((q, idx) => {
          ensureSpace(64);
          doc.font('SansBold').fontSize(8.5).fillColor('#0f172a').text(
            `${idx + 1}. [${q.kind} · ${q.topic}] ${q.prompt}`,
            { width: pageWidth }
          );
          doc.moveDown(0.12);
          q.options.forEach((opt, oi) => {
            const letter = String.fromCharCode(65 + oi);
            const marker = plan.includeAnswers && oi === q.correct_index ? ' [CORRECT]' : '';
            doc.font('Sans').fontSize(8).fillColor(marker ? '#047857' : '#334155').text(
              `   ${letter}) ${opt}${marker}`,
              { width: pageWidth }
            );
          });
          if (plan.includeAnswers) {
            doc.font('Sans').fontSize(7.6).fillColor('#475569').text(
              `   Explanation: ${q.explanation}`,
              { width: pageWidth }
            );
          }
          doc.moveDown(0.3);
        });
      }
    }

    if (plan.includeNotes) {
      const note = options.notesByTopic.get(topic.id)?.trim();
      sectionHeading('Personal Notes');
      if (note) {
        codeBox(note);
      } else {
        bodyText('No personal notes saved for this topic.', '#64748b');
      }
    }
  }

  if (plan.pendingTopics.length > 0) {
    doc.addPage();
    tocEntries.push({ label: 'Pending Topics (Not Yet Authored)', pageNum: doc.bufferedPageRange().count });
    sectionHeading('Pending Topics in Scope (Not Yet Authored)');
    bodyText('The topics below are scheduled in the 1,200-hour manifest and are intentionally left blank rather than filled with placeholders:');
    for (const pt of plan.pendingTopics) {
      bodyText(`• ${pt.id} — ${pt.title} (${pt.module} · ${pt.estimated_hours} h planned)`);
    }
  }

  // --- Fill Table of Contents on Page 2 ---
  doc.switchToPage(tocPageIndex);
  {
    const savedTop = doc.page.margins.top;
    const savedBottom = doc.page.margins.bottom;
    doc.page.margins.top = 0;
    doc.page.margins.bottom = 0;
    doc.font('SansBold').fontSize(16).fillColor('#0f172a').text('Contents', 48, 60);
    doc.moveTo(48, 84).lineTo(48 + pageWidth, 84).strokeColor('#dce2ea').lineWidth(0.8).stroke();
    let ty = 98;
    for (const item of tocEntries) {
      if (ty > doc.page.height - 70) break;
      doc.font(item.label.startsWith('   ') ? 'Sans' : 'SansBold')
        .fontSize(item.label.startsWith('   ') ? 8.5 : 9.5)
        .fillColor(item.label.startsWith('   ') ? '#475569' : '#0f172a')
        .text(item.label, 48, ty, { width: pageWidth - 50, lineBreak: false });
      doc.font('Mono').fontSize(8.5).fillColor('#64748b').text(String(item.pageNum), 48 + pageWidth - 40, ty, { width: 40, align: 'right', lineBreak: false });
      ty += item.label.startsWith('   ') ? 16 : 20;
    }
    doc.page.margins.top = savedTop;
    doc.page.margins.bottom = savedBottom;
  }

  // --- Running Header & Footer with Page Numbers (skip Cover page 0) ---
  const range = doc.bufferedPageRange();
  for (let i = 1; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    const savedTop = doc.page.margins.top;
    const savedBottom = doc.page.margins.bottom;
    doc.page.margins.top = 0;
    doc.page.margins.bottom = 0;
    // Running header
    doc.font('Sans').fontSize(7).fillColor('#64748b').text(
      `Meridian Mentor · ${plan.title}`,
      48,
      20,
      { width: pageWidth - 130, lineBreak: false }
    );
    doc.font('Mono').fontSize(7).fillColor('#64748b').text(
      `v${plan.contentVersion} · ${plan.exportDateUtc}`,
      48 + pageWidth - 125,
      20,
      { width: 125, align: 'right', lineBreak: false }
    );
    // Running footer
    doc.moveTo(48, doc.page.height - 38).lineTo(48 + pageWidth, doc.page.height - 38).strokeColor('#e2e8f0').lineWidth(0.5).stroke();
    doc.font('Sans').fontSize(7).fillColor('#64748b').text(
      plan.includeAnswers ? 'Answers included' : 'Self-test edition (answers excluded)',
      48,
      doc.page.height - 32,
      { width: 220, lineBreak: false }
    );
    doc.font('Mono').fontSize(7).fillColor('#64748b').text(
      `Page ${i + 1} of ${range.count}`,
      48 + pageWidth - 100,
      doc.page.height - 32,
      { width: 100, align: 'right', lineBreak: false }
    );
    doc.page.margins.top = savedTop;
    doc.page.margins.bottom = savedBottom;
  }

  const finished = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  doc.end();
  const buffer = await finished;

  const safeTarget = options.targetId.replace(/[^a-zA-Z0-9_-]/g, '-');
  const suffix = options.includeAnswers ? 'with-answers' : 'study-only';
  const filename = `meridian-learn-${options.scope}-${safeTarget}-${suffix}.pdf`;
  return { buffer, plan, filename };
}
