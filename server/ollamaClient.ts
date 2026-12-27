export interface OllamaSettings {
  endpoint: string;
  model: string;
  numCtx: number;
  cpuThreads: number;
}

export interface OllamaResponse {
  available: boolean;
  label: string;
  feedback: string | null;
  notice: string;
}

/** Strict loopback-only validation — prevents SSRF and guarantees zero outbound internet traffic. */
export function isLocalhostEndpoint(rawUrl: string): { ok: boolean; normalized?: string; error?: string } {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: 'Only http:// or https:// localhost endpoints are permitted.' };
    }
    const host = parsed.hostname.toLowerCase();
    const allowedHosts = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);
    if (!allowedHosts.has(host)) {
      return { ok: false, error: `External endpoint rejected (${host}). Only 127.0.0.1 or localhost is permitted.` };
    }
    const port = parsed.port || (parsed.protocol === 'https:' ? '443' : '11434');
    return { ok: true, normalized: `${parsed.protocol}//${host}:${port}` };
  } catch {
    return { ok: false, error: 'Invalid endpoint URL format.' };
  }
}

export async function checkOllamaStatus(settings: OllamaSettings): Promise<{
  available: boolean;
  models: string[];
  notice: string;
}> {
  const check = isLocalhostEndpoint(settings.endpoint);
  if (!check.ok || !check.normalized) {
    return { available: false, models: [], notice: check.error ?? 'Blocked non-localhost endpoint.' };
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1500);
  try {
    const resp = await fetch(`${check.normalized}/api/tags`, { signal: controller.signal });
    if (!resp.ok) {
      return {
        available: false,
        models: [],
        notice: 'Local Ollama returned a non-200 status. All lessons, quizzes, gating, and portfolio tools remain fully usable offline.',
      };
    }
    const data = (await resp.json()) as { models?: Array<{ name?: string }> };
    const models = (data.models ?? []).map((m) => m.name ?? '').filter(Boolean);
    return {
      available: true,
      models,
      notice: `Connected to localhost Ollama (${models.length} model(s) installed). AI output is strictly non-authoritative.`,
    };
  } catch {
    return {
      available: false,
      models: [],
      notice: 'Ollama is stopped or unreachable on 127.0.0.1. Core curriculum, deterministic scoring, SQLite progress, and portfolio tools operate normally without it.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Non-authoritative qualitative commentary only.
 * NEVER computes pass/fail scores, XP, belt status, or gating state.
 */
export async function requestAdvisoryFeedback(
  settings: OllamaSettings,
  promptContext: string,
  learnerSubmission: string
): Promise<OllamaResponse> {
  const check = isLocalhostEndpoint(settings.endpoint);
  if (!check.ok || !check.normalized) {
    return {
      available: false,
      label: 'AI feedback, verify it',
      feedback: null,
      notice: check.error ?? 'Blocked non-localhost endpoint.',
    };
  }
  const clampedCtx = Math.max(4096, Math.min(8192, settings.numCtx || 4096));
  const clampedThreads = Math.max(1, Math.min(16, settings.cpuThreads || 16));
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const resp = await fetch(`${check.normalized}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model: settings.model,
        stream: false,
        options: {
          num_ctx: clampedCtx,
          num_thread: clampedThreads,
          temperature: 0.2,
        },
        system:
          'You are a concise banking enterprise architecture mentor. Give qualitative critique in 3 short bullet points. Never assign numeric scores, pass/fail decisions, or belt unlocks.',
        prompt: `Context:\n${promptContext}\n\nLearner notes:\n${learnerSubmission.slice(0, 4000)}`,
      }),
    });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }
    const json = (await resp.json()) as { response?: string };
    return {
      available: true,
      label: 'AI feedback, verify it',
      feedback: (json.response ?? '').trim(),
      notice: 'Generated locally on 127.0.0.1. Non-authoritative — never alters scores or gating.',
    };
  } catch {
    return {
      available: false,
      label: 'AI feedback, verify it',
      feedback: null,
      notice: 'Local Ollama unavailable. Use the written binary rubric checklist above — grading and progress remain 100% functional.',
    };
  } finally {
    clearTimeout(timeout);
  }
}
