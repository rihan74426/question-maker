import type { ExamStyle, PaperLang, PaperPurpose, QuestionKind, QuestionPaper } from '../types';
import { calculatePaperMarksBreakdown, calculateQuestionMarks } from '../utils/storage';

export type BlueprintTrackedKind = 'mcq' | 'short' | 'fill' | 'cq';

export interface DifficultySplit {
  easy: number;
  standard: number;
  challenging: number;
}

export interface BlueprintSectionRule {
  id: string;
  title: string;
  requiredCount?: number;
  compulsoryCount?: number;
  targetMarks?: number;
}

export interface ExamBlueprint {
  className: string;
  subject: string;
  examStyle: ExamStyle;
  paperLang: PaperLang;
  paperPurpose: PaperPurpose;
  chapters: string[];
  fullMarks: number;
  duration: string;
  targetCounts: Record<BlueprintTrackedKind, number>;
  marksPerType: Record<BlueprintTrackedKind, number>;
  difficultySplit: DifficultySplit;
  sectionRules: BlueprintSectionRule[];
}

export interface BlueprintSeed {
  counts?: Partial<Record<BlueprintTrackedKind, number>>;
  marksPerType?: Partial<Record<BlueprintTrackedKind, number>>;
  chapters?: string[];
  topic?: string;
  difficultySplit?: Partial<DifficultySplit>;
  fullMarks?: number;
  duration?: string;
  examStyle?: ExamStyle;
  paperPurpose?: PaperPurpose;
  paperLang?: PaperLang;
}

export interface BlueprintAlignmentItem {
  kind: BlueprintTrackedKind;
  targetCount: number;
  actualCount: number;
  marksEach: number;
  diff: number;
}

export interface BlueprintAlignmentReport {
  targetMarks: number;
  totalAvailableMarks: number;
  maxObtainableMarks: number;
  marksDiff: number;
  hasOptionalRules: boolean;
  byType: BlueprintAlignmentItem[];
  targetQuestionTotal: number;
  actualQuestionTotal: number;
  difficultySum: number;
  isAligned: boolean;
  warnings: string[];
}

const TRACKED_KINDS: BlueprintTrackedKind[] = ['mcq', 'short', 'fill', 'cq'];

export const DEFAULT_DIFFICULTY_SPLIT: DifficultySplit = {
  easy: 30,
  standard: 50,
  challenging: 20,
};

export function normalizeDifficultySplit(input?: Partial<DifficultySplit>): DifficultySplit {
  const easyRaw = Math.max(0, Math.round(Number(input?.easy ?? DEFAULT_DIFFICULTY_SPLIT.easy) || 0));
  const standardRaw = Math.max(0, Math.round(Number(input?.standard ?? DEFAULT_DIFFICULTY_SPLIT.standard) || 0));
  const challengingRaw = Math.max(
    0,
    Math.round(Number(input?.challenging ?? DEFAULT_DIFFICULTY_SPLIT.challenging) || 0)
  );
  const sum = easyRaw + standardRaw + challengingRaw;
  if (sum <= 0) return { ...DEFAULT_DIFFICULTY_SPLIT };
  if (sum === 100) return { easy: easyRaw, standard: standardRaw, challenging: challengingRaw };

  const easy = Math.round((easyRaw / sum) * 100);
  const standard = Math.round((standardRaw / sum) * 100);
  const challenging = Math.max(0, 100 - easy - standard);
  return { easy, standard, challenging };
}

export function parseChaptersText(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(/[,;\n।]+/)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 12);
}

export function countActualByType(paper: QuestionPaper): Record<BlueprintTrackedKind, number> {
  const counts: Record<BlueprintTrackedKind, number> = {
    mcq: 0,
    short: 0,
    fill: 0,
    cq: 0,
  };
  for (const q of paper.questions) {
    if (q.kind === 'mcq' || q.kind === 'short' || q.kind === 'fill' || q.kind === 'cq') {
      counts[q.kind] += 1;
    }
  }
  return counts;
}

function inferMarksPerType(paper: QuestionPaper): Record<BlueprintTrackedKind, number> {
  const defaults: Record<BlueprintTrackedKind, number> = {
    mcq: 1,
    short: 2,
    fill: 1,
    cq: 10,
  };
  for (const kind of TRACKED_KINDS) {
    const first = paper.questions.find((q) => q.kind === kind);
    if (first) {
      const m = calculateQuestionMarks(first);
      if (m > 0) defaults[kind] = m;
    }
  }
  return defaults;
}

