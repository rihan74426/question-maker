import type { PaperQuestion, QuestionPaper } from '../types';
import { createId } from '../utils/numbering';
import { ensureQuestionInvariants } from './questions';
import { syncLayoutWithQuestions } from './paperLayout';

export const PAPER_SCHEMA_VERSION = 2;

export type AITransactionOperation = 'generate' | 'prompt' | 'pattern' | 'ocr' | 'rewrite';

export interface AITransaction {
  id: string;
  paperId: string;
  baseRevisionId: number;
  operation: AITransactionOperation;
  startedAt: string;
}

export interface AITransactionConflict {
  tx: AITransaction;
  incomingQuestions: PaperQuestion[];
  replace: boolean;
  warnings: string[];
  latestRevisionId: number;
  reason: string;
}

export interface AITransactionResult {
  applied: boolean;
  paper: QuestionPaper;
  conflict: boolean;
  reason?: string;
}

export function getPaperRevision(paper: QuestionPaper): number {
  return typeof paper.revisionId === 'number' && Number.isFinite(paper.revisionId)
    ? paper.revisionId
    : 0;
}

export function bumpPaperRevision(paper: QuestionPaper, nowIso = new Date().toISOString()): QuestionPaper {
  return {
    ...paper,
    schemaVersion: PAPER_SCHEMA_VERSION,
    revisionId: getPaperRevision(paper) + 1,
    updatedAt: nowIso,
  };
}

export function cloneQuestionDeep(q: PaperQuestion): PaperQuestion {
  const prefix = q.kind === 'section' ? 'sec' : q.kind === 'passage' ? 'psg' : 'q';
  return {
    ...q,
    id: createId(prefix),
    options: q.options ? [...q.options] : undefined,
    statements: q.statements ? [...q.statements] : undefined,
    wordBank: q.wordBank ? [...q.wordBank] : undefined,
    parts: q.parts ? q.parts.map((p) => ({ ...p, id: createId('p') })) : undefined,
    subItems: q.subItems ? q.subItems.map((si) => ({ ...si, id: createId('si') })) : undefined,
    gridCells: q.gridCells ? [...q.gridCells] : undefined,
    tableHeaders: q.tableHeaders ? [...q.tableHeaders] : undefined,
    tableRows: q.tableRows ? q.tableRows.map((r) => [...r]) : undefined,
    drawings: q.drawings ? q.drawings.map((d) => ({ ...d, id: createId('dr') })) : undefined,
  };
}

export function insertQuestionAt(
  paper: QuestionPaper,
  question: PaperQuestion,
  insertIndex?: number
): QuestionPaper {
  const normalized = ensureQuestionInvariants(question);
  const next = [...paper.questions];
  if (typeof insertIndex === 'number' && insertIndex >= 0 && insertIndex <= next.length) {
    next.splice(insertIndex, 0, normalized);
  } else {
    next.push(normalized);
  }
  const insertedAfterId =
    typeof insertIndex === 'number' && insertIndex > 0 && insertIndex <= paper.questions.length
      ? paper.questions[insertIndex - 1]?.id
      : paper.questions[paper.questions.length - 1]?.id;
  const layout = syncLayoutWithQuestions(paper, next, { insertedAfterId });
  return bumpPaperRevision({ ...paper, questions: next, ...(layout ? { layout } : {}) });
}

export function updateQuestionById(
  paper: QuestionPaper,
  id: string,
  updater: Partial<PaperQuestion> | ((current: PaperQuestion) => PaperQuestion)
): QuestionPaper {
  let changed = false;
  const next = paper.questions.map((item) => {
    if (item.id !== id) return item;
    changed = true;
    const updated = typeof updater === 'function' ? updater(item) : { ...item, ...updater };
    return ensureQuestionInvariants(updated);
  });
  if (!changed) return paper;
  return bumpPaperRevision({ ...paper, questions: next });
}

