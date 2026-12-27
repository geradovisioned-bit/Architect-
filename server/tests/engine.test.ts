import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildQuizSession,
  gradeDeterministically,
  selectNextPool,
  shuffleArray,
} from '../engine.ts';
import { isLocalhostEndpoint } from '../ollamaClient.ts';

test('gradeDeterministically enforces exact integer 75% boundaries with zero rounding drift', () => {
  assert.deepEqual(gradeDeterministically(74, 100), {
    scoreCorrect: 74,
    scoreTotal: 100,
    scorePct: 74,
    passed: false,
  });
  assert.deepEqual(gradeDeterministically(75, 100), {
    scoreCorrect: 75,
    scoreTotal: 100,
    scorePct: 75,
    passed: true,
  });
  assert.equal(gradeDeterministically(2, 3).passed, false);
  assert.equal(gradeDeterministically(3, 4).passed, true);
  assert.equal(gradeDeterministically(7, 10).passed, false);
  assert.equal(gradeDeterministically(8, 10).passed, true);
  assert.deepEqual(gradeDeterministically(5, 0), {
    scoreCorrect: 0,
    scoreTotal: 0,
    scorePct: 0,
    passed: false,
  });
  // Clamps out-of-range inputs safely
  assert.equal(gradeDeterministically(15, 10).scoreCorrect, 10);
  assert.equal(gradeDeterministically(-3, 10).scoreCorrect, 0);
});

test('selectNextPool rotates deterministically across distinct pools', () => {
  assert.equal(selectNextPool(null), 'primary');
  assert.equal(selectNextPool('primary'), 'retest_a');
  assert.equal(selectNextPool('retest_a'), 'retest_b');
  assert.equal(selectNextPool('retest_b'), 'primary');
});

test('shuffleArray preserves elements without mutating original array', () => {
  const input = [1, 2, 3, 4, 5, 6, 7, 8];
  const snapshot = [...input];
  const shuffled = shuffleArray(input);
  assert.deepEqual(input, snapshot);
  assert.deepEqual([...shuffled].sort((a, b) => a - b), snapshot);
});

test('buildQuizSession keeps answerKey server-side and maps shuffled optionTokens accurately', () => {
  const questions = [
    {
      id: 'Q1',
      pool: 'primary' as const,
      topic: 'Ledger',
      prompt: 'What must double-entry sum to?',
      options: ['0', '1', '-1', '100'],
      correct_index: 0,
      explanation: 'Debits + credits = 0.',
    },
    {
      id: 'Q2',
      pool: 'retest_a' as const,
      topic: 'Outbox',
      prompt: 'Which lock avoids double relay?',
      options: ['SKIP LOCKED', 'TABLE LOCK'],
      correct_index: 0,
      explanation: 'FOR UPDATE SKIP LOCKED.',
    },
  ];
  const session = buildQuizSession('QZ-1', 1, questions, 'primary');
  assert.equal(session.questions.length, 1);
  assert.equal(session.questions[0].id, 'Q1');
  const key = session.answerKey['Q1'];
  assert.ok(key);
  assert.equal(key.correctText, '0');
  const matchedOpt = session.questions[0].options.find((o) => o.optionToken === key.correctToken);
  assert.equal(matchedOpt?.text, '0');
});

test('isLocalhostEndpoint blocks external hosts and non-HTTP schemes (SSRF guardrail)', () => {
  assert.equal(isLocalhostEndpoint('http://127.0.0.1:11434').ok, true);
  assert.equal(isLocalhostEndpoint('http://localhost:11434').ok, true);
  assert.equal(isLocalhostEndpoint('https://127.0.0.1:8443').ok, true);

  assert.equal(isLocalhostEndpoint('http://169.254.169.254/latest/meta-data').ok, false);
  assert.equal(isLocalhostEndpoint('https://api.openai.com/v1').ok, false);
  assert.equal(isLocalhostEndpoint('http://192.168.1.10:11434').ok, false);
  assert.equal(isLocalhostEndpoint('file:///etc/passwd').ok, false);
  assert.equal(isLocalhostEndpoint('not-a-url').ok, false);
});