function extractSectionRules(paper: QuestionPaper): BlueprintSectionRule[] {
  const rules: BlueprintSectionRule[] = [];
  for (const q of paper.questions) {
    if (q.kind !== 'section') continue;
    rules.push({
      id: q.id,
      title: q.text.trim() || 'Section',
      requiredCount: typeof q.requiredCount === 'number' && q.requiredCount > 0 ? q.requiredCount : undefined,
      compulsoryCount:
        typeof q.compulsoryCount === 'number' && q.compulsoryCount > 0 ? q.compulsoryCount : undefined,
    });
  }
  return rules;
}

export function createBlueprintFromPaper(
  paper: QuestionPaper,
  seed?: BlueprintSeed
): ExamBlueprint {
  const actualCounts = countActualByType(paper);
  const inferredMarks = inferMarksPerType(paper);

  const hasSeedCounts =
    seed?.counts && TRACKED_KINDS.some((k) => typeof seed.counts?.[k] === 'number');
  const hasQuestions = paper.questions.some((q) => q.kind !== 'section' && q.kind !== 'passage');

  const targetCounts: Record<BlueprintTrackedKind, number> = {
    mcq: seed?.counts?.mcq ?? (hasQuestions || hasSeedCounts ? actualCounts.mcq : 10),
    short: seed?.counts?.short ?? (hasQuestions || hasSeedCounts ? actualCounts.short : 5),
    fill: seed?.counts?.fill ?? (hasQuestions || hasSeedCounts ? actualCounts.fill : 5),
    cq: seed?.counts?.cq ?? (hasQuestions || hasSeedCounts ? actualCounts.cq : 2),
  };

  const marksPerType: Record<BlueprintTrackedKind, number> = {
    mcq: Math.max(0.5, Number(seed?.marksPerType?.mcq ?? inferredMarks.mcq) || 1),
    short: Math.max(0.5, Number(seed?.marksPerType?.short ?? inferredMarks.short) || 2),
    fill: Math.max(0.5, Number(seed?.marksPerType?.fill ?? inferredMarks.fill) || 1),
    cq: Math.max(1, Number(seed?.marksPerType?.cq ?? inferredMarks.cq) || 10),
  };

  const chapters =
    seed?.chapters && seed.chapters.length > 0
      ? seed.chapters.map((c) => c.trim()).filter(Boolean).slice(0, 12)
      : parseChaptersText(seed?.topic);

  return {
    className: paper.className,
    subject: paper.subject,
    examStyle: seed?.examStyle ?? paper.settings.examStyle ?? 'institution',
    paperLang: seed?.paperLang ?? paper.settings.paperLang,
    paperPurpose: seed?.paperPurpose ?? paper.settings.paperPurpose ?? 'question-paper',
    chapters,
    fullMarks: Math.max(1, Number(seed?.fullMarks ?? paper.fullMarks) || 50),
    duration: (seed?.duration ?? paper.duration).trim(),
    targetCounts,
    marksPerType,
    difficultySplit: normalizeDifficultySplit(seed?.difficultySplit),
    sectionRules: extractSectionRules(paper),
  };
}

export function getEffectiveBlueprint(paper: QuestionPaper): ExamBlueprint {
  if (!paper.blueprint) return createBlueprintFromPaper(paper);
  return {
    ...paper.blueprint,
    className: paper.className || paper.blueprint.className,
    subject: paper.subject || paper.blueprint.subject,
    paperLang: paper.settings.paperLang,
    paperPurpose: paper.settings.paperPurpose ?? paper.blueprint.paperPurpose,
    examStyle: paper.settings.examStyle ?? paper.blueprint.examStyle,
    fullMarks: paper.fullMarks || paper.blueprint.fullMarks,
    duration: paper.duration || paper.blueprint.duration,
    sectionRules: extractSectionRules(paper),
  };
}

