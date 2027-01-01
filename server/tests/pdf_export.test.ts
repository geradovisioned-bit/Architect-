import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { loadAndValidateLearnContent } from '../learnLoader.ts';
import { generateLearnPdfBuffer } from '../pdfExport.ts';

const CONTENT_DIR = path.resolve(process.cwd(), 'content');

test('PDF export hides answers by default and preserves [UNVERIFIED] marks', async () => {
  const learn = loadAndValidateLearnContent(CONTENT_DIR);
  const { buffer, plan, filename } = await generateLearnPdfBuffer(learn, {
    scope: 'topic',
    targetId: 'LES-101',
    tabs: ['explanation', 'lab', 'practical', 'practice'],
    includeAnswers: false,
    includeNotes: false,
    notesByTopic: new Map([['LES-101', 'SECRET-USER-NOTE-123']]),
  });

  assert.ok(buffer.subarray(0, 5).toString('ascii') === '%PDF-', 'Must start with %PDF- header');
  assert.ok(buffer.length > 20000, `PDF unexpectedly small: ${buffer.length} bytes`);
  assert.match(filename, /study-only\.pdf$/);

  const previewJoined = plan.renderedTextPreview.join('\n');
  assert.equal(previewJoined.includes('[UNVERIFIED]'), true, '[UNVERIFIED] markers must remain');
  assert.equal(previewJoined.includes('not yet run'), true, '"not yet run" labels must remain');
  assert.equal(previewJoined.includes('Reference Solution (Hidden Until Submission)'), false, 'Model answer must be excluded by default');
  assert.equal(previewJoined.includes('SECRET-USER-NOTE-123'), false, 'Notes must be excluded when includeNotes=false');
});

test('PDF export includes model answer, fault fix, explanations, and personal notes when explicitly enabled', async () => {
  const learn = loadAndValidateLearnContent(CONTENT_DIR);
  const { buffer, plan, filename } = await generateLearnPdfBuffer(learn, {
    scope: 'topic',
    targetId: 'LES-101',
    tabs: ['explanation', 'lab', 'practical', 'practice'],
    includeAnswers: true,
    includeNotes: true,
    notesByTopic: new Map([['LES-101', 'My measured KVM psql latency note']]),
  });

  assert.equal(buffer.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.match(filename, /with-answers\.pdf$/);
  const previewJoined = plan.renderedTextPreview.join('\n');
  assert.equal(previewJoined.includes('Reference Solution (Hidden Until Submission)'), true);
  assert.equal(previewJoined.includes('My measured KVM psql latency note'), true);
});

test('phase exports cover all 4 phases (PH-1..PH-4) with zero pending topics', async () => {
  const learn = loadAndValidateLearnContent(CONTENT_DIR);
  const expectedCounts: Array<[string, number]> = [
    ['PH-1', 14],
    ['PH-2', 14],
    ['PH-3', 13],
    ['PH-4', 13],
  ];

  for (const [phaseId, expectedCount] of expectedCounts) {
    const { buffer, plan } = await generateLearnPdfBuffer(learn, {
      scope: 'phase',
      targetId: phaseId,
      tabs: ['explanation'],
      includeAnswers: false,
      includeNotes: false,
      notesByTopic: new Map(),
    });
    assert.equal(buffer.subarray(0, 5).toString('ascii'), '%PDF-', `${phaseId} must output valid PDF`);
    assert.equal(plan.authoredTopics.length, expectedCount, `${phaseId} authored count mismatch`);
    assert.equal(plan.pendingTopics.length, 0, `${phaseId} should have 0 pending topics`);
  }
});

test('rejects export when no tabs are selected', async () => {
  const learn = loadAndValidateLearnContent(CONTENT_DIR);
  await assert.rejects(
    () =>
      generateLearnPdfBuffer(learn, {
        scope: 'topic',
        targetId: 'LES-101',
        tabs: [],
        includeAnswers: false,
        includeNotes: false,
        notesByTopic: new Map(),
      }),
    /Select at least one tab/
  );
});