export function deleteQuestionById(paper: QuestionPaper, id: string): QuestionPaper {
  const next = paper.questions.filter((item) => item.id !== id);
  if (next.length === paper.questions.length) return paper;
  const layout = syncLayoutWithQuestions(paper, next);
  return bumpPaperRevision({ ...paper, questions: next, ...(layout ? { layout } : {}) });
}

export function duplicateQuestionById(
  paper: QuestionPaper,
  id: string
): { paper: QuestionPaper; copy: PaperQuestion | null } {
  const idx = paper.questions.findIndex((q) => q.id === id);
  if (idx === -1) return { paper, copy: null };
  const copy = cloneQuestionDeep(paper.questions[idx]);
  const next = [...paper.questions];
  next.splice(idx + 1, 0, copy);
  const layout = syncLayoutWithQuestions(paper, next, { insertedAfterId: id });
  return { paper: bumpPaperRevision({ ...paper, questions: next, ...(layout ? { layout } : {}) }), copy };
}

export function moveQuestionIndex(
  paper: QuestionPaper,
  fromIdx: number,
  toIdx: number
): QuestionPaper {
  if (
    fromIdx < 0 ||
    fromIdx >= paper.questions.length ||
    toIdx < 0 ||
    toIdx >= paper.questions.length ||
    fromIdx === toIdx
  ) {
    return paper;
  }
  const next = [...paper.questions];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  const layout =
    paper.layout &&
    paper.layout.regions.length === 1 &&
    paper.layout.regions[0].mode === 'continuous'
      ? syncLayoutWithQuestions(paper, next)
      : paper.layout;
  return bumpPaperRevision({ ...paper, questions: next, ...(layout ? { layout } : {}) });
}

export function moveQuestionById(
  paper: QuestionPaper,
  questionId: string,
  dir: -1 | 1
): QuestionPaper {
  const idx = paper.questions.findIndex((q) => q.id === questionId);
  if (idx === -1) return paper;
  return moveQuestionIndex(paper, idx, idx + dir);
}

export function reorderQuestionTo(
  paper: QuestionPaper,
  fromId: string,
  toId: string,
  position: 'before' | 'after'
): QuestionPaper {
  if (fromId === toId) return paper;
  const fromIdx = paper.questions.findIndex((q) => q.id === fromId);
  const toIdx = paper.questions.findIndex((q) => q.id === toId);
  if (fromIdx === -1 || toIdx === -1) return paper;
  const next = [...paper.questions];
  const [moved] = next.splice(fromIdx, 1);
  const adjustedTo = fromIdx < toIdx ? toIdx - 1 : toIdx;
  const insertIdx = position === 'after' ? adjustedTo + 1 : adjustedTo;
  next.splice(Math.max(0, Math.min(next.length, insertIdx)), 0, moved);
  const layout =
    paper.layout &&
    paper.layout.regions.length === 1 &&
    paper.layout.regions[0].mode === 'continuous'
      ? syncLayoutWithQuestions(paper, next)
      : paper.layout;
  return bumpPaperRevision({ ...paper, questions: next, ...(layout ? { layout } : {}) });
}

export function setSectionRequiredCount(
  paper: QuestionPaper,
  sectionId: string,
  requiredCount?: number
): QuestionPaper {
  const safeVal =
    typeof requiredCount === 'number' && Number.isFinite(requiredCount) && requiredCount > 0
      ? Math.floor(requiredCount)
      : undefined;
  return updateQuestionById(paper, sectionId, { requiredCount: safeVal });
}