export function syncBlueprintWithPaper(
  paper: QuestionPaper,
  blueprint?: ExamBlueprint
): BlueprintAlignmentReport {
  const bp = blueprint ?? getEffectiveBlueprint(paper);
  const actual = countActualByType(paper);
  const breakdown = calculatePaperMarksBreakdown(paper);
  const warnings: string[] = [];

  const byType: BlueprintAlignmentItem[] = TRACKED_KINDS.map((kind) => {
    const targetCount = Math.max(0, Math.round(bp.targetCounts[kind] || 0));
    const actualCount = actual[kind];
    const diff = actualCount - targetCount;
    return {
      kind,
      targetCount,
      actualCount,
      marksEach: bp.marksPerType[kind],
      diff,
    };
  });

  const targetQuestionTotal = byType.reduce((sum, item) => sum + item.targetCount, 0);
  const actualQuestionTotal = paper.questions.filter(
    (q) => q.kind !== 'section' && q.kind !== 'passage'
  ).length;

  const targetMarks = Math.max(0, Number(bp.fullMarks || paper.fullMarks || 0));
  const marksDiff = Number((breakdown.maxObtainableMarks - targetMarks).toFixed(2));
  const difficultySum =
    (bp.difficultySplit.easy || 0) +
    (bp.difficultySplit.standard || 0) +
    (bp.difficultySplit.challenging || 0);

  if (Math.abs(marksDiff) > 0.01 && targetMarks > 0) {
    warnings.push(
      `Obtainable marks (${breakdown.maxObtainableMarks}) differ from blueprint target (${targetMarks}).`
    );
  }

  for (const item of byType) {
    if (item.targetCount > 0 && item.actualCount !== item.targetCount) {
      warnings.push(
        `${item.kind.toUpperCase()} count is ${item.actualCount}/${item.targetCount}.`
      );
    }
  }

  if (difficultySum !== 100) {
    warnings.push(`Difficulty split sums to ${difficultySum}% (should be 100%).`);
  }

  const isAligned =
    Math.abs(marksDiff) <= 0.01 &&
    byType.every((item) => item.targetCount === 0 || item.actualCount === item.targetCount) &&
    difficultySum === 100;

  return {
    targetMarks,
    totalAvailableMarks: breakdown.totalAvailableMarks,
    maxObtainableMarks: breakdown.maxObtainableMarks,
    marksDiff,
    hasOptionalRules: breakdown.hasOptionalRules,
    byType,
    targetQuestionTotal,
    actualQuestionTotal,
    difficultySum,
    isAligned,
    warnings,
  };
}

export function applyBlueprintToPaper(
  paper: QuestionPaper,
  blueprint: ExamBlueprint
): QuestionPaper {
  const normalizedBlueprint: ExamBlueprint = {
    ...blueprint,
    chapters: blueprint.chapters.map((c) => c.trim()).filter(Boolean).slice(0, 12),
    fullMarks: Math.max(1, Number(blueprint.fullMarks) || paper.fullMarks || 50),
    duration: blueprint.duration.trim(),
    targetCounts: {
      mcq: Math.max(0, Math.round(blueprint.targetCounts.mcq || 0)),
      short: Math.max(0, Math.round(blueprint.targetCounts.short || 0)),
      fill: Math.max(0, Math.round(blueprint.targetCounts.fill || 0)),
      cq: Math.max(0, Math.round(blueprint.targetCounts.cq || 0)),
    },
    marksPerType: {
      mcq: Math.max(0.5, Number(blueprint.marksPerType.mcq) || 1),
      short: Math.max(0.5, Number(blueprint.marksPerType.short) || 2),
      fill: Math.max(0.5, Number(blueprint.marksPerType.fill) || 1),
      cq: Math.max(1, Number(blueprint.marksPerType.cq) || 10),
    },
    difficultySplit: normalizeDifficultySplit(blueprint.difficultySplit),
    sectionRules: extractSectionRules(paper),
  };

  return {
    ...paper,
    className: normalizedBlueprint.className,
    subject: normalizedBlueprint.subject,
    fullMarks: normalizedBlueprint.fullMarks,
    duration: normalizedBlueprint.duration || paper.duration,
    settings: {
      ...paper.settings,
      paperLang: normalizedBlueprint.paperLang,
      paperPurpose: normalizedBlueprint.paperPurpose,
      examStyle: normalizedBlueprint.examStyle,
    },
    blueprint: normalizedBlueprint,
    revisionId: (paper.revisionId ?? 0) + 1,
    updatedAt: new Date().toISOString(),
  };
}

export function getBlueprintPrimaryTypes(blueprint: ExamBlueprint): BlueprintTrackedKind[] {
  const active = TRACKED_KINDS.filter((k) => blueprint.targetCounts[k] > 0);
  return active.length > 0 ? active : ['mcq', 'short'];
}

export function getSupportedKindsList(): QuestionKind[] {
  return ['section', 'mcq', 'cq', 'short', 'fill', 'group', 'passage', 'table', 'grid', 'drawing', 'writing'];
}
