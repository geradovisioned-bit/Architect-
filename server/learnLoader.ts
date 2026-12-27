import fs from 'fs';
import path from 'path';
import YAML from 'yaml';
import { z } from 'zod';

export const LearnStatusEnum = z.enum(['missing', 'draft', 'reviewed', 'lab-tested']);

const ManifestSchema = z.object({
  schema_version: z.string(),
  version: z.string(),
  total_planned_hours: z.number().positive(),
  integrated_practice_hours: z.number().nonnegative(),
  topics: z.array(
    z.object({
      id: z.string().min(1),
      phase: z.string().min(1),
      belt: z.string().min(1),
      module: z.string().min(1),
      title: z.string().min(1),
      estimated_hours: z.number().positive(),
      lab_hours: z.number().nonnegative(),
      status: LearnStatusEnum,
      version: z.string().nullable(),
      content_file: z.string().nullable(),
      legacy_lesson_id: z.string().nullable(),
    })
  ),
});

const GlossarySchema = z.object({
  schema_version: z.string(),
  version: z.string(),
  terms: z.array(
    z.object({
      id: z.string().min(1),
      term: z.string().min(1),
      short_definition: z.string().min(1),
      example: z.string().min(1),
      first_topic: z.string().min(1),
    })
  ),
});

const LearnPracticeQuestionSchema = z.object({
  id: z.string().min(1),
  pool: z.enum(['primary', 'retest']),
  kind: z.enum(['recall', 'scenario', 'troubleshooting']),
  topic: z.string().min(1),
  prompt: z.string().min(1),
  options: z.array(z.string().min(1)).min(2),
  correct_index: z.number().int().nonnegative(),
  explanation: z.string().min(1),
});

export const LearnTopicSchema = z.object({
  schema_version: z.string(),
  id: z.string().min(1),
  version: z.string().min(1),
  phase: z.string().min(1),
  belt: z.string().min(1),
  module: z.string().min(1),
  title: z.string().min(1),
  status: z.enum(['draft', 'reviewed', 'lab-tested']),
  last_updated: z.string().min(1),
  estimated_hours: z.number().positive(),
  lab_hours: z.number().nonnegative(),
  pass_mark_pct: z.number().int().min(1).max(100),
  explanation: z.object({
    objective: z.string().min(1),
    prerequisites: z.array(z.string().min(1)).min(1),
    why_bank_cares: z.string().min(1),
    concepts: z.array(z.object({ heading: z.string().min(1), body: z.string().min(1) })).min(1),
    worked_example: z.object({
      title: z.string().min(1),
      scenario: z.string().min(1),
      steps: z.array(z.string().min(1)).min(1),
    }),
    diagram_path: z.string().min(1),
    diagram_caption: z.string().min(1),
    common_mistakes: z.array(z.string().min(1)).min(1),
    key_terms: z.array(z.string().min(1)).min(1),
    summary: z.array(z.string().min(1)).min(1),
    sources: z
      .array(
        z.object({
          title: z.string().min(1),
          url: z.string().min(1),
          status: z.enum(['Verified', '[UNVERIFIED]']),
          cost: z.string().min(1),
        })
      )
      .min(1),
  }),
  lab_guide: z.object({
    purpose: z.string().min(1),
    time_needed: z.string().min(1),
    environment: z.object({
      hardware: z.string().min(1),
      software: z.array(z.string().min(1)).min(1),
    }),
    isolation_warning: z.string().min(1),
    setup: z.array(z.string().min(1)).min(1),
    steps: z
      .array(
        z.object({
          step: z.number().int().positive(),
          title: z.string().min(1),
          command: z.string().min(1),
          expected_output: z.string().min(1),
        })
      )
      .min(1),
    verification: z.object({
      command: z.string().min(1),
      expected_output: z.string().min(1),
    }),
    rollback: z.object({
      command: z.string().min(1),
      note: z.string().min(1),
    }),
    injected_fault: z.object({
      title: z.string().min(1),
      broken_snippet: z.string().min(1),
      symptom: z.string().min(1),
      diagnosis_prompt: z.string().min(1),
      fix: z.string().min(1),
    }),
  }),
  practical: z.object({
    title: z.string().min(1),
    brief: z.string().min(1),
    constraints: z.array(z.string().min(1)).min(1),
    deliverables: z.array(z.string().min(1)).min(1),
    rubric: z.array(z.object({ criterion: z.string().min(1), points: z.number().int().positive() })).min(1),
    model_answer: z.string().min(1),
  }),
  practice: z.object({
    draw_count: z.number().int().min(10),
    pass_mark_pct: z.number().int().min(1).max(100),
    questions: z.array(LearnPracticeQuestionSchema).min(20),
  }),
});

