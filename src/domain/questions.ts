import type { CQPart, DrawingItem, GroupSubItem, PaperQuestion } from '../types';

export type SectionQuestion = PaperQuestion & { kind: 'section' };
export type MCQQuestion = PaperQuestion & { kind: 'mcq'; options?: string[] };
export type CreativeQuestion = PaperQuestion & { kind: 'cq'; parts?: CQPart[] };
export type ShortAnswerQuestion = PaperQuestion & { kind: 'short' };
export type FillBlankQuestion = PaperQuestion & { kind: 'fill' };
export type MatchingTableQuestion = PaperQuestion & {
  kind: 'table';
  tableHeaders?: string[];
  tableRows?: string[][];
};
export type PassageQuestion = PaperQuestion & { kind: 'passage' };
export type GroupListQuestion = PaperQuestion & { kind: 'group'; subItems?: GroupSubItem[] };
export type GridQuestion = PaperQuestion & { kind: 'grid'; gridCells?: string[] };
export type DrawingQuestion = PaperQuestion & { kind: 'drawing'; drawings?: DrawingItem[] };
export type WritingQuestion = PaperQuestion & { kind: 'writing' };

export type TypedQuestion =
  | SectionQuestion
  | MCQQuestion
  | CreativeQuestion
  | ShortAnswerQuestion
  | FillBlankQuestion
  | MatchingTableQuestion
  | PassageQuestion
  | GroupListQuestion
  | GridQuestion
  | DrawingQuestion
  | WritingQuestion;

export interface QuestionValidationIssue {
  code:
    | 'empty_text'
    | 'mcq_options_count'
    | 'mcq_empty_option'
    | 'mcq_missing_answer'
    | 'cq_missing_parts'
    | 'cq_empty_part'
    | 'cq_marks_mismatch'
    | 'fill_missing_blank'
    | 'table_empty_rows'
    | 'table_col_mismatch'
    | 'negative_marks';
  severity: 'error' | 'warning';
  message: string;
}

export function isSectionQuestion(q: PaperQuestion): q is SectionQuestion {
  return q.kind === 'section';
}

export function isMCQQuestion(q: PaperQuestion): q is MCQQuestion {
  return q.kind === 'mcq';
}

export function isCreativeQuestion(q: PaperQuestion): q is CreativeQuestion {
  return q.kind === 'cq';
}

export function isShortAnswerQuestion(q: PaperQuestion): q is ShortAnswerQuestion {
  return q.kind === 'short';
}

export function isFillBlankQuestion(q: PaperQuestion): q is FillBlankQuestion {
  return q.kind === 'fill';
}

export function isMatchingTableQuestion(q: PaperQuestion): q is MatchingTableQuestion {
  return q.kind === 'table';
}

export function isPassageQuestion(q: PaperQuestion): q is PassageQuestion {
  return q.kind === 'passage';
}

export function isGroupListQuestion(q: PaperQuestion): q is GroupListQuestion {
  return q.kind === 'group';
}

export function isGridQuestion(q: PaperQuestion): q is GridQuestion {
  return q.kind === 'grid';
}

export function isDrawingQuestion(q: PaperQuestion): q is DrawingQuestion {
  return q.kind === 'drawing';
}

export function isWritingQuestion(q: PaperQuestion): q is WritingQuestion {
  return q.kind === 'writing';
}

export function asTypedQuestion(q: PaperQuestion): TypedQuestion {
  return q as TypedQuestion;
}

const BLANK_PATTERN = /_{2,}|＿{2,}|\[_{1,}\]|\(\s*\.\.\.\s*\)/;

