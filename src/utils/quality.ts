import { QuestionPaper } from '../types';
import { isPlaceholderMcqOption } from '../ai/contract';
import { calculatePaperMarksBreakdown } from './storage';

export type QualityStatus = 'pass' | 'warn' | 'info';

export type QualityCheckId =
  | 'count'
  | 'marks'
  | 'duplicates'
  | 'answers'
  | 'emptyText'
  | 'incompleteOptions'
  | 'incompleteParts'
  | 'missingBlanks'
  | 'malformedTables'
  | 'optionalRules'
  | 'uncertainOcr'
  | 'unbalancedMath';

export interface QualityCheckItem {
  id: QualityCheckId;
  status: QualityStatus;
  detail: string;
}

export interface QualityIssue {
  questionId?: string;
  checkId: QualityCheckId;
  message: string;
}

export interface PaperQualityReport {
  items: QualityCheckItem[];
  issues: QualityIssue[];
  allPassed: boolean;
  totalMarks: number;
  totalAvailableMarks: number;
  maxObtainableMarks: number;
  hasOptionalRules: boolean;
  questionCount: number;
  duplicateCount: number;
  missingAnswerCount: number;
  incompleteOptionCount: number;
  incompletePartCount: number;
  missingBlankCount: number;
  malformedTableCount: number;
  invalidOptionalRuleCount: number;
  uncertainOcrCount: number;
  unbalancedMathCount: number;
}

function normalizeTextForDupCheck(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, ' ')
    .trim();
}

function collectQuestionStrings(q: QuestionPaper['questions'][number]): string[] {
  const out: string[] = [];
  if (q.text) out.push(q.text);
  if (q.stem) out.push(q.stem);
  if (Array.isArray(q.options)) {
    for (const o of q.options) if (o) out.push(o);
  }
  if (Array.isArray(q.parts)) {
    for (const p of q.parts) if (p?.text) out.push(p.text);
  }
  if (Array.isArray(q.subItems)) {
    for (const s of q.subItems) if (s?.text) out.push(s.text);
  }
  if (Array.isArray(q.tableRows)) {
    for (const row of q.tableRows) {
      if (Array.isArray(row)) {
        for (const cell of row) if (cell) out.push(cell);
      }
    }
  }
  return out;
}

function hasUnbalancedDollarMath(text: string): boolean {
  const stripped = text.replace(/\\\$/g, '');
  const dollars = (stripped.match(/\$/g) || []).length;
  return dollars % 2 === 1;
}

/**
 * Honest automated structural checks for an exam paper.
 * Does NOT fabricate an AI academic accuracy score — strictly verifies
 * measurable properties and reminds the teacher to verify correctness.
 */
