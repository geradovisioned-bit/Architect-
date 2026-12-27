import { useState } from 'react';
import { Lock, RotateCcw } from 'lucide-react';
import type { BootstrapData } from '../types';

interface Props {
  activeMode: 5 | 6 | 7;
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onSwitchMode: (mode: 5 | 6 | 7) => void;
}

export function PracticeView({ activeMode, data, onRefresh, onSwitchMode }: Props) {
  // Mode 5 RPG state
  const [selectedRpgId, setSelectedRpgId] = useState(data.curriculum.rpgScenarios[0]?.id ?? '');
  const [selectedOptIdx, setSelectedOptIdx] = useState<number | null>(null);
  const [rpgResult, setRpgResult] = useState<{
    passed: boolean;
    newScore: number;
    unlockedTier: number;
    missedGuidance: string | null;
    weakArea: string;
  } | null>(null);

  // Mode 6 Socratic state
  const [selectedTopicId, setSelectedTopicId] = useState(data.curriculum.socraticTopics[0]?.id ?? '');
  const [socraticInput, setSocraticInput] = useState('');
  const [socraticLive, setSocraticLive] = useState<{
    stuckCount: number;
    hintUnlocked: boolean;
    hint: string | null;
    completed: boolean;
    summary: string | null;
    history: Array<{ role: 'mentor' | 'learner'; text: string }>;
  } | null>(null);

  const selectedScenario =
    data.curriculum.rpgScenarios.find((s) => s.id === selectedRpgId) ?? data.curriculum.rpgScenarios[0];
  const selectedTopic =
    data.curriculum.socraticTopics.find((t) => t.id === selectedTopicId) ?? data.curriculum.socraticTopics[0];
  const persistedTopicSession = data.progress.socraticSessions.find((s) => s.topic_id === selectedTopicId);

  const displayHistory: Array<{ role: 'mentor' | 'learner'; text: string }> = socraticLive
    ? socraticLive.history
    : persistedTopicSession
      ? (JSON.parse(persistedTopicSession.history_json || '[]') as Array<{ role: 'mentor' | 'learner'; text: string }>)
      : [];
  const displayStuck = socraticLive ? socraticLive.stuckCount : (persistedTopicSession?.stuck_count ?? 0);
  const displayHintUnlocked = socraticLive ? socraticLive.hintUnlocked : persistedTopicSession?.hint_unlocked === 1;
  const displayCompleted = socraticLive ? socraticLive.completed : persistedTopicSession?.completed === 1;

  const submitRpg = async () => {
    if (!selectedScenario || selectedOptIdx === null) return;
    const resp = await fetch(`/api/rpg/${encodeURIComponent(selectedScenario.id)}/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ selectedIndex: selectedOptIdx }),
    });
    const json = await resp.json();
    if (resp.ok) {
      setRpgResult(json);
      await onRefresh();
    }
  };

  const sendSocratic = async (stuck: boolean, reset = false) => {
    if (!selectedTopic) return;
    const resp = await fetch(`/api/socratic/${encodeURIComponent(selectedTopic.id)}/respond`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ response: socraticInput, stuck, reset }),
    });
    const json = await resp.json();
    if (resp.ok) {
      setSocraticLive({
        stuckCount: json.stuckCount,
        hintUnlocked: json.hintUnlocked,
        hint: json.hint ?? null,
        completed: json.completed,
        summary: json.summary ?? null,
        history: json.history ?? [],
      });
      setSocraticInput('');
      await onRefresh();
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-mode switcher */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#eef1f5] rounded-md w-fit">
        {[
          { m: 5 as const, label: 'Mode 5: RPG Scenarios' },
          { m: 6 as const, label: 'Mode 6: Socratic Coach' },
          { m: 7 as const, label: 'Mode 7: Skill Stack' },
        ].map((tab) => (
          <button
            key={tab.m}
            type="button"
            onClick={() => onSwitchMode(tab.m)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
              activeMode === tab.m ? 'bg-white text-[#0f172a] shadow-sm' : 'text-[#475569] hover:text-[#0f172a]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* MODE 5: RPG */}
      {activeMode === 5 && (
        <div className="space-y-6">
          <section className="bg-white border border-[#dce2ea] rounded-lg p-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs text-[#64748b]">Mode 5 · Escalating Architecture Decisions</p>
              <h1 className="font-display text-3xl font-semibold text-[#0f172a] mt-1">
                Banking Architect RPG
              </h1>
            </div>
            <div className="flex items-center gap-6 text-sm font-mono tabular-nums">
              <div>
                <p className="text-[11px] text-[#64748b] font-sans">Score</p>
                <p className="text-xl font-semibold text-[#0f172a]">{data.rpgScore}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#64748b] font-sans">Unlocked Tier</p>
                <p className="text-xl font-semibold text-[#0b3b66]">Tier {data.rpgUnlockedTier}</p>
              </div>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-4 bg-white border border-[#dce2ea] rounded-lg divide-y divide-[#eef1f5]">
              {data.curriculum.rpgScenarios.map((s) => {
                const locked = s.tier > data.rpgUnlockedTier;
                const active = selectedScenario?.id === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    disabled={locked}
                    onClick={() => {
                      setSelectedRpgId(s.id);
                      setSelectedOptIdx(null);
                      setRpgResult(null);
                    }}
                    className={`w-full text-left px-5 py-4 transition-colors ${
                      locked
                        ? 'opacity-50 cursor-not-allowed'
                        : active
                          ? 'bg-[#eff6ff] cursor-pointer'
                          : 'hover:bg-[#f7f8fa] cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs text-[#64748b]">
                      <span className="font-mono">Tier {s.tier} · {s.weak_area}</span>
                      {locked && <Lock className="w-3.5 h-3.5" />}
                    </div>
                    <p className="mt-1 text-sm font-semibold text-[#0f172a]">{s.title}</p>
                  </button>
                );
              })}
            </div>

            {selectedScenario && (
              <div className="lg:col-span-8 bg-white border border-[#dce2ea] rounded-lg p-6 space-y-5">
                <div>
                  <h2 className="font-display text-2xl font-semibold text-[#0f172a]">{selectedScenario.title}</h2>
                  <p className="mt-2 text-xs text-[#64748b]">
                    Constraints: {selectedScenario.constraints.join(' · ')}
                  </p>
                </div>
                <p className="text-[15px] text-[#0f172a] leading-relaxed">{selectedScenario.prompt}</p>
                <div className="space-y-2">
                  {selectedScenario.options.map((opt, idx) => (
                    <label
                      key={opt}
                      className={`flex items-start gap-3 p-3 rounded border text-sm cursor-pointer transition-colors ${
                        selectedOptIdx === idx
                          ? 'bg-[#eff6ff] border-[#0b3b66] text-[#0f172a]'
                          : 'bg-[#f7f8fa] border-[#dce2ea] text-[#334155] hover:bg-[#eef1f5]'
                      }`}
                    >
                      <input
                        type="radio"
                        name="rpg-opt"
                        checked={selectedOptIdx === idx}
                        onChange={() => setSelectedOptIdx(idx)}
                        className="mt-0.5"
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={selectedOptIdx === null}
                  onClick={submitRpg}
                  className="px-5 py-2 text-sm font-medium text-white bg-[#0b3b66] rounded hover:bg-[#082d4f] disabled:opacity-50 cursor-pointer"
                >
                  Lock In Architecture Decision
                </button>
                {rpgResult && (
                  <div
                    className={`p-4 rounded border text-sm ${
                      rpgResult.passed
                        ? 'bg-[#f0fdf4] border-[#86efac] text-[#065f46]'
                        : 'bg-[#fef2f2] border-[#fecaca] text-[#991b1b]'
                    }`}
                  >
                    <p className="font-semibold">
                      {rpgResult.passed
                        ? `PASS — Score ${rpgResult.newScore} · Unlocked Tier ${rpgResult.unlockedTier}`
                        : `FAIL — Weak area logged: ${rpgResult.weakArea}`}
                    </p>
                    {rpgResult.missedGuidance && <p className="mt-1 text-xs">{rpgResult.missedGuidance}</p>}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODE 6: SOCRATIC */}
      {activeMode === 6 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 bg-white border border-[#dce2ea] rounded-lg divide-y divide-[#eef1f5]">
            <div className="px-5 py-4">
              <h2 className="font-display text-xl font-semibold text-[#0f172a]">Socratic Dialogues</h2>
              <p className="text-xs text-[#64748b] mt-0.5">One question at a time · Hint unlocks after 2 stuck tries</p>
            </div>
            {data.curriculum.socraticTopics.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setSelectedTopicId(t.id);
                  setSocraticLive(null);
                  setSocraticInput('');
                }}
                className={`w-full text-left px-5 py-4 cursor-pointer transition-colors ${
                  selectedTopicId === t.id ? 'bg-[#eff6ff]' : 'hover:bg-[#f7f8fa]'
                }`}
              >
                <p className="font-mono text-[11px] text-[#64748b]">{t.id} · {t.stepCount} prompts</p>
                <p className="mt-1 text-sm font-semibold text-[#0f172a]">{t.title}</p>
              </button>
            ))}
          </div>

          {selectedTopic && (
            <div className="lg:col-span-8 bg-white border border-[#dce2ea] rounded-lg p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#eef1f5] pb-4">
                <div>
                  <p className="text-xs font-mono text-[#64748b]">
                    Mode 6 · Stuck counter: {displayStuck}/2 ·{' '}
                    {displayHintUnlocked ? 'Hint unlocked' : 'Hint locked until 2 stuck'}
                  </p>
                  <h2 className="font-display text-2xl font-semibold text-[#0f172a] mt-1">{selectedTopic.title}</h2>
                </div>
                <button
                  type="button"
                  onClick={() => sendSocratic(false, true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#475569] border border-[#dce2ea] rounded hover:bg-[#f7f8fa] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset Dialogue
                </button>
              </div>

              <div className="space-y-3">
                <div className="p-3.5 bg-[#f7f8fa] border border-[#dce2ea] rounded text-sm text-[#0f172a]">
                  <p className="text-[11px] font-semibold text-[#0b3b66] mb-1">Opening Question</p>
                  <p>{selectedTopic.firstQuestion}</p>
                </div>
                {displayHistory.map((h, i) => (
                  <div
                    key={i}
                    className={`p-3.5 rounded text-sm ${
                      h.role === 'learner'
                        ? 'bg-[#eff6ff] border border-[#bfdbfe] text-[#0f172a] ml-6'
                        : 'bg-[#f7f8fa] border border-[#dce2ea] text-[#334155] mr-6'
                    }`}
                  >
                    <p className="text-[11px] font-semibold text-[#64748b] mb-1">
                      {h.role === 'learner' ? 'Your Reasoning' : 'Mentor Probe'}
                    </p>
                    <p>{h.text}</p>
                  </div>
                ))}
              </div>

              {!displayCompleted && (
                <div className="space-y-3 pt-2">
                  <textarea
                    rows={3}
                    value={socraticInput}
                    onChange={(e) => setSocraticInput(e.target.value)}
                    placeholder="Explain your reasoning in your own words…"
                    className="w-full p-3 text-sm border border-[#dce2ea] rounded bg-[#f7f8fa]"
                  />
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => sendSocratic(false)}
                      className="px-4 py-2 text-sm font-medium text-white bg-[#0b3b66] rounded hover:bg-[#082d4f] cursor-pointer"
                    >
                      Submit Reasoning
                    </button>
                    <button
                      type="button"
                      onClick={() => sendSocratic(true)}
                      className="px-4 py-2 text-sm font-medium text-[#b45309] border border-[#fcd34d] bg-[#fffbeb] rounded hover:bg-[#fef3c7] cursor-pointer"
                    >
                      I&apos;m Stuck ({displayStuck}/2)
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* MODE 7: SKILL STACK */}
      {activeMode === 7 && (
        <section className="bg-white border border-[#dce2ea] rounded-lg overflow-hidden">
          <div className="px-6 py-5 border-b border-[#dce2ea]">
            <p className="text-xs text-[#64748b]">Mode 7 · Adjacent Capabilities Linked to Portfolio Proof Projects</p>
            <h1 className="font-display text-3xl font-semibold text-[#0f172a] mt-1">
              Banking Architect Skill Stack
            </h1>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#dce2ea] bg-[#f7f8fa] text-xs font-semibold text-[#475569]">
                  <th className="py-3 px-6">Order &amp; Skill</th>
                  <th className="py-3 px-4">How It Combines With Architecture</th>
                  <th className="py-3 px-4">Free Mastery Path (+ Paid Alt)</th>
                  <th className="py-3 px-6">Portfolio Proof Artifact</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef1f5]">
                {data.curriculum.skillStack.map((sk) => (
                  <tr key={sk.id} className="align-top hover:bg-[#f7f8fa]">
                    <td className="py-4 px-6 font-semibold text-[#0f172a] whitespace-nowrap">
                      0{sk.order}. {sk.skill}
                    </td>
                    <td className="py-4 px-4 text-[#475569] text-xs leading-relaxed max-w-[280px]">
                      {sk.synergy}
                    </td>
                    <td className="py-4 px-4 text-xs max-w-[280px]">
                      <p className="text-[#047857] font-medium">Free: {sk.free_path}</p>
                      <p className="text-[#64748b] mt-1">Paid alt: {sk.paid_alt}</p>
                    </td>
                    <td className="py-4 px-6 font-mono text-xs text-[#0b3b66] whitespace-nowrap">
                      {sk.proof_project}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
