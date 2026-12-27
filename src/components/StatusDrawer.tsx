import { useEffect, useState } from 'react';
import { X, HardDrive, RefreshCw } from 'lucide-react';
import type { BootstrapData } from '../types';

interface Props {
  open: boolean;
  onClose: () => void;
  data: BootstrapData;
  onRefresh: () => Promise<void>;
}

export function StatusDrawer({ open, onClose, data, onRefresh }: Props) {
  const [endpoint, setEndpoint] = useState(data.ollamaSettings.endpoint);
  const [model, setModel] = useState(data.ollamaSettings.model);
  const [numCtx, setNumCtx] = useState(data.ollamaSettings.numCtx);
  const [cpuThreads, setCpuThreads] = useState(data.ollamaSettings.cpuThreads);
  const [ollamaNotice, setOllamaNotice] = useState<string | null>(null);
  const [backupResult, setBackupResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setEndpoint(data.ollamaSettings.endpoint);
    setModel(data.ollamaSettings.model);
    setNumCtx(data.ollamaSettings.numCtx);
    setCpuThreads(data.ollamaSettings.cpuThreads);
  }, [data.ollamaSettings]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const saveOllama = async () => {
    setBusy(true);
    setOllamaNotice(null);
    try {
      const resp = await fetch('/api/ollama/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint, model, numCtx, cpuThreads }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        setOllamaNotice(`Rejected: ${json.error}`);
      } else {
        setOllamaNotice('Saved localhost-only settings to SQLite.');
        await onRefresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const probeOllama = async () => {
    setBusy(true);
    try {
      const resp = await fetch('/api/ollama/status');
      const json = await resp.json();
      setOllamaNotice(json.notice);
    } finally {
      setBusy(false);
    }
  };

  const triggerBackup = async () => {
    setBusy(true);
    setBackupResult(null);
    try {
      const resp = await fetch('/api/system/backup', { method: 'POST' });
      const json = await resp.json();
      if (resp.ok) {
        setBackupResult(
          `Saved ${json.backupFile} (${(json.sizeBytes / 1024).toFixed(1)} KB) · PRAGMA integrity_check: ${json.integrity} · SHA-256: ${json.sha256.slice(0, 16)}…`
        );
      } else {
        setBackupResult(`Backup error: ${json.error}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const passedLessons = data.progress.lessons.filter((l) => l.passed === 1).length;
  const openDisputes = data.progress.disputes.filter((d) => d.status === 'Open');
  const openBeltRow = data.progress.belts.find((b) => b.status === 'OPEN');
  const openBeltDef = openBeltRow
    ? data.curriculum.belts.belts.find((b) => b.id === openBeltRow.belt_id)
    : null;
  const allBeltsPassed =
    data.progress.belts.length > 0 && data.progress.belts.every((b) => b.status === 'PASSED');

  const nextStepText = !data.blueprintApproved
    ? 'Next step: Review Mode 1 Blueprint and click Approve to unlock Modes 2–7.'
    : allBeltsPassed
      ? 'All 5 belts passed! Continue sharpening Mode 4 apprenticeship deliverables, Mode 5–6 drills, and exporting your portfolio ZIP.'
      : openBeltDef
        ? `Next step: Complete ${openBeltDef.name} lessons and labs, pass the ${openBeltDef.name} Exam (≥75%), and log daily Mode 4 notes.`
        : 'Next step: Continue working through your open belt lessons and daily Mode 4 notes.';

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#0f172a]/35"
      role="dialog"
      aria-modal="true"
      aria-label="Status and Local Guardrails"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white h-full overflow-y-auto border-l border-[#dce2ea] p-6 space-y-7"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#eef1f5] pb-4">
          <div>
            <p className="text-xs font-mono text-[#64748b]">STATUS · SQLite integrity: {data.dbIntegrity.result}</p>
            <h2 className="font-display text-2xl font-semibold text-[#0f172a]">
              Progress, Disputes &amp; Local Guardrails
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close status drawer"
            className="p-2 rounded hover:bg-[#eef1f5] text-[#475569] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Summary & Next Steps */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-[#0f172a]">Current Stage &amp; Next Steps</h3>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="bg-[#f7f8fa] border border-[#dce2ea] rounded p-3">
              <p className="text-xs text-[#64748b]">Blueprint</p>
              <p className={`text-sm font-semibold mt-0.5 ${data.blueprintApproved ? 'text-[#047857]' : 'text-[#b91c1c]'}`}>
                {data.blueprintApproved ? 'Approved' : 'Locked'}
              </p>
            </div>
            <div className="bg-[#f7f8fa] border border-[#dce2ea] rounded p-3">
              <p className="text-xs text-[#64748b]">Lessons Passed</p>
              <p className="font-mono tabular-nums text-sm font-semibold text-[#0f172a] mt-0.5">
                {passedLessons} / {data.curriculum.lessons.lessons.length}
              </p>
            </div>
            <div className="bg-[#f7f8fa] border border-[#dce2ea] rounded p-3">
              <p className="text-xs text-[#64748b]">Open Disputes</p>
              <p className="font-mono tabular-nums text-sm font-semibold text-[#0f172a] mt-0.5">
                {openDisputes.length}
              </p>
            </div>
          </div>
          <p className="text-xs text-[#475569] leading-relaxed">{nextStepText}</p>
        </section>

        {/* Weak Areas */}
        <section className="space-y-2 border-t border-[#eef1f5] pt-5">
          <h3 className="text-sm font-semibold text-[#0f172a]">Weak Areas (Derived from Failed Attempts)</h3>
          {data.progress.weakAreas.length === 0 ? (
            <p className="text-xs text-[#64748b]">No weak areas recorded yet.</p>
          ) : (
            <div className="divide-y divide-[#eef1f5] text-xs">
              {data.progress.weakAreas.map((w) => (
                <div key={w.topic} className="py-2 flex justify-between">
                  <span className="text-[#0f172a] font-medium">{w.topic}</span>
                  <span className="font-mono tabular-nums text-[#b91c1c]">{w.count} miss(es)</span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Immutable Dispute Log */}
        <section className="space-y-2 border-t border-[#eef1f5] pt-5">
          <h3 className="text-sm font-semibold text-[#0f172a]">Immutable Dispute Log</h3>
          {data.progress.disputes.length === 0 ? (
            <p className="text-xs text-[#64748b]">No disputes logged. Disputes never bypass the 75% gate.</p>
          ) : (
            <div className="divide-y divide-[#eef1f5] text-xs">
              {data.progress.disputes.map((d) => (
                <div key={d.dispute_id} className="py-2.5 space-y-1">
                  <div className="flex justify-between font-mono text-[#475569]">
                    <span>{d.dispute_id} · {d.item_id} · {d.attempt_id}</span>
                    <span className="font-semibold text-[#b45309]">{d.status}</span>
                  </div>
                  <p className="text-[#0f172a]">{d.rationale}</p>
                  {d.cited_source && <p className="text-[#64748b]">Source: {d.cited_source}</p>}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* YAML Schema & 3x Quiz Bank Validator */}
        <section className="space-y-2 border-t border-[#eef1f5] pt-5">
          <h3 className="text-sm font-semibold text-[#0f172a]">YAML Schema &amp; 3× Quiz Bank Validation</h3>
          <div className="divide-y divide-[#eef1f5] text-xs">
            {data.yamlValidation.fileReports.map((r) => (
              <div key={r.file} className="py-1.5 flex justify-between font-mono">
                <span className="text-[#334155]">{r.file} ({r.itemCount} items)</span>
                <span className={r.valid ? 'text-[#047857] font-semibold' : 'text-[#b91c1c] font-semibold'}>
                  {r.valid ? 'VALID' : 'ERROR'}
                </span>
              </div>
            ))}
          </div>
          <div className="pt-2 divide-y divide-[#eef1f5] text-xs font-mono">
            {data.yamlValidation.quizPoolChecks.map((qc) => (
              <div key={qc.quizId} className="py-1.5 flex justify-between">
                <span className="text-[#334155]">{qc.quizId} (draw {qc.drawCount} / pool {qc.totalQuestions})</span>
                <span className="text-[#047857] font-semibold">{qc.ratio}× OK</span>
              </div>
            ))}
          </div>
        </section>

        {/* Online SQLite Backup */}
        <section className="space-y-2.5 border-t border-[#eef1f5] pt-5">
          <h3 className="text-sm font-semibold text-[#0f172a]">SQLite Online Backup &amp; Integrity</h3>
          <p className="text-xs text-[#475569]">
            Uses SQLite <code>VACUUM INTO</code> snapshot, sets <code>chmod 600</code>, writes SHA-256 manifest, and verifies with <code>PRAGMA integrity_check</code>.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={triggerBackup}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0b3b66] rounded hover:bg-[#082d4f] cursor-pointer"
          >
            <HardDrive className="w-3.5 h-3.5" /> Create Verified SQLite Backup
          </button>
          {backupResult && (
            <p className="p-2.5 bg-[#f7f8fa] border border-[#dce2ea] rounded text-[11px] font-mono text-[#0f172a] break-all">
              {backupResult}
            </p>
          )}
        </section>

        {/* Localhost-Only Ollama Guardrails */}
        <section className="space-y-3 border-t border-[#eef1f5] pt-5 pb-8">
          <h3 className="text-sm font-semibold text-[#0f172a]">Local Ollama Settings (127.0.0.1 Only)</h3>
          <p className="text-xs text-[#64748b]">
            Optional commentary only. Stopping Ollama never blocks lessons, quizzes, gating, or SQLite progress.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-[#475569] font-medium">Endpoint (loopback only)</span>
              <input
                type="text"
                value={endpoint}
                onChange={(e) => setEndpoint(e.target.value)}
                className="w-full px-2.5 py-2 font-mono border border-[#dce2ea] rounded bg-[#f7f8fa]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#475569] font-medium">Model Tag</span>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full px-2.5 py-2 font-mono border border-[#dce2ea] rounded bg-[#f7f8fa]"
              >
                <option value="qwen3:8b">qwen3:8b (5.2 GB, Apache 2.0)</option>
                <option value="llama3.1:8b">llama3.1:8b (4.9 GB, Llama 3.1)</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[#475569] font-medium">num_ctx (4096–8192)</span>
              <input
                type="number"
                min={4096}
                max={8192}
                value={numCtx}
                onChange={(e) => setNumCtx(Number(e.target.value))}
                className="w-full px-2.5 py-2 font-mono border border-[#dce2ea] rounded bg-[#f7f8fa]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#475569] font-medium">CPU Thread Cap (max 16)</span>
              <input
                type="number"
                min={1}
                max={16}
                value={cpuThreads}
                onChange={(e) => setCpuThreads(Number(e.target.value))}
                className="w-full px-2.5 py-2 font-mono border border-[#dce2ea] rounded bg-[#f7f8fa]"
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={saveOllama}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0b3b66] rounded hover:bg-[#082d4f] cursor-pointer"
            >
              Save Guardrails
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={probeOllama}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#0f172a] border border-[#dce2ea] rounded hover:bg-[#f7f8fa] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Test Local Connection
            </button>
          </div>
          {ollamaNotice && (
            <p className="p-2.5 bg-[#f7f8fa] border border-[#dce2ea] rounded text-xs text-[#334155]">
              {ollamaNotice}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
