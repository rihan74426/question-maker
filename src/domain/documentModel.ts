import type { PaperLang, PaperQuestion, QuestionPaper } from '../types';
import { calculatePaperMarksBreakdown, calculateQuestionMarks } from '../utils/storage';
import { formatQuestionNumber, formatOptionLabel } from '../utils/numbering';
import { getEffectiveBlueprint, ExamBlueprint } from './examBlueprint';

export type ExportDocumentMode = 'student' | 'answer-key' | 'blueprint';

export interface DocumentQuestionEntry {
  index: number;
  displayNumber: string;
  id: string;
  kind: PaperQuestion['kind'];
  text: string;
  marks: number;
  options?: string[];
  correctIndex?: number;
  correctLabel?: string;
  answerText?: string;
  parts?: Array<{
    label: string;
    text: string;
    marks: number;
    answerText?: string;
  }>;
  subItems?: Array<{ text: string; marks?: number }>;
  passageTitle?: string;
  passageBody?: string;
  wordList?: string;
  tableHeaders?: string[];
  tableRows?: string[][];
}

export interface DocumentSectionBlock {
  id: string;
  title: string;
  subtitle?: string;
  requiredCount?: number;
  suppliedCount: number;
  availableMarks: number;
  obtainableMarks: number;
  questions: DocumentQuestionEntry[];
}

export interface NormalizedPaperDocument {
  mode: ExportDocumentMode;
  language: PaperLang;
  dir: 'ltr' | 'rtl';
  schoolName: string;
  schoolAddress: string;
  examTitle: string;
  className: string;
  subject: string;
  duration: string;
  fullMarks: number;
  totalAvailableMarks: number;
  maxObtainableMarks: number;
  hasOptionalRules: boolean;
  instructions: string;
  blueprint: ExamBlueprint;
  sections: DocumentSectionBlock[];
  generatedAt: string;
}

/**
 * Single canonical normalized document model shared across Student Paper,
 * Teacher Answer Key / Marking Guide, and Exam Blueprint exports so every
 * format (HTML, Print, JSON, Word) agrees on exact numbering, marks, and keys.
 */
export function buildNormalizedPaperDocument(
  paper: QuestionPaper,
  mode: ExportDocumentMode = 'student'
): NormalizedPaperDocument {
  const lang = paper.settings.paperLang;
  const useLocal = paper.settings.useLocalDigits ?? lang !== 'ar';
  const marksSummary = calculatePaperMarksBreakdown(paper);
  const blueprint = getEffectiveBlueprint(paper);

  const sections: DocumentSectionBlock[] = [];
  let current: DocumentSectionBlock = {
    id: 'sec_default',
    title: '',
    suppliedCount: 0,
    availableMarks: 0,
    obtainableMarks: 0,
    questions: [],
  };

  let runningNum = 0;
  let currentRequiredCount: number | undefined;
  let currentQuestionMarks: number[] = [];

  const finalizeCurrent = () => {
    if (current.title || current.questions.length > 0) {
      const available = currentQuestionMarks.reduce((a, b) => a + b, 0);
      current.suppliedCount = currentQuestionMarks.length;
      current.availableMarks = available;
      current.requiredCount = currentRequiredCount;
      if (
        typeof currentRequiredCount === 'number' &&
        currentRequiredCount > 0 &&
        currentRequiredCount < currentQuestionMarks.length
      ) {
        const sortedDesc = [...currentQuestionMarks].sort((a, b) => b - a);
        current.obtainableMarks = sortedDesc
          .slice(0, currentRequiredCount)
          .reduce((a, b) => a + b, 0);
      } else {
        current.obtainableMarks = available;
      }
      sections.push(current);
    }
  };

  for (const q of paper.questions) {
    if (q.kind === 'section') {
      finalizeCurrent();
      current = {
        id: q.id,
        title: q.text,
        subtitle: q.subtitle,
        suppliedCount: 0,
        availableMarks: 0,
        obtainableMarks: 0,
        questions: [],
      };
      currentRequiredCount = q.requiredCount;
      currentQuestionMarks = [];
      if (paper.settings.restartNumbering) {
        runningNum = 0;
      }
      continue;
    }

    const qMarks = calculateQuestionMarks(q);
    if (q.kind !== 'passage') {
      runningNum += 1;
      currentQuestionMarks.push(qMarks);
    }

    const includeAnswers = mode !== 'student';
    const entry: DocumentQuestionEntry = {
      index: runningNum,
      displayNumber:
        q.kind === 'passage'
          ? ''
          : formatQuestionNumber(runningNum - 1, paper.settings.numberingStyle, useLocal),
      id: q.id,
      kind: q.kind,
      text: q.text,
      marks: qMarks,
      ...(q.options ? { options: [...q.options] } : {}),
      ...(includeAnswers && typeof q.answerIndex === 'number'
        ? {
            correctIndex: q.answerIndex,
            correctLabel: formatOptionLabel(q.answerIndex, lang),
          }
        : {}),
      ...(includeAnswers && q.answerText !== undefined ? { answerText: q.answerText } : {}),
      ...(q.parts
        ? {
            parts: q.parts.map((p) => ({
              label: p.label,
              text: p.text,
              marks: p.marks,
            })),
          }
        : {}),
      ...(q.subItems
        ? {
            subItems: q.subItems.map((si) => ({ text: si.text, marks: si.marks })),
          }
        : {}),
      ...(q.passageTitle !== undefined ? { passageTitle: q.passageTitle } : {}),
      ...(q.passageBody !== undefined ? { passageBody: q.passageBody } : {}),
      ...(q.wordList !== undefined ? { wordList: q.wordList } : {}),
      ...(q.tableHeaders !== undefined ? { tableHeaders: q.tableHeaders } : {}),
      ...(q.tableRows !== undefined ? { tableRows: q.tableRows } : {}),
    };
    current.questions.push(entry);
  }
  finalizeCurrent();

  return {
    mode,
    language: lang,
    dir: lang === 'ar' ? 'rtl' : 'ltr',
    schoolName: paper.schoolName,
    schoolAddress: paper.schoolAddress,
    examTitle: paper.examTitle,
    className: paper.className,
    subject: paper.subject,
    duration: paper.duration,
    fullMarks: paper.fullMarks,
    totalAvailableMarks: marksSummary.totalAvailableMarks,
    maxObtainableMarks: marksSummary.maxObtainableMarks,
    hasOptionalRules: marksSummary.hasOptionalRules,
    instructions: paper.instructions,
    blueprint,
    sections,
    generatedAt: new Date().toISOString(),
  };
}
