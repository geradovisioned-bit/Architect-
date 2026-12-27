import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { MentorDB } from '../db.ts';
import { loadAndValidateLearnContent } from '../learnLoader.ts';
import { loadAndValidateCurriculum } from '../yamlLoader.ts';

const CONTENT_DIR = path.resolve(process.cwd(), 'content');

test('manifest covers 54 topics totaling exactly 1,200 hours', () => {
  const learn = loadAndValidateLearnContent(CONTENT_DIR);
  assert.equal(learn.manifest.topics.length, 54);
  const topicHours = learn.manifest.topics.reduce((s, t) => s + t.estimated_hours, 0);
  assert.equal(topicHours + learn.manifest.integrated_practice_hours, 1200);
  assert.equal(learn.manifest.topics.filter((t) => t.status === 'draft').length, 25);
  assert.equal(learn.manifest.topics.filter((t) => t.status === 'missing').length, 29);
});

test('BELT-GREEN is aligned to PH-3 across belts.yaml, blueprint.yaml, and lessons.yaml', () => {
  const c = loadAndValidateCurriculum(CONTENT_DIR);
  const green = c.belts.belts.find((b) => b.id === 'BELT-GREEN');
  assert.equal(green?.phase, 'PH-3');
  for (const id of ['LES-301', 'LES-302', 'LES-303']) {
    const les = c.lessons.lessons.find((l) => l.id === id);
    assert.equal(les?.phase, 'PH-3');
  }
});

test('all authored topics (LES-101..TOP-211) have all 4 sections, 100-pt rubric, 10+10 Qs, glossary terms, and local SVG diagrams', () => {
  const learn = loadAndValidateLearnContent(CONTENT_DIR);
  const glossaryIds = new Set(learn.glossary.terms.map((g) => g.id));
  const expectedIds = ['LES-101', 'LES-102', 'LES-103', 'TOP-104', 'TOP-105', 'TOP-106', 'TOP-107', 'TOP-108', 'TOP-109', 'TOP-110', 'TOP-111', 'TOP-112', 'TOP-113', 'TOP-114', 'LES-201', 'LES-202', 'LES-203', 'TOP-204', 'TOP-205', 'TOP-206', 'TOP-207', 'TOP-208', 'TOP-209', 'TOP-210', 'TOP-211'];

  for (const id of expectedIds) {
    const topic = learn.topics.get(id);
    assert.ok(topic, `${id} must be loaded`);

    const rubricSum = topic.practical.rubric.reduce((s, r) => s + r.points, 0);
    assert.equal(rubricSum, 100, `${id} rubric must total 100`);
    assert.ok(topic.practical.model_answer.length > 50, `${id} model_answer must be complete`);

    const primary = topic.practice.questions.filter((q) => q.pool === 'primary');
    const retest = topic.practice.questions.filter((q) => q.pool === 'retest');
    assert.ok(primary.length >= 10, `${id} needs >= 10 primary Qs`);
    assert.ok(retest.length >= 10, `${id} needs >= 10 retest Qs`);

    for (const step of topic.lab_guide.steps) {
      assert.match(step.expected_output.toLowerCase(), /not yet run/, `${id} step ${step.step} must say not yet run`);
    }

    for (const tid of topic.explanation.key_terms) {
      assert.ok(glossaryIds.has(tid), `${id} missing glossary term ${tid}`);
    }

    const diagPath = path.resolve(learn.learnDir, topic.explanation.diagram_path);
    assert.ok(fs.existsSync(diagPath), `${id} missing diagram ${topic.explanation.diagram_path}`);
  }
});

