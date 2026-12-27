import fs from 'fs';
import path from 'path';
import YAML from 'yaml';
import { z } from 'zod';

const BlueprintSchema = z.object({
  schema_version: z.string(),
  id: z.string(),
  version: z.string(),
  title: z.string(),
  profile: z.record(z.string(), z.unknown()),
  ssd_budget_gb: z.object({
    total_gb: z.number().positive(),
    allocations: z.array(
      z.object({
        category: z.string(),
        cap_gb: z.number().positive(),
        notes: z.string(),
      })
    ),
  }),
  ollama_guardrails: z.object({
    endpoint_default: z.string(),
    max_combined_ram_gb: z.number().max(16),
    reserved_for_labs_ram_gb: z.number().min(48),
    num_ctx_min: z.number(),
    num_ctx_max: z.number(),
    num_ctx_default: z.number(),
    max_loaded_models: z.literal(1),
    num_parallel: z.literal(1),
    cpu_thread_cap: z.number().positive(),
    cores_reserved_for_labs: z.number().positive(),
    benchmark_command: z.string(),
    recommended_models: z.array(
      z.object({
        tag: z.string(),
        family: z.string(),
        disk_gb: z.number(),
        license: z.string(),
        ram_weights_gb: z.number(),
        ram_kv_cache_gb: z.number(),
        ram_app_overhead_gb: z.number(),
        estimated_total_ram_gb: z.number().max(16),
        cpu_latency_note: z.string(),
        status: z.string(),
        last_checked: z.string(),
      })
    ),
  }),
  phases: z.array(
    z.object({
      id: z.string(),
      number: z.number(),
      title: z.string(),
      duration_months: z.string(),
      total_hours: z.number(),
      lab_hours: z.number(),
      lesson_count: z.number(),
      goal: z.string(),
      topics: z.array(z.string()),
      free_resources: z.array(z.string()),
      paid_option_with_free_alt: z.array(z.object({ paid: z.string(), free_alt: z.string() })),
      practice_tasks: z.array(z.string()),
      milestone: z.string(),
      certifications: z.array(
        z.object({
          name: z.string(),
          paid_cost: z.string(),
          free_equivalent: z.string(),
          status: z.string(),
        })
      ),
    })
  ),
});

const ResourcesSchema = z.object({
  schema_version: z.string(),
  version: z.string(),
  resources: z.array(
    z.object({
      id: z.string(),
      phase: z.string(),
      category: z.string(),
      title: z.string(),
      url: z.string(),
      use: z.string(),
      level: z.string(),
      why_trustworthy: z.string(),
      cost: z.string(),
      free_alternative: z.string(),
      last_checked: z.string(),
      status: z.enum(['Verified', '[UNVERIFIED]']),
      underrated: z.boolean(),
    })
  ),
});

const LessonSchema = z.object({
  schema_version: z.string(),
  version: z.string(),
  lessons: z.array(
    z.object({
      id: z.string(),
      belt: z.string(),
      phase: z.string(),
      version: z.string(),
      title: z.string(),
      duration_minutes: z.number(),
      lab_minutes: z.number(),
      official_source: z.string(),
      source_status: z.enum(['Verified', '[UNVERIFIED]']),
      objective: z.string(),
      explanation: z.string(),
      isolation_note: z.string(),
      dry_run_command: z.string(),
      lab_commands: z.array(z.object({ step: z.number(), label: z.string(), cmd: z.string() })),
      expected_result: z.string(),
      verification_command: z.string(),
      verification_expect: z.string(),
      rollback_command: z.string(),
      injected_mistake: z.object({
        title: z.string(),
        snippet: z.string(),
        symptom: z.string(),
        diagnosis_prompt: z.string(),
        solution: z.string(),
      }),
      quiz_id: z.string(),
    })
  ),
});