export function shuffleMcqOptions(
  question: PaperQuestion,
  rng: () => number = Math.random
): PaperQuestion {
  if (question.kind !== 'mcq' || !question.options || question.options.length < 2) {
    return question;
  }
  const hasAns =
    typeof question.answerIndex === 'number' &&
    question.answerIndex >= 0 &&
    question.answerIndex < question.options.length;
  const tagged = question.options.map((text, idx) => ({
    text,
    isAns: hasAns && idx === question.answerIndex,
  }));
  for (let i = tagged.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [tagged[i], tagged[j]] = [tagged[j], tagged[i]];
  }
  const nextAnsIdx = tagged.findIndex((t) => t.isAns);
  return {
    ...question,
    options: tagged.map((t) => t.text),
    answerIndex: hasAns && nextAnsIdx >= 0 ? nextAnsIdx : undefined,
  };
}

export function shufflePaperMcqOptions(
  paper: QuestionPaper,
  rng: () => number = Math.random
): QuestionPaper {
  const nextQuestions = paper.questions.map((q) => shuffleMcqOptions(q, rng));
  return bumpPaperRevision({ ...paper, questions: nextQuestions });
}

export function beginAITransaction(
  paper: QuestionPaper,
  operation: AITransactionOperation
): AITransaction {
  return {
    id: createId('aitx'),
    paperId: paper.id,
    baseRevisionId: getPaperRevision(paper),
    operation,
    startedAt: new Date().toISOString(),
  };
}

/**
 * Applies an AI generation result against the *latest* paper snapshot.
 * - Append always merges safely onto the latest revision so concurrent teacher edits are preserved.
 * - Replace detects when the paper changed while AI was running and returns a conflict instead
 *   of silently wiping newer manual edits, unless `forceReplace` is explicitly set.
 */
export function applyAITransaction(
  latestPaper: QuestionPaper,
  tx: AITransaction,
  incomingQuestions: PaperQuestion[],
  options: { replace: boolean; forceReplace?: boolean }
): AITransactionResult {
  if (latestPaper.id !== tx.paperId) {
    return {
      applied: false,
      paper: latestPaper,
      conflict: true,
      reason: 'paper_switched',
    };
  }

  const normalizedIncoming = incomingQuestions.map(ensureQuestionInvariants);
  const currentRev = getPaperRevision(latestPaper);

  if (options.replace && !options.forceReplace && currentRev !== tx.baseRevisionId) {
    return {
      applied: false,
      paper: latestPaper,
      conflict: true,
      reason: 'revision_conflict',
    };
  }

  const nextQuestions = options.replace
    ? normalizedIncoming
    : [...latestPaper.questions, ...normalizedIncoming];

  const nextLayout = options.replace
    ? paperLayoutResetOnReplace(latestPaper)
    : syncLayoutWithQuestions(latestPaper, nextQuestions);

  return {
    applied: true,
    conflict: false,
    paper: bumpPaperRevision({
      ...latestPaper,
      aiGenerated: true,
      questions: nextQuestions,
      ...(nextLayout !== undefined ? { layout: nextLayout } : {}),
    }),
  };
}

function paperLayoutResetOnReplace(paper: QuestionPaper): QuestionPaper['layout'] {
  return paper.layout ? undefined : undefined;
}

/**
 * Applies a single-question AI patch only if the target question still matches
 * the expected text snapshot (so manual edits during rewrite are never lost).
 */
export function applyQuestionAIPatch(
  latestPaper: QuestionPaper,
  tx: AITransaction,
  questionId: string,
  expectedOriginalText: string,
  nextQuestion: PaperQuestion
): AITransactionResult {
  if (latestPaper.id !== tx.paperId) {
    return { applied: false, paper: latestPaper, conflict: true, reason: 'paper_switched' };
  }
  const existing = latestPaper.questions.find((q) => q.id === questionId);
  if (!existing) {
    return { applied: false, paper: latestPaper, conflict: true, reason: 'question_deleted' };
  }
  if (existing.text !== expectedOriginalText) {
    return { applied: false, paper: latestPaper, conflict: true, reason: 'question_modified' };
  }
  return {
    applied: true,
    conflict: false,
    paper: updateQuestionById(latestPaper, questionId, () => nextQuestion),
  };
}
