import crypto from 'crypto';

export type QuizPoolName = 'primary' | 'retest_a' | 'retest_b';

export interface GradeResult {
  scoreCorrect: number;
  scoreTotal: number;
  scorePct: number;
  passed: boolean;
}

/**
 * Deterministic exact-integer grading against passMarkPct (default 75%).
 * Avoids floating-point rounding drift: 74/100 fails, 75/100 passes, 2/3 fails, 3/4 passes.
 */
export function gradeDeterministically(
  scoreCorrect: number,
  scoreTotal: number,
  passMarkPct = 75
): GradeResult {
  if (scoreTotal <= 0) {
    return { scoreCorrect: 0, scoreTotal: 0, scorePct: 0, passed: false };
  }
  const safeCorrect = Math.max(0, Math.min(scoreCorrect, scoreTotal));
  const passed = safeCorrect * 100 >= scoreTotal * passMarkPct;
  const scorePct = Math.round((safeCorrect * 10000) / scoreTotal) / 100;
  return { scoreCorrect: safeCorrect, scoreTotal, scorePct, passed };
}

/** Cryptographically fair Fisher-Yates shuffle returning a new array. */
export function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/** Rotate to a DISTINCT pool relative to the learner's last attempt pool. */
export function selectNextPool(lastPool: QuizPoolName | null): QuizPoolName {
  const order: QuizPoolName[] = ['primary', 'retest_a', 'retest_b'];
  if (!lastPool) return 'primary';
  const idx = order.indexOf(lastPool);
  return order[(idx + 1) % order.length];
}

export interface ShuffledQuestion {
  id: string;
  pool: QuizPoolName;
  topic: string;
  prompt: string;
  options: Array<{ optionToken: string; text: string }>;
}

export interface PreparedQuizSession {
  sessionId: string;
  quizId: string;
  pool: QuizPoolName;
  questions: ShuffledQuestion[];
  /** Stored server-side ONLY; never sent to client before submission. */
  answerKey: Record<string, { correctToken: string; correctText: string; topic: string; explanation: string }>;
}

export function buildQuizSession(
  quizId: string,
  drawCount: number,
  allQuestions: Array<{
    id: string;
    pool: QuizPoolName;
    topic: string;
    prompt: string;
    options: string[];
    correct_index: number;
    explanation: string;
  }>,
  targetPool: QuizPoolName
): PreparedQuizSession {
  const poolItems = allQuestions.filter((q) => q.pool === targetPool);
  const chosen = shuffleArray(poolItems.length >= drawCount ? poolItems : allQuestions).slice(0, drawCount);
  const sessionId = crypto.randomUUID();
  const answerKey: PreparedQuizSession['answerKey'] = {};
  const questions: ShuffledQuestion[] = chosen.map((q) => {
    const indexedOptions = q.options.map((text, idx) => ({
      optionToken: crypto.randomBytes(6).toString('hex'),
      text,
      isCorrect: idx === q.correct_index,
    }));
    const shuffledOpts = shuffleArray(indexedOptions);
    const correctOpt = shuffledOpts.find((o) => o.isCorrect);
    answerKey[q.id] = {
      correctToken: correctOpt?.optionToken ?? '',
      correctText: correctOpt?.text ?? '',
      topic: q.topic,
      explanation: q.explanation,
    };
    return {
      id: q.id,
      pool: q.pool,
      topic: q.topic,
      prompt: q.prompt,
      options: shuffledOpts.map(({ optionToken, text }) => ({ optionToken, text })),
    };
  });
  return { sessionId, quizId, pool: targetPool, questions, answerKey };
}
