import type { LayoutRegion, PaperLayout, QuestionPaper } from '../types';
import { createId } from '../utils/numbering';

export const LEGACY_SCHEMA_VERSION = 2;
export const LAYOUT_SCHEMA_VERSION = 3;
export const MAX_SUPPORTED_SCHEMA_VERSION = 3;
export const DEFAULT_COLUMN_GAP_MM = 7;

export type MigrationResult =
  | {
      ok: true;
      paper: QuestionPaper;
      fromVersion: number;
      toVersion: number;
      migrated: boolean;
      warnings: string[];
    }
  | {
      ok: false;
      code: 'invalid' | 'future_version';
      detectedVersion?: number;
      message: string;
    };

/**
 * Derives a deterministic continuous layout matching legacy v0/v1/v2 paper settings
 * without changing reading order or forcing independent column ownership.
 */
export function createLegacyLayout(paper: QuestionPaper): PaperLayout {
  const cols = paper.settings.columns === 2 ? 2 : 1;
  const region: LayoutRegion = {
    id: 'region_main',
    mode: 'continuous',
    scope: paper.settings.columnScope === 'page' ? 'page' : 'questions',
    gapMm: DEFAULT_COLUMN_GAP_MM,
    rule: paper.settings.columnRule !== false,
    breakBefore: 'auto',
    columns: Array.from({ length: cols }, (_, idx) => ({
      id: `col_${idx + 1}`,
      widthWeight: 1,
      questionIds: [],
    })),
    continuousQuestionIds: paper.questions.map((q) => q.id),
  };
  return {
    version: 1,
    regions: [region],
  };
}

/**
 * Remaps question IDs inside a PaperLayout when cloning/copying a paper so all
 * ownership references stay valid and never point back to the source paper.
 */
export function remapPaperLayoutIds(
  layout: PaperLayout,
  questionIdMap: Map<string, string>,
  options: { freshContainerIds?: boolean } = {}
): PaperLayout {
  const fresh = options.freshContainerIds !== false;
  return {
    version: 1,
    regions: layout.regions.map((reg) => ({
      ...reg,
      id: fresh ? createId('reg') : reg.id,
      columns: reg.columns.map((col) => ({
        ...col,
        id: fresh ? createId('col') : col.id,
        questionIds: col.questionIds
          .map((id) => questionIdMap.get(id) ?? id)
          .filter((id) => Boolean(id)),
      })),
      ...(reg.continuousQuestionIds
        ? {
            continuousQuestionIds: reg.continuousQuestionIds
              .map((id) => questionIdMap.get(id) ?? id)
              .filter((id) => Boolean(id)),
          }
        : {}),
    })),
  };
}

/**
 * Pure, version-dispatched, idempotent migration.
 * - Preserves v0/v1/v2 papers cleanly without mutating IDs or forcing independent lanes.
 * - Refuses destructive downgrade of unknown future schema versions (read-only guard).
 */
export function migratePaper(input: unknown): MigrationResult {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return {
      ok: false,
      code: 'invalid',
      message: 'Paper record is not a valid object.',
    };
  }
  const obj = input as Partial<QuestionPaper>;
  if (!Array.isArray(obj.questions) || !obj.settings || typeof obj.settings !== 'object') {
    return {
      ok: false,
      code: 'invalid',
      message: 'Paper record is missing questions or settings.',
    };
  }

  const detectedVersion =
    typeof obj.schemaVersion === 'number' && Number.isFinite(obj.schemaVersion)
      ? Math.floor(obj.schemaVersion)
      : 1;

  if (detectedVersion > MAX_SUPPORTED_SCHEMA_VERSION) {
    return {
      ok: false,
      code: 'future_version',
      detectedVersion,
      message: `This paper uses newer schema v${detectedVersion}. Open it in read-only mode or export a backup to avoid losing data.`,
    };
  }

  const warnings: string[] = [];
  const basePaper = obj as QuestionPaper;

  // Normalize missing revisionId without changing existing content
  const hasRevision =
    typeof basePaper.revisionId === 'number' && Number.isFinite(basePaper.revisionId);
  const nextRevision = hasRevision ? Math.max(0, Math.floor(basePaper.revisionId!)) : 0;

  // Papers with an explicit layout are promoted cleanly to v3; legacy papers stay v2 continuous
  const targetVersion = basePaper.layout ? LAYOUT_SCHEMA_VERSION : LEGACY_SCHEMA_VERSION;
  const migrated = detectedVersion !== targetVersion || !hasRevision;

  const nextPaper: QuestionPaper = {
    ...basePaper,
    schemaVersion: targetVersion,
    revisionId: nextRevision,
    settings: {
      ...basePaper.settings,
      columns: basePaper.settings.columns === 2 ? 2 : 1,
      columnScope: basePaper.settings.columnScope === 'page' ? 'page' : 'questions',
      orientation: basePaper.settings.orientation === 'landscape' ? 'landscape' : 'portrait',
    },
  };

  if (detectedVersion < 2) {
    warnings.push('Upgraded legacy paper metadata safely without altering questions or IDs.');
  }

  return {
    ok: true,
    paper: nextPaper,
    fromVersion: detectedVersion,
    toVersion: targetVersion,
    migrated,
    warnings,
  };
}