export function evaluatePaperQuality(paper: QuestionPaper): PaperQualityReport {
  const realQuestions = paper.questions.filter(
    (q) => q.kind !== 'section' && q.kind !== 'passage'
  );
  const breakdown = calculatePaperMarksBreakdown(paper);
  const totalMarks = breakdown.maxObtainableMarks;
  const targetMarks = paper.fullMarks || 0;
  const issues: QualityIssue[] = [];

  // Duplicate detection on non-empty stems
  const seen = new Set<string>();
  let duplicateCount = 0;
  for (const q of realQuestions) {
    const key = normalizeTextForDupCheck(q.text);
    if (key.length < 6) continue;
    if (seen.has(key)) {
      duplicateCount += 1;
      issues.push({
        questionId: q.id,
        checkId: 'duplicates',
        message: `Duplicate question wording: "${q.text.trim().slice(0, 60)}"`,
      });
    } else {
      seen.add(key);
    }
  }

  // MCQ answer key + option completeness checks (empty, duplicate, placeholder)
  let missingAnswerCount = 0;
  let incompleteOptionCount = 0;
  for (const q of realQuestions) {
    if (q.kind !== 'mcq') continue;
    const opts = q.options ?? [];
    const idx = q.answerIndex ?? -1;
    if (idx < 0 || idx >= opts.length || !opts[idx]?.trim()) {
      missingAnswerCount += 1;
      issues.push({
        questionId: q.id,
        checkId: 'answers',
        message: `MCQ is missing a valid answer key.`,
      });
    }
    const hasEmptyOpt = opts.length < 2 || opts.some((o) => !o.trim());
    const hasPlaceholderOpt = opts.some((o) => o.trim() && isPlaceholderMcqOption(o));
    const nonEmpty = opts.map((o) => o.trim().toLowerCase()).filter(Boolean);
    const hasDuplicateOpt = new Set(nonEmpty).size !== nonEmpty.length;
    if (hasEmptyOpt || hasPlaceholderOpt || hasDuplicateOpt) {
      incompleteOptionCount += 1;
      const reasons: string[] = [];
      if (hasEmptyOpt) reasons.push('empty option(s)');
      if (hasPlaceholderOpt) reasons.push('placeholder option(s)');
      if (hasDuplicateOpt) reasons.push('duplicate option(s)');
      issues.push({
        questionId: q.id,
        checkId: 'incompleteOptions',
        message: `MCQ has ${reasons.join(', ')}.`,
      });
    }
  }

  // CQ sub-parts completeness & part-marks sum match
  let incompletePartCount = 0;
  for (const q of realQuestions) {
    if (q.kind !== 'cq') continue;
    const parts = q.parts ?? [];
    if (parts.length === 0) {
      incompletePartCount += 1;
      issues.push({
        questionId: q.id,
        checkId: 'incompleteParts',
        message: `Creative question (CQ) has no sub-parts.`,
      });
      continue;
    }
    const hasEmptyPart = parts.some((p) => !p.text?.trim());
    const hasBadMark = parts.some((p) => !Number.isFinite(Number(p.marks)) || Number(p.marks) <= 0);
    if (hasEmptyPart || hasBadMark) {
      incompletePartCount += 1;
      issues.push({
        questionId: q.id,
        checkId: 'incompleteParts',
        message: `CQ has ${hasEmptyPart ? 'empty sub-question text' : 'invalid sub-question marks'}.`,
      });
    }
  }

  // Fill-in-the-blank marker check
  let missingBlankCount = 0;
  for (const q of realQuestions) {
    if (q.kind !== 'fill') continue;
    if (!/(_{2,}|\.{4,})/.test(q.text)) {
      missingBlankCount += 1;
      issues.push({
        questionId: q.id,
        checkId: 'missingBlanks',
        message: `Fill-in-the-blank is missing a blank marker (___).`,
      });
    }
  }

  // Table / matching row validity check
  let malformedTableCount = 0;
  for (const q of realQuestions) {
    if (q.kind !== 'table') continue;
    const headers = q.tableHeaders ?? [];
    const rows = q.tableRows ?? [];
    const colCount = headers.length;
    const hasInvalidRows =
      rows.length === 0 ||
      (colCount > 0 && rows.some((r) => !Array.isArray(r) || r.length !== colCount)) ||
      rows.every((r) => r.every((cell) => !cell?.trim()));
    if (hasInvalidRows) {
      malformedTableCount += 1;
      issues.push({
        questionId: q.id,
        checkId: 'malformedTables',
        message: `Table/matching question has missing or uneven rows.`,
      });
    }
  }

  // Optional section selection rule check
  let invalidOptionalRuleCount = 0;
  for (const sec of breakdown.sections) {
    if (sec.requiredCount === undefined) continue;
    if (sec.requiredCount <= 0 || sec.requiredCount > sec.suppliedCount) {
      invalidOptionalRuleCount += 1;
      issues.push({
        questionId: sec.sectionId === '__root__' ? undefined : sec.sectionId,
        checkId: 'optionalRules',
        message: `Section "${sec.title || 'Section'}" requires answering ${sec.requiredCount}, but only ${sec.suppliedCount} question(s) exist.`,
      });
    }
  }

  // Uncertain OCR marker ([??]) and unbalanced $LaTeX$ checks
  let uncertainOcrCount = 0;
  let unbalancedMathCount = 0;
  for (const q of realQuestions) {
    const texts = collectQuestionStrings(q);
    if (texts.some((t) => t.includes('[??]'))) {
      uncertainOcrCount += 1;
      issues.push({
        questionId: q.id,
        checkId: 'uncertainOcr',
        message: `Contains [??] uncertain text from a scanned photo — please verify.`,
      });
    }
    if (texts.some((t) => hasUnbalancedDollarMath(t))) {
      unbalancedMathCount += 1;
      issues.push({
        questionId: q.id,
        checkId: 'unbalancedMath',
        message: `Contains an unbalanced $ math formula delimiter.`,
      });
    }
  }

  // Blank wording check
  const emptyCount = realQuestions.filter((q) => {
    if (q.kind === 'grid' || q.kind === 'table' || q.kind === 'drawing' || q.kind === 'writing') {
      return false;
    }
    return !q.text.trim();
  }).length;
  if (emptyCount > 0) {
    issues.push({
      checkId: 'emptyText',
      message: `${emptyCount} question(s) have empty wording.`,
    });
  }

  const marksBalanced = targetMarks <= 0 || Math.abs(totalMarks - targetMarks) < 0.01;
  const marksDetail = targetMarks > 0
    ? breakdown.hasOptionalRules
      ? `${breakdown.maxObtainableMarks}/${targetMarks} (${breakdown.totalAvailableMarks} avail)`
      : `${totalMarks}/${targetMarks}`
    : breakdown.hasOptionalRules
    ? `${breakdown.maxObtainableMarks} (${breakdown.totalAvailableMarks} avail)`
    : `${totalMarks}`;

  const items: QualityCheckItem[] = [
    {
      id: 'count',
      status: realQuestions.length > 0 ? 'pass' : 'info',
      detail: `${realQuestions.length}`,
    },
    {
      id: 'marks',
      status: realQuestions.length === 0 ? 'info' : marksBalanced ? 'pass' : 'warn',
      detail: marksDetail,
    },
    {
      id: 'duplicates',
      status: duplicateCount === 0 ? 'pass' : 'warn',
      detail: `${duplicateCount}`,
    },
    {
      id: 'answers',
      status: missingAnswerCount === 0 ? 'pass' : 'warn',
      detail: `${missingAnswerCount}`,
    },
    {
      id: 'incompleteOptions',
      status: incompleteOptionCount === 0 ? 'pass' : 'warn',
      detail: `${incompleteOptionCount}`,
    },
    {
      id: 'incompleteParts',
      status: incompletePartCount === 0 ? 'pass' : 'warn',
      detail: `${incompletePartCount}`,
    },
    {
      id: 'missingBlanks',
      status: missingBlankCount === 0 ? 'pass' : 'warn',
      detail: `${missingBlankCount}`,
    },
    {
      id: 'emptyText',
      status: emptyCount === 0 ? 'pass' : 'warn',
      detail: `${emptyCount}`,
    },
  ];
  if (malformedTableCount > 0) {
    items.push({
      id: 'malformedTables',
      status: 'warn',
      detail: `${malformedTableCount}`,
    });
  }
  if (invalidOptionalRuleCount > 0) {
    items.push({
      id: 'optionalRules',
      status: 'warn',
      detail: `${invalidOptionalRuleCount}`,
    });
  }
  if (uncertainOcrCount > 0) {
    items.push({
      id: 'uncertainOcr',
      status: 'warn',
      detail: `${uncertainOcrCount}`,
    });
  }
  if (unbalancedMathCount > 0) {
    items.push({
      id: 'unbalancedMath',
      status: 'warn',
      detail: `${unbalancedMathCount}`,
    });
  }

  const allPassed =
    realQuestions.length > 0 && items.every((item) => item.status === 'pass');

  return {
    items,
    issues,
    allPassed,
    totalMarks,
    totalAvailableMarks: breakdown.totalAvailableMarks,
    maxObtainableMarks: breakdown.maxObtainableMarks,
    hasOptionalRules: breakdown.hasOptionalRules,
    questionCount: realQuestions.length,
    duplicateCount,
    missingAnswerCount,
    incompleteOptionCount,
    incompletePartCount,
    missingBlankCount,
    malformedTableCount,
    invalidOptionalRuleCount,
    uncertainOcrCount,
    unbalancedMathCount,
  };
}
