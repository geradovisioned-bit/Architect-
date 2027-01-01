import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import JSZip from 'jszip';
import { createServer as createViteServer } from 'vite';
import { MentorDB } from './server/db.ts';
import {
  buildQuizSession,
  gradeDeterministically,
  type PreparedQuizSession,
  type QuizPoolName,
  selectNextPool,
  shuffleArray,
} from './server/engine.ts';
import { checkOllamaStatus, isLocalhostEndpoint, requestAdvisoryFeedback } from './server/ollamaClient.ts';
import { loadAndValidateLearnContent } from './server/learnLoader.ts';
import { generateLearnPdfBuffer, type PdfScope, type PdfTab } from './server/pdfExport.ts';
import { loadAndValidateCurriculum } from './server/yamlLoader.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ROOT_DIR = path.resolve(__dirname);
const CONTENT_DIR = path.join(ROOT_DIR, 'content');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const PORTFOLIO_DIR = path.join(ROOT_DIR, 'portfolio');
const OFFLINE_DIR = path.join(ROOT_DIR, 'offline_mentor');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const ALLOWED_UPLOAD_EXTS = new Set(['.md', '.txt', '.log', '.yaml', '.json', '.svg', '.png']);
const TEXT_VIEW_EXTS = new Set(['.md', '.txt', '.log', '.yaml', '.yml', '.json', '.svg', '.sql', '.sh', '.py', '.ts', '.tsx', '.js', '.css', '.html', '.cfg', '.ini', '.toml']);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB strict cap
const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const MAX_ACTIVE_SESSIONS = 200;

function pruneSessions<T extends { createdAt: number }>(map: Map<string, T>) {
  const cutoff = Date.now() - SESSION_TTL_MS;
  for (const [id, sess] of map) {
    if (sess.createdAt < cutoff) map.delete(id);
  }
  while (map.size > MAX_ACTIVE_SESSIONS) {
    const oldestKey = map.keys().next().value;
    if (!oldestKey) break;
    map.delete(oldestKey);
  }
}

