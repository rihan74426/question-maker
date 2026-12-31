import type { PaperLang, PaperPurpose, PaperQuestion, QuestionPaper } from '../types';
import { createId } from '../utils/numbering';
import { getPaperRevision } from '../domain/paperEngine';
import { resolvePaperLayout } from '../domain/paperLayout';

export type AIScope = 'paper' | 'region' | 'question';

export type AIErrorCode =
  | 'rate_limited'
  | 'timeout'
  | 'aborted'
  | 'no_key'
  | 'invalid_output'
  | 'network'
  | 'revision_conflict'
  | 'unknown';

export interface AIContext {
  requestId: string;
  paperId: string;
  baseRevision: number;
  scope: AIScope;
  targetIds: string[];
  subject: string;
  className: string;
  topic?: string;
  language: PaperLang;
  purpose: PaperPurpose;
  prompt: string;
  selectedQuestions: Array<Pick<PaperQuestion, 'id' | 'kind' | 'text' | 'marks' | 'options' | 'answerIndex'>>;
}

const MAX_PROMPT_LENGTH = 4000;
const MAX_SELECTED_QUESTIONS = 25;

/**
 * Resolves the minimal, sanitized context payload for any contextual AI request
 * ('paper' | 'region' | 'question') so prompts stay small, deterministic,
 * and tied to a specific baseRevision for safe atomic patch application.
 */
export function buildAIContext(
  paper: QuestionPaper,
  options: {
    scope: AIScope;
    targetIds?: string[];
    topic?: string;
    prompt: string;
  }
): AIContext {
  const sanitizedPrompt = String(options.prompt ?? '').trim().slice(0, MAX_PROMPT_LENGTH);
  const rawTargets = Array.isArray(options.targetIds)
    ? Array.from(new Set(options.targetIds.filter(Boolean)))
    : [];

  let resolvedIds: string[] = [];
  if (options.scope === 'question') {
    const validSet = new Set(paper.questions.map((q) => q.id));
    resolvedIds = rawTargets.filter((id) => validSet.has(id)).slice(0, MAX_SELECTED_QUESTIONS);
  } else if (options.scope === 'region') {
    const layout = resolvePaperLayout(paper);
    const region = layout.regions.find((r) => rawTargets.includes(r.id)) ?? layout.regions[0];
    if (region) {
      resolvedIds =
        region.mode === 'continuous'
          ? (region.continuousQuestionIds ?? []).slice(0, MAX_SELECTED_QUESTIONS)
          : region.columns.flatMap((c) => c.questionIds).slice(0, MAX_SELECTED_QUESTIONS);
    }
  } else {
    resolvedIds = paper.questions.map((q) => q.id).slice(0, MAX_SELECTED_QUESTIONS);
  }

  const targetSet = new Set(resolvedIds);
  const selectedQuestions = paper.questions
    .filter((q) => targetSet.has(q.id))
    .slice(0, MAX_SELECTED_QUESTIONS)
    .map((q) => ({
      id: q.id,
      kind: q.kind,
      text: q.text.slice(0, 1200),
      marks: q.marks,
      ...(q.options ? { options: q.options.slice(0, 6).map((o) => o.slice(0, 300)) } : {}),
      ...(typeof q.answerIndex === 'number' ? { answerIndex: q.answerIndex } : {}),
    }));

  return {
    requestId: createId('aireq'),
    paperId: paper.id,
    baseRevision: getPaperRevision(paper),
    scope: options.scope,
    targetIds: resolvedIds,
    subject: paper.subject.slice(0, 120),
    className: paper.className.slice(0, 120),
    ...(options.topic ? { topic: options.topic.trim().slice(0, 240) } : {}),
    language: paper.settings.paperLang,
    purpose: paper.settings.paperPurpose ?? 'question-paper',
    prompt: sanitizedPrompt,
    selectedQuestions,
  };
}

/**
 * Classifies AI runtime errors into sanitized, user-friendly categories without
 * exposing provider keys, stack traces, or raw internal headers.
 */
export function classifyAIError(err: unknown): {
  code: AIErrorCode;
  retryable: boolean;
  userMessage: string;
} {
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
      ? err
      : '';
  const name = err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name || '') : '';
  const lower = msg.toLowerCase();

  if (name === 'AbortError' || lower.includes('aborted') || lower.includes('cancelled')) {
    return {
      code: 'aborted',
      retryable: true,
      userMessage: 'Request cancelled.',
    };
  }
  if (lower.includes('429') || lower.includes('rate') || lower.includes('busy')) {
    return {
      code: 'rate_limited',
      retryable: true,
      userMessage: 'The AI service is temporarily rate-limited. Please try again shortly.',
    };
  }
  if (lower.includes('timeout') || lower.includes('timed out') || lower.includes('deadline')) {
    return {
      code: 'timeout',
      retryable: true,
      userMessage: 'The AI request took too long and timed out. Please try again.',
    };
  }
  if (lower.includes('api key') || lower.includes('unauthorized') || lower.includes('401') || lower.includes('no key')) {
    return {
      code: 'no_key',
      retryable: false,
      userMessage: 'AI provider key is missing or invalid. Check AI settings or use the free option.',
    };
  }
  if (lower.includes('json') || lower.includes('schema') || lower.includes('invalid output') || lower.includes('parse')) {
    return {
      code: 'invalid_output',
      retryable: true,
      userMessage: 'AI returned an incomplete answer. Your paper was not modified.',
    };
  }
  if (lower.includes('revision') || lower.includes('conflict')) {
    return {
      code: 'revision_conflict',
      retryable: false,
      userMessage: 'The paper changed while AI was running. Review before applying changes.',
    };
  }
  if (lower.includes('network') || lower.includes('fetch') || lower.includes('offline')) {
    return {
      code: 'network',
      retryable: true,
      userMessage: 'Network error while reaching the AI service. Check your connection and retry.',
    };
  }
  return {
    code: 'unknown',
    retryable: true,
    userMessage: 'Could not complete the AI request. Your paper was not modified.',
  };
}