const BeltsSchema = z.object({
  schema_version: z.string(),
  version: z.string(),
  pass_mark_pct: z.number(),
  belts: z.array(
    z.object({
      id: z.string(),
      order: z.number(),
      name: z.string(),
      subtitle: z.string(),
      phase: z.string(),
      pass_mark_pct: z.number(),
      exam_quiz_id: z.string().nullable(),
      skills: z.array(z.string()),
      knowledge: z.array(z.string()),
      practical_test: z.string(),
      study_resources: z.array(z.string()),
    })
  ),
});

const QuestionSchema = z.object({
  id: z.string(),
  pool: z.enum(['primary', 'retest_a', 'retest_b']),
  topic: z.string(),
  prompt: z.string(),
  options: z.array(z.string()).min(2),
  correct_index: z.number().int().nonnegative(),
  explanation: z.string(),
});

const QuizzesSchema = z.object({
  schema_version: z.string(),
  version: z.string(),
  quizzes: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      lesson_id: z.string().nullable(),
      draw_count: z.number().int().positive(),
      pass_mark_pct: z.number().int().min(1).max(100),
      cooldown_seconds: z.number().int().nonnegative(),
      questions: z.array(QuestionSchema),
    })
  ),
});

const ApprenticeshipSchema = z.object({
  schema_version: z.string(),
  version: z.string(),
  days: z.array(
    z.object({
      day: z.number().int().min(1).max(30),
      title: z.string(),
      is_incident: z.boolean(),
      severity: z.string().optional(),
      task: z.string(),
      why: z.string(),
      rubric: z.array(z.string()).min(1),
    })
  ),
});

const RpgSocraticSkillsSchema = z.object({
  schema_version: z.string(),
  version: z.string(),
  rpg_scenarios: z.array(
    z.object({
      id: z.string(),
      tier: z.number().int().positive(),
      title: z.string(),
      constraints: z.array(z.string()),
      prompt: z.string(),
      options: z.array(z.string()).min(2),
      correct_index: z.number().int().nonnegative(),
      missed_guidance: z.string(),
      weak_area: z.string(),
    })
  ),
  socratic_topics: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      steps: z.array(
        z.object({
          question: z.string(),
          expected_keywords: z.array(z.string()),
          probe: z.string(),
        })
      ),
      hint_after_two_stuck: z.string(),
      core_summary: z.string(),
    })
  ),
  skill_stack: z.array(
    z.object({
      id: z.string(),
      order: z.number().int().positive(),
      skill: z.string(),
      synergy: z.string(),
      free_path: z.string(),
      paid_alt: z.string(),
      proof_project: z.string(),
    })
  ),
});

export interface LoadedCurriculum {
  blueprint: z.infer<typeof BlueprintSchema>;
  resources: z.infer<typeof ResourcesSchema>;
  lessons: z.infer<typeof LessonSchema>;
  belts: z.infer<typeof BeltsSchema>;
  quizzes: z.infer<typeof QuizzesSchema>;
  apprenticeship: z.infer<typeof ApprenticeshipSchema>;
  extras: z.infer<typeof RpgSocraticSkillsSchema>;
  validationReport: {
    valid: boolean;
    checkedAt: string;
    fileReports: Array<{ file: string; valid: boolean; itemCount: number; errors: string[] }>;
    quizPoolChecks: Array<{ quizId: string; drawCount: number; totalQuestions: number; ratio: number; valid: boolean }>;
  };
}

