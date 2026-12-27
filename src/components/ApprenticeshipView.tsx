import { useState, type ChangeEvent } from 'react';
import { Upload, AlertTriangle } from 'lucide-react';
import type { BootstrapData } from '../types';

interface Props {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
}

const ALLOWED_EXTENSIONS = ['.md', '.txt', '.log', '.yaml', '.json', '.svg', '.png'];

export function ApprenticeshipView({ data, onRefresh }: Props) {
  const days = data.curriculum.apprenticeship.days;
  const [selectedDayNum, setSelectedDayNum] = useState(1);
  const [notesText, setNotesText] = useState('');
  const [rubricChecked, setRubricChecked] = useState<boolean[]>([]);
  const [selectedFile, setSelectedFile] = useState<{ name: string; base64: string; size: number } | null>(null);
  const [requestAi, setRequestAi] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ msg: string; ai?: string | null; aiNotice?: string | null } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const day = days.find((d) => d.day === selectedDayNum) ?? days[0];
  const daySubmissions = data.progress.submissions.filter((s) => s.day_number === day.day);

  const handleSelectDay = (n: number) => {
    setSelectedDayNum(n);
    setRubricChecked([]);
    setSelectedFile(null);
    setNotesText('');
    setFeedback(null);
    setErrorMsg(null);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const file = e.target.files?.[0];
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const lower = file.name.toLowerCase();
    const validExt = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
    if (!validExt) {
      setErrorMsg(`Blocked extension. Allowed: ${ALLOWED_EXTENSIONS.join(', ')}`);
      e.target.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg(`File exceeds 5 MB strict limit (${(file.size / (1024 * 1024)).toFixed(2)} MB).`);
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : '';
      setSelectedFile({ name: file.name, base64, size: file.size });
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async () => {
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const resp = await fetch(`/api/apprenticeship/${day.day}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          notesText,
          rubricChecked: day.rubric.map((_r, idx) => Boolean(rubricChecked[idx])),
          requestAiFeedback: requestAi,
          file: selectedFile ? { name: selectedFile.name, base64: selectedFile.base64 } : null,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        setErrorMsg(json.error || 'Submission failed.');
        return;
      }
      setFeedback({
        msg: `Saved ${json.submission.sub_id} (${json.submission.rubric_complete ? 'All rubric checks verified' : 'Partial checklist'}).`,
        ai: json.submission.ai_commentary,
        aiNotice: json.submission.ai_notice,
      });
      setSelectedFile(null);
      setNotesText('');
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-[#dce2ea] rounded-lg p-6">
        <p className="text-xs text-[#64748b]">
          Mode 4 · 30-Day Apprenticeship · Incident Simulations on Days 5, 10, 15, 20, 25, 30
        </p>
        <h1 className="font-display text-3xl font-semibold text-[#0f172a] mt-1">
          30-Day Banking Architecture Apprenticeship
        </h1>
        <div className="mt-5 grid grid-cols-6 sm:grid-cols-10 md:grid-cols-15 gap-1.5">
          {days.map((d) => {
            const hasSub = data.progress.submissions.some((s) => s.day_number === d.day);
            const active = d.day === selectedDayNum;
            return (
              <button
                key={d.day}
                type="button"
                onClick={() => handleSelectDay(d.day)}
                className={`py-2 px-1 text-xs font-mono tabular-nums rounded border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0b3b66] text-white border-[#0b3b66]'
                    : d.is_incident
                      ? 'bg-[#fef2f2] text-[#991b1b] border-[#fecaca] font-semibold'
                      : hasSub
                        ? 'bg-[#f0fdf4] text-[#047857] border-[#86efac]'
                        : 'bg-[#f7f8fa] text-[#334155] border-[#dce2ea] hover:bg-[#eef1f5]'
                }`}
                title={d.title}
              >
                D{d.day}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-[#dce2ea] rounded-lg p-6 space-y-5">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold">
              <span className="font-mono text-[#64748b]">Day {day.day} of 30</span>
              {day.is_incident && (
                <span className="inline-flex items-center gap-1 text-[#b91c1c]">
                  <AlertTriangle className="w-3.5 h-3.5" /> INCIDENT · {day.severity}
                </span>
              )}
            </div>
            <h2 className="font-display text-2xl font-semibold text-[#0f172a] mt-1">{day.title}</h2>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#0f172a]">Task</h3>
            <p className="mt-1 text-sm text-[#334155] leading-relaxed">{day.task}</p>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#0f172a]">Why Behind Each Step</h3>
            <p className="mt-1 text-sm text-[#475569] leading-relaxed">{day.why}</p>
          </div>

          <div className="pt-4 border-t border-[#eef1f5] space-y-3">
            <h3 className="text-sm font-semibold text-[#0f172a]">Binary Rubric Checklist (Self-Verified)</h3>
            {day.rubric.map((item, idx) => (
              <label key={item} className="flex items-start gap-3 text-sm text-[#334155] cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(rubricChecked[idx])}
                  onChange={(e) => {
                    const next = [...rubricChecked];
                    next[idx] = e.target.checked;
                    setRubricChecked(next);
                  }}
                  className="mt-0.5"
                />
                <span>{item}</span>
              </label>
            ))}
          </div>

          <div className="pt-4 border-t border-[#eef1f5] space-y-3">
            <label className="block text-sm font-semibold text-[#0f172a]" htmlFor="apprentice-notes">
              Apprenticeship Notes / ADR / Incident Memo
            </label>
            <textarea
              id="apprentice-notes"
              rows={4}
              value={notesText}
              onChange={(e) => setNotesText(e.target.value)}
              placeholder="Write your concise engineering note or paste your incident triage memo (escaped on render)…"
              className="w-full p-3 text-sm font-mono bg-[#f7f8fa] border border-[#dce2ea] rounded-md"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#0f172a] border border-[#dce2ea] rounded bg-[#f7f8fa] hover:bg-[#eef1f5] cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{selectedFile ? `${selectedFile.name} (${Math.round(selectedFile.size / 1024)} KB)` : 'Upload artifact (≤5 MB)'}</span>
                <input
                  type="file"
                  accept=".md,.txt,.log,.yaml,.json,.svg,.png"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
              <span className="text-[11px] text-[#64748b] font-mono">
                Allowed: .md .txt .log .yaml .json .svg .png · UUID-renamed
              </span>
            </div>

            <label className="flex items-center gap-2 text-xs text-[#475569] cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={requestAi}
                onChange={(e) => setRequestAi(e.target.checked)}
              />
              <span>Request optional localhost Ollama commentary (labeled &quot;AI feedback, verify it&quot;; non-authoritative)</span>
            </label>

            {errorMsg && <p className="text-xs font-medium text-[#b91c1c]">{errorMsg}</p>}
            {feedback && (
              <div className="p-3 bg-[#f0fdf4] border border-[#86efac] rounded text-xs text-[#065f46] space-y-1.5">
                <p className="font-semibold">{feedback.msg}</p>
                {feedback.ai && (
                  <div className="pt-1 border-t border-[#bbf7d0] text-[#0f172a]">
                    <p className="font-semibold">AI feedback, verify it</p>
                    <p className="whitespace-pre-wrap mt-0.5">{feedback.ai}</p>
                  </div>
                )}
                {feedback.aiNotice && <p className="text-[#475569]">{feedback.aiNotice}</p>}
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={handleSubmit}
              className="px-5 py-2 text-sm font-medium text-white bg-[#0b3b66] rounded hover:bg-[#082d4f] cursor-pointer"
            >
              {busy ? 'Saving…' : `Save Day ${day.day} Submission`}
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-[#dce2ea] rounded-lg p-6 space-y-4">
          <h3 className="font-display text-xl font-semibold text-[#0f172a]">
            Submissions for Day {day.day}
          </h3>
          {daySubmissions.length === 0 ? (
            <p className="text-sm text-[#64748b]">No submissions saved yet for Day {day.day}.</p>
          ) : (
            <div className="divide-y divide-[#eef1f5]">
              {daySubmissions.map((s) => (
                <div key={s.sub_id} className="py-3 text-sm space-y-1">
                  <div className="flex items-center justify-between text-xs text-[#64748b]">
                    <span className="font-mono">{s.sub_id}</span>
                    <span className={s.rubric_complete ? 'text-[#047857] font-semibold' : 'text-[#b45309]'}>
                      {s.rubric_complete ? 'Rubric Complete' : 'Checklist Partial'}
                    </span>
                  </div>
                  {s.original_name && (
                    <p className="text-xs font-mono text-[#0b3b66]">
                      File: {s.original_name} ({Math.round(s.size_bytes / 1024)} KB)
                    </p>
                  )}
                  {s.notes_text && (
                    <pre className="p-2.5 bg-[#f7f8fa] border border-[#dce2ea] rounded text-xs font-mono whitespace-pre-wrap break-words text-[#0f172a]">
                      {s.notes_text}
                    </pre>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
