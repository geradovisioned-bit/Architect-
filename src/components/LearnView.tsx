import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Lock,
  Play,
  Search,
  X,
} from 'lucide-react';

interface ManifestTopic {
  id: string;
  phase: string;
  belt: string;
  module: string;
  title: string;
  estimated_hours: number;
  lab_hours: number;
  status: 'missing' | 'draft' | 'reviewed' | 'lab-tested';
  version: string | null;
  content_file: string | null;
  legacy_lesson_id: string | null;
  studyStatus: 'not_started' | 'in_progress' | 'passed';
  bestScorePct: number;
  isRead: boolean;
  bookmarked: boolean;
  lastTab: string;
  hasNotes: boolean;
  notesText: string;
  readAt: string | null;
  updatedAt: string | null;
  legacySummary: {
    title: string;
    objective: string;
    duration_minutes: number;
    lab_minutes: number;
  } | null;
}

interface GlossaryTerm {
  id: string;
  term: string;
  short_definition: string;
  example: string;
  first_topic: string;
}

interface ManifestPayload {
  version: string;
  totalPlannedHours: number;
  integratedPracticeHours: number;
  lastTopicId: string;
  phases: Array<{ id: string; number: number; title: string; total_hours: number; lab_hours: number }>;
  belts: Array<{ id: string; order: number; name: string; subtitle: string; phase: string }>;
  topics: ManifestTopic[];
  glossary: GlossaryTerm[];
  counts: { total: number; draft: number; reviewed: number; labTested: number; missing: number };
}

interface LoadedTopicDetail {
  topic: {
    id: string;
    version: string;
    phase: string;
    belt: string;
    module: string;
    title: string;
    status: 'draft' | 'reviewed' | 'lab-tested';
    last_updated: string;
    estimated_hours: number;
    lab_hours: number;
    pass_mark_pct: number;
    explanation: {
      objective: string;
      prerequisites: string[];
      why_bank_cares: string;
      concepts: Array<{ heading: string; body: string }>;
      worked_example: { title: string; scenario: string; steps: string[] };
      diagram_url: string;
      diagram_caption: string;
      common_mistakes: string[];
      resolved_terms: GlossaryTerm[];
      summary: string[];
      sources: Array<{ title: string; url: string; status: string; cost: string }>;
    };
    lab_guide: {
      purpose: string;
      time_needed: string;
      environment: { hardware: string; software: string[] };
      isolation_warning: string;
      setup: string[];
      steps: Array<{ step: number; title: string; command: string; expected_output: string }>;
      verification: { command: string; expected_output: string };
      rollback: { command: string; note: string };
      injected_fault: {
        title: string;
        broken_snippet: string;
        symptom: string;
        diagnosis_prompt: string;
        fix: string;
      };
    };
    practical: {
      title: string;
      brief: string;
      constraints: string[];
      deliverables: string[];
      rubric: Array<{ criterion: string; points: number }>;
      model_answer_unlocked: boolean;
      model_answer: string | null;
    };
    practice: {
      draw_count: number;
      pass_mark_pct: number;
      primary_count: number;
      retest_count: number;
    };
  };
  progress: {
    isRead: boolean;
    bookmarked: boolean;
    lastTab: TabId;
    notesText: string;
    readAt: string | null;
    updatedAt: string | null;
    studyStatus: 'not_started' | 'in_progress' | 'passed';
    bestScorePct: number;
  };
  submissions: Array<{ sub_id: string; response_text: string; created_at: string }>;
  attempts: Array<{
    attempt_id: string;
    pool_used: string;
    score_correct: number;
    score_total: number;
    score_pct: number;
    passed: number;
    missed_topics_json: string;
    created_at: string;
  }>;
}

type TabId = 'explanation' | 'lab' | 'practical' | 'practice';

interface ActiveSession {
  sessionId: string;
  pool: 'primary' | 'retest';
  passMarkPct: number;
  questions: Array<{ id: string; topic: string; kind: string; prompt: string; options: string[] }>;
}

interface PracticeResult {
  attemptId: string;
  poolUsed: string;
  scoreCorrect: number;
  scoreTotal: number;
  scorePct: number;
  passMarkPct: number;
  passed: boolean;
  missedTopics: string[];
  breakdown: Array<{
    id: string;
    topic: string;
    kind: string;
    chosenIndex: number;
    correctIndex: number;
    isCorrect: boolean;
    explanation: string;
  }>;
}

function statusText(status: ManifestTopic['studyStatus']) {
  if (status === 'passed') return { label: 'Passed', cls: 'text-[#047857]' };
  if (status === 'in_progress') return { label: 'In progress', cls: 'text-[#b45309]' };
  return { label: 'Not started', cls: 'text-[#64748b]' };
}

