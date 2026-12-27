import { QuestionPaper } from '../types';
import { calculatePaperTotalMarks } from './storage';

export type QualityStatus = 'pass' | 'warn' | 'info';

export interface QualityCheckItem {
  id: 'count' | 'marks' | 'duplicates' | 'answers' | 'emptyText';
  status: QualityStatus;
  detail: string;
}

export interface PaperQualityReport {
  items: QualityCheckItem[];
  allPassed: boolean;
  totalMarks: number;
  questionCount: number;
  duplicateCount: number;
  missingAnswerCount: number;
}

function normalizeTextForDupCheck(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, ' ')
    .trim();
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
  const totalMarks = calculatePaperTotalMarks(paper);
  const targetMarks = paper.fullMarks || 0;

  // Duplicate detection on non-empty stems
  const seen = new Set<string>();
  let duplicateCount = 0;
  for (const q of realQuestions) {
    const key = normalizeTextForDupCheck(q.text);
    if (key.length < 6) continue;
    if (seen.has(key)) {
      duplicateCount += 1;
    } else {
      seen.add(key);
    }
  }

  // Missing answer key check for MCQs
  let missingAnswerCount = 0;
  for (const q of realQuestions) {
    if (q.kind !== 'mcq') continue;
    const opts = q.options ?? [];
    const idx = q.answerIndex ?? -1;
    if (idx < 0 || idx >= opts.length || !opts[idx]?.trim()) {
      missingAnswerCount += 1;
    }
  }

  // Blank wording check
  const emptyCount = realQuestions.filter((q) => {
    if (q.kind === 'grid' || q.kind === 'table' || q.kind === 'drawing' || q.kind === 'writing') {
      return false;
    }
    return !q.text.trim();
  }).length;

  const marksBalanced = targetMarks <= 0 || Math.abs(totalMarks - targetMarks) < 0.01;

  const items: QualityCheckItem[] = [
    {
      id: 'count',
      status: realQuestions.length > 0 ? 'pass' : 'info',
      detail: `${realQuestions.length}`,
    },
    {
      id: 'marks',
      status: realQuestions.length === 0 ? 'info' : marksBalanced ? 'pass' : 'warn',
      detail: targetMarks > 0 ? `${totalMarks}/${targetMarks}` : `${totalMarks}`,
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
      id: 'emptyText',
      status: emptyCount === 0 ? 'pass' : 'warn',
      detail: `${emptyCount}`,
    },
  ];

  const allPassed =
    realQuestions.length > 0 && items.every((item) => item.status === 'pass');

  return {
    items,
    allPassed,
    totalMarks,
    questionCount: realQuestions.length,
    duplicateCount,
    missingAnswerCount,
  };
}
