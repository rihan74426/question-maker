import type { PaperLang, PaperQuestion } from '../types';
import type { ContractQuestionType, DifficultyLevel, GeneratePaperRequest } from './contract';
import type { ExamBlueprint } from '../domain/examBlueprint';
import { validateTypedQuestion } from '../domain/questions';

export interface GenerationSlot {
  slotId: string;
  type: ContractQuestionType;
  marks: number;
  difficulty: DifficultyLevel;
  chapter?: string;
}

export interface SlotValidationFailure {
  slot: GenerationSlot;
  reason: string;
  actualQuestionId?: string;
}

export interface SlotPlan {
  language: PaperLang;
  className: string;
  subject: string;
  totalMarks: number;
  slots: GenerationSlot[];
  avoidTexts: string[];
}

const SLOT_TYPES: ContractQuestionType[] = ['mcq', 'short', 'fill', 'cq'];

function assignDifficulties(
  total: number,
  split: { easy: number; standard: number; challenging: number }
): DifficultyLevel[] {
  if (total <= 0) return [];
  const easyCount = Math.round((total * split.easy) / 100);
  const hardCount = Math.round((total * split.challenging) / 100);
  const stdCount = Math.max(0, total - easyCount - hardCount);
  const list: DifficultyLevel[] = [];
  for (let i = 0; i < easyCount && list.length < total; i += 1) list.push('easy');
  for (let i = 0; i < stdCount && list.length < total; i += 1) list.push('standard');
  for (let i = 0; i < hardCount && list.length < total; i += 1) list.push('challenging');
  while (list.length < total) list.push('standard');
  return list;
}

export function buildSlotPlanFromRequest(
  req: GeneratePaperRequest,
  options?: {
    difficultySplit?: { easy: number; standard: number; challenging: number };
    chapters?: string[];
    avoidTexts?: string[];
  }
): SlotPlan {
  const counts: Record<ContractQuestionType, number> = {
    mcq: req.questionTypes.includes('mcq') ? Math.max(0, req.counts.mcq) : 0,
    short: req.questionTypes.includes('short') ? Math.max(0, req.counts.short) : 0,
    fill: req.questionTypes.includes('fill') ? Math.max(0, req.counts.fill) : 0,
    cq: req.questionTypes.includes('cq') ? Math.max(0, req.counts.cq) : 0,
  };

  const totalCount = SLOT_TYPES.reduce((sum, t) => sum + counts[t], 0);
  const split =
    options?.difficultySplit ??
    (req.difficulty === 'easy'
      ? { easy: 70, standard: 25, challenging: 5 }
      : req.difficulty === 'challenging'
      ? { easy: 15, standard: 35, challenging: 50 }
      : { easy: 30, standard: 50, challenging: 20 });

  const diffs = assignDifficulties(totalCount, split);
  const chapters = (options?.chapters ?? []).filter(Boolean);
  const slots: GenerationSlot[] = [];
  let idx = 0;

  for (const type of SLOT_TYPES) {
    const count = counts[type];
    const marks = req.marksPerQuestion[type];
    for (let n = 1; n <= count; n += 1) {
      slots.push({
        slotId: `${type}_${n}`,
        type,
        marks,
        difficulty: diffs[idx] ?? req.difficulty,
        chapter: chapters.length > 0 ? chapters[idx % chapters.length] : undefined,
      });
      idx += 1;
    }
  }

  return {
    language: req.language,
    className: req.class,
    subject: req.subject,
    totalMarks: slots.reduce((s, slot) => s + slot.marks, 0),
    slots,
    avoidTexts: (options?.avoidTexts ?? []).filter((t) => t.trim().length > 8).slice(0, 40),
  };
}