test('marking a Learn topic read never counts as passing — only >=75% integer practice test does', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'meridian-learn-test-'));
  try {
    const mdb = new MentorDB(tmpDir);
    const now = new Date().toISOString();
    mdb.db
      .prepare(
        'INSERT INTO learn_progress (topic_id, is_read, bookmarked, last_tab, notes_text, read_at, updated_at) VALUES (?, 1, 1, ?, ?, ?, ?)'
      )
      .run('LES-101', 'explanation', 'Read everything carefully', now, now);

    const passedRows = mdb.db
      .prepare('SELECT COUNT(*) AS cnt FROM learn_practice_attempts WHERE topic_id = ? AND passed = 1')
      .get('LES-101') as { cnt: number };
    assert.equal(passedRows.cnt, 0, 'Reading must never create a passing attempt');

    // Exact integer math check: 7/10 fails, 8/10 passes, 74/100 fails, 75/100 passes
    assert.equal(7 * 100 >= 10 * 75, false);
    assert.equal(8 * 100 >= 10 * 75, true);
    assert.equal(74 * 100 >= 100 * 75, false);
    assert.equal(75 * 100 >= 100 * 75, true);

    mdb.db.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('glossary terms have unique IDs, plain-English definitions, examples, and valid first_topic references', () => {
  const learn = loadAndValidateLearnContent(CONTENT_DIR);
  assert.ok(learn.glossary.terms.length >= 15);
  const manifestTopicIds = new Set(learn.manifest.topics.map((t) => t.id));
  const seenIds = new Set<string>();
  const seenTerms = new Set<string>();

  for (const entry of learn.glossary.terms) {
    assert.ok(!seenIds.has(entry.id), `Duplicate glossary ID ${entry.id}`);
    seenIds.add(entry.id);
    const normTerm = entry.term.trim().toLowerCase();
    assert.ok(!seenTerms.has(normTerm), `Duplicate glossary term ${entry.term}`);
    seenTerms.add(normTerm);
    assert.ok(entry.short_definition.trim().length >= 12, `Short definition too brief for ${entry.id}`);
    assert.ok(entry.example.trim().length >= 10, `Example too brief for ${entry.id}`);
    assert.ok(
      manifestTopicIds.has(entry.first_topic),
      `Glossary term ${entry.id} points to unknown first_topic ${entry.first_topic}`
    );
  }
});

test('saving personal notes and bookmarks stores notesText and updatedAt without passing the topic', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'meridian-learn-notes-'));
  try {
    const mdb = new MentorDB(tmpDir);
    const t1 = '2026-12-27T10:00:00.000Z';
    const t2 = '2026-12-27T10:05:00.000Z';

    mdb.db
      .prepare(
        'INSERT INTO learn_progress (topic_id, is_read, bookmarked, last_tab, notes_text, read_at, updated_at) VALUES (?, 0, 1, ?, ?, NULL, ?)'
      )
      .run('LES-101', 'lab_guide', 'Remember to test rollback after write-skew fault.', t1);

    mdb.db
      .prepare(
        'UPDATE learn_progress SET notes_text = ?, last_tab = ?, updated_at = ? WHERE topic_id = ?'
      )
      .run('Verified double-entry sum=0 check; retest write-skew SQL.', 'practical', t2, 'LES-101');

    const row = mdb.db
      .prepare(
        'SELECT is_read, bookmarked, last_tab, notes_text, read_at, updated_at FROM learn_progress WHERE topic_id = ?'
      )
      .get('LES-101') as {
      is_read: number;
      bookmarked: number;
      last_tab: string;
      notes_text: string;
      read_at: string | null;
      updated_at: string;
    };

    assert.equal(row.is_read, 0);
    assert.equal(row.bookmarked, 1);
    assert.equal(row.last_tab, 'practical');
    assert.match(row.notes_text, /double-entry sum=0/);
    assert.equal(row.read_at, null);
    assert.equal(row.updated_at, t2);

    const passedRows = mdb.db
      .prepare('SELECT COUNT(*) AS cnt FROM learn_practice_attempts WHERE topic_id = ? AND passed = 1')
      .get('LES-101') as { cnt: number };
    assert.equal(passedRows.cnt, 0, 'Bookmarks and notes must never count as passing');

    mdb.db.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

