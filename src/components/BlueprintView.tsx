import { useState } from 'react';
import { CheckCircle2, Lock, Unlock, Copy, Check } from 'lucide-react';
import type { BootstrapData } from '../types';

interface Props {
  data: BootstrapData;
  onToggleApproval: (approved: boolean) => Promise<void>;
  onJumpToMode: (mode: number) => void;
}

export function BlueprintView({ data, onToggleApproval, onJumpToMode }: Props) {
  const { blueprint } = data.curriculum;
  const [busy, setBusy] = useState(false);
  const [copiedBench, setCopiedBench] = useState(false);
  const [expandedPhase, setExpandedPhase] = useState<string>('PH-1');

  const totalHours = blueprint.phases.reduce((sum, p) => sum + p.total_hours, 0);
  const totalLabHours = blueprint.phases.reduce((sum, p) => sum + p.lab_hours, 0);
  const labRatio = Math.round((totalLabHours / totalHours) * 100);
  const totalLessons = blueprint.phases.reduce((sum, p) => sum + p.lesson_count, 0);

  const handleToggle = async () => {
    setBusy(true);
    try {
      await onToggleApproval(!data.blueprintApproved);
    } finally {
      setBusy(false);
    }
  };

  const copyBenchmark = async () => {
    try {
      await navigator.clipboard.writeText(blueprint.ollama_guardrails.benchmark_command);
      setCopiedBench(true);
      setTimeout(() => setCopiedBench(false), 1800);
    } catch {
      // clipboard unavailable in restricted iframes
    }
  };

  return (
    <div className="space-y-10">
      {/* Opening Split Header & Approval Gate */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-8 bg-white border border-[#dce2ea] rounded-lg p-8 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-[#64748b] mb-3">
              Mode 1 · Blueprint · EU Baseline · YAML v{blueprint.version}
            </p>
            <h1 className="font-display text-3xl lg:text-4xl font-semibold tracking-tight text-[#0f172a] text-balance leading-tight">
              {blueprint.title}
            </h1>
            <p className="mt-4 text-[15px] leading-relaxed text-[#475569] max-w-[68ch]">
              Structured 12-month progression from IT Systems Administrator to Banking Enterprise IT Architect.
              Practice-heavy schedule (4 hours/day, 6 days/week) with isolated KVM/QEMU and network-namespace labs,
              deterministic 75% gating, zero remote calls, and optional CPU-only local Ollama commentary.
            </p>
          </div>
          <div className="mt-6 pt-5 border-t border-[#eef1f5] flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#475569]">
            <span>Host: Ubuntu 24.04 LTS</span>
            <span aria-hidden="true">·</span>
            <span>32 cores / 64 GB RAM / 1 TB SSD (CPU-only)</span>
            <span aria-hidden="true">·</span>
            <span>Jurisdiction: EU (DORA, BCBS 239, PCI DSS v4.0.1)</span>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-[#dce2ea] rounded-lg p-7 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-[#64748b] mb-2">Approval Gate</p>
            <div className="flex items-center gap-2 text-lg font-semibold text-[#0f172a]">
              {data.blueprintApproved ? (
                <>
                  <Unlock className="w-5 h-5 text-[#047857]" />
                  <span>Approved — Modes 2–7 Open</span>
                </>
              ) : (
                <>
                  <Lock className="w-5 h-5 text-[#b91c1c]" />
                  <span>Pending — Modes 2–7 Locked</span>
                </>
              )}
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[#475569]">
              {data.blueprintApproved
                ? 'Blueprint approved and persisted in SQLite. You may review the roadmap anytime or re-lock Modes 2–7 below.'
                : 'Review the 4-phase roadmap, 1 TB SSD budget, and CPU-only Ollama guardrails. Modes 2–7 remain blocked until you approve.'}
            </p>
          </div>
          <div className="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={handleToggle}
              className={`w-full py-2.5 px-4 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                data.blueprintApproved
                  ? 'bg-[#eef1f5] text-[#0f172a] hover:bg-[#dce2ea]'
                  : 'bg-[#0b3b66] text-white hover:bg-[#082d4f]'
              }`}
            >
              {busy
                ? 'Saving to SQLite…'
                : data.blueprintApproved
                  ? 'Re-Lock Modes 2–7'
                  : 'Approve Blueprint & Unlock Modes 2–7'}
            </button>
            {data.blueprintApproved && (
              <button
                type="button"
                onClick={() => onJumpToMode(3)}
                className="w-full py-2 px-4 text-xs font-medium text-[#0b3b66] border border-[#dce2ea] rounded-md hover:bg-[#f7f8fa] transition-colors cursor-pointer whitespace-nowrap"
              >
                Continue to Mode 3: Belts &amp; White Belt Exam
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 4-Column Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Annual Budget', value: `${totalHours.toLocaleString()} hrs`, sub: '4 hrs/day · 6 days/wk' },
          { label: 'Hands-On Lab Ratio', value: `${labRatio}%`, sub: `${totalLabHours} lab hrs (target ≥70%)` },
          { label: 'Planned Lessons', value: `${totalLessons}`, sub: '3 complete sample lessons active' },
          { label: 'Pass Gate & Bank Rule', value: '75% / 3×', sub: 'Deterministic integer math' },
        ].map((item) => (
          <div key={item.label} className="bg-white border border-[#dce2ea] rounded-lg px-5 py-4">
            <p className="text-xs text-[#64748b]">{item.label}</p>
            <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-[#0f172a]">{item.value}</p>
            <p className="mt-1 text-xs text-[#475569]">{item.sub}</p>
          </div>
        ))}
      </section>

      {/* One-Page Roadmap Summary Table */}
      <section className="bg-white border border-[#dce2ea] rounded-lg overflow-hidden">
        <div className="px-6 py-5 border-b border-[#dce2ea]">
          <h2 className="font-display text-2xl font-semibold text-[#0f172a]">
            01. One-Page 12-Month Roadmap Summary
          </h2>
          <p className="mt-1 text-sm text-[#475569]">
            Select a phase row to inspect topics, free vs paid alternatives, hands-on practice tasks, and exam fees.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#dce2ea] bg-[#f7f8fa] text-xs font-semibold text-[#475569]">
                <th className="py-3 px-6">Phase</th>
                <th className="py-3 px-4">Duration</th>
                <th className="py-3 px-4 text-right">Lessons</th>
                <th className="py-3 px-4 text-right">Total Hrs</th>
                <th className="py-3 px-4 text-right">Lab Hrs</th>
                <th className="py-3 px-6">Milestone (75% Gate)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1f5]">
              {blueprint.phases.map((p) => {
                const isOpen = expandedPhase === p.id;
                return (
                  <tr
                    key={p.id}
                    onClick={() => setExpandedPhase(isOpen ? '' : p.id)}
                    className={`cursor-pointer transition-colors ${isOpen ? 'bg-[#f1f5f9]' : 'hover:bg-[#f7f8fa]'}`}
                  >
                    <td className="py-3.5 px-6 font-medium text-[#0f172a]">
                      Phase {p.number}. {p.title}
                    </td>
                    <td className="py-3.5 px-4 text-[#475569] whitespace-nowrap">{p.duration_months}</td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#0f172a]">{p.lesson_count}</td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#0f172a]">{p.total_hours}</td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#047857] font-medium">
                      {p.lab_hours} ({Math.round((p.lab_hours / p.total_hours) * 100)}%)
                    </td>
                    <td className="py-3.5 px-6 text-[#475569]">{p.milestone}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Expanded Phase Detail */}
        {blueprint.phases
          .filter((p) => p.id === expandedPhase)
          .map((p) => (
            <div key={p.id} className="px-6 py-6 bg-[#f7f8fa] border-t border-[#dce2ea] grid grid-cols-1 lg:grid-cols-2 gap-8">
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-[#0f172a]">Phase {p.number} Goal</h3>
                  <p className="mt-1 text-sm text-[#475569] leading-relaxed">{p.goal}</p>
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#0f172a]">Core Topics Covered</h3>
                  <ul className="mt-2 space-y-1.5 text-sm text-[#475569]">
                    {p.topics.map((t) => (
                      <li key={t} className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-[#0b3b66] shrink-0 mt-0.5" />
                        <span>{t}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#0f172a]">Practice Tasks (Isolated Labs)</h3>
                  <ul className="mt-2 space-y-1.5 text-sm text-[#475569] list-disc list-inside">
                    {p.practice_tasks.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                </div>
              </div>
              <div className="space-y-5">
                <div>
                  <h3 className="text-sm font-semibold text-[#0f172a]">Paid Option vs Free Alternative</h3>
                  <div className="mt-2 divide-y divide-[#dce2ea]">
                    {p.paid_option_with_free_alt.map((pair) => (
                      <div key={pair.paid} className="py-2.5 text-sm">
                        <p className="text-[#0f172a] font-medium">Paid: {pair.paid}</p>
                        <p className="text-[#047857] mt-0.5">Free alt: {pair.free_alt}</p>
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#0f172a]">Optional Certifications (Exam Cost Labeled)</h3>
                  <div className="mt-2 divide-y divide-[#dce2ea]">
                    {p.certifications.map((c) => (
                      <div key={c.name} className="py-2.5 text-sm">
                        <p className="text-[#0f172a] font-medium">
                          {c.name}{' '}
                          <span className="text-xs font-mono text-[#64748b]">· {c.status}</span>
                        </p>
                        <p className="text-[#475569] mt-0.5">Exam cost: {c.paid_cost}</p>
                        <p className="text-[#047857] mt-0.5">Free equivalent: {c.free_equivalent}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ))}
      </section>

      {/* 1 TB SSD Storage Budget + Ollama CPU-Only Models */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <div className="bg-white border border-[#dce2ea] rounded-lg p-6">
          <h2 className="font-display text-2xl font-semibold text-[#0f172a]">
            02. 1 TB SSD Storage Budget
          </h2>
          <p className="mt-1 text-xs text-[#64748b] mb-5">
            Explicit caps totaling {blueprint.ssd_budget_gb.total_gb} GB (reserves 15% free TRIM headroom).
          </p>
          <div className="space-y-4">
            {blueprint.ssd_budget_gb.allocations.map((alloc) => {
              const pct = Math.round((alloc.cap_gb / blueprint.ssd_budget_gb.total_gb) * 100);
              return (
                <div key={alloc.category}>
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="font-medium text-[#0f172a]">{alloc.category}</span>
                    <span className="font-mono tabular-nums text-[#0b3b66] font-semibold">
                      {alloc.cap_gb} GB · {pct}%
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full bg-[#eef1f5] rounded-sm overflow-hidden">
                    <div className="h-full bg-[#0b3b66]" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="mt-1 text-xs text-[#64748b]">{alloc.notes}</p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white border border-[#dce2ea] rounded-lg p-6 flex flex-col justify-between">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#0f172a]">
              03. Local Ollama Guardrails (CPU-Only)
            </h2>
            <p className="mt-1 text-xs text-[#64748b] mb-5">
              App + model ≤{blueprint.ollama_guardrails.max_combined_ram_gb} GB RAM (leaves ≥
              {blueprint.ollama_guardrails.reserved_for_labs_ram_gb} GB for KVM labs) ·{' '}
              <code>MAX_LOADED_MODELS=1</code> · <code>NUM_PARALLEL=1</code> ·{' '}
              {blueprint.ollama_guardrails.cpu_thread_cap} CPU threads max
            </p>
            <div className="divide-y divide-[#eef1f5]">
              {blueprint.ollama_guardrails.recommended_models.map((m) => (
                <div key={m.tag} className="py-4 first:pt-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="font-mono text-sm font-semibold text-[#0f172a]">{m.tag}</p>
                    <p className="text-xs font-mono text-[#047857]">{m.status} · {m.last_checked}</p>
                  </div>
                  <p className="mt-1 text-xs text-[#475569]">
                    {m.family} · Disk {m.disk_gb} GB · Est. Total RAM{' '}
                    <span className="font-mono tabular-nums font-semibold text-[#0f172a]">
                      {m.estimated_total_ram_gb} GB
                    </span>{' '}
                    (weights {m.ram_weights_gb} + KV {m.ram_kv_cache_gb} + app {m.ram_app_overhead_gb})
                  </p>
                  <p className="mt-1 text-xs text-[#64748b]">License: {m.license}</p>
                  <p className="mt-1 text-xs text-[#475569]">{m.cpu_latency_note}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-[#eef1f5]">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-medium text-[#475569]">Local CPU Benchmark Command</span>
              <button
                type="button"
                onClick={copyBenchmark}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0b3b66] hover:underline cursor-pointer whitespace-nowrap"
              >
                {copiedBench ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedBench ? 'Copied' : 'Copy command'}
              </button>
            </div>
            <pre className="p-3 bg-[#f7f8fa] border border-[#dce2ea] rounded-md text-xs font-mono text-[#0f172a] overflow-x-auto">
              {blueprint.ollama_guardrails.benchmark_command}
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
}