export function validateTypedQuestion(q: PaperQuestion): QuestionValidationIssue[] {
  const issues: QuestionValidationIssue[] = [];
  const typed = asTypedQuestion(q);

  if (typed.kind !== 'section' && typed.kind !== 'passage' && typed.marks < 0) {
    issues.push({
      code: 'negative_marks',
      severity: 'error',
      message: 'Marks cannot be negative.',
    });
  }

  switch (typed.kind) {
    case 'section':
      if (!typed.text.trim()) {
        issues.push({
          code: 'empty_text',
          severity: 'warning',
          message: 'Section heading is empty.',
        });
      }
      break;
    case 'passage':
      if (!(typed.passageBody ?? '').trim() && !typed.text.trim()) {
        issues.push({
          code: 'empty_text',
          severity: 'warning',
          message: 'Passage text is empty.',
        });
      }
      break;
    case 'mcq': {
      if (!typed.text.trim()) {
        issues.push({ code: 'empty_text', severity: 'error', message: 'MCQ question text is empty.' });
      }
      const opts = typed.options ?? [];
      if (opts.length !== 4) {
        issues.push({
          code: 'mcq_options_count',
          severity: 'error',
          message: `MCQ must have 4 options (found ${opts.length}).`,
        });
      }
      if (opts.some((opt) => !opt.trim())) {
        issues.push({
          code: 'mcq_empty_option',
          severity: 'error',
          message: 'One or more MCQ options are blank.',
        });
      }
      const hasValidAnswer =
        typeof typed.answerIndex === 'number' &&
        typed.answerIndex >= 0 &&
        typed.answerIndex < opts.length &&
        opts.length > 0;
      if (!hasValidAnswer) {
        issues.push({
          code: 'mcq_missing_answer',
          severity: 'warning',
          message: 'MCQ has no valid answer key selected.',
        });
      }
      break;
    }
    case 'cq': {
      if (!typed.text.trim()) {
        issues.push({ code: 'empty_text', severity: 'error', message: 'CQ stimulus/stem is empty.' });
      }
      const parts = typed.parts ?? [];
      if (parts.length === 0) {
        issues.push({
          code: 'cq_missing_parts',
          severity: 'error',
          message: 'CQ must contain at least one sub-part.',
        });
      } else {
        if (parts.some((p) => !p.text.trim())) {
          issues.push({
            code: 'cq_empty_part',
            severity: 'error',
            message: 'One or more CQ sub-parts are blank.',
          });
        }
        const sum = Number(parts.reduce((acc, p) => acc + (Number(p.marks) || 0), 0).toFixed(2));
        if (typed.marks > 0 && Math.abs(sum - typed.marks) > 0.01) {
          issues.push({
            code: 'cq_marks_mismatch',
            severity: 'warning',
            message: `CQ part marks (${sum}) do not match question marks (${typed.marks}).`,
          });
        }
      }
      break;
    }
    case 'fill': {
      if (!typed.text.trim()) {
        issues.push({ code: 'empty_text', severity: 'error', message: 'Fill-in-the-blank text is empty.' });
      } else if (!BLANK_PATTERN.test(typed.text)) {
        issues.push({
          code: 'fill_missing_blank',
          severity: 'warning',
          message: 'Fill-in-the-blank question is missing a blank marker (___).',
        });
      }
      break;
    }
    case 'table': {
      if (!typed.text.trim()) {
        issues.push({ code: 'empty_text', severity: 'warning', message: 'Table question prompt is empty.' });
      }
      const headers = typed.tableHeaders ?? [];
      const rows = typed.tableRows ?? [];
      if (rows.length === 0) {
        issues.push({
          code: 'table_empty_rows',
          severity: 'error',
          message: 'Table has no rows.',
        });
      } else if (headers.length > 0 && rows.some((r) => r.length !== headers.length)) {
        issues.push({
          code: 'table_col_mismatch',
          severity: 'warning',
          message: 'Some table rows have a different number of columns than headers.',
        });
      }
      break;
    }
    case 'short':
    case 'group':
    case 'grid':
    case 'drawing':
    case 'writing':
      if (!typed.text.trim()) {
        issues.push({ code: 'empty_text', severity: 'warning', message: 'Question text is empty.' });
      }
      break;
  }

  return issues;
}

/**
 * Non-destructive normalization that enforces structural defaults without
 * fabricating content (never guesses answers or injects fake blanks).
 */
export function ensureQuestionInvariants(q: PaperQuestion): PaperQuestion {
  const safeMarks = Number.isFinite(q.marks) ? Math.max(0, q.marks) : 0;
  if (q.kind === 'section') {
    return {
      ...q,
      marks: 0,
      requiredCount:
        typeof q.requiredCount === 'number' && q.requiredCount > 0
          ? Math.floor(q.requiredCount)
          : undefined,
      compulsoryCount:
        typeof q.compulsoryCount === 'number' && q.compulsoryCount > 0
          ? Math.floor(q.compulsoryCount)
          : undefined,
    };
  }
  if (q.kind === 'mcq') {
    const opts = q.options ? [...q.options] : [];
    const validAns =
      typeof q.answerIndex === 'number' && q.answerIndex >= 0 && q.answerIndex < opts.length
        ? q.answerIndex
        : undefined;
    return {
      ...q,
      marks: safeMarks,
      options: opts,
      answerIndex: validAns,
    };
  }
  return {
    ...q,
    marks: safeMarks,
  };
}