export type LearnManifest = z.infer<typeof ManifestSchema>;
export type LearnGlossary = z.infer<typeof GlossarySchema>;
export type LearnTopic = z.infer<typeof LearnTopicSchema>;

export interface LoadedLearnContent {
  learnDir: string;
  diagramsDir: string;
  manifest: LearnManifest;
  glossary: LearnGlossary;
  topics: Map<string, LearnTopic>;
  validationErrors: string[];
}

export function loadAndValidateLearnContent(contentDir: string): LoadedLearnContent {
  const learnDir = path.join(contentDir, 'learn');
  const diagramsDir = path.join(learnDir, 'diagrams');
  const errors: string[] = [];

  const readYaml = <T>(relPath: string, schema: z.ZodType<T>): T => {
    const full = path.resolve(learnDir, relPath);
    if (!full.startsWith(learnDir + path.sep) || !fs.existsSync(full)) {
      throw new Error(`Missing Learn YAML file: content/learn/${relPath}`);
    }
    const parsed = YAML.parse(fs.readFileSync(full, 'utf-8'));
    const res = schema.safeParse(parsed);
    if (!res.success) {
      const msg = res.error.issues.map((i) => `${relPath}:${i.path.join('.')}: ${i.message}`).join('\n');
      throw new Error(`Learn YAML validation failed:\n${msg}`);
    }
    return res.data;
  };

  const manifest = readYaml('manifest.yaml', ManifestSchema);
  const glossary = readYaml('glossary.yaml', GlossarySchema);
  const topics = new Map<string, LearnTopic>();
  const seenIds = new Set<string>();
  const seenQuestionIds = new Set<string>();

  for (const entry of manifest.topics) {
    if (seenIds.has(entry.id)) {
      errors.push(`manifest.yaml: duplicate topic ID '${entry.id}'`);
      continue;
    }
    seenIds.add(entry.id);

    if (entry.status === 'missing') continue;
    if (!entry.content_file) {
      errors.push(`manifest.yaml: topic '${entry.id}' has status '${entry.status}' but no content_file`);
      continue;
    }

    const topic = readYaml(entry.content_file, LearnTopicSchema);
    if (topic.id !== entry.id) {
      errors.push(`${entry.content_file}: id '${topic.id}' does not match manifest '${entry.id}'`);
    }

    const rubricTotal = topic.practical.rubric.reduce((s, r) => s + r.points, 0);
    if (rubricTotal !== 100) {
      errors.push(`${entry.content_file}: practical.rubric must sum to 100 (found ${rubricTotal})`);
    }

    const primaryCount = topic.practice.questions.filter((q) => q.pool === 'primary').length;
    const retestCount = topic.practice.questions.filter((q) => q.pool === 'retest').length;
    if (primaryCount < 10) {
      errors.push(`${entry.content_file}: requires >= 10 primary practice questions (found ${primaryCount})`);
    }
    if (retestCount < 10) {
      errors.push(`${entry.content_file}: requires >= 10 retest practice questions (found ${retestCount})`);
    }

    for (const q of topic.practice.questions) {
      if (seenQuestionIds.has(q.id)) {
        errors.push(`${entry.content_file}: duplicate practice question ID '${q.id}'`);
      }
      seenQuestionIds.add(q.id);
      if (q.correct_index >= q.options.length) {
        errors.push(`${entry.content_file}/${q.id}: correct_index ${q.correct_index} out of bounds`);
      }
    }

    const diagResolved = path.resolve(learnDir, topic.explanation.diagram_path);
    if (!diagResolved.startsWith(diagramsDir + path.sep) || !fs.existsSync(diagResolved)) {
      errors.push(`${entry.content_file}: missing diagram file '${topic.explanation.diagram_path}'`);
    }

    topics.set(topic.id, topic);
  }

  if (errors.length > 0) {
    throw new Error(`Learn content integrity errors:\n${errors.join('\n')}`);
  }

  return {
    learnDir,
    diagramsDir,
    manifest,
    glossary,
    topics,
    validationErrors: errors,
  };
}
