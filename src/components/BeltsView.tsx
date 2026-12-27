import { useState } from 'react';
import { Lock, CheckCircle2, AlertTriangle, RotateCcw, ShieldAlert } from 'lucide-react';
import type { BootstrapData, LessonItem } from '../types';

interface Props {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
}

interface ActiveQuiz {
  sessionId: string;
  quizId: string;
  title: string;
  pool: string;
  passMarkPct: number;
  questions: Array<{
    id: string;
    pool: string;
    topic: string;
    prompt: string;
    options: Array<{ optionToken: string; text: string }>;
  }>;
}

interface QuizResult {
  attemptId: string;
  poolUsed: string;
  scoreCorrect: number;
  scoreTotal: number;
  scorePct: number;
  passed: boolean;
  passMarkPct: number;
  missedTopics: string[];
  breakdown: Array<{
    questionId: string;
    topic: string;
    correct: boolean;
    correctText: string;
    explanation: string;
  }>;
  unlockedBelt: string | null;
}

export function BeltsView({ data, onRefresh }: Props) {
  const [selectedLessonId, setSelectedLessonId] = useState<string>(data.curriculum.lessons.lessons[0]?.id ?? '');
  const [beltLessonFilter, setBeltLessonFilter] = useState<string>('ALL');
  const [showSolution, setShowSolution] = useState(false);
  const [activeQuiz, setActiveQuiz] = useState<ActiveQuiz | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [quizResult, setQuizResult] = useState<QuizResult | null>(null);
  const [quizBlocked, setQuizBlocked] = useState<{
    quizId: string;
    message: string;
    remainingCooldownSeconds: number;
    pendingRemediation: string[];
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [disputeDraft, setDisputeDraft] = useState<{ itemId: string; attemptId: string; originalScore: string } | null>(null);
  const [disputeRationale, setDisputeRationale] = useState('');
  const [disputeSource, setDisputeSource] = useState('');
  const [disputeStatusMsg, setDisputeStatusMsg] = useState<string | null>(null);

  const beltMap = new Map(data.progress.belts.map((b) => [b.belt_id, b]));
  const lessonProgMap = new Map(data.progress.lessons.map((l) => [l.lesson_id, l]));
  const selectedLesson: LessonItem | undefined = data.curriculum.lessons.lessons.find(
    (l) => l.id === selectedLessonId
  );

  const markLabVerified = async (lessonId: string) => {
    setErrorMsg(null);
    const resp = await fetch(`/api/lessons/${encodeURIComponent(lessonId)}/lab-verify`, { method: 'POST' });
    if (!resp.ok) {
      const err = await resp.json();
      setErrorMsg(err.error || 'Could not record lab verification.');
      return;
    }
    await onRefresh();
  };

  const startQuiz = async (quizId: string) => {
    setErrorMsg(null);
    setQuizResult(null);
    setQuizBlocked(null);
    setDisputeDraft(null);
    setDisputeStatusMsg(null);
    const resp = await fetch(`/api/quizzes/${encodeURIComponent(quizId)}/start`, { method: 'POST' });
    const json = await resp.json();
    if (resp.status === 409 && json.blocked) {
      setQuizBlocked({
        quizId,
        message: json.message,
        remainingCooldownSeconds: json.remainingCooldownSeconds,
        pendingRemediation: json.pendingRemediation || [],
      });
      return;
    }
    if (!resp.ok) {
      setErrorMsg(json.error || 'Unable to start quiz.');
      return;
    }
    setAnswers({});
    setActiveQuiz(json);
  };

  const acknowledgeRemediation = async (quizId: string, topic: string) => {
    await fetch(`/api/quizzes/${encodeURIComponent(quizId)}/remediate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic }),
    });
    await onRefresh();
    if (quizBlocked) {
      const remaining = quizBlocked.pendingRemediation.filter((t) => t !== topic);
      setQuizBlocked({ ...quizBlocked, pendingRemediation: remaining });
    }
  };

  const submitQuiz = async () => {
    if (!activeQuiz) return;
    setErrorMsg(null);
    const resp = await fetch(`/api/quizzes/${encodeURIComponent(activeQuiz.quizId)}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: activeQuiz.sessionId, answers }),
    });
    const json = await resp.json();
    if (!resp.ok) {
      setErrorMsg(json.error || 'Quiz submission failed.');
      return;
    }
    setQuizResult(json);
    setActiveQuiz(null);
    await onRefresh();
  };

  const submitDispute = async () => {
    if (!disputeDraft || !disputeRationale.trim()) return;
    const resp = await fetch('/api/disputes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        itemId: disputeDraft.itemId,
        attemptId: disputeDraft.attemptId,
        originalScore: disputeDraft.originalScore,
        rationale: disputeRationale,
        citedSource: disputeSource,
      }),
    });
    const json = await resp.json();
    if (resp.ok) {
      setDisputeStatusMsg(json.notice);
      setDisputeDraft(null);
      setDisputeRationale('');
      setDisputeSource('');
      await onRefresh();
    } else {
      setErrorMsg(json.error || 'Dispute submission failed.');
    }
  };

  return (
    <div className="space-y-8">
      {/* Belt Ladder */}
      <section className="bg-white border border-[#dce2ea] rounded-lg p-6">
        <p className="text-xs text-[#64748b]">Mode 3 · Sequential Belt Progression · Strict ≥75% Deterministic Gate</p>
        <h1 className="font-display text-3xl font-semibold text-[#0f172a] mt-1">
          Belts: White to Black
        </h1>
        <div className="mt-6 grid grid-cols-1 md:grid-cols-5 gap-3">
          {data.curriculum.belts.belts.map((belt) => {
            const state = beltMap.get(belt.id);
            const status = state?.status ?? 'LOCKED';
            return (
              <div
                key={belt.id}
                className={`p-4 rounded-md border flex flex-col justify-between ${
                  status === 'PASSED'
                    ? 'bg-[#f0fdf4] border-[#86efac]'
                    : status === 'OPEN'
                      ? 'bg-[#f7f8fa] border-[#0b3b66]'
                      : 'bg-[#f7f8fa] border-[#dce2ea] opacity-75'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-1 text-xs font-semibold">
                    <span className="text-[#475569]">{belt.phase}</span>
                    {status === 'PASSED' && <span className="text-[#047857]">PASSED</span>}
                    {status === 'OPEN' && <span className="text-[#0b3b66]">OPEN</span>}
                    {status === 'LOCKED' && (
                      <span className="inline-flex items-center gap-1 text-[#64748b]">
                        <Lock className="w-3 h-3" /> LOCKED
                      </span>
                    )}
                  </div>
                  <h2 className="mt-2 font-display text-lg font-semibold text-[#0f172a]">{belt.name}</h2>
                  <p className="text-xs text-[#475569] mt-0.5">{belt.subtitle}</p>
                  <p className="mt-3 text-xs font-mono tabular-nums text-[#64748b]">
                    Best: {state ? `${state.best_score_pct}%` : '—'} · Gate: {belt.pass_mark_pct}%
                  </p>
                </div>
                {belt.exam_quiz_id && status !== 'LOCKED' && (
                  <button
                    type="button"
                    onClick={() => startQuiz(belt.exam_quiz_id!)}
                    className="mt-4 w-full py-2 px-3 text-xs font-medium text-white bg-[#0b3b66] rounded hover:bg-[#082d4f] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {status === 'PASSED' ? `Retake ${belt.name} Exam` : `Take ${belt.name} Exam`}
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <p className="mt-4 text-xs text-[#64748b]">
          Each belt exam draws 8 randomized questions from a 24-question bank (3× ratio: primary, retest_a, retest_b). Passing ≥75% unlocks the next belt and persists in SQLite. Logging a dispute NEVER bypasses the 75% gate.
        </p>
      </section>

      {errorMsg && (
        <div className="bg-[#fef2f2] border border-[#fecaca] rounded-lg px-5 py-3 text-sm text-[#991b1b]">
          {errorMsg}
        </div>
      )}

      {disputeStatusMsg && (
        <div className="bg-[#eff6ff] border border-[#bfdbfe] rounded-lg px-5 py-3 text-sm text-[#1e3a8a]">
          {disputeStatusMsg}
        </div>
      )}

      {/* Remediation / Cooldown Gate */}
      {quizBlocked && (
        <section className="bg-[#fffbeb] border border-[#fcd34d] rounded-lg p-6 space-y-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[#b45309] shrink-0 mt-0.5" />
            <div>
              <h2 className="font-semibold text-[#78350f]">Retest Gate Active ({quizBlocked.quizId})</h2>
              <p className="text-sm text-[#92400e] mt-1">{quizBlocked.message}</p>
            </div>
          </div>
          {quizBlocked.pendingRemediation.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#78350f]">
                Acknowledge remediation on each missed topic to unlock the distinct retest pool:
              </p>
              {quizBlocked.pendingRemediation.map((topic) => (
                <div
                  key={topic}
                  className="flex items-center justify-between gap-4 bg-white border border-[#fde68a] rounded px-4 py-2.5 text-sm"
                >
                  <span className="text-[#0f172a]">Review topic: <strong>{topic}</strong></span>
                  <button
                    type="button"
                    onClick={() => acknowledgeRemediation(quizBlocked.quizId, topic)}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-[#b45309] rounded hover:bg-[#92400e] cursor-pointer whitespace-nowrap"
                  >
                    Mark Reviewed
                  </button>
                </div>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() => startQuiz(quizBlocked.quizId)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0b3b66] rounded hover:bg-[#082d4f] cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Check Gate &amp; Load Distinct Retest Pool
          </button>
        </section>
      )}

      {/* Active Quiz Engine Deck */}
      {activeQuiz && (
        <section className="bg-white border border-[#0b3b66] rounded-lg p-6 space-y-6">
          <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-[#eef1f5] pb-4">
            <div>
              <p className="text-xs font-mono text-[#64748b]">
                {activeQuiz.quizId} · Pool: {activeQuiz.pool} · Randomized options · Answers hidden until submit
              </p>
              <h2 className="font-display text-2xl font-semibold text-[#0f172a] mt-1">{activeQuiz.title}</h2>
            </div>
            <p className="text-xs font-mono tabular-nums text-[#0b3b66] font-semibold">
              Pass mark: ≥{activeQuiz.passMarkPct}%
            </p>
          </div>
          <div className="space-y-6">
            {activeQuiz.questions.map((q, idx) => (
              <div key={q.id} className="pb-5 border-b border-[#eef1f5] last:border-b-0">
                <p className="text-xs text-[#64748b] mb-1">
                  Question {idx + 1} of {activeQuiz.questions.length} · {q.topic} · ID {q.id}
                </p>
                <p className="text-[15px] font-medium text-[#0f172a]">{q.prompt}</p>
                <div className="mt-3 space-y-2">
                  {q.options.map((opt) => {
                    const selected = answers[q.id] === opt.optionToken;
                    return (
                      <label
                        key={opt.optionToken}
                        className={`flex items-start gap-3 p-3 rounded border text-sm cursor-pointer transition-colors ${
                          selected
                            ? 'bg-[#eff6ff] border-[#0b3b66] text-[#0f172a]'
                            : 'bg-[#f7f8fa] border-[#dce2ea] text-[#334155] hover:bg-[#eef1f5]'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`q-${q.id}`}
                          checked={selected}
                          onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: opt.optionToken }))}
                          className="mt-0.5"
                        />
                        <span>{opt.text}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-[#64748b] font-mono tabular-nums">
              Answered {Object.keys(answers).length} / {activeQuiz.questions.length}
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setActiveQuiz(null)}
                className="px-4 py-2 text-xs font-medium text-[#475569] border border-[#dce2ea] rounded hover:bg-[#f7f8fa] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={submitQuiz}
                className="px-5 py-2 text-sm font-medium text-white bg-[#0b3b66] rounded hover:bg-[#082d4f] cursor-pointer"
              >
                Submit for Code Grading
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Graded Result + Immutable Dispute Option */}
      {quizResult && (
        <section className="bg-white border border-[#dce2ea] rounded-lg p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#eef1f5] pb-4">
            <div>
              <p className="text-xs font-mono text-[#64748b]">
                Attempt {quizResult.attemptId} · Pool used: {quizResult.poolUsed} · Graded strictly by code
              </p>
              <h2 className="font-display text-2xl font-semibold text-[#0f172a] mt-1">
                Result:{' '}
                <span className={quizResult.passed ? 'text-[#047857]' : 'text-[#b91c1c]'}>
                  {quizResult.passed ? 'PASS' : 'FAIL'} ({quizResult.scoreCorrect}/{quizResult.scoreTotal} ·{' '}
                  {quizResult.scorePct}%)
                </span>
              </h2>
              {quizResult.unlockedBelt && (
                <p className="mt-1 text-sm font-medium text-[#047857]">
                  Yellow Belt is now unlocked and persisted in SQLite.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() =>
                setDisputeDraft({
                  itemId: quizResult.breakdown[0]?.questionId || 'QUIZ',
                  attemptId: quizResult.attemptId,
                  originalScore: `${quizResult.scoreCorrect}/${quizResult.scoreTotal}`,
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#475569] border border-[#dce2ea] rounded hover:bg-[#f7f8fa] cursor-pointer whitespace-nowrap"
            >
              <ShieldAlert className="w-3.5 h-3.5" /> Log Immutable Dispute
            </button>
          </div>

          <div className="divide-y divide-[#eef1f5]">
            {quizResult.breakdown.map((b) => (
              <div key={b.questionId} className="py-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-[#64748b]">
                    {b.questionId} · {b.topic}
                  </span>
                  <span className={`text-xs font-semibold ${b.correct ? 'text-[#047857]' : 'text-[#b91c1c]'}`}>
                    {b.correct ? 'CORRECT' : 'MISSED'}
                  </span>
                </div>
                {!b.correct && (
                  <p className="mt-1 text-xs text-[#0f172a]">
                    Expected answer: <strong>{b.correctText}</strong>
                  </p>
                )}
                <p className="mt-1 text-xs text-[#475569]">{b.explanation}</p>
              </div>
            ))}
          </div>

          {disputeDraft && (
            <div className="pt-4 border-t border-[#dce2ea] space-y-3">
              <p className="text-xs font-semibold text-[#0f172a]">
                Log Dispute (Immutable SQLite Record — Does NOT bypass 75% gate)
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={disputeDraft.itemId}
                  onChange={(e) => setDisputeDraft({ ...disputeDraft, itemId: e.target.value })}
                  placeholder="Question ID (e.g., WB-P1)"
                  className="px-3 py-2 text-sm border border-[#dce2ea] rounded bg-[#f7f8fa]"
                />
                <input
                  type="text"
                  value={disputeSource}
                  onChange={(e) => setDisputeSource(e.target.value)}
                  placeholder="Cited official source (e.g., PostgreSQL 17 Docs)"
                  className="px-3 py-2 text-sm border border-[#dce2ea] rounded bg-[#f7f8fa]"
                />
              </div>
              <textarea
                rows={2}
                value={disputeRationale}
                onChange={(e) => setDisputeRationale(e.target.value)}
                placeholder="State why the question is ambiguous or incorrect…"
                className="w-full px-3 py-2 text-sm border border-[#dce2ea] rounded bg-[#f7f8fa]"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={submitDispute}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#0b3b66] rounded hover:bg-[#082d4f] cursor-pointer"
                >
                  Save Immutable Dispute
                </button>
                <button
                  type="button"
                  onClick={() => setDisputeDraft(null)}
                  className="px-4 py-2 text-xs font-medium text-[#475569] border border-[#dce2ea] rounded cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Sample Lessons Browser (LES-101, LES-102, LES-103) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 bg-white border border-[#dce2ea] rounded-lg divide-y divide-[#eef1f5]">
          <div className="px-5 py-4 space-y-3">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#0f172a]">Curriculum Lessons</h2>
              <p className="text-xs text-[#64748b] mt-0.5">
                {data.curriculum.lessons.lessons.length} complete isolated-lab lessons
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-[#eef1f5] rounded-md">
              {[
                { id: 'ALL', label: 'All' },
                { id: 'BELT-WHITE', label: 'White' },
                { id: 'BELT-YELLOW', label: 'Yellow' },
                { id: 'BELT-GREEN', label: 'Green' },
                { id: 'BELT-BROWN', label: 'Brown' },
                { id: 'BELT-BLACK', label: 'Black' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setBeltLessonFilter(tab.id)}
                  className={`flex-1 px-2 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    beltLessonFilter === tab.id ? 'bg-white text-[#0f172a] shadow-sm' : 'text-[#475569]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
          {data.curriculum.lessons.lessons
            .filter((les) => beltLessonFilter === 'ALL' || les.belt === beltLessonFilter)
            .map((les) => {
              const prog = lessonProgMap.get(les.id);
              const active = selectedLessonId === les.id;
              return (
              <button
                key={les.id}
                type="button"
                onClick={() => {
                  setSelectedLessonId(les.id);
                  setShowSolution(false);
                }}
                className={`w-full text-left px-5 py-4 transition-colors cursor-pointer ${
                  active ? 'bg-[#eff6ff]' : 'hover:bg-[#f7f8fa]'
                }`}
              >
                <div className="flex items-center justify-between text-xs text-[#64748b]">
                  <span className="font-mono">{les.id} · v{les.version}</span>
                  <span className={prog?.passed ? 'text-[#047857] font-semibold' : ''}>
                    {prog?.passed ? `PASS (${prog.best_score_pct}%)` : prog?.lab_verified ? 'Lab verified' : 'Not passed'}
                  </span>
                </div>
                <p className="mt-1 text-sm font-semibold text-[#0f172a]">{les.title}</p>
                <p className="mt-1 text-xs text-[#64748b] font-mono tabular-nums">
                  {les.lab_minutes} min lab / {les.duration_minutes} min total
                </p>
              </button>
            );
          })}
        </div>

        {selectedLesson && (
          <div className="lg:col-span-8 bg-white border border-[#dce2ea] rounded-lg p-7 space-y-6">
            <div className="border-b border-[#eef1f5] pb-4">
              <p className="text-xs font-mono text-[#64748b]">
                {selectedLesson.id} · {selectedLesson.phase} · v{selectedLesson.version} · {selectedLesson.source_status}
              </p>
              <h2 className="font-display text-2xl font-semibold text-[#0f172a] mt-1">{selectedLesson.title}</h2>
              <p className="mt-2 text-xs text-[#475569]">
                Official source: <span className="font-medium">{selectedLesson.official_source}</span>
              </p>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-[#0f172a]">Objective &amp; Explanation</h3>
              <p className="mt-1.5 text-sm font-medium text-[#0b3b66]">{selectedLesson.objective}</p>
              <p className="mt-2 text-sm leading-relaxed text-[#475569]">{selectedLesson.explanation}</p>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#0f172a]">Isolated Lab Commands</h3>
                <span className="text-xs text-[#047857] font-medium">{selectedLesson.isolation_note}</span>
              </div>
              <div>
                <p className="text-xs font-medium text-[#64748b] mb-1">Dry-run preview</p>
                <pre className="p-3 bg-[#f7f8fa] border border-[#dce2ea] rounded text-xs font-mono overflow-x-auto text-[#0f172a]">
                  {selectedLesson.dry_run_command}
                </pre>
              </div>
              {selectedLesson.lab_commands.map((step) => (
                <div key={step.step}>
                  <p className="text-xs font-medium text-[#475569] mb-1">
                    Step {step.step}: {step.label}
                  </p>
                  <pre className="p-3 bg-[#0f172a] text-[#e2e8f0] rounded text-xs font-mono overflow-x-auto">
                    {step.cmd}
                  </pre>
                </div>
              ))}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                <div>
                  <p className="text-xs font-semibold text-[#047857]">Verification ({selectedLesson.verification_expect})</p>
                  <pre className="mt-1 p-2.5 bg-[#f7f8fa] border border-[#dce2ea] rounded text-[11px] font-mono overflow-x-auto text-[#0f172a]">
                    {selectedLesson.verification_command}
                  </pre>
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#b91c1c]">Exact Rollback</p>
                  <pre className="mt-1 p-2.5 bg-[#f7f8fa] border border-[#dce2ea] rounded text-[11px] font-mono overflow-x-auto text-[#0f172a]">
                    {selectedLesson.rollback_command}
                  </pre>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-[#eef1f5] space-y-3">
              <h3 className="text-sm font-semibold text-[#0f172a]">
                Injected Mistake to Diagnose: {selectedLesson.injected_mistake.title}
              </h3>
              <pre className="p-3 bg-[#fef2f2] border border-[#fecaca] rounded text-xs font-mono overflow-x-auto text-[#7f1d1d]">
                {selectedLesson.injected_mistake.snippet}
              </pre>
              <p className="text-xs text-[#475569]">
                <strong>Symptom:</strong> {selectedLesson.injected_mistake.symptom}
              </p>
              <p className="text-sm font-medium text-[#0f172a]">{selectedLesson.injected_mistake.diagnosis_prompt}</p>
              <button
                type="button"
                onClick={() => setShowSolution(!showSolution)}
                className="text-xs font-medium text-[#0b3b66] hover:underline cursor-pointer"
              >
                {showSolution ? 'Hide diagnosis solution' : 'Reveal diagnosis solution'}
              </button>
              {showSolution && (
                <p className="p-3 bg-[#f7f8fa] border border-[#dce2ea] rounded text-xs text-[#334155] leading-relaxed">
                  {selectedLesson.injected_mistake.solution}
                </p>
              )}
            </div>

            <div className="pt-4 border-t border-[#eef1f5] flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => markLabVerified(selectedLesson.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#0f172a] border border-[#dce2ea] rounded hover:bg-[#f7f8fa] cursor-pointer whitespace-nowrap"
              >
                <CheckCircle2 className="w-4 h-4 text-[#047857]" />
                {lessonProgMap.get(selectedLesson.id)?.lab_verified ? 'Lab Marked Verified' : 'Mark Lab Verified'}
              </button>
              <button
                type="button"
                onClick={() => startQuiz(selectedLesson.quiz_id)}
                className="px-5 py-2 text-sm font-medium text-white bg-[#0b3b66] rounded hover:bg-[#082d4f] cursor-pointer whitespace-nowrap"
              >
                Start Lesson Quiz (3× Pool)
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
