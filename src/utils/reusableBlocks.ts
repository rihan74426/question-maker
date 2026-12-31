import type { PaperLang, PaperQuestion, ReusableBlock } from '../types';
import { cloneQuestionDeep } from '../domain/paperEngine';
import { createId } from './numbering';

const STORAGE_KEY = 'qpm_reusable_blocks_v1';

export function loadReusableBlocks(): ReusableBlock[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (b): b is ReusableBlock =>
        Boolean(
          b &&
            typeof b === 'object' &&
            typeof (b as ReusableBlock).id === 'string' &&
            typeof (b as ReusableBlock).title === 'string' &&
            Array.isArray((b as ReusableBlock).questions)
        )
    );
  } catch {
    return [];
  }
}

export function saveReusableBlocks(blocks: ReusableBlock[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(blocks));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function cloneBlockQuestionsWithFreshIds(block: ReusableBlock): PaperQuestion[] {
  return block.questions.map((q) => cloneQuestionDeep(q));
}

export function createReusableBlock(input: {
  title: string;
  description?: string;
  language: PaperLang;
  subject?: string;
  className?: string;
  questions: PaperQuestion[];
}): ReusableBlock {
  const now = new Date().toISOString();
  return {
    id: createId('blk'),
    title: input.title.trim().slice(0, 120) || 'Saved Block',
    ...(input.description?.trim() ? { description: input.description.trim().slice(0, 240) } : {}),
    language: input.language,
    ...(input.subject?.trim() ? { subject: input.subject.trim().slice(0, 80) } : {}),
    ...(input.className?.trim() ? { className: input.className.trim().slice(0, 80) } : {}),
    questions: input.questions.map((q) => cloneQuestionDeep(q)),
    createdAt: now,
    updatedAt: now,
  };
}