function safeParseJsonArray<T>(raw: string): T[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

async function bootstrap() {
  const db = new MentorDB(DATA_DIR);
  const curriculum = loadAndValidateCurriculum(CONTENT_DIR);
  const learnContent = loadAndValidateLearnContent(CONTENT_DIR);
  const activeQuizSessions = new Map<string, PreparedQuizSession & { createdAt: number }>();
  const activeLearnSessions = new Map<
    string,
    {
      sessionId: string;
      topicId: string;
      pool: 'primary' | 'retest';
      passMarkPct: number;
      createdAt: number;
      questions: Array<{
        id: string;
        topic: string;
        kind: string;
        prompt: string;
        options: string[];
        correctIndex: number;
        explanation: string;
      }>;
    }
  >();

  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });
  app.use(express.json({ limit: '8mb' }));

  const getOllamaSettings = () => ({
    endpoint: db.getSetting('ollama_endpoint') || 'http://127.0.0.1:11434',
    model: db.getSetting('ollama_model') || 'qwen3:8b',
    numCtx: Number(db.getSetting('ollama_num_ctx')) || 4096,
    cpuThreads: Number(db.getSetting('ollama_cpu_threads')) || 16,
  });

  const isBlueprintApproved = () => db.getSetting('blueprint_approved') === '1';

  const requireBlueprintApproved: express.RequestHandler = (_req, res, next) => {
    if (!isBlueprintApproved()) {
      res.status(403).json({
        error: 'Modes 2–7 are locked until you approve the Blueprint in Mode 1.',
        gate: 'blueprint_locked',
      });
      return;
    }
    next();
  };

  // --- Bootstrap / Status / Curriculum ---
  app.get('/api/bootstrap', (_req, res) => {
    const beltRows = db.db.prepare('SELECT * FROM belt_progress').all();
    const lessonRows = db.db.prepare('SELECT * FROM lesson_progress').all();
    const attemptRows = db.db
      .prepare('SELECT * FROM quiz_attempts ORDER BY created_at DESC LIMIT 40')
      .all();
    const disputes = db.db.prepare('SELECT * FROM disputes ORDER BY created_at DESC').all();
    const submissions = db.db
      .prepare(
        'SELECT sub_id, day_number, original_name, mime_ext, size_bytes, notes_text, rubric_checked_json, rubric_complete, ai_commentary, created_at FROM apprenticeship_submissions ORDER BY created_at DESC'
      )
      .all();
    const rpgAttempts = db.db
      .prepare('SELECT * FROM rpg_attempts ORDER BY created_at DESC LIMIT 30')
      .all();
    const socraticSessions = db.db.prepare('SELECT * FROM socratic_sessions').all();
    const remediationAcks = db.db.prepare('SELECT * FROM remediation_acks').all();

    // Compute weak areas strictly from failed quiz/RPG attempts
    const weakAreaCounts: Record<string, number> = {};
    for (const row of attemptRows as Array<{ passed: number; missed_topics_json: string }>) {
      if (row.passed === 0) {
        try {
          const topics = JSON.parse(row.missed_topics_json) as string[];
          for (const t of topics) weakAreaCounts[t] = (weakAreaCounts[t] ?? 0) + 1;
        } catch {
          // ignore malformed historical row
        }
      }
    }
    for (const r of rpgAttempts as Array<{ passed: number; weak_area: string }>) {
      if (r.passed === 0 && r.weak_area) {
        weakAreaCounts[r.weak_area] = (weakAreaCounts[r.weak_area] ?? 0) + 1;
      }
    }

    const integrity = db.integrityCheck();

    // Scan portfolio files safely
    const portfolioFiles: Array<{ relPath: string; category: string; sizeBytes: number }> = [];
    const walkPortfolio = (dir: string, relPrefix: string) => {
      if (!fs.existsSync(dir)) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          walkPortfolio(full, rel);
        } else {
          const stat = fs.statSync(full);
          const category = rel.includes('/') ? rel.split('/')[0] : 'index';
          portfolioFiles.push({ relPath: rel, category, sizeBytes: stat.size });
        }
      }
    };
    walkPortfolio(PORTFOLIO_DIR, '');

    // Scan offline deliverable scripts safely (text deliverables only, skip binary fonts & runtime data)
    const offlineFiles: Array<{ relPath: string; sizeBytes: number }> = [];
    const walkOffline = (dir: string, relPrefix: string) => {
      if (!fs.existsSync(dir)) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (
          entry.name === '__pycache__' ||
          entry.name === 'fonts' ||
          entry.name === 'data' ||
          entry.name.endsWith('.pyc')
        ) {
          continue;
        }
        const full = path.join(dir, entry.name);
        const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          walkOffline(full, rel);
        } else if (TEXT_VIEW_EXTS.has(path.extname(entry.name).toLowerCase())) {
          const stat = fs.statSync(full);
          offlineFiles.push({ relPath: rel, sizeBytes: stat.size });
        }
      }
    };
    walkOffline(OFFLINE_DIR, '');

    res.json({
      blueprintApproved: isBlueprintApproved(),
      ollamaSettings: getOllamaSettings(),
      rpgUnlockedTier: Number(db.getSetting('rpg_unlocked_tier')) || 1,
      rpgScore: Number(db.getSetting('rpg_score')) || 0,
      dbIntegrity: integrity,
      yamlValidation: curriculum.validationReport,
      curriculum: {
        blueprint: curriculum.blueprint,
        resources: curriculum.resources,
        lessons: curriculum.lessons,
        belts: curriculum.belts,
        quizzesMeta: curriculum.quizzes.quizzes.map((q) => ({
          id: q.id,
          title: q.title,
          lesson_id: q.lesson_id,
          draw_count: q.draw_count,
          pool_size: q.questions.length,
          pass_mark_pct: q.pass_mark_pct,
          cooldown_seconds: q.cooldown_seconds,
          pools: {
            primary: q.questions.filter((x) => x.pool === 'primary').length,
            retest_a: q.questions.filter((x) => x.pool === 'retest_a').length,
            retest_b: q.questions.filter((x) => x.pool === 'retest_b').length,
          },
        })),
        apprenticeship: curriculum.apprenticeship,
        rpgScenarios: curriculum.extras.rpg_scenarios.map((s) => ({
          id: s.id,
          tier: s.tier,
          title: s.title,
          constraints: s.constraints,
          prompt: s.prompt,
          options: s.options,
          weak_area: s.weak_area,
        })),
        socraticTopics: curriculum.extras.socratic_topics.map((t) => ({
          id: t.id,
          title: t.title,
          stepCount: t.steps.length,
          firstQuestion: t.steps[0]?.question ?? '',
        })),
        skillStack: curriculum.extras.skill_stack,
      },
      progress: {
        belts: beltRows,
        lessons: lessonRows,
        attempts: attemptRows,
        disputes,
        submissions,
        rpgAttempts,
        socraticSessions,
        remediationAcks,
        weakAreas: Object.entries(weakAreaCounts)
          .sort((a, b) => b[1] - a[1])
          .map(([topic, count]) => ({ topic, count })),
      },
      portfolioFiles,
      offlineFiles,
    });
  });

  // --- Mode 1: Blueprint Approval / Re-Lock Gate ---
  app.post('/api/blueprint/approval', (req, res) => {
    const approved = Boolean(req.body?.approved);
    db.setSetting('blueprint_approved', approved ? '1' : '0');
    res.json({ blueprintApproved: approved });
  });

  // --- Local Ollama Settings & Health Check ---
  app.get('/api/ollama/status', async (_req, res) => {
    const status = await checkOllamaStatus(getOllamaSettings());
    res.json(status);
  });

  app.post('/api/ollama/settings', (req, res) => {
    const { endpoint, model, numCtx, cpuThreads } = req.body ?? {};
    const check = isLocalhostEndpoint(String(endpoint ?? ''));
    if (!check.ok || !check.normalized) {
      res.status(400).json({ error: check.error ?? 'Endpoint must be localhost/127.0.0.1 only.' });
      return;
    }
    const clampedCtx = Math.max(4096, Math.min(8192, Number(numCtx) || 4096));
    const clampedThreads = Math.max(1, Math.min(16, Number(cpuThreads) || 16));
    const safeModel = String(model || 'qwen3:8b').replace(/[^a-zA-Z0-9._:-]/g, '');
    db.setSetting('ollama_endpoint', check.normalized);
    db.setSetting('ollama_model', safeModel);
    db.setSetting('ollama_num_ctx', String(clampedCtx));
    db.setSetting('ollama_cpu_threads', String(clampedThreads));
    res.json({ ok: true, settings: getOllamaSettings() });
  });

  // --- Mode 3: Mark Lesson Isolated Lab Verified ---
  app.post('/api/lessons/:lessonId/lab-verify', requireBlueprintApproved, (req, res) => {
    const lessonId = String(req.params.lessonId);
    const exists = curriculum.lessons.lessons.some((l) => l.id === lessonId);
    if (!exists) {
      res.status(404).json({ error: `Unknown lesson ID: ${lessonId}` });
      return;
    }
    db.db
      .prepare(
        `INSERT INTO lesson_progress (lesson_id, lab_verified) VALUES (?, 1)
         ON CONFLICT(lesson_id) DO UPDATE SET lab_verified = 1`
      )
      .run(lessonId);
    res.json({ ok: true, lessonId, labVerified: true });
  });

  // --- Mode 3: Quiz Start (3x Distinct Pool + Shuffled + Cooldown/Remediation Guard) ---
  app.post('/api/quizzes/:quizId/start', requireBlueprintApproved, (req, res) => {
    const quizId = String(req.params.quizId);
    const quizDef = curriculum.quizzes.quizzes.find((q) => q.id === quizId);
    if (!quizDef) {
      res.status(404).json({ error: `Quiz ${quizId} not found.` });
      return;
    }

    const associatedBelt = curriculum.belts.belts.find((b) => b.exam_quiz_id === quizId);
    if (associatedBelt) {
      const beltRow = db.db
        .prepare('SELECT status FROM belt_progress WHERE belt_id = ?')
        .get(associatedBelt.id) as { status: string } | undefined;
      if (!beltRow || beltRow.status === 'LOCKED') {
        res.status(403).json({
          error: `${associatedBelt.name} is locked. Pass the previous belt exam (>=75%) first.`,
        });
        return;
      }
    }

    const lastAttempt = db.db
      .prepare('SELECT * FROM quiz_attempts WHERE quiz_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(quizId) as
      | {
          attempt_id: string;
          pool_used: QuizPoolName;
          passed: number;
          missed_topics_json: string;
          created_at: string;
        }
      | undefined;

    if (lastAttempt && lastAttempt.passed === 0) {
      const elapsedSec = Math.floor((Date.now() - Date.parse(lastAttempt.created_at)) / 1000);
      const remainingCooldown = Math.max(0, quizDef.cooldown_seconds - elapsedSec);
      const missedTopics = safeParseJsonArray<string>(lastAttempt.missed_topics_json);
      const ackRows = db.db
        .prepare('SELECT topic FROM remediation_acks WHERE quiz_id = ?')
        .all(quizId) as Array<{ topic: string }>;
      const ackedSet = new Set(ackRows.map((r) => r.topic));
      const pendingRemediation = missedTopics.filter((t) => !ackedSet.has(t));

      if (remainingCooldown > 0 || pendingRemediation.length > 0) {
        res.status(409).json({
          blocked: true,
          remainingCooldownSeconds: remainingCooldown,
          pendingRemediation,
          message:
            pendingRemediation.length > 0
              ? 'Complete remediation checklist on missed topics before loading the distinct retest pool.'
              : `Cooldown active. Wait ${remainingCooldown}s before starting your retest.`,
        });
        return;
      }
    }

    const nextPool = selectNextPool(lastAttempt?.pool_used ?? null);
    const session = buildQuizSession(quizId, quizDef.draw_count, quizDef.questions, nextPool);
    pruneSessions(activeQuizSessions);
    activeQuizSessions.set(session.sessionId, { ...session, createdAt: Date.now() });

    res.json({
      sessionId: session.sessionId,
      quizId: quizDef.id,
      title: quizDef.title,
      pool: session.pool,
      passMarkPct: quizDef.pass_mark_pct,
      questions: session.questions,
    });
  });

  // --- Mode 3: Acknowledge Remediation on Missed Topic ---
  app.post('/api/quizzes/:quizId/remediate', requireBlueprintApproved, (req, res) => {
    const quizId = String(req.params.quizId);
    const topic = String(req.body?.topic ?? '').trim();
    if (!topic) {
      res.status(400).json({ error: 'Topic is required.' });
      return;
    }
    db.db
      .prepare(
        'INSERT INTO remediation_acks (quiz_id, topic, acknowledged_at) VALUES (?, ?, ?) ON CONFLICT(quiz_id, topic) DO UPDATE SET acknowledged_at = excluded.acknowledged_at'
      )
      .run(quizId, topic, new Date().toISOString());
    res.json({ ok: true, quizId, topic });
  });

  // --- Mode 3: Submit Quiz (Strict Deterministic Code Grading — NO AI) ---
  app.post('/api/quizzes/:quizId/submit', requireBlueprintApproved, (req, res) => {
    const quizId = String(req.params.quizId);
    const sessionId = String(req.body?.sessionId ?? '');
    const answers = (req.body?.answers ?? {}) as Record<string, string>;
    const session = activeQuizSessions.get(sessionId);
    const quizDef = curriculum.quizzes.quizzes.find((q) => q.id === quizId);
    if (!session || session.quizId !== quizId || !quizDef) {
      res.status(400).json({ error: 'Invalid or expired quiz session. Start a fresh attempt.' });
      return;
    }

    let correctCount = 0;
    const missedTopics: string[] = [];
    const breakdown: Array<{
      questionId: string;
      topic: string;
      correct: boolean;
      correctText: string;
      explanation: string;
    }> = [];

    for (const q of session.questions) {
      const key = session.answerKey[q.id];
      const chosenToken = answers[q.id] ?? '';
      const isCorrect = Boolean(key && chosenToken === key.correctToken);
      if (isCorrect) {
        correctCount += 1;
      } else if (key) {
        missedTopics.push(key.topic);
      }
      breakdown.push({
        questionId: q.id,
        topic: key?.topic ?? q.topic,
        correct: isCorrect,
        correctText: key?.correctText ?? '',
        explanation: key?.explanation ?? '',
      });
    }

    const grade = gradeDeterministically(correctCount, session.questions.length, quizDef.pass_mark_pct);
    const uniqueMissed = Array.from(new Set(missedTopics));
    const attemptId = `ATT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const now = new Date().toISOString();

    db.db
      .prepare(
        `INSERT INTO quiz_attempts (attempt_id, quiz_id, pool_used, score_correct, score_total, score_pct, passed, missed_topics_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        attemptId,
        quizId,
        session.pool,
        grade.scoreCorrect,
        grade.scoreTotal,
        grade.scorePct,
        grade.passed ? 1 : 0,
        JSON.stringify(uniqueMissed),
        now
      );

    // Clear prior remediation acks if failed again so learner reviews current missed topics
    if (!grade.passed) {
      db.db.prepare('DELETE FROM remediation_acks WHERE quiz_id = ?').run(quizId);
    }

    // Update lesson progress if linked to a lesson
    if (quizDef.lesson_id) {
      db.db
        .prepare(
          `INSERT INTO lesson_progress (lesson_id, best_score_pct, passed, completed_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(lesson_id) DO UPDATE SET
             best_score_pct = MAX(lesson_progress.best_score_pct, excluded.best_score_pct),
             passed = MAX(lesson_progress.passed, excluded.passed),
             completed_at = COALESCE(lesson_progress.completed_at, excluded.completed_at)`
        )
        .run(quizDef.lesson_id, grade.scorePct, grade.passed ? 1 : 0, grade.passed ? now : null);
    }

    // Update belt gating strictly when passing any Belt Exam >= 75%
    let unlockedBelt: string | null = null;
    const beltDef = curriculum.belts.belts.find((b) => b.exam_quiz_id === quizId);
    if (beltDef) {
      if (grade.passed) {
        db.db
          .prepare(
            `UPDATE belt_progress SET status = 'PASSED', best_score_pct = MAX(best_score_pct, ?), passed_at = COALESCE(passed_at, ?) WHERE belt_id = ?`
          )
          .run(grade.scorePct, now, beltDef.id);
        const nextBelt = curriculum.belts.belts.find((b) => b.order === beltDef.order + 1);
        if (nextBelt) {
          db.db
            .prepare(`UPDATE belt_progress SET status = 'OPEN' WHERE belt_id = ? AND status = 'LOCKED'`)
            .run(nextBelt.id);
          unlockedBelt = nextBelt.id;
        }
      } else {
        db.db
          .prepare(
            `UPDATE belt_progress SET best_score_pct = MAX(best_score_pct, ?) WHERE belt_id = ? AND status != 'PASSED'`
          )
          .run(grade.scorePct, beltDef.id);
      }
    }

    // Single-use session: prevent replay
    activeQuizSessions.delete(sessionId);

    res.json({
      attemptId,
      poolUsed: session.pool,
      ...grade,
      passMarkPct: quizDef.pass_mark_pct,
      missedTopics: uniqueMissed,
      breakdown,
      unlockedBelt,
    });
  });

  // --- Immutable Dispute Log (NEVER bypasses 75% gate) ---
  app.post('/api/disputes', (req, res) => {
    const itemId = String(req.body?.itemId ?? '').trim();
    const attemptId = String(req.body?.attemptId ?? '').trim();
    const originalScore = String(req.body?.originalScore ?? '').trim();
    const rationale = String(req.body?.rationale ?? '').trim();
    const citedSource = String(req.body?.citedSource ?? '').trim();
    if (!itemId || !attemptId || !rationale) {
      res.status(400).json({ error: 'itemId, attemptId, and rationale are required.' });
      return;
    }
    const disputeId = `DSP-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const createdAt = new Date().toISOString();
    db.db
      .prepare(
        `INSERT INTO disputes (dispute_id, item_id, attempt_id, original_score, rationale, cited_source, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'Open', ?)`
      )
      .run(disputeId, itemId.slice(0, 80), attemptId.slice(0, 80), originalScore.slice(0, 40), rationale.slice(0, 1500), citedSource.slice(0, 400), createdAt);
    res.json({
      ok: true,
      dispute: {
        dispute_id: disputeId,
        item_id: itemId,
        attempt_id: attemptId,
        original_score: originalScore,
        rationale,
        cited_source: citedSource,
        status: 'Open',
        created_at: createdAt,
      },
      notice: 'Dispute logged immutably. It does NOT bypass the 75% gate. Question fixes require bumping YAML version and taking a clean retest.',
    });
  });

  // --- Mode 4: Safe Submission Upload (5 MB max, allowlist, UUID rename, escaped rendering) ---
  app.post('/api/apprenticeship/:day/submit', requireBlueprintApproved, async (req, res) => {
    const dayNum = Number(req.params.day);
    const dayDef = curriculum.apprenticeship.days.find((d) => d.day === dayNum);
    if (!dayDef) {
      res.status(404).json({ error: `Day ${dayNum} not found.` });
      return;
    }
    const notesText = String(req.body?.notesText ?? '').slice(0, 20000);
    const rubricChecked = Array.isArray(req.body?.rubricChecked)
      ? req.body.rubricChecked.map(Boolean)
      : [];
    const wantAiFeedback = Boolean(req.body?.requestAiFeedback);
    const filePayload = req.body?.file as
      | { name?: string; base64?: string }
      | undefined
      | null;

    let origName: string | null = null;
    let storedUuidName: string | null = null;
    let ext: string | null = null;
    let sizeBytes = 0;

    if (filePayload?.name && filePayload?.base64) {
      origName = path.basename(String(filePayload.name)).slice(0, 180);
      ext = path.extname(origName).toLowerCase();
      if (!ALLOWED_UPLOAD_EXTS.has(ext)) {
        res.status(400).json({
          error: `Rejected file extension "${ext || '(none)'}". Allowed: .md, .txt, .log, .yaml, .json, .svg, .png`,
        });
        return;
      }
      const rawBuf = Buffer.from(String(filePayload.base64), 'base64');
      if (rawBuf.length > MAX_UPLOAD_BYTES) {
        res.status(413).json({
          error: `File exceeds strict 5 MB cap (${(rawBuf.length / (1024 * 1024)).toFixed(2)} MB).`,
        });
        return;
      }
      sizeBytes = rawBuf.length;
      storedUuidName = `${crypto.randomUUID()}${ext}`;
      const destPath = path.resolve(UPLOADS_DIR, storedUuidName);
      if (!destPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload destination.' });
        return;
      }
      fs.writeFileSync(destPath, rawBuf, { mode: 0o600 });
    }

    const rubricComplete =
      dayDef.rubric.length > 0 &&
      dayDef.rubric.every((_r, idx) => Boolean(rubricChecked[idx]));

    let aiCommentary: string | null = null;
    let aiNotice: string | null = null;
    if (wantAiFeedback) {
      const fb = await requestAdvisoryFeedback(
        getOllamaSettings(),
        `Day ${dayDef.day}: ${dayDef.title}\nTask: ${dayDef.task}\nRubric: ${dayDef.rubric.join(' | ')}`,
        notesText || origName || '(no text provided)'
      );
      aiCommentary = fb.feedback;
      aiNotice = fb.notice;
    }

    const subId = `SUB-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const createdAt = new Date().toISOString();
    db.db
      .prepare(
        `INSERT INTO apprenticeship_submissions
         (sub_id, day_number, original_name, stored_uuid_name, mime_ext, size_bytes, notes_text, rubric_checked_json, rubric_complete, ai_commentary, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        subId,
        dayNum,
        origName,
        storedUuidName,
        ext,
        sizeBytes,
        notesText,
        JSON.stringify(rubricChecked),
        rubricComplete ? 1 : 0,
        aiCommentary,
        createdAt
      );

    res.json({
      ok: true,
      submission: {
        sub_id: subId,
        day_number: dayNum,
        original_name: origName,
        mime_ext: ext,
        size_bytes: sizeBytes,
        notes_text: notesText,
        rubric_complete: rubricComplete,
        ai_commentary: aiCommentary,
        ai_label: 'AI feedback, verify it',
        ai_notice: aiNotice,
        created_at: createdAt,
      },
    });
  });

  // --- Mode 5: RPG Scenario Submission ---
  app.post('/api/rpg/:scenarioId/answer', requireBlueprintApproved, (req, res) => {
    const scenarioId = String(req.params.scenarioId);
    const selectedIndex = Number(req.body?.selectedIndex);
    const scenario = curriculum.extras.rpg_scenarios.find((s) => s.id === scenarioId);
    if (!scenario) {
      res.status(404).json({ error: 'Scenario not found.' });
      return;
    }
    const currentTier = Number(db.getSetting('rpg_unlocked_tier')) || 1;
    if (scenario.tier > currentTier) {
      res.status(403).json({ error: `Tier ${scenario.tier} is locked. Pass Tier ${currentTier} first.` });
      return;
    }
    const alreadyPassed = Boolean(
      db.db
        .prepare('SELECT 1 FROM rpg_attempts WHERE scenario_id = ? AND passed = 1 LIMIT 1')
        .get(scenario.id)
    );
    const passed = selectedIndex === scenario.correct_index;
    const attemptId = `RPG-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    db.db
      .prepare(
        'INSERT INTO rpg_attempts (attempt_id, scenario_id, tier, passed, weak_area, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(attemptId, scenario.id, scenario.tier, passed ? 1 : 0, scenario.weak_area, new Date().toISOString());

    let newScore = Number(db.getSetting('rpg_score')) || 0;
    let newTier = currentTier;
    if (passed) {
      if (!alreadyPassed) {
        newScore += 100 * scenario.tier;
        db.setSetting('rpg_score', String(newScore));
      }
      const maxTier = Math.max(...curriculum.extras.rpg_scenarios.map((s) => s.tier));
      if (scenario.tier >= currentTier && currentTier < maxTier) {
        newTier = currentTier + 1;
        db.setSetting('rpg_unlocked_tier', String(newTier));
      }
    }

    res.json({
      attemptId,
      passed,
      scorePct: passed ? 100 : 0,
      newScore,
      unlockedTier: newTier,
      missedGuidance: passed ? null : scenario.missed_guidance,
      weakArea: scenario.weak_area,
    });
  });

  // --- Mode 6: Socratic Dialogue (strictly 1 question at a time, hint locked until 2 stuck) ---
  app.post('/api/socratic/:topicId/respond', requireBlueprintApproved, (req, res) => {
    const topicId = String(req.params.topicId);
    const topic = curriculum.extras.socratic_topics.find((t) => t.id === topicId);
    if (!topic) {
      res.status(404).json({ error: 'Socratic topic not found.' });
      return;
    }
    const userText = String(req.body?.response ?? '').trim();
    const markStuck = Boolean(req.body?.stuck);

    let row = db.db
      .prepare('SELECT * FROM socratic_sessions WHERE topic_id = ?')
      .get(topicId) as
      | {
          topic_id: string;
          step_index: number;
          stuck_count: number;
          hint_unlocked: number;
          completed: number;
          history_json: string;
        }
      | undefined;

    if (!row) {
      row = {
        topic_id: topicId,
        step_index: 0,
        stuck_count: 0,
        hint_unlocked: 0,
        completed: 0,
        history_json: '[]',
      };
    }

    if (req.body?.reset === true) {
      db.db.prepare('DELETE FROM socratic_sessions WHERE topic_id = ?').run(topicId);
      res.json({
        reset: true,
        stepIndex: 0,
        stuckCount: 0,
        hintUnlocked: false,
        completed: false,
        currentQuestion: topic.steps[0]?.question ?? '',
        history: [],
      });
      return;
    }

    const history = safeParseJsonArray<{ role: 'mentor' | 'learner'; text: string }>(row.history_json);
    const step = topic.steps[row.step_index];
    if (!step || row.completed === 1) {
      res.json({
        stepIndex: row.step_index,
        stuckCount: row.stuck_count,
        hintUnlocked: row.hint_unlocked === 1,
        hint: row.hint_unlocked === 1 ? topic.hint_after_two_stuck : null,
        completed: true,
        summary: topic.core_summary,
        history,
      });
      return;
    }

    history.push({ role: 'learner', text: markStuck ? "(I'm stuck)" : userText || '(empty)' });
    const lower = userText.toLowerCase();
    const matched = !markStuck && step.expected_keywords.some((kw) => lower.includes(kw));

    let nextStep = row.step_index;
    let nextStuck = row.stuck_count;
    let hintUnlocked = row.hint_unlocked === 1;
    let completed = false;
    let mentorReply = '';

    if (matched) {
      nextStep += 1;
      if (nextStep >= topic.steps.length) {
        completed = true;
        mentorReply = `Solid reasoning. Core takeaway: ${topic.core_summary}`;
      } else {
        mentorReply = `Good grounding. Next question: ${topic.steps[nextStep].question}`;
      }
    } else {
      nextStuck += 1;
      if (nextStuck >= 2) {
        hintUnlocked = true;
        mentorReply = `${step.probe} (${topic.hint_after_two_stuck})`;
      } else {
        mentorReply = `${step.probe} (Hint unlocks after 2 stuck attempts — ${nextStuck}/2)`;
      }
    }

    history.push({ role: 'mentor', text: mentorReply });

    db.db
      .prepare(
        `INSERT INTO socratic_sessions (topic_id, step_index, stuck_count, hint_unlocked, completed, history_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(topic_id) DO UPDATE SET
           step_index = excluded.step_index,
           stuck_count = excluded.stuck_count,
           hint_unlocked = excluded.hint_unlocked,
           completed = excluded.completed,
           history_json = excluded.history_json,
           updated_at = excluded.updated_at`
      )
      .run(
        topicId,
        nextStep,
        nextStuck,
        hintUnlocked ? 1 : 0,
        completed ? 1 : 0,
        JSON.stringify(history),
        new Date().toISOString()
      );

    res.json({
      stepIndex: nextStep,
      stuckCount: nextStuck,
      hintUnlocked,
      hint: hintUnlocked ? topic.hint_after_two_stuck : null,
      completed,
      summary: completed ? topic.core_summary : null,
      currentQuestion: completed ? null : topic.steps[nextStep]?.question ?? null,
      history,
    });
  });

  // --- Learn Page API (reuses YAML, SQLite, and exact 75% integer grading) ---
  app.get('/api/learn/manifest', (_req, res) => {
    const progressRows = db.db.prepare('SELECT * FROM learn_progress').all() as Array<{
      topic_id: string;
      is_read: number;
      bookmarked: number;
      last_tab: string;
      notes_text: string;
      read_at: string | null;
      updated_at: string;
    }>;
    const progressMap = new Map(progressRows.map((r) => [r.topic_id, r]));

    const attemptRows = db.db
      .prepare('SELECT topic_id, passed, score_pct FROM learn_practice_attempts')
      .all() as Array<{ topic_id: string; passed: number; score_pct: number }>;
    const bestAttempt = new Map<string, { passed: boolean; bestScorePct: number }>();
    for (const row of attemptRows) {
      const prev = bestAttempt.get(row.topic_id);
      bestAttempt.set(row.topic_id, {
        passed: (prev?.passed ?? false) || row.passed === 1,
        bestScorePct: Math.max(prev?.bestScorePct ?? 0, row.score_pct),
      });
    }

    const legacyLessons = new Map(
      curriculum.lessons.lessons.map((l) => [l.id, { title: l.title, objective: l.objective, duration_minutes: l.duration_minutes, lab_minutes: l.lab_minutes }])
    );

    const topics = learnContent.manifest.topics.map((t) => {
      const p = progressMap.get(t.id);
      const a = bestAttempt.get(t.id);
      // Reading a page NEVER counts as passing — only a passing test (>=75%) does.
      const studyStatus: 'not_started' | 'in_progress' | 'passed' = a?.passed
        ? 'passed'
        : p && (p.is_read === 1 || p.bookmarked === 1 || p.notes_text.trim().length > 0)
          ? 'in_progress'
          : a
            ? 'in_progress'
            : 'not_started';

      return {
        ...t,
        studyStatus,
        bestScorePct: a?.bestScorePct ?? 0,
        isRead: p?.is_read === 1,
        bookmarked: p?.bookmarked === 1,
        lastTab: p?.last_tab ?? 'explanation',
        hasNotes: Boolean(p?.notes_text && p.notes_text.trim().length > 0),
        notesText: p?.notes_text ?? '',
        readAt: p?.read_at ?? null,
        updatedAt: p?.updated_at ?? null,
        legacySummary: t.legacy_lesson_id ? legacyLessons.get(t.legacy_lesson_id) ?? null : null,
      };
    });

    const phaseMeta = curriculum.blueprint.phases.map((p) => ({
      id: p.id,
      number: p.number,
      title: p.title,
      total_hours: p.total_hours,
      lab_hours: p.lab_hours,
    }));
    const beltMeta = curriculum.belts.belts.map((b) => ({
      id: b.id,
      order: b.order,
      name: b.name,
      subtitle: b.subtitle,
      phase: b.phase,
    }));

    res.json({
      version: learnContent.manifest.version,
      totalPlannedHours: learnContent.manifest.total_planned_hours,
      integratedPracticeHours: learnContent.manifest.integrated_practice_hours,
      lastTopicId: db.getSetting('learn_last_topic_id') || 'LES-101',
      phases: phaseMeta,
      belts: beltMeta,
      topics,
      glossary: learnContent.glossary.terms,
      counts: {
        total: topics.length,
        draft: topics.filter((t) => t.status === 'draft').length,
        reviewed: topics.filter((t) => t.status === 'reviewed').length,
        labTested: topics.filter((t) => t.status === 'lab-tested').length,
        missing: topics.filter((t) => t.status === 'missing').length,
      },
    });
  });

  app.get('/api/learn/diagram/:filename', (req, res) => {
    const filename = path.basename(String(req.params.filename ?? ''));
    if (!filename.endsWith('.svg')) {
      res.status(400).json({ error: 'Only local SVG diagrams are served.' });
      return;
    }
    const resolved = path.resolve(learnContent.diagramsDir, filename);
    if (!resolved.startsWith(learnContent.diagramsDir + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Diagram not found.' });
      return;
    }
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
    res.sendFile(resolved);
  });

  app.get('/api/learn/topics/:topicId', (req, res) => {
    const topicId = String(req.params.topicId);
    const topic = learnContent.topics.get(topicId);
    if (!topic) {
      res.status(404).json({ error: `Topic '${topicId}' is not authored yet.` });
      return;
    }

    db.setSetting('learn_last_topic_id', topicId);

    const progress = db.db
      .prepare('SELECT * FROM learn_progress WHERE topic_id = ?')
      .get(topicId) as
      | {
          topic_id: string;
          is_read: number;
          bookmarked: number;
          last_tab: string;
          notes_text: string;
          read_at: string | null;
          updated_at: string;
        }
      | undefined;

    const submissions = db.db
      .prepare(
        'SELECT sub_id, response_text, created_at FROM learn_practical_submissions WHERE topic_id = ? ORDER BY created_at DESC'
      )
      .all(topicId) as Array<{ sub_id: string; response_text: string; created_at: string }>;

    const attempts = db.db
      .prepare(
        'SELECT * FROM learn_practice_attempts WHERE topic_id = ? ORDER BY created_at DESC LIMIT 20'
      )
      .all(topicId) as Array<{
      attempt_id: string;
      topic_id: string;
      pool_used: string;
      score_correct: number;
      score_total: number;
      score_pct: number;
      passed: number;
      missed_topics_json: string;
      created_at: string;
    }>;

    const hasSubmittedPractical = submissions.length > 0;
    const passed = attempts.some((a) => a.passed === 1);
    const bestScorePct = attempts.reduce((m, a) => Math.max(m, a.score_pct), 0);

    // Strip hidden model_answer until practical is submitted, and strip practice answers/explanations.
    const glossaryMap = new Map(learnContent.glossary.terms.map((g) => [g.id, g]));
    const safeTopic = {
      schema_version: topic.schema_version,
      id: topic.id,
      version: topic.version,
      phase: topic.phase,
      belt: topic.belt,
      module: topic.module,
      title: topic.title,
      status: topic.status,
      last_updated: topic.last_updated,
      estimated_hours: topic.estimated_hours,
      lab_hours: topic.lab_hours,
      pass_mark_pct: topic.pass_mark_pct,
      explanation: {
        ...topic.explanation,
        diagram_url: `/api/learn/diagram/${path.basename(topic.explanation.diagram_path)}`,
        resolved_terms: topic.explanation.key_terms
          .map((id) => glossaryMap.get(id))
          .filter((v): v is NonNullable<typeof v> => Boolean(v)),
      },
      lab_guide: topic.lab_guide,
      practical: {
        title: topic.practical.title,
        brief: topic.practical.brief,
        constraints: topic.practical.constraints,
        deliverables: topic.practical.deliverables,
        rubric: topic.practical.rubric,
        model_answer_unlocked: hasSubmittedPractical,
        model_answer: hasSubmittedPractical ? topic.practical.model_answer : null,
      },
      practice: {
        draw_count: topic.practice.draw_count,
        pass_mark_pct: topic.practice.pass_mark_pct,
        primary_count: topic.practice.questions.filter((q) => q.pool === 'primary').length,
        retest_count: topic.practice.questions.filter((q) => q.pool === 'retest').length,
      },
    };

    res.json({
      topic: safeTopic,
      progress: {
        isRead: progress?.is_read === 1,
        bookmarked: progress?.bookmarked === 1,
        lastTab: progress?.last_tab ?? 'explanation',
        notesText: progress?.notes_text ?? '',
        readAt: progress?.read_at ?? null,
        updatedAt: progress?.updated_at ?? null,
        studyStatus: passed
          ? 'passed'
          : progress && (progress.is_read === 1 || progress.bookmarked === 1 || progress.notes_text.trim().length > 0)
            ? 'in_progress'
            : attempts.length > 0
              ? 'in_progress'
              : 'not_started',
        bestScorePct,
      },
      submissions,
      attempts,
    });
  });

  app.post('/api/learn/progress', (req, res) => {
    const topicId = String(req.body?.topicId ?? '');
    const manifestEntry = learnContent.manifest.topics.find((t) => t.id === topicId);
    if (!manifestEntry) {
      res.status(404).json({ error: 'Unknown topic ID.' });
      return;
    }

    const existing = db.db
      .prepare('SELECT * FROM learn_progress WHERE topic_id = ?')
      .get(topicId) as
      | {
          is_read: number;
          bookmarked: number;
          last_tab: string;
          notes_text: string;
          read_at: string | null;
        }
      | undefined;

    const allowedTabs = new Set(['explanation', 'lab', 'practical', 'practice']);
    const isRead =
      typeof req.body?.isRead === 'boolean' ? (req.body.isRead ? 1 : 0) : existing?.is_read ?? 0;
    const bookmarked =
      typeof req.body?.bookmarked === 'boolean'
        ? req.body.bookmarked
          ? 1
          : 0
        : existing?.bookmarked ?? 0;
    const rawTab = typeof req.body?.lastTab === 'string' ? req.body.lastTab : existing?.last_tab ?? 'explanation';
    const lastTab = allowedTabs.has(rawTab) ? rawTab : 'explanation';
    const notesText =
      typeof req.body?.notesText === 'string'
        ? req.body.notesText.slice(0, 20000)
        : existing?.notes_text ?? '';
    const now = new Date().toISOString();
    const readAt = isRead === 1 ? existing?.read_at ?? now : null;

    db.db
      .prepare(
        `INSERT INTO learn_progress (topic_id, is_read, bookmarked, last_tab, notes_text, read_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(topic_id) DO UPDATE SET
           is_read = excluded.is_read,
           bookmarked = excluded.bookmarked,
           last_tab = excluded.last_tab,
           notes_text = excluded.notes_text,
           read_at = excluded.read_at,
           updated_at = excluded.updated_at`
      )
      .run(topicId, isRead, bookmarked, lastTab, notesText, readAt, now);

    db.setSetting('learn_last_topic_id', topicId);
    res.json({
      ok: true,
      topicId,
      isRead: isRead === 1,
      bookmarked: bookmarked === 1,
      lastTab,
      notesText,
      readAt,
      updatedAt: now,
    });
  });

  app.post('/api/learn/topics/:topicId/practical', (req, res) => {
    const topicId = String(req.params.topicId);
    const topic = learnContent.topics.get(topicId);
    if (!topic) {
      res.status(404).json({ error: 'Topic not authored yet.' });
      return;
    }
    const responseText = String(req.body?.responseText ?? '').trim();
    if (responseText.length < 20) {
      res.status(400).json({ error: 'Write at least 20 characters explaining your solution before unlocking the model answer.' });
      return;
    }
    const subId = `LPRAC-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    db.db
      .prepare(
        'INSERT INTO learn_practical_submissions (sub_id, topic_id, response_text, created_at) VALUES (?, ?, ?, ?)'
      )
      .run(subId, topicId, responseText.slice(0, 40000), now);
    res.json({
      ok: true,
      submission: { sub_id: subId, response_text: responseText.slice(0, 40000), created_at: now },
      model_answer_unlocked: true,
      model_answer: topic.practical.model_answer,
    });
  });

  app.post('/api/learn/topics/:topicId/practice/start', (req, res) => {
    const topicId = String(req.params.topicId);
    const topic = learnContent.topics.get(topicId);
    if (!topic) {
      res.status(404).json({ error: 'Topic not authored yet.' });
      return;
    }
    const requestedPool = req.body?.pool === 'retest' ? 'retest' : 'primary';
    const poolQuestions = topic.practice.questions.filter((q) => q.pool === requestedPool);

    const drawn = shuffleArray(poolQuestions).slice(0, topic.practice.draw_count);
    const prepared = drawn.map((q) => {
      const indices = shuffleArray(q.options.map((_, idx) => idx));
      return {
        id: q.id,
        topic: q.topic,
        kind: q.kind,
        prompt: q.prompt,
        options: indices.map((i) => q.options[i]),
        correctIndex: indices.indexOf(q.correct_index),
        explanation: q.explanation,
      };
    });

    const sessionId = `LSES-${crypto.randomUUID()}`;
    pruneSessions(activeLearnSessions);
    activeLearnSessions.set(sessionId, {
      sessionId,
      topicId,
      pool: requestedPool,
      passMarkPct: topic.practice.pass_mark_pct,
      createdAt: Date.now(),
      questions: prepared,
    });

    res.json({
      sessionId,
      topicId,
      pool: requestedPool,
      passMarkPct: topic.practice.pass_mark_pct,
      // Explicitly omit correctIndex and explanation until submitted!
      questions: prepared.map((q) => ({
        id: q.id,
        topic: q.topic,
        kind: q.kind,
        prompt: q.prompt,
        options: q.options,
      })),
    });
  });

  app.post('/api/learn/topics/:topicId/practice/submit', (req, res) => {
    const topicId = String(req.params.topicId);
    const sessionId = String(req.body?.sessionId ?? '');
    const answers = (req.body?.answers ?? {}) as Record<string, number>;
    const session = activeLearnSessions.get(sessionId);
    if (!session || session.topicId !== topicId) {
      res.status(404).json({ error: 'Practice session expired or not found. Start a new attempt.' });
      return;
    }

    let rawCorrect = 0;
    const missedTopicsSet = new Set<string>();
    const breakdown = session.questions.map((q) => {
      const chosen = typeof answers[q.id] === 'number' ? answers[q.id] : -1;
      const isCorrect = chosen === q.correctIndex;
      if (isCorrect) rawCorrect += 1;
      else missedTopicsSet.add(q.topic);
      return {
        id: q.id,
        topic: q.topic,
        kind: q.kind,
        chosenIndex: chosen,
        correctIndex: q.correctIndex,
        isCorrect,
        explanation: q.explanation,
      };
    });

    const { scoreCorrect, scoreTotal, scorePct, passed } = gradeDeterministically(
      rawCorrect,
      session.questions.length,
      session.passMarkPct
    );
    const missedTopics = [...missedTopicsSet];
    const attemptId = `LATT-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();

    db.db
      .prepare(
        `INSERT INTO learn_practice_attempts
         (attempt_id, topic_id, pool_used, score_correct, score_total, score_pct, passed, missed_topics_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        attemptId,
        topicId,
        session.pool,
        scoreCorrect,
        scoreTotal,
        scorePct,
        passed ? 1 : 0,
        JSON.stringify(missedTopics),
        now
      );

    activeLearnSessions.delete(sessionId);

    res.json({
      attemptId,
      topicId,
      poolUsed: session.pool,
      scoreCorrect,
      scoreTotal,
      scorePct,
      passMarkPct: session.passMarkPct,
      passed,
      missedTopics,
      breakdown,
    });
  });

  app.post('/api/learn/export-pdf', async (req, res) => {
    try {
      const rawScope = String(req.body?.scope ?? 'topic');
      const scope: PdfScope =
        rawScope === 'module' || rawScope === 'phase' ? rawScope : 'topic';
      const targetId = String(req.body?.targetId ?? 'LES-101');
      const rawTabs = Array.isArray(req.body?.tabs)
        ? req.body.tabs.map((t: unknown) => String(t))
        : ['explanation', 'lab', 'practical', 'practice'];
      const tabs = rawTabs as PdfTab[];
      // Answers default strictly to FALSE (excluded) unless explicitly requested.
      const includeAnswers = req.body?.includeAnswers === true;
      const includeNotes = req.body?.includeNotes === true;

      const notesRows = db.db
        .prepare('SELECT topic_id, notes_text FROM learn_progress')
        .all() as Array<{ topic_id: string; notes_text: string }>;
      const notesByTopic = new Map(notesRows.map((r) => [r.topic_id, r.notes_text]));

      const { buffer, filename } = await generateLearnPdfBuffer(learnContent, {
        scope,
        targetId,
        tabs,
        includeAnswers,
        includeNotes,
        notesByTopic,
      });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(buffer);
    } catch (e: unknown) {
      res.status(400).json({ error: e instanceof Error ? e.message : 'PDF export failed.' });
    }
  });

  // --- Backup API (SQLite online VACUUM INTO + SHA-256 + PRAGMA integrity_check) ---
  app.post('/api/system/backup', (_req, res) => {
    try {
      const result = db.createOnlineBackup();
      res.json({ ok: true, ...result });
    } catch (e: unknown) {
      res.status(500).json({ error: e instanceof Error ? e.message : 'Backup failed.' });
    }
  });

  // --- Safe read of portfolio file contents ---
  app.get('/api/portfolio/file', (req, res) => {
    const rel = String(req.query.path ?? '').replace(/^\/+/, '');
    const resolved = path.resolve(PORTFOLIO_DIR, rel);
    if (!resolved.startsWith(PORTFOLIO_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Portfolio file not found.' });
      return;
    }
    const stat = fs.statSync(resolved);
    if (!stat.isFile() || !TEXT_VIEW_EXTS.has(path.extname(resolved).toLowerCase())) {
      res.status(400).json({ error: 'Only text-readable portfolio files can be viewed.' });
      return;
    }
    const content = fs.readFileSync(resolved, 'utf-8');
    res.json({ relPath: rel, content });
  });

  // --- Safe read of offline_mentor deliverable file contents ---
  app.get('/api/offline/file', (req, res) => {
    const rel = String(req.query.path ?? '').replace(/^\/+/, '');
    const resolved = path.resolve(OFFLINE_DIR, rel);
    const offlineDataDir = path.join(OFFLINE_DIR, 'data');
    if (
      !resolved.startsWith(OFFLINE_DIR + path.sep) ||
      resolved.startsWith(offlineDataDir + path.sep) ||
      !fs.existsSync(resolved)
    ) {
      res.status(404).json({ error: 'Offline deliverable file not found.' });
      return;
    }
    const stat = fs.statSync(resolved);
    if (!stat.isFile() || !TEXT_VIEW_EXTS.has(path.extname(resolved).toLowerCase())) {
      res.status(400).json({ error: 'Only text-readable offline deliverable files can be viewed.' });
      return;
    }
    const content = fs.readFileSync(resolved, 'utf-8');
    res.json({ relPath: rel, content });
  });

  // --- Export Portfolio as timestamped ZIP ---
  app.get('/api/portfolio/export', async (_req, res) => {
    const zip = new JSZip();
    const addDir = (dir: string, zipFolder: string) => {
      if (!fs.existsSync(dir)) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        const rel = zipFolder ? `${zipFolder}/${entry.name}` : entry.name;
        if (entry.isDirectory()) addDir(full, rel);
        else zip.file(rel, fs.readFileSync(full));
      }
    };
    addDir(PORTFOLIO_DIR, 'portfolio');
    const buf = await zip.generateAsync({ type: 'nodebuffer' });
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="nordic-meridian-portfolio-${stamp}.zip"`);
    res.send(buf);
  });

  // --- Global API Error Handler ---
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled request error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error.' });
    }
  });

  // --- Mount Vite in dev, dist in prod ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '127.0.0.1';
  const server = app.listen(port, host, () => {
    console.log(`Meridian Mentor server listening on http://${host}:${port} (SQLite: ${db.dbPath})`);
  });

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, closing Meridian Mentor server and SQLite cleanly...`);
    server.close(() => {
      try {
        db.db.close();
      } catch {
        // ignore if already closed
      }
      process.exit(0);
    });
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