export function LearnView() {
  const [manifest, setManifest] = useState<ManifestPayload | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [subView, setSubView] = useState<'study' | 'glossary' | 'progress'>('study');
  const [glossarySearch, setGlossarySearch] = useState('');
  const [notesSearch, setNotesSearch] = useState('');
  const [groupBy, setGroupBy] = useState<'phase' | 'belt'>('phase');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'not_started' | 'in_progress' | 'passed' | 'bookmarked'>('all');
  const [selectedId, setSelectedId] = useState<string>('LES-101');
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());

  const [detail, setDetail] = useState<LoadedTopicDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>('explanation');
  const [showFaultFix, setShowFaultFix] = useState(false);

  const [notesDraft, setNotesDraft] = useState('');
  const [notesMsg, setNotesMsg] = useState<string | null>(null);

  const [practicalDraft, setPracticalDraft] = useState('');
  const [practicalMsg, setPracticalMsg] = useState<string | null>(null);

  const [session, setSession] = useState<ActiveSession | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [practiceResult, setPracticeResult] = useState<PracticeResult | null>(null);
  const [practiceMsg, setPracticeMsg] = useState<string | null>(null);

  const [pdfOpen, setPdfOpen] = useState(false);
  const [pdfScope, setPdfScope] = useState<'topic' | 'module' | 'phase'>('topic');
  const [pdfTabs, setPdfTabs] = useState<Record<TabId, boolean>>({
    explanation: true,
    lab: true,
    practical: true,
    practice: true,
  });
  const [pdfIncludeAnswers, setPdfIncludeAnswers] = useState(false);
  const [pdfIncludeNotes, setPdfIncludeNotes] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const fetchManifest = useCallback(async () => {
    try {
      const resp = await fetch('/api/learn/manifest');
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = (await resp.json()) as ManifestPayload;
      setManifest(json);
      setLoadError(null);
      return json;
    } catch (e: unknown) {
      setLoadError(e instanceof Error ? e.message : 'Unable to load Learn manifest.');
      return null;
    }
  }, []);

  const fetchTopic = useCallback(async (topicId: string) => {
    setDetailLoading(true);
    setShowFaultFix(false);
    setSession(null);
    setAnswers({});
    setPracticeResult(null);
    setPracticeMsg(null);
    setPracticalMsg(null);
    setNotesMsg(null);
    try {
      const resp = await fetch(`/api/learn/topics/${encodeURIComponent(topicId)}`);
      if (!resp.ok) {
        setDetail(null);
        return;
      }
      const json = (await resp.json()) as LoadedTopicDetail;
      setDetail(json);
      setActiveTab(json.progress.lastTab || 'explanation');
      setNotesDraft(json.progress.notesText || '');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      const m = await fetchManifest();
      if (m) {
        const startId = m.lastTopicId || 'LES-101';
        setSelectedId(startId);
        const entry = m.topics.find((t) => t.id === startId);
        if (entry && entry.status !== 'missing') {
          void fetchTopic(startId);
        }
      }
    })();
  }, [fetchManifest, fetchTopic]);

  const handleSelectTopic = (topic: ManifestTopic) => {
    setSubView('study');
    setSelectedId(topic.id);
    if (topic.status !== 'missing') {
      void fetchTopic(topic.id);
    } else {
      setDetail(null);
      setSession(null);
      setPracticeResult(null);
    }
  };

  const handleResume = () => {
    if (!manifest) return;
    const target = manifest.topics.find((t) => t.id === manifest.lastTopicId) ?? manifest.topics[0];
    if (target) handleSelectTopic(target);
  };

  const saveProgress = async (patch: {
    isRead?: boolean;
    bookmarked?: boolean;
    lastTab?: TabId;
    notesText?: string;
  }) => {
    const resp = await fetch('/api/learn/progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topicId: selectedId, ...patch }),
    });
    if (resp.ok) {
      await fetchManifest();
      if (detail && detail.topic.id === selectedId) {
        const updated = (await resp.json()) as {
          isRead: boolean;
          bookmarked: boolean;
          lastTab: TabId;
          notesText: string;
          readAt: string | null;
          updatedAt: string;
        };
        setDetail({
          ...detail,
          progress: {
            ...detail.progress,
            isRead: updated.isRead,
            bookmarked: updated.bookmarked,
            lastTab: updated.lastTab,
            notesText: updated.notesText,
            readAt: updated.readAt,
            updatedAt: updated.updatedAt,
            studyStatus:
              detail.progress.studyStatus === 'passed'
                ? 'passed'
                : updated.isRead || updated.bookmarked || updated.notesText.trim().length > 0
                  ? 'in_progress'
                  : detail.progress.studyStatus,
          },
        });
      }
      return true;
    }
    return false;
  };

  const handleTabChange = (tab: TabId) => {
    setActiveTab(tab);
    if (detail) {
      void saveProgress({ lastTab: tab });
    }
  };

  const handleSaveNotes = async () => {
    const ok = await saveProgress({ notesText: notesDraft });
    setNotesMsg(ok ? 'Notes saved locally to SQLite.' : 'Failed to save notes.');
  };

  const handleSubmitPractical = async () => {
    setPracticalMsg(null);
    const resp = await fetch(`/api/learn/topics/${encodeURIComponent(selectedId)}/practical`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ responseText: practicalDraft }),
    });
    const json = await resp.json();
    if (!resp.ok) {
      setPracticalMsg(json.error || 'Could not submit practical.');
      return;
    }
    setPracticalDraft('');
    setPracticalMsg('Submission recorded. Reference solution unlocked below.');
    await fetchTopic(selectedId);
    setActiveTab('practical');
  };

  const handleStartPractice = async (pool: 'primary' | 'retest') => {
    setPracticeMsg(null);
    setPracticeResult(null);
    setAnswers({});
    const resp = await fetch(`/api/learn/topics/${encodeURIComponent(selectedId)}/practice/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pool }),
    });
    const json = await resp.json();
    if (!resp.ok) {
      setPracticeMsg(json.error || 'Could not start practice.');
      return;
    }
    setSession(json as ActiveSession);
  };

  const handleSubmitPractice = async () => {
    if (!session) return;
    setPracticeMsg(null);
    const resp = await fetch(`/api/learn/topics/${encodeURIComponent(selectedId)}/practice/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: session.sessionId, answers }),
    });
    const json = await resp.json();
    if (!resp.ok) {
      setPracticeMsg(json.error || 'Could not submit practice.');
      return;
    }
    setPracticeResult(json as PracticeResult);
    setSession(null);
    await fetchManifest();
    await fetchTopic(selectedId);
    setActiveTab('practice');
  };

  const handleExportPdf = async () => {
    setPdfError(null);
    const chosenTabs = (Object.keys(pdfTabs) as TabId[]).filter((k) => pdfTabs[k]);
    if (chosenTabs.length === 0) {
      setPdfError('Select at least one tab to export.');
      return;
    }
    const targetEntry = manifest?.topics.find((t) => t.id === selectedId);
    const targetId =
      pdfScope === 'topic'
        ? selectedId
        : pdfScope === 'module'
          ? targetEntry?.module ?? ''
          : targetEntry?.phase ?? '';
    setPdfBusy(true);
    try {
      const resp = await fetch('/api/learn/export-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scope: pdfScope,
          targetId,
          tabs: chosenTabs,
          includeAnswers: pdfIncludeAnswers,
          includeNotes: pdfIncludeNotes,
        }),
      });
      if (!resp.ok) {
        const errJson = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || `HTTP ${resp.status}`);
      }
      const blob = await resp.blob();
      const cd = resp.headers.get('Content-Disposition') || '';
      const match = cd.match(/filename="([^"]+)"/);
      const fname = match ? match[1] : `meridian-learn-${pdfScope}.pdf`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fname;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setPdfOpen(false);
    } catch (e: unknown) {
      setPdfError(e instanceof Error ? e.message : 'PDF export failed.');
    } finally {
      setPdfBusy(false);
    }
  };

  const filteredTopics = useMemo(() => {
    if (!manifest) return [];
    const q = search.trim().toLowerCase();
    return manifest.topics.filter((t) => {
      if (statusFilter === 'bookmarked' && !t.bookmarked) return false;
      if (statusFilter !== 'all' && statusFilter !== 'bookmarked' && t.studyStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        t.id.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.module.toLowerCase().includes(q) ||
        t.notesText.toLowerCase().includes(q)
      );
    });
  }, [manifest, search, statusFilter]);

  const filteredGlossary = useMemo(() => {
    if (!manifest) return [];
    const q = glossarySearch.trim().toLowerCase();
    if (!q) return manifest.glossary;
    return manifest.glossary.filter(
      (g) =>
        g.term.toLowerCase().includes(q) ||
        g.short_definition.toLowerCase().includes(q) ||
        g.example.toLowerCase().includes(q) ||
        g.first_topic.toLowerCase().includes(q)
    );
  }, [manifest, glossarySearch]);

  const savedNotesTopics = useMemo(() => {
    if (!manifest) return [];
    const q = notesSearch.trim().toLowerCase();
    return manifest.topics
      .filter((t) => t.hasNotes)
      .filter(
        (t) =>
          !q ||
          t.id.toLowerCase().includes(q) ||
          t.title.toLowerCase().includes(q) ||
          t.notesText.toLowerCase().includes(q)
      );
  }, [manifest, notesSearch]);

  const groupedTree = useMemo(() => {
    if (!manifest) return [];
    const groups =
      groupBy === 'phase'
        ? manifest.phases.map((p) => ({
            key: p.id,
            title: `Phase ${p.number}: ${p.title}`,
            meta: `${p.total_hours} h`,
            topics: filteredTopics.filter((t) => t.phase === p.id),
          }))
        : manifest.belts.map((b) => ({
            key: b.id,
            title: `${b.name} — ${b.subtitle}`,
            meta: b.phase,
            topics: filteredTopics.filter((t) => t.belt === b.id),
          }));

    return groups
      .filter((g) => g.topics.length > 0)
      .map((g) => {
        const mods = new Map<string, ManifestTopic[]>();
        for (const t of g.topics) {
          const list = mods.get(t.module) ?? [];
          list.push(t);
          mods.set(t.module, list);
        }
        return { ...g, modules: [...mods.entries()] };
      });
  }, [manifest, groupBy, filteredTopics]);

  const selectedEntry = manifest?.topics.find((t) => t.id === selectedId) ?? null;

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  if (loadError) {
    return (
      <div className="bg-white border border-[#fecaca] rounded-lg p-6 text-sm text-[#991b1b]">
        Could not load Learn curriculum: {loadError}
      </div>
    );
  }

  if (!manifest) {
    return <div className="text-sm text-[#475569]">Loading Learn curriculum…</div>;
  }

  const rubricTotal = detail
    ? detail.topic.practical.rubric.reduce((s, r) => s + r.points, 0)
    : 0;

  return (
    <div className="space-y-6">
      {/* Header summary row */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#dce2ea] pb-5">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#0f172a]">
            Learn
          </h1>
          <p className="text-sm text-[#475569] mt-1 tabular-nums">
            {manifest.counts.draft + manifest.counts.reviewed + manifest.counts.labTested} of{' '}
            {manifest.counts.total} topics authored · {manifest.counts.draft} draft ·{' '}
            {manifest.counts.reviewed} reviewed · {manifest.counts.labTested} lab-tested ·{' '}
            {manifest.counts.missing} pending · {manifest.totalPlannedHours} h roadmap
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#eef1f5] rounded-md mr-1">
            {(
              [
                { id: 'study', label: 'Study' },
                { id: 'glossary', label: `Glossary (${manifest.glossary.length})` },
                { id: 'progress', label: 'Notes & Progress' },
              ] as const
            ).map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setSubView(v.id)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  subView === v.id ? 'bg-white text-[#0f172a] shadow-sm' : 'text-[#475569]'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              setPdfError(null);
              setPdfOpen(true);
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#0f172a] bg-white border border-[#dce2ea] rounded-md hover:bg-[#f7f8fa] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export PDF
          </button>
          <button
            type="button"
            onClick={handleResume}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0b3b66] rounded-md hover:bg-[#082d4f] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            Resume ({manifest.lastTopicId})
          </button>
        </div>
      </div>

      {subView === 'glossary' ? (
        <section className="bg-white border border-[#dce2ea] rounded-lg divide-y divide-[#eef1f5]">
          <div className="p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#0f172a]">
                Plain-English Glossary
              </h2>
              <p className="text-xs text-[#64748b] mt-0.5 tabular-nums">
                {filteredGlossary.length} of {manifest.glossary.length} banking &amp; architecture terms
              </p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 text-[#64748b] absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={glossarySearch}
                onChange={(e) => setGlossarySearch(e.target.value)}
                placeholder="Search terms, acronyms, examples…"
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#f7f8fa] border border-[#dce2ea] rounded text-[#0f172a]"
              />
            </div>
          </div>
          {filteredGlossary.length === 0 ? (
            <p className="p-6 text-sm text-[#64748b]">No glossary terms match your search.</p>
          ) : (
            <div className="divide-y divide-[#eef1f5]">
              {filteredGlossary.map((g) => (
                <div key={g.id} className="px-5 py-4 space-y-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#0f172a]">{g.term}</h3>
                    <button
                      type="button"
                      onClick={() => {
                        const target = manifest.topics.find((t) => t.id === g.first_topic);
                        if (target) handleSelectTopic(target);
                      }}
                      className="text-[11px] font-mono text-[#0b3b66] hover:underline cursor-pointer"
                    >
                      First used: {g.first_topic}
                    </button>
                  </div>
                  <p className="text-sm text-[#475569] leading-relaxed">{g.short_definition}</p>
                  <p className="text-xs text-[#64748b]">
                    <strong>Example:</strong> {g.example}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : subView === 'progress' ? (
        <section className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 tabular-nums">
            <div className="bg-white border border-[#dce2ea] rounded-lg p-4">
              <div className="text-xs text-[#64748b]">Marked Read</div>
              <div className="font-display text-2xl font-semibold text-[#0f172a] mt-1">
                {manifest.topics.filter((t) => t.isRead).length} / {manifest.counts.total}
              </div>
              <div className="text-[11px] text-[#64748b] mt-0.5">Reading ≠ passed</div>
            </div>
            <div className="bg-white border border-[#dce2ea] rounded-lg p-4">
              <div className="text-xs text-[#64748b]">Passed (≥75%)</div>
              <div className="font-display text-2xl font-semibold text-[#047857] mt-1">
                {manifest.topics.filter((t) => t.studyStatus === 'passed').length} / {manifest.counts.total}
              </div>
              <div className="text-[11px] text-[#64748b] mt-0.5">Practice test required</div>
            </div>
            <div className="bg-white border border-[#dce2ea] rounded-lg p-4">
              <div className="text-xs text-[#64748b]">Bookmarked</div>
              <div className="font-display text-2xl font-semibold text-[#0b3b66] mt-1">
                {manifest.topics.filter((t) => t.bookmarked).length}
              </div>
              <div className="text-[11px] text-[#64748b] mt-0.5">Quick jump list below</div>
            </div>
            <div className="bg-white border border-[#dce2ea] rounded-lg p-4">
              <div className="text-xs text-[#64748b]">Saved Notes</div>
              <div className="font-display text-2xl font-semibold text-[#0f172a] mt-1">
                {manifest.topics.filter((t) => t.hasNotes).length}
              </div>
              <div className="text-[11px] text-[#64748b] mt-0.5">Stored in local SQLite</div>
            </div>
          </div>

          <div className="bg-white border border-[#dce2ea] rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#eef1f5]">
              <h2 className="font-display text-lg font-semibold text-[#0f172a]">
                Phase Coverage &amp; Progress
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left tabular-nums">
                <thead className="bg-[#f7f8fa] text-[#475569]">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Phase</th>
                    <th className="px-4 py-2.5 font-medium text-right">Planned Hrs</th>
                    <th className="px-4 py-2.5 font-medium text-right">Authored</th>
                    <th className="px-4 py-2.5 font-medium text-right">Pending</th>
                    <th className="px-4 py-2.5 font-medium text-right">Passed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef1f5]">
                  {manifest.phases.map((p) => {
                    const pts = manifest.topics.filter((t) => t.phase === p.id);
                    const authored = pts.filter((t) => t.status !== 'missing').length;
                    const pending = pts.length - authored;
                    const passed = pts.filter((t) => t.studyStatus === 'passed').length;
                    return (
                      <tr key={p.id}>
                        <td className="px-4 py-2.5 text-[#0f172a] font-medium">
                          Phase {p.number}: {p.title}
                        </td>
                        <td className="px-4 py-2.5 text-right text-[#475569]">{p.total_hours} h</td>
                        <td className="px-4 py-2.5 text-right text-[#0f172a]">{authored}</td>
                        <td className="px-4 py-2.5 text-right text-[#64748b]">{pending}</td>
                        <td className="px-4 py-2.5 text-right text-[#047857] font-medium">{passed}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-[#dce2ea] rounded-lg divide-y divide-[#eef1f5]">
              <div className="px-5 py-3.5">
                <h3 className="font-display text-lg font-semibold text-[#0f172a]">Bookmarked Topics</h3>
              </div>
              {manifest.topics.filter((t) => t.bookmarked).length === 0 ? (
                <p className="p-5 text-xs text-[#64748b]">No bookmarks saved yet.</p>
              ) : (
                manifest.topics
                  .filter((t) => t.bookmarked)
                  .map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => handleSelectTopic(t)}
                      className="w-full px-5 py-3 text-left hover:bg-[#f7f8fa] transition-colors cursor-pointer"
                    >
                      <div className="text-sm font-medium text-[#0b3b66]">{t.title}</div>
                      <div className="text-[11px] text-[#64748b] mt-0.5 tabular-nums">
                        <span className="font-mono">{t.id}</span> · {t.phase} · {t.module} ·{' '}
                        {statusText(t.studyStatus).label}
                      </div>
                    </button>
                  ))
              )}
            </div>

            <div className="bg-white border border-[#dce2ea] rounded-lg divide-y divide-[#eef1f5]">
              <div className="px-5 py-3.5 flex items-center justify-between gap-3">
                <h3 className="font-display text-lg font-semibold text-[#0f172a]">Personal Notes</h3>
                <input
                  type="text"
                  value={notesSearch}
                  onChange={(e) => setNotesSearch(e.target.value)}
                  placeholder="Search notes…"
                  className="w-40 px-2.5 py-1 text-xs bg-[#f7f8fa] border border-[#dce2ea] rounded text-[#0f172a]"
                />
              </div>
              {savedNotesTopics.length === 0 ? (
                <p className="p-5 text-xs text-[#64748b]">No saved personal notes match.</p>
              ) : (
                savedNotesTopics.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleSelectTopic(t)}
                    className="w-full px-5 py-3 text-left hover:bg-[#f7f8fa] transition-colors cursor-pointer space-y-1"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-medium text-[#0b3b66]">{t.id} — {t.title}</span>
                      {t.updatedAt && (
                        <span className="text-[10px] text-[#64748b] shrink-0 tabular-nums">
                          {new Date(t.updatedAt).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#475569] line-clamp-2 whitespace-pre-wrap">{t.notesText}</p>
                  </button>
                ))
              )}
            </div>
          </div>
        </section>
      ) : (
      /* Main 2-column workspace */
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Sidebar: Topic Tree */}
        <aside className="lg:col-span-4 bg-white border border-[#dce2ea] rounded-lg divide-y divide-[#eef1f5]">
          <div className="p-4 space-y-3">
            <div className="flex items-center gap-1 p-1 bg-[#eef1f5] rounded-md">
              {(
                [
                  { id: 'phase', label: 'By Phase' },
                  { id: 'belt', label: 'By Belt' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setGroupBy(opt.id)}
                  className={`flex-1 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    groupBy === opt.id ? 'bg-white text-[#0f172a] shadow-sm' : 'text-[#475569]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#64748b] absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ID, topic, module, or notes…"
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#f7f8fa] border border-[#dce2ea] rounded text-[#0f172a]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1 text-[11px]">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'not_started', label: 'Not started' },
                  { id: 'in_progress', label: 'In progress' },
                  { id: 'passed', label: 'Passed' },
                  { id: 'bookmarked', label: 'Bookmarked' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`px-2 py-1 rounded transition-colors cursor-pointer whitespace-nowrap ${
                    statusFilter === f.id
                      ? 'bg-[#0b3b66] text-white font-medium'
                      : 'text-[#475569] hover:bg-[#eef1f5]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[680px] overflow-y-auto divide-y divide-[#eef1f5]">
            {groupedTree.length === 0 ? (
              <p className="p-4 text-xs text-[#64748b]">No topics match your current filter.</p>
            ) : (
              groupedTree.map((group) => {
                const isCollapsed = collapsedGroups.has(group.key);
                return (
                  <div key={group.key}>
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.key)}
                      className="w-full px-4 py-2.5 flex items-center justify-between text-left bg-[#f7f8fa] hover:bg-[#eef1f5] transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-[#0f172a]">
                        {isCollapsed ? (
                          <ChevronRight className="w-3.5 h-3.5 text-[#64748b]" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-[#64748b]" />
                        )}
                        <span className="line-clamp-1">{group.title}</span>
                      </span>
                      <span className="text-[11px] text-[#64748b] tabular-nums shrink-0 ml-2">
                        {group.meta}
                      </span>
                    </button>

                    {!isCollapsed && (
                      <div className="py-1.5">
                        {group.modules.map(([modName, items]) => (
                          <div key={modName} className="mb-1">
                            <div className="px-4 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#64748b]">
                              {modName}
                            </div>
                            {items.map((t) => {
                              const active = t.id === selectedId;
                              const st = statusText(t.studyStatus);
                              return (
                                <button
                                  key={t.id}
                                  type="button"
                                  onClick={() => handleSelectTopic(t)}
                                  className={`w-full px-4 py-2 text-left transition-colors cursor-pointer ${
                                    active ? 'bg-[#eef4fa]' : 'hover:bg-[#f7f8fa]'
                                  }`}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <span
                                      className={`text-xs leading-snug ${
                                        active
                                          ? 'font-semibold text-[#0b3b66]'
                                          : t.status === 'missing'
                                            ? 'text-[#64748b]'
                                            : 'font-medium text-[#0f172a]'
                                      }`}
                                    >
                                      {t.title}
                                    </span>
                                    {t.bookmarked && (
                                      <Bookmark className="w-3 h-3 text-[#0b3b66] fill-[#0b3b66] shrink-0 mt-0.5" />
                                    )}
                                  </div>
                                  <div className="text-[11px] mt-0.5 tabular-nums text-[#64748b]">
                                    <span className="font-mono">{t.id}</span> · {t.estimated_hours} h ·{' '}
                                    <span className={st.cls}>{st.label}</span> ·{' '}
                                    {t.status === 'missing' ? 'Pending batch' : t.status}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Pane: Topic Workspace */}
        <section className="lg:col-span-8 space-y-6">
          {detailLoading ? (
            <div className="bg-white border border-[#dce2ea] rounded-lg p-8 text-sm text-[#475569]">
              Loading topic content…
            </div>
          ) : !detail && selectedEntry ? (
            <div className="bg-white border border-[#dce2ea] rounded-lg p-8 space-y-4">
              <div className="text-xs font-mono text-[#64748b]">
                {selectedEntry.id} · {selectedEntry.phase} · {selectedEntry.belt} ·{' '}
                {selectedEntry.module} · {selectedEntry.estimated_hours} h planned ({selectedEntry.lab_hours} h lab)
              </div>
              <h2 className="font-display text-2xl font-semibold text-[#0f172a]">
                {selectedEntry.title}
              </h2>
              <p className="text-sm text-[#475569] leading-relaxed">
                This topic is tracked as <strong>missing</strong> in the Learn manifest. It will be
                authored in a future Stage 5 batch (max 3 topics per batch) with all 4 tabs, offline
                diagrams, 100-point rubric, and 20+ practice questions — never placeholder text.
              </p>
              {selectedEntry.legacySummary && (
                <div className="bg-[#f7f8fa] border border-[#dce2ea] rounded-md p-4 space-y-1.5">
                  <div className="text-xs font-semibold text-[#0f172a]">
                    Existing Draft Summary from lessons.yaml ({selectedEntry.legacySummary.duration_minutes} min)
                  </div>
                  <p className="text-sm text-[#475569] leading-relaxed">
                    {selectedEntry.legacySummary.objective}
                  </p>
                  <p className="text-xs text-[#64748b]">
                    You can already inspect its legacy lab draft in Mode 3 (Belts).
                  </p>
                </div>
              )}
            </div>
          ) : detail ? (
            <>
              <div className="bg-white border border-[#dce2ea] rounded-lg overflow-hidden">
                {/* Topic Header */}
                <div className="px-6 py-5 border-b border-[#eef1f5] space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="text-xs text-[#64748b] tabular-nums">
                        <span className="font-mono">{detail.topic.id}</span> · v{detail.topic.version} ·{' '}
                        {detail.topic.phase} · {detail.topic.module} · {detail.topic.estimated_hours} h (
                        {detail.topic.lab_hours} h lab) · Content: {detail.topic.status} · Updated{' '}
                        {detail.topic.last_updated}
                      </div>
                      <h2 className="font-display text-2xl font-semibold text-[#0f172a]">
                        {detail.topic.title}
                      </h2>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void saveProgress({ isRead: !detail.progress.isRead })}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border transition-colors cursor-pointer whitespace-nowrap ${
                          detail.progress.isRead
                            ? 'bg-[#ecfdf5] border-[#a7f3d0] text-[#047857]'
                            : 'bg-white border-[#dce2ea] text-[#0f172a] hover:bg-[#f7f8fa]'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {detail.progress.isRead ? 'Read' : 'Mark as read'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void saveProgress({ bookmarked: !detail.progress.bookmarked })}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border transition-colors cursor-pointer whitespace-nowrap ${
                          detail.progress.bookmarked
                            ? 'bg-[#eef4fa] border-[#bfd3e8] text-[#0b3b66]'
                            : 'bg-white border-[#dce2ea] text-[#0f172a] hover:bg-[#f7f8fa]'
                        }`}
                      >
                        <Bookmark className="w-3.5 h-3.5" />
                        {detail.progress.bookmarked ? 'Bookmarked' : 'Bookmark'}
                      </button>
                    </div>
                  </div>
                  <div className="text-xs text-[#475569] tabular-nums">
                    Status:{' '}
                    <strong className={statusText(detail.progress.studyStatus).cls}>
                      {statusText(detail.progress.studyStatus).label}
                    </strong>
                    {detail.progress.bestScorePct > 0 && ` · Best practice score: ${detail.progress.bestScorePct}%`}
                    {' · '}Reading alone never counts as passing — pass Practice at ≥{detail.topic.pass_mark_pct}%.
                  </div>
                </div>

                {/* 4 Required Tabs */}
                <div className="px-6 flex items-center gap-6 border-b border-[#dce2ea] bg-[#f7f8fa] overflow-x-auto">
                  {(
                    [
                      { id: 'explanation', label: 'Explanation' },
                      { id: 'lab', label: 'Lab guide' },
                      { id: 'practical', label: 'Practical' },
                      { id: 'practice', label: 'Practice' },
                    ] as const
                  ).map((tab) => {
                    const active = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => handleTabChange(tab.id)}
                        className={`py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'border-[#0b3b66] text-[#0f172a]'
                            : 'border-transparent text-[#475569] hover:text-[#0f172a]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                {/* Tab Content */}
                <div className="p-6 space-y-6">
                  {activeTab === 'explanation' && (
                    <div className="space-y-6">
                      <div className="space-y-1.5">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748b]">
                          Objective
                        </h3>
                        <p className="text-sm text-[#0f172a] leading-relaxed">
                          {detail.topic.explanation.objective}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="bg-[#f7f8fa] border border-[#eef1f5] rounded-md p-4 space-y-2">
                          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748b]">
                            Prerequisites
                          </h3>
                          <ul className="list-disc pl-4 text-sm text-[#475569] space-y-1">
                            {detail.topic.explanation.prerequisites.map((p, i) => (
                              <li key={i}>{p}</li>
                            ))}
                          </ul>
                        </div>
                        <div className="bg-[#f7f8fa] border border-[#eef1f5] rounded-md p-4 space-y-2">
                          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748b]">
                            Why a Bank Cares
                          </h3>
                          <p className="text-sm text-[#475569] leading-relaxed">
                            {detail.topic.explanation.why_bank_cares}
                          </p>
                        </div>
                      </div>

                      <div className="space-y-4">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748b]">
                          Step-by-Step Concepts
                        </h3>
                        {detail.topic.explanation.concepts.map((c, i) => (
                          <div key={i} className="space-y-1">
                            <h4 className="text-sm font-semibold text-[#0f172a]">{c.heading}</h4>
                            <p className="text-sm text-[#475569] leading-relaxed">{c.body}</p>
                          </div>
                        ))}
                      </div>

                      <figure className="space-y-2">
                        <img
                          src={detail.topic.explanation.diagram_url}
                          alt={detail.topic.explanation.diagram_caption}
                          className="w-full h-auto border border-[#dce2ea] rounded-md bg-white"
                        />
                        <figcaption className="text-xs text-[#64748b]">
                          {detail.topic.explanation.diagram_caption}
                        </figcaption>
                      </figure>

                      <div className="bg-[#f7f8fa] border border-[#dce2ea] rounded-md p-4 space-y-2.5">
                        <h3 className="text-sm font-semibold text-[#0f172a]">
                          Worked Example: {detail.topic.explanation.worked_example.title}
                        </h3>
                        <p className="text-sm text-[#475569]">
                          {detail.topic.explanation.worked_example.scenario}
                        </p>
                        <ol className="list-decimal pl-5 text-sm text-[#0f172a] space-y-1">
                          {detail.topic.explanation.worked_example.steps.map((s, i) => (
                            <li key={i} className="leading-relaxed">
                              {s}
                            </li>
                          ))}
                        </ol>
                      </div>

                      <div className="space-y-2">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748b]">
                          Common Mistakes
                        </h3>
                        <ul className="list-disc pl-5 text-sm text-[#475569] space-y-1">
                          {detail.topic.explanation.common_mistakes.map((m, i) => (
                            <li key={i}>{m}</li>
                          ))}
                        </ul>
                      </div>

                      <div className="space-y-2">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748b]">
                          Key Terms (Plain English)
                        </h3>
                        <div className="border border-[#dce2ea] rounded-md divide-y divide-[#eef1f5]">
                          {detail.topic.explanation.resolved_terms.map((term) => (
                            <div key={term.id} className="px-4 py-2.5 text-sm">
                              <span className="font-semibold text-[#0f172a]">{term.term}: </span>
                              <span className="text-[#475569]">{term.short_definition}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748b]">
                          Summary
                        </h3>
                        <ul className="list-disc pl-5 text-sm text-[#0f172a] space-y-1">
                          {detail.topic.explanation.summary.map((s, i) => (
                            <li key={i}>{s}</li>
                          ))}
                        </ul>
                      </div>

                      <div className="space-y-2">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748b]">
                          Sources
                        </h3>
                        <div className="overflow-x-auto border border-[#dce2ea] rounded-md">
                          <table className="w-full text-xs text-left">
                            <thead className="bg-[#f7f8fa] text-[#475569]">
                              <tr>
                                <th className="px-3 py-2 font-medium">Source</th>
                                <th className="px-3 py-2 font-medium">Cost</th>
                                <th className="px-3 py-2 font-medium">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#eef1f5]">
                              {detail.topic.explanation.sources.map((src, i) => (
                                <tr key={i}>
                                  <td className="px-3 py-2 text-[#0f172a]">
                                    <div>{src.title}</div>
                                    <div className="font-mono text-[11px] text-[#64748b] break-all">
                                      {src.url}
                                    </div>
                                  </td>
                                  <td className="px-3 py-2 text-[#475569]">{src.cost}</td>
                                  <td className="px-3 py-2 text-[#475569] whitespace-nowrap">
                                    {src.status}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  )}

                  {activeTab === 'lab' && (
                    <div className="space-y-6">
                      <div className="bg-[#fffbeb] border border-[#fde68a] rounded-md p-4 text-xs text-[#92400e] leading-relaxed">
                        <strong>Isolation Safety:</strong> {detail.topic.lab_guide.isolation_warning}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                        <div className="bg-[#f7f8fa] border border-[#eef1f5] rounded-md p-4 space-y-1">
                          <div className="text-xs font-semibold uppercase tracking-wider text-[#64748b]">
                            Purpose &amp; Time
                          </div>
                          <p className="text-[#0f172a]">{detail.topic.lab_guide.purpose}</p>
                          <p className="text-xs text-[#64748b] pt-1">
                            Time needed: {detail.topic.lab_guide.time_needed}
                          </p>
                        </div>
                        <div className="bg-[#f7f8fa] border border-[#eef1f5] rounded-md p-4 space-y-1">
                          <div className="text-xs font-semibold uppercase tracking-wider text-[#64748b]">
                            Hardware &amp; Software
                          </div>
                          <p className="text-xs text-[#475569]">
                            {detail.topic.lab_guide.environment.hardware}
                          </p>
                          <ul className="list-disc pl-4 text-xs text-[#0f172a] space-y-0.5 pt-1">
                            {detail.topic.lab_guide.environment.software.map((sw, i) => (
                              <li key={i}>{sw}</li>
                            ))}
                          </ul>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748b]">
                          Setup
                        </h3>
                        <ul className="list-disc pl-5 text-sm text-[#475569] space-y-1">
                          {detail.topic.lab_guide.setup.map((s, i) => (
                            <li key={i}>{s}</li>
                          ))}
                        </ul>
                      </div>

                      <div className="space-y-4">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748b]">
                          Numbered Steps
                        </h3>
                        {detail.topic.lab_guide.steps.map((st) => (
                          <div key={st.step} className="border border-[#dce2ea] rounded-md p-4 space-y-2">
                            <div className="text-sm font-semibold text-[#0f172a]">
                              Step {st.step}: {st.title}
                            </div>
                            <pre className="p-3 bg-[#0f172a] text-[#e2e8f0] rounded text-xs font-mono whitespace-pre-wrap break-all overflow-x-auto">
                              {st.command}
                            </pre>
                            <div className="text-xs text-[#475569]">
                              <strong>Expected output:</strong> {st.expected_output}
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="border border-[#dce2ea] rounded-md p-4 space-y-2">
                          <div className="text-xs font-semibold uppercase tracking-wider text-[#047857]">
                            Verification
                          </div>
                          <pre className="p-3 bg-[#f7f8fa] border border-[#eef1f5] rounded text-xs font-mono whitespace-pre-wrap break-all text-[#0f172a]">
                            {detail.topic.lab_guide.verification.command}
                          </pre>
                          <p className="text-xs text-[#475569]">
                            {detail.topic.lab_guide.verification.expected_output}
                          </p>
                        </div>
                        <div className="border border-[#dce2ea] rounded-md p-4 space-y-2">
                          <div className="text-xs font-semibold uppercase tracking-wider text-[#64748b]">
                            Rollback
                          </div>
                          <pre className="p-3 bg-[#f7f8fa] border border-[#eef1f5] rounded text-xs font-mono whitespace-pre-wrap break-all text-[#0f172a]">
                            {detail.topic.lab_guide.rollback.command}
                          </pre>
                          <p className="text-xs text-[#475569]">
                            {detail.topic.lab_guide.rollback.note}
                          </p>
                        </div>
                      </div>

                      <div className="border border-[#fecaca] bg-[#fef2f2] rounded-md p-4 space-y-3">
                        <div className="text-sm font-semibold text-[#991b1b]">
                          Injected Fault Drill: {detail.topic.lab_guide.injected_fault.title}
                        </div>
                        <pre className="p-3 bg-white border border-[#fecaca] rounded text-xs font-mono whitespace-pre-wrap break-all text-[#0f172a]">
                          {detail.topic.lab_guide.injected_fault.broken_snippet}
                        </pre>
                        <p className="text-xs text-[#7f1d1d]">
                          <strong>Symptom:</strong> {detail.topic.lab_guide.injected_fault.symptom}
                        </p>
                        <p className="text-xs text-[#0f172a]">
                          <strong>Diagnosis prompt:</strong>{' '}
                          {detail.topic.lab_guide.injected_fault.diagnosis_prompt}
                        </p>
                        <button
                          type="button"
                          onClick={() => setShowFaultFix((v) => !v)}
                          className="px-3 py-1.5 text-xs font-medium bg-white border border-[#fecaca] text-[#991b1b] rounded hover:bg-[#fee2e2] cursor-pointer"
                        >
                          {showFaultFix ? 'Hide diagnosis & fix' : 'Reveal diagnosis & fix'}
                        </button>
                        {showFaultFix && (
                          <div className="p-3 bg-white border border-[#dce2ea] rounded text-xs text-[#0f172a] leading-relaxed">
                            <strong>Fix:</strong> {detail.topic.lab_guide.injected_fault.fix}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {activeTab === 'practical' && (
                    <div className="space-y-6">
                      <div className="space-y-2">
                        <h3 className="font-display text-xl font-semibold text-[#0f172a]">
                          {detail.topic.practical.title}
                        </h3>
                        <p className="text-sm text-[#475569] leading-relaxed">
                          {detail.topic.practical.brief}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="bg-[#f7f8fa] border border-[#eef1f5] rounded-md p-4 space-y-2">
                          <div className="text-xs font-semibold uppercase tracking-wider text-[#64748b]">
                            Constraints
                          </div>
                          <ul className="list-disc pl-4 text-sm text-[#475569] space-y-1">
                            {detail.topic.practical.constraints.map((c, i) => (
                              <li key={i}>{c}</li>
                            ))}
                          </ul>
                        </div>
                        <div className="bg-[#f7f8fa] border border-[#eef1f5] rounded-md p-4 space-y-2">
                          <div className="text-xs font-semibold uppercase tracking-wider text-[#64748b]">
                            Deliverables
                          </div>
                          <ul className="list-disc pl-4 text-sm text-[#475569] space-y-1">
                            {detail.topic.practical.deliverables.map((d, i) => (
                              <li key={i}>{d}</li>
                            ))}
                          </ul>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <h4 className="text-xs font-semibold uppercase tracking-wider text-[#64748b]">
                            Scoring Rubric
                          </h4>
                          <span className="text-xs font-medium text-[#0f172a] tabular-nums">
                            Total: {rubricTotal} / 100 points
                          </span>
                        </div>
                        <div className="border border-[#dce2ea] rounded-md overflow-hidden">
                          <table className="w-full text-sm text-left">
                            <thead className="bg-[#f7f8fa] text-xs text-[#475569]">
                              <tr>
                                <th className="px-4 py-2 font-medium">Criterion</th>
                                <th className="px-4 py-2 font-medium text-right">Points</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#eef1f5]">
                              {detail.topic.practical.rubric.map((r, i) => (
                                <tr key={i}>
                                  <td className="px-4 py-2 text-[#0f172a]">{r.criterion}</td>
                                  <td className="px-4 py-2 text-right font-mono tabular-nums text-[#475569]">
                                    {r.points}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <label className="block text-xs font-semibold uppercase tracking-wider text-[#64748b]">
                          Your Practical Solution (submitting unlocks the reference model answer)
                        </label>
                        <textarea
                          rows={6}
                          value={practicalDraft}
                          onChange={(e) => setPracticalDraft(e.target.value)}
                          placeholder="Paste your SQL DDL, 3-leg transfer, reversal transaction, and concurrency test plan here…"
                          className="w-full p-3 text-xs font-mono bg-[#f7f8fa] border border-[#dce2ea] rounded-md text-[#0f172a]"
                        />
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => void handleSubmitPractical()}
                            className="px-4 py-2 text-xs font-medium text-white bg-[#0b3b66] rounded hover:bg-[#082d4f] cursor-pointer"
                          >
                            Submit &amp; Unlock Model Answer
                          </button>
                          {practicalMsg && <span className="text-xs text-[#475569]">{practicalMsg}</span>}
                        </div>
                      </div>

                      {detail.topic.practical.model_answer_unlocked && detail.topic.practical.model_answer ? (
                        <div className="border border-[#a7f3d0] bg-[#ecfdf5] rounded-md p-4 space-y-2">
                          <div className="text-xs font-semibold uppercase tracking-wider text-[#047857]">
                            Unlocked Model Answer
                          </div>
                          <pre className="p-3 bg-white border border-[#dce2ea] rounded text-xs font-mono whitespace-pre-wrap break-all text-[#0f172a]">
                            {detail.topic.practical.model_answer}
                          </pre>
                        </div>
                      ) : (
                        <div className="border border-[#dce2ea] bg-[#f7f8fa] rounded-md p-4 flex items-center gap-2 text-xs text-[#64748b]">
                          <Lock className="w-4 h-4 shrink-0" />
                          <span>Model answer stays hidden on the server until you submit your practical work.</span>
                        </div>
                      )}
                    </div>
                  )}

                  {activeTab === 'practice' && (
                    <div className="space-y-6">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="text-xs text-[#475569] tabular-nums">
                          Primary pool: {detail.topic.practice.primary_count} Qs · Retest pool:{' '}
                          {detail.topic.practice.retest_count} Qs · Pass mark:{' '}
                          {detail.topic.practice.pass_mark_pct}% (8/10 minimum) · Answers stay hidden until submitted.
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleStartPractice('primary')}
                            className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#0b3b66] rounded hover:bg-[#082d4f] cursor-pointer whitespace-nowrap"
                          >
                            Start Primary ({detail.topic.practice.draw_count} Qs)
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleStartPractice('retest')}
                            className="px-3.5 py-1.5 text-xs font-medium text-[#0f172a] border border-[#dce2ea] rounded hover:bg-[#f7f8fa] cursor-pointer whitespace-nowrap"
                          >
                            Start Retest ({detail.topic.practice.draw_count} Qs)
                          </button>
                        </div>
                      </div>

                      {practiceMsg && (
                        <div className="p-3 text-xs text-[#991b1b] bg-[#fef2f2] border border-[#fecaca] rounded">
                          {practiceMsg}
                        </div>
                      )}

                      {session && (
                        <div className="space-y-4">
                          <div className="text-xs font-semibold text-[#0b3b66] uppercase tracking-wider">
                            Active Attempt · Pool: {session.pool}
                          </div>
                          {session.questions.map((q, idx) => (
                            <div key={q.id} className="border border-[#dce2ea] rounded-md p-4 space-y-2.5">
                              <div className="text-[11px] text-[#64748b]">
                                Question {idx + 1} · {q.kind} · {q.topic}
                              </div>
                              <p className="text-sm font-medium text-[#0f172a]">{q.prompt}</p>
                              <div className="space-y-1.5">
                                {q.options.map((opt, oi) => (
                                  <label
                                    key={oi}
                                    className="flex items-start gap-2 text-sm text-[#475569] cursor-pointer"
                                  >
                                    <input
                                      type="radio"
                                      name={q.id}
                                      checked={answers[q.id] === oi}
                                      onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: oi }))}
                                      className="mt-1"
                                    />
                                    <span>{opt}</span>
                                  </label>
                                ))}
                              </div>
                            </div>
                          ))}
                          <button
                            type="button"
                            onClick={() => void handleSubmitPractice()}
                            className="px-5 py-2 text-xs font-medium text-white bg-[#0b3b66] rounded hover:bg-[#082d4f] cursor-pointer"
                          >
                            Submit Practice Test
                          </button>
                        </div>
                      )}

                      {practiceResult && (
                        <div className="space-y-4">
                          <div
                            className={`p-4 rounded-md border text-sm tabular-nums ${
                              practiceResult.passed
                                ? 'bg-[#ecfdf5] border-[#a7f3d0] text-[#047857]'
                                : 'bg-[#fef2f2] border-[#fecaca] text-[#991b1b]'
                            }`}
                          >
                            <strong>{practiceResult.passed ? 'PASSED' : 'NOT PASSED'}</strong> —{' '}
                            {practiceResult.scoreCorrect}/{practiceResult.scoreTotal} (
                            {practiceResult.scorePct}%, required ≥{practiceResult.passMarkPct}%) · Pool:{' '}
                            {practiceResult.poolUsed}
                          </div>

                          <div className="space-y-2.5">
                            {practiceResult.breakdown.map((b, i) => (
                              <div
                                key={b.id}
                                className="border border-[#dce2ea] rounded-md p-3.5 text-xs space-y-1"
                              >
                                <div className="font-semibold text-[#0f172a]">
                                  Q{i + 1} ({b.kind} · {b.topic}):{' '}
                                  <span className={b.isCorrect ? 'text-[#047857]' : 'text-[#b91c1c]'}>
                                    {b.isCorrect ? 'Correct' : 'Missed'}
                                  </span>
                                </div>
                                <p className="text-[#475569]">{b.explanation}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {detail.attempts.length > 0 && (
                        <div className="space-y-2 pt-2 border-t border-[#eef1f5]">
                          <h4 className="text-xs font-semibold uppercase tracking-wider text-[#64748b]">
                            Recent Attempts
                          </h4>
                          <div className="overflow-x-auto border border-[#dce2ea] rounded-md">
                            <table className="w-full text-xs text-left tabular-nums">
                              <thead className="bg-[#f7f8fa] text-[#475569]">
                                <tr>
                                  <th className="px-3 py-2 font-medium">Attempt</th>
                                  <th className="px-3 py-2 font-medium">Pool</th>
                                  <th className="px-3 py-2 font-medium">Score</th>
                                  <th className="px-3 py-2 font-medium">Result</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#eef1f5]">
                                {detail.attempts.map((a) => (
                                  <tr key={a.attempt_id}>
                                    <td className="px-3 py-2 font-mono text-[#64748b]">{a.attempt_id}</td>
                                    <td className="px-3 py-2 text-[#475569]">{a.pool_used}</td>
                                    <td className="px-3 py-2 text-[#0f172a]">
                                      {a.score_correct}/{a.score_total} ({a.score_pct}%)
                                    </td>
                                    <td
                                      className={`px-3 py-2 font-medium ${
                                        a.passed === 1 ? 'text-[#047857]' : 'text-[#b91c1c]'
                                      }`}
                                    >
                                      {a.passed === 1 ? 'Passed' : 'Failed'}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Personal Notes Box */}
              <div className="bg-white border border-[#dce2ea] rounded-lg p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748b]">
                    Personal Notes ({detail.topic.id})
                  </h3>
                  {detail.progress.updatedAt && (
                    <span className="text-[11px] text-[#64748b] tabular-nums">
                      Last saved: {new Date(detail.progress.updatedAt).toLocaleString()}
                    </span>
                  )}
                </div>
                <textarea
                  rows={4}
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  placeholder="Write your own takeaways, lab measurements, or questions to revisit…"
                  className="w-full p-3 text-sm bg-[#f7f8fa] border border-[#dce2ea] rounded-md text-[#0f172a]"
                />
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void handleSaveNotes()}
                    className="px-4 py-1.5 text-xs font-medium text-[#0f172a] border border-[#dce2ea] rounded hover:bg-[#f7f8fa] cursor-pointer"
                  >
                    Save Notes
                  </button>
                  {notesMsg && <span className="text-xs text-[#047857]">{notesMsg}</span>}
                </div>
              </div>
            </>
          ) : null}
        </section>
      </div>
      )}

      {/* Offline PDF Export Modal */}
      {pdfOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white border border-[#dce2ea] rounded-lg w-full max-w-md p-6 space-y-5 shadow-lg">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-semibold text-[#0f172a]">
                  Export Offline PDF
                </h2>
                <p className="text-xs text-[#64748b] mt-0.5">
                  Bundled local fonts &amp; diagrams · Zero internet calls
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPdfOpen(false)}
                className="p-1 text-[#64748b] hover:text-[#0f172a] cursor-pointer"
                aria-label="Close export modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#64748b]">
                Scope
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'topic', label: 'Topic' },
                    { id: 'module', label: 'Module' },
                    { id: 'phase', label: 'Phase' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPdfScope(opt.id)}
                    className={`py-1.5 text-xs font-medium rounded border transition-colors cursor-pointer ${
                      pdfScope === opt.id
                        ? 'bg-[#0b3b66] border-[#0b3b66] text-white'
                        : 'bg-white border-[#dce2ea] text-[#475569] hover:bg-[#f7f8fa]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="text-[11px] text-[#64748b]">
                Target:{' '}
                <span className="font-mono text-[#0f172a]">
                  {pdfScope === 'topic'
                    ? selectedId
                    : pdfScope === 'module'
                      ? selectedEntry?.module ?? '—'
                      : selectedEntry?.phase ?? '—'}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#64748b]">
                Tabs to Include
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs text-[#0f172a]">
                {(
                  [
                    { id: 'explanation', label: 'Explanation' },
                    { id: 'lab', label: 'Lab guide' },
                    { id: 'practical', label: 'Practical' },
                    { id: 'practice', label: 'Practice' },
                  ] as const
                ).map((t) => (
                  <label key={t.id} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pdfTabs[t.id]}
                      onChange={(e) => setPdfTabs((prev) => ({ ...prev, [t.id]: e.target.checked }))}
                    />
                    <span>{t.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-[#eef1f5] text-xs text-[#0f172a]">
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pdfIncludeAnswers}
                  onChange={(e) => setPdfIncludeAnswers(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  Include answers &amp; model solutions{' '}
                  <span className="text-[#64748b]">(default: off)</span>
                </span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pdfIncludeNotes}
                  onChange={(e) => setPdfIncludeNotes(e.target.checked)}
                  className="mt-0.5"
                />
                <span>Include my saved personal notes</span>
              </label>
            </div>

            {pdfError && (
              <div className="p-2.5 text-xs text-[#991b1b] bg-[#fef2f2] border border-[#fecaca] rounded">
                {pdfError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPdfOpen(false)}
                className="px-3.5 py-2 text-xs font-medium text-[#475569] border border-[#dce2ea] rounded hover:bg-[#f7f8fa] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={pdfBusy}
                onClick={() => void handleExportPdf()}
                className="px-4 py-2 text-xs font-medium text-white bg-[#0b3b66] rounded hover:bg-[#082d4f] disabled:opacity-50 cursor-pointer"
              >
                {pdfBusy ? 'Generating PDF…' : 'Download PDF'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
