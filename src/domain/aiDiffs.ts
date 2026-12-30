import type { PaperQuestion } from '../types';

export interface QuestionDiffField {
  field: 'text' | 'options' | 'answerIndex' | 'parts' | 'answerText' | 'marks' | 'passageBody' | 'subItems' | 'tableRows';
  before: string;
  after: string;
}

export interface PendingQuestionAIDiff {
  questionId: string;
  actionLabel: string;
  original: PaperQuestion;
  proposedPatch: Partial<PaperQuestion>;
  changes: QuestionDiffField[];
}

function summarizeOptions(options?: string[]): string {
  if (!options || options.length === 0) return '—';
  return options.map((opt, idx) => `${idx + 1}) ${opt}`).join(' | ');
}

function summarizeParts(parts?: PaperQuestion['parts']): string {
  if (!parts || parts.length === 0) return '—';
  return parts.map((p) => `(${p.label}) ${p.text} [${p.marks}]`).join(' · ');
}

export function computeQuestionDiff(
  original: PaperQuestion,
  patch: Partial<PaperQuestion>
): QuestionDiffField[] {
  const changes: QuestionDiffField[] = [];

  if (patch.text !== undefined && patch.text.trim() !== original.text.trim()) {
    changes.push({ field: 'text', before: original.text || '—', after: patch.text || '—' });
  }
  if (patch.marks !== undefined && Number(patch.marks) !== Number(original.marks)) {
    changes.push({
      field: 'marks',
      before: String(original.marks),
      after: String(patch.marks),
    });
  }
  if (
    patch.options !== undefined &&
    JSON.stringify(patch.options) !== JSON.stringify(original.options ?? [])
  ) {
    changes.push({
      field: 'options',
      before: summarizeOptions(original.options),
      after: summarizeOptions(patch.options),
    });
  }
  if (
    patch.answerIndex !== undefined &&
    patch.answerIndex !== original.answerIndex
  ) {
    changes.push({
      field: 'answerIndex',
      before: typeof original.answerIndex === 'number' ? String(original.answerIndex + 1) : '—',
      after: typeof patch.answerIndex === 'number' ? String(patch.answerIndex + 1) : '—',
    });
  }
  if (
    patch.parts !== undefined &&
    JSON.stringify(patch.parts) !== JSON.stringify(original.parts ?? [])
  ) {
    changes.push({
      field: 'parts',
      before: summarizeParts(original.parts),
      after: summarizeParts(patch.parts),
    });
  }
  if (
    patch.answerText !== undefined &&
    (patch.answerText ?? '').trim() !== (original.answerText ?? '').trim()
  ) {
    changes.push({
      field: 'answerText',
      before: original.answerText?.trim() || '—',
      after: patch.answerText?.trim() || '—',
    });
  }
  if (
    patch.passageBody !== undefined &&
    (patch.passageBody ?? '').trim() !== (original.passageBody ?? '').trim()
  ) {
    changes.push({
      field: 'passageBody',
      before: original.passageBody?.slice(0, 140) || '—',
      after: patch.passageBody?.slice(0, 140) || '—',
    });
  }
  if (
    patch.subItems !== undefined &&
    JSON.stringify(patch.subItems) !== JSON.stringify(original.subItems ?? [])
  ) {
    changes.push({
      field: 'subItems',
      before: `${original.subItems?.length ?? 0} items`,
      after: `${patch.subItems.length} items`,
    });
  }
  if (
    patch.tableRows !== undefined &&
    JSON.stringify(patch.tableRows) !== JSON.stringify(original.tableRows ?? [])
  ) {
    changes.push({
      field: 'tableRows',
      before: `${original.tableRows?.length ?? 0} rows`,
      after: `${patch.tableRows.length} rows`,
    });
  }

  return changes;
}
