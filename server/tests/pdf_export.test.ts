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

test('phase export lists pending unauthored topics honestly without placeholders', async () => {
  const learn = loadAndValidateLearnContent(CONTENT_DIR);
  const { buffer, plan } = await generateLearnPdfBuffer(learn, {
    scope: 'phase',
    targetId: 'PH-1',
    tabs: ['explanation'],
    includeAnswers: false,
    includeNotes: false,
    notesByTopic: new Map(),
  });

  assert.equal(buffer.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.equal(plan.authoredTopics.length, 14);
  assert.equal(plan.pendingTopics.length, 0);

  const ph2 = await generateLearnPdfBuffer(learn, {
    scope: 'phase',
    targetId: 'PH-2',
    tabs: ['explanation'],
    includeAnswers: false,
    includeNotes: false,
    notesByTopic: new Map(),
  });
  assert.equal(ph2.buffer.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.equal(ph2.plan.authoredTopics.length, 11);
  assert.equal(ph2.plan.pendingTopics.length, 3);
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