export function buildSlotPlanFromBlueprint(
  blueprint: ExamBlueprint,
  avoidTexts: string[] = []
): SlotPlan {
  const req: GeneratePaperRequest = {
    subject: blueprint.subject || 'General',
    class: blueprint.className || 'Class 6',
    topic: blueprint.chapters.join(', ') || undefined,
    language: blueprint.paperLang,
    questionTypes: SLOT_TYPES.filter((t) => blueprint.targetCounts[t] > 0),
    difficulty: 'standard',
    counts: blueprint.targetCounts,
    marksPerQuestion: blueprint.marksPerType,
    paperPurpose: blueprint.paperPurpose,
    examStyle: blueprint.examStyle,
  };
  if (req.questionTypes.length === 0) {
    req.questionTypes = ['mcq'];
    req.counts = { ...req.counts, mcq: 1 };
  }
  return buildSlotPlanFromRequest(req, {
    difficultySplit: blueprint.difficultySplit,
    chapters: blueprint.chapters,
    avoidTexts,
  });
}

function normalizeTextKey(raw: string): string {
  return raw.toLowerCase().replace(/\s+/g, ' ').replace(/[^\p{L}\p{N}]+/gu, '').trim();
}

export function evaluateSlotResults(
  plan: SlotPlan,
  questions: PaperQuestion[]
): {
  validQuestions: PaperQuestion[];
  failures: SlotValidationFailure[];
  allSlotsSatisfied: boolean;
} {
  const pool = [...questions];
  const validQuestions: PaperQuestion[] = [];
  const failures: SlotValidationFailure[] = [];
  const seenKeys = new Set(plan.avoidTexts.map(normalizeTextKey));

  for (const slot of plan.slots) {
    const matchIdx = pool.findIndex((q) => q.kind === slot.type);
    if (matchIdx === -1) {
      failures.push({
        slot,
        reason: `Missing ${slot.type.toUpperCase()} question (${slot.marks} marks).`,
      });
      continue;
    }

    const candidate = pool.splice(matchIdx, 1)[0];
    const issues = validateTypedQuestion(candidate);
    const hardError = issues.find((i) => i.severity === 'error');
    if (hardError) {
      failures.push({ slot, reason: hardError.message, actualQuestionId: candidate.id });
      continue;
    }
    if (slot.type === 'fill' && issues.some((i) => i.code === 'fill_missing_blank')) {
      failures.push({
        slot,
        reason: 'Fill-in-the-blank question is missing a blank marker (___).',
        actualQuestionId: candidate.id,
      });
      continue;
    }
    if (Math.abs((Number(candidate.marks) || 0) - slot.marks) > 0.01) {
      failures.push({
        slot,
        reason: `Expected ${slot.marks} marks, received ${candidate.marks}.`,
        actualQuestionId: candidate.id,
      });
      continue;
    }

    const key = normalizeTextKey(candidate.text);
    if (key && seenKeys.has(key)) {
      failures.push({
        slot,
        reason: 'Question duplicates an existing or recently used bank question.',
        actualQuestionId: candidate.id,
      });
      continue;
    }
    if (key) seenKeys.add(key);

    validQuestions.push({ ...candidate, difficulty: candidate.difficulty ?? slot.difficulty });
  }

  return {
    validQuestions,
    failures,
    allSlotsSatisfied: failures.length === 0,
  };
}

export function buildTargetedRepairPrompt(
  plan: SlotPlan,
  failures: SlotValidationFailure[]
): string {
  const langName = plan.language === 'bn' ? 'Bangla' : plan.language === 'ar' ? 'Arabic' : 'English';
  const lines = failures.map(
    (f) =>
      `- Slot ${f.slot.slotId}: ${f.slot.type.toUpperCase()}, ${f.slot.marks} marks, difficulty ${f.slot.difficulty}${
        f.slot.chapter ? `, topic "${f.slot.chapter}"` : ''
      }. Problem to fix: ${f.reason}`
  );
  return [
    `Generate ONLY the ${failures.length} replacement question(s) listed below in ${langName} for ${plan.className} ${plan.subject}.`,
    'Do NOT return already-valid questions. Match every slot type, mark weight, and language strictly.',
    'For MCQs, provide exactly 4 unique non-placeholder options and a valid integer answerIndex (0–3).',
    'For fill-in-the-blank, include "___" naturally inside the sentence.',
    'For CQ, ensure sub-part marks sum exactly to the requested slot marks.',
    '',
    'Slots to repair:',
    ...lines,
    '',
    'Return ONLY valid JSON: {"questions":[...]}',
  ].join('\n');
}
