export interface SsdAllocation {
  category: string;
  cap_gb: number;
  notes: string;
}

export interface OllamaModelSpec {
  tag: string;
  family: string;
  disk_gb: number;
  license: string;
  ram_weights_gb: number;
  ram_kv_cache_gb: number;
  ram_app_overhead_gb: number;
  estimated_total_ram_gb: number;
  cpu_latency_note: string;
  status: string;
  last_checked: string;
}

export interface BlueprintPhase {
  id: string;
  number: number;
  title: string;
  duration_months: string;
  total_hours: number;
  lab_hours: number;
  lesson_count: number;
  goal: string;
  topics: string[];
  free_resources: string[];
  paid_option_with_free_alt: Array<{ paid: string; free_alt: string }>;
  practice_tasks: string[];
  milestone: string;
  certifications: Array<{
    name: string;
    paid_cost: string;
    free_equivalent: string;
    status: string;
  }>;
}

export interface ResourceItem {
  id: string;
  phase: string;
  category: string;
  title: string;
  url: string;
  use: string;
  level: string;
  why_trustworthy: string;
  cost: string;
  free_alternative: string;
  last_checked: string;
  status: 'Verified' | '[UNVERIFIED]';
  underrated: boolean;
}

export interface LessonItem {
  id: string;
  belt: string;
  phase: string;
  version: string;
  title: string;
  duration_minutes: number;
  lab_minutes: number;
  official_source: string;
  source_status: 'Verified' | '[UNVERIFIED]';
  objective: string;
  explanation: string;
  isolation_note: string;
  dry_run_command: string;
  lab_commands: Array<{ step: number; label: string; cmd: string }>;
  expected_result: string;
  verification_command: string;
  verification_expect: string;
  rollback_command: string;
  injected_mistake: {
    title: string;
    snippet: string;
    symptom: string;
    diagnosis_prompt: string;
    solution: string;
  };
  quiz_id: string;
}

export interface BeltItem {
  id: string;
  order: number;
  name: string;
  subtitle: string;
  phase: string;
  pass_mark_pct: number;
  exam_quiz_id: string | null;
  skills: string[];
  knowledge: string[];
  practical_test: string;
  study_resources: string[];
}

export interface QuizMeta {
  id: string;
  title: string;
  lesson_id: string | null;
  draw_count: number;
  pool_size: number;
  pass_mark_pct: number;
  cooldown_seconds: number;
  pools: { primary: number; retest_a: number; retest_b: number };
}

export interface ApprenticeshipDay {
  day: number;
  title: string;
  is_incident: boolean;
  severity?: string;
  task: string;
  why: string;
  rubric: string[];
}

export interface RpgScenario {
  id: string;
  tier: number;
  title: string;
  constraints: string[];
  prompt: string;
  options: string[];
  weak_area: string;
}

export interface SocraticTopicMeta {
  id: string;
  title: string;
  stepCount: number;
  firstQuestion: string;
}

export interface SkillStackItem {
  id: string;
  order: number;
  skill: string;
  synergy: string;
  free_path: string;
  paid_alt: string;
  proof_project: string;
}

export interface DisputeRecord {
  dispute_id: string;
  item_id: string;
  attempt_id: string;
  original_score: string;
  rationale: string;
  cited_source: string;
  status: string;
  created_at: string;
}

export interface AttemptRecord {
  attempt_id: string;
  quiz_id: string;
  pool_used: string;
  score_correct: number;
  score_total: number;
  score_pct: number;
  passed: number;
  missed_topics_json: string;
  created_at: string;
}

export interface BootstrapData {
  blueprintApproved: boolean;
  ollamaSettings: {
    endpoint: string;
    model: string;
    numCtx: number;
    cpuThreads: number;
  };
  rpgUnlockedTier: number;
  rpgScore: number;
  dbIntegrity: { ok: boolean; result: string };
  yamlValidation: {
    valid: boolean;
    checkedAt: string;
    fileReports: Array<{ file: string; valid: boolean; itemCount: number; errors: string[] }>;
    quizPoolChecks: Array<{ quizId: string; drawCount: number; totalQuestions: number; ratio: number; valid: boolean }>;
  };
  curriculum: {
    blueprint: {
      id: string;
      version: string;
      title: string;
      profile: Record<string, unknown>;
      ssd_budget_gb: { total_gb: number; allocations: SsdAllocation[] };
      ollama_guardrails: {
        endpoint_default: string;
        max_combined_ram_gb: number;
        reserved_for_labs_ram_gb: number;
        num_ctx_min: number;
        num_ctx_max: number;
        num_ctx_default: number;
        max_loaded_models: number;
        num_parallel: number;
        cpu_thread_cap: number;
        cores_reserved_for_labs: number;
        benchmark_command: string;
        recommended_models: OllamaModelSpec[];
      };
      phases: BlueprintPhase[];
    };
    resources: { version: string; resources: ResourceItem[] };
    lessons: { version: string; lessons: LessonItem[] };
    belts: { version: string; pass_mark_pct: number; belts: BeltItem[] };
    quizzesMeta: QuizMeta[];
    apprenticeship: { version: string; days: ApprenticeshipDay[] };
    rpgScenarios: RpgScenario[];
    socraticTopics: SocraticTopicMeta[];
    skillStack: SkillStackItem[];
  };
  progress: {
    belts: Array<{ belt_id: string; status: 'LOCKED' | 'OPEN' | 'PASSED'; best_score_pct: number; passed_at: string | null }>;
    lessons: Array<{ lesson_id: string; best_score_pct: number; passed: number; lab_verified: number; completed_at: string | null }>;
    attempts: AttemptRecord[];
    disputes: DisputeRecord[];
    submissions: Array<{
      sub_id: string;
      day_number: number;
      original_name: string | null;
      mime_ext: string | null;
      size_bytes: number;
      notes_text: string;
      rubric_checked_json: string;
      rubric_complete: number;
      ai_commentary: string | null;
      created_at: string;
    }>;
    rpgAttempts: Array<{ attempt_id: string; scenario_id: string; tier: number; passed: number; weak_area: string; created_at: string }>;
    socraticSessions: Array<{
      topic_id: string;
      step_index: number;
      stuck_count: number;
      hint_unlocked: number;
      completed: number;
      history_json: string;
    }>;
    remediationAcks: Array<{ quiz_id: string; topic: string; acknowledged_at: string }>;
    weakAreas: Array<{ topic: string; count: number }>;
  };
  portfolioFiles: Array<{ relPath: string; category: string; sizeBytes: number }>;
  offlineFiles: Array<{ relPath: string; sizeBytes: number }>;
}