function parseYamlFile<T>(
  contentDir: string,
  filename: string,
  schema: z.ZodType<T>,
  fileReports: Array<{ file: string; valid: boolean; itemCount: number; errors: string[] }>
): T {
  const fullPath = path.join(contentDir, filename);
  if (!fs.existsSync(fullPath)) {
    const err = `Missing YAML file: content/${filename}`;
    fileReports.push({ file: filename, valid: false, itemCount: 0, errors: [err] });
    throw new Error(err);
  }
  const raw = fs.readFileSync(fullPath, 'utf-8');
  let parsed: unknown;
  try {
    parsed = YAML.parse(raw);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    fileReports.push({ file: filename, valid: false, itemCount: 0, errors: [`YAML syntax error: ${msg}`] });
    throw new Error(`${filename}: ${msg}`);
  }
  const result = schema.safeParse(parsed);
  if (!result.success) {
    const errs = result.error.issues.map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`);
    fileReports.push({ file: filename, valid: false, itemCount: 0, errors: errs });
    throw new Error(`Schema validation failed in ${filename}:\n${errs.join('\n')}`);
  }
  return result.data;
}

export function loadAndValidateCurriculum(contentDir: string): LoadedCurriculum {
  const fileReports: Array<{ file: string; valid: boolean; itemCount: number; errors: string[] }> = [];

  const blueprint = parseYamlFile(contentDir, 'blueprint.yaml', BlueprintSchema, fileReports);
  fileReports.push({ file: 'blueprint.yaml', valid: true, itemCount: blueprint.phases.length, errors: [] });

  const resources = parseYamlFile(contentDir, 'resources.yaml', ResourcesSchema, fileReports);
  fileReports.push({ file: 'resources.yaml', valid: true, itemCount: resources.resources.length, errors: [] });

  const lessons = parseYamlFile(contentDir, 'lessons.yaml', LessonSchema, fileReports);
  fileReports.push({ file: 'lessons.yaml', valid: true, itemCount: lessons.lessons.length, errors: [] });

  const belts = parseYamlFile(contentDir, 'belts.yaml', BeltsSchema, fileReports);
  fileReports.push({ file: 'belts.yaml', valid: true, itemCount: belts.belts.length, errors: [] });

  const quizzes = parseYamlFile(contentDir, 'quizzes.yaml', QuizzesSchema, fileReports);
  const quizErrors: string[] = [];
  const quizPoolChecks: Array<{ quizId: string; drawCount: number; totalQuestions: number; ratio: number; valid: boolean }> = [];
  const seenQuestionIds = new Set<string>();

  for (const qz of quizzes.quizzes) {
    const poolCount = qz.questions.length;
    const okRatio = poolCount >= qz.draw_count * 3;
    quizPoolChecks.push({
      quizId: qz.id,
      drawCount: qz.draw_count,
      totalQuestions: poolCount,
      ratio: Number((poolCount / qz.draw_count).toFixed(2)),
      valid: okRatio,
    });
    if (!okRatio) {
      quizErrors.push(`${qz.id}: requires >= ${qz.draw_count * 3} questions (3x draw), found ${poolCount}`);
    }
    for (const q of qz.questions) {
      if (seenQuestionIds.has(q.id)) {
        quizErrors.push(`${qz.id}: duplicate immutable question ID '${q.id}'`);
      }
      seenQuestionIds.add(q.id);
      if (q.correct_index >= q.options.length) {
        quizErrors.push(`${qz.id}/${q.id}: correct_index ${q.correct_index} out of bounds`);
      }
    }
  }
  fileReports.push({
    file: 'quizzes.yaml',
    valid: quizErrors.length === 0,
    itemCount: quizzes.quizzes.reduce((acc, q) => acc + q.questions.length, 0),
    errors: quizErrors,
  });
  if (quizErrors.length > 0) {
    throw new Error(`Quiz integrity errors:\n${quizErrors.join('\n')}`);
  }

  const apprenticeship = parseYamlFile(contentDir, 'apprenticeship.yaml', ApprenticeshipSchema, fileReports);
  fileReports.push({ file: 'apprenticeship.yaml', valid: true, itemCount: apprenticeship.days.length, errors: [] });

  const extras = parseYamlFile(contentDir, 'rpg_socratic_skills.yaml', RpgSocraticSkillsSchema, fileReports);
  fileReports.push({
    file: 'rpg_socratic_skills.yaml',
    valid: true,
    itemCount: extras.rpg_scenarios.length + extras.socratic_topics.length + extras.skill_stack.length,
    errors: [],
  });

  return {
    blueprint,
    resources,
    lessons,
    belts,
    quizzes,
    apprenticeship,
    extras,
    validationReport: {
      valid: fileReports.every((r) => r.valid),
      checkedAt: new Date().toISOString(),
      fileReports,
      quizPoolChecks,
    },
  };
}
