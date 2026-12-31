import type {
  ColumnId,
  ColumnSpec,
  LayoutDiagnostic,
  LayoutRegion,
  PaperLayout,
  PaperQuestion,
  QuestionId,
  QuestionPaper,
  RegionId,
} from '../types';
import { createId } from '../utils/numbering';
import { createLegacyLayout, DEFAULT_COLUMN_GAP_MM, LAYOUT_SCHEMA_VERSION } from './paperMigration';

export type PaperCommand =
  | {
      type: 'column.move';
      regionId: RegionId;
      columnId: ColumnId;
      destinationRegionId: RegionId;
      beforeColumnId?: ColumnId;
    }
  | {
      type: 'column.resize';
      regionId: RegionId;
      weights: number[];
      gapMm?: number;
    }
  | {
      type: 'column.duplicate';
      regionId: RegionId;
      columnId: ColumnId;
      withContent: boolean;
    }
  | {
      type: 'column.merge';
      regionId: RegionId;
      columnIds: ColumnId[];
      orderedIds?: QuestionId[];
    }
  | {
      type: 'question.move';
      questionIds: QuestionId[];
      regionId: RegionId;
      columnId?: ColumnId;
      beforeId?: QuestionId;
      afterId?: QuestionId;
    }
  | {
      type: 'layout.changeMode';
      regionId: RegionId;
      mode: 'continuous' | 'independent';
      /** Optional measured lane IDs from preview when switching continuous -> independent. */
      seedColumnQuestionIds?: QuestionId[][];
    }
  | {
      type: 'layout.toggleRule';
      regionId: RegionId;
      rule: boolean;
    }
  | {
      type: 'layout.reset';
    };

export type PaperCommandResult =
  | {
      ok: true;
      paper: QuestionPaper;
      changed: boolean;
      affectedIds: string[];
      warnings: string[];
    }
  | {
      ok: false;
      code:
        | 'revision_mismatch'
        | 'invalid_region'
        | 'invalid_column'
        | 'invalid_question'
        | 'invalid_weight'
        | 'unsupported_move'
        | 'invariant_violation';
      message: string;
    };

const MIN_WEIGHT = 0.25;
const MAX_WEIGHT = 10;
const MIN_GAP_MM = 0;
const MAX_GAP_MM = 25;

export function clampGapMm(gap: number): number {
  if (!Number.isFinite(gap)) return DEFAULT_COLUMN_GAP_MM;
  return Math.max(MIN_GAP_MM, Math.min(MAX_GAP_MM, Math.round(gap * 10) / 10));
}

export function normalizeColumnWeights(weights: number[]): number[] {
  const safe = weights.map((w) =>
    Number.isFinite(w) ? Math.max(MIN_WEIGHT, Math.min(MAX_WEIGHT, w)) : 1
  );
  const sum = safe.reduce((a, b) => a + b, 0);
  if (sum <= 0) return safe.map(() => 1);
  // Keep readable normalized ratio summing to safe.length (e.g., [1, 1] or [1.2, 0.8])
  const targetSum = safe.length;
  return safe.map((w) => Math.round((w / sum) * targetSum * 1000) / 1000);
}

/** Returns normalized fraction summing to 1.0 for CSS/geometry sizing. */
export function getColumnFractions(columns: ColumnSpec[]): number[] {
  if (columns.length === 0) return [1];
  const weights = columns.map((c) =>
    Number.isFinite(c.widthWeight) && c.widthWeight > 0 ? c.widthWeight : 1
  );
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  return weights.map((w) => w / total);
}

export function resolvePaperLayout(paper: QuestionPaper): PaperLayout {
  return paper.layout && Array.isArray(paper.layout.regions) && paper.layout.regions.length > 0
    ? paper.layout
    : createLegacyLayout(paper);
}

export function isIndependentLayout(paper: QuestionPaper): boolean {
  if (!paper.layout || !Array.isArray(paper.layout.regions)) return false;
  return (
    paper.layout.regions.length > 1 ||
    paper.layout.regions.some((r) => r.mode === 'independent')
  );
}

export function cloneLayout(layout: PaperLayout): PaperLayout {
  return {
    version: 1,
    regions: layout.regions.map((reg) => ({
      ...reg,
      columns: reg.columns.map((col) => ({
        ...col,
        questionIds: [...col.questionIds],
      })),
      ...(reg.continuousQuestionIds
        ? { continuousQuestionIds: [...reg.continuousQuestionIds] }
        : {}),
    })),
  };
}

export function flattenLayoutOrder(layout: PaperLayout): QuestionId[] {
  const ordered: QuestionId[] = [];
  for (const reg of layout.regions) {
    if (reg.mode === 'continuous') {
      if (Array.isArray(reg.continuousQuestionIds)) {
        ordered.push(...reg.continuousQuestionIds);
      }
    } else {
      for (const col of reg.columns) {
        ordered.push(...col.questionIds);
      }
    }
  }
  return ordered;
}

export function validatePaperLayout(
  paper: QuestionPaper,
  layout: PaperLayout
): { ok: boolean; diagnostics: LayoutDiagnostic[] } {
  const diagnostics: LayoutDiagnostic[] = [];
  const validQuestionIds = new Set(paper.questions.map((q) => q.id));
  const seenRegions = new Set<string>();
  const seenColumns = new Set<string>();
  const seenQuestions = new Set<string>();

  if (!Array.isArray(layout.regions) || layout.regions.length === 0) {
    diagnostics.push({ code: 'invalid-owner', message: 'Layout must contain at least one region.' });
    return { ok: false, diagnostics };
  }

  for (const reg of layout.regions) {
    if (seenRegions.has(reg.id)) {
      diagnostics.push({ code: 'invalid-owner', regionId: reg.id, message: `Duplicate region id: ${reg.id}` });
    }
    seenRegions.add(reg.id);

    if (!Array.isArray(reg.columns) || reg.columns.length === 0 || reg.columns.length > 2) {
      diagnostics.push({
        code: 'invalid-width',
        regionId: reg.id,
        message: 'Each region must have 1 or 2 columns.',
      });
    }

    for (const col of reg.columns) {
      if (seenColumns.has(col.id)) {
        diagnostics.push({ code: 'invalid-owner', regionId: reg.id, message: `Duplicate column id: ${col.id}` });
      }
      seenColumns.add(col.id);
      if (!Number.isFinite(col.widthWeight) || col.widthWeight <= 0) {
        diagnostics.push({
          code: 'invalid-width',
          regionId: reg.id,
          message: `Column "${col.id}" has invalid width weight.`,
        });
      }
      if (reg.mode === 'independent') {
        for (const qid of col.questionIds) {
          if (!validQuestionIds.has(qid)) {
            diagnostics.push({
              code: 'invalid-owner',
              regionId: reg.id,
              questionId: qid,
              message: `Unknown question id "${qid}" in column "${col.id}".`,
            });
          } else if (seenQuestions.has(qid)) {
            diagnostics.push({
              code: 'invalid-owner',
              regionId: reg.id,
              questionId: qid,
              message: `Duplicate question ownership for "${qid}".`,
            });
          }
          seenQuestions.add(qid);
        }
      }
    }

    if (reg.mode === 'continuous') {
      const ids = reg.continuousQuestionIds ?? [];
      for (const qid of ids) {
        if (!validQuestionIds.has(qid)) {
          diagnostics.push({
            code: 'invalid-owner',
            regionId: reg.id,
            questionId: qid,
            message: `Unknown question id "${qid}" in continuous region "${reg.id}".`,
          });
        } else if (seenQuestions.has(qid)) {
          diagnostics.push({
            code: 'invalid-owner',
            regionId: reg.id,
            questionId: qid,
            message: `Duplicate question ownership for "${qid}".`,
          });
        }
        seenQuestions.add(qid);
      }
    }
  }

  for (const qid of validQuestionIds) {
    if (!seenQuestions.has(qid)) {
      diagnostics.push({
        code: 'orphan',
        questionId: qid,
        message: `Question "${qid}" is not owned by any layout region or column.`,
      });
    }
  }

  return { ok: diagnostics.length === 0, diagnostics };
}

/**
 * Rebuilds paper.questions in exact canonical reading order defined by layout.
 */
function rebuildQuestionsFromLayout(
  questions: PaperQuestion[],
  layout: PaperLayout
): PaperQuestion[] {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const orderedIds = flattenLayoutOrder(layout);
  const out: PaperQuestion[] = [];
  const used = new Set<string>();
  for (const id of orderedIds) {
    const q = byId.get(id);
    if (q && !used.has(id)) {
      out.push(q);
      used.add(id);
    }
  }
  // Defensive safety: never drop a question even if called with an incomplete layout
  for (const q of questions) {
    if (!used.has(q.id)) out.push(q);
  }
  return out;
}

/**
 * Keeps an existing paper.layout synchronized with question mutations (insert/delete/duplicate/reorder/AI).
 * Returns undefined if the paper has no explicit layout (preserving legacy continuous mode).
 */
export function syncLayoutWithQuestions(
  paper: QuestionPaper,
  nextQuestions: PaperQuestion[],
  options: { insertedAfterId?: string; appendedIds?: string[] } = {}
): PaperLayout | undefined {
  if (!paper.layout || !Array.isArray(paper.layout.regions) || paper.layout.regions.length === 0) {
    return undefined;
  }

  const nextIdSet = new Set(nextQuestions.map((q) => q.id));
  const layout = cloneLayout(paper.layout);

  // If the entire layout is a single continuous region, simply mirror flat question order
  if (layout.regions.length === 1 && layout.regions[0].mode === 'continuous') {
    layout.regions[0].continuousQuestionIds = nextQuestions.map((q) => q.id);
    return layout;
  }

  // Remove deleted IDs and record surviving IDs
  const owned = new Set<string>();
  for (const reg of layout.regions) {
    if (reg.mode === 'continuous') {
      reg.continuousQuestionIds = (reg.continuousQuestionIds ?? []).filter((id) => {
        if (!nextIdSet.has(id) || owned.has(id)) return false;
        owned.add(id);
        return true;
      });
    } else {
      for (const col of reg.columns) {
        col.questionIds = col.questionIds.filter((id) => {
          if (!nextIdSet.has(id) || owned.has(id)) return false;
          owned.add(id);
          return true;
        });
      }
    }
  }

  // Place newly added IDs next to insertedAfterId or at the end of the last region/column
  const missingIds = nextQuestions.map((q) => q.id).filter((id) => !owned.has(id));
  if (missingIds.length === 0) return layout;

  const insertIntoList = (list: string[], id: string, afterId?: string): boolean => {
    if (!afterId) return false;
    const idx = list.indexOf(afterId);
    if (idx === -1) return false;
    list.splice(idx + 1, 0, id);
    return true;
  };

  let anchor = options.insertedAfterId;
  for (const id of missingIds) {
    let placed = false;
    if (anchor) {
      for (const reg of layout.regions) {
        if (reg.mode === 'continuous') {
          if (insertIntoList(reg.continuousQuestionIds ?? [], id, anchor)) {
            placed = true;
            break;
          }
        } else {
          for (const col of reg.columns) {
            if (insertIntoList(col.questionIds, id, anchor)) {
              placed = true;
              break;
            }
          }
          if (placed) break;
        }
      }
    }
    if (!placed) {
      // Fall back to last column / region
      const lastReg = layout.regions[layout.regions.length - 1];
      if (lastReg.mode === 'continuous') {
        lastReg.continuousQuestionIds = [...(lastReg.continuousQuestionIds ?? []), id];
      } else {
        const lastCol = lastReg.columns[lastReg.columns.length - 1];
        lastCol.questionIds.push(id);
      }
    }
    if (anchor) anchor = id;
  }

  return layout;
}

function finalizeCommand(
  basePaper: QuestionPaper,
  nextLayout: PaperLayout,
  affectedIds: string[],
  warnings: string[] = [],
  nextSettings?: QuestionPaper['settings']
): PaperCommandResult {
  const nextQuestions = rebuildQuestionsFromLayout(basePaper.questions, nextLayout);
  const candidate: QuestionPaper = {
    ...basePaper,
    schemaVersion: LAYOUT_SCHEMA_VERSION,
    revisionId:
      (typeof basePaper.revisionId === 'number' && Number.isFinite(basePaper.revisionId)
        ? basePaper.revisionId
        : 0) + 1,
    updatedAt: new Date().toISOString(),
    settings: nextSettings ?? {
      ...basePaper.settings,
      columns: nextLayout.regions[0]?.columns.length === 2 ? 2 : 1,
      columnRule: nextLayout.regions[0]?.rule ?? basePaper.settings.columnRule,
      columnScope: nextLayout.regions[0]?.scope ?? basePaper.settings.columnScope,
    },
    layout: nextLayout,
    questions: nextQuestions,
  };

  const validation = validatePaperLayout(candidate, nextLayout);
  if (!validation.ok) {
    return {
      ok: false,
      code: 'invariant_violation',
      message: validation.diagnostics[0]?.message || 'Layout command violated ownership invariants.',
    };
  }

  return {
    ok: true,
    paper: candidate,
    changed: true,
    affectedIds,
    warnings,
  };
}

function removeQuestionFromLayout(layout: PaperLayout, qid: QuestionId): boolean {
  let removed = false;
  for (const reg of layout.regions) {
    if (reg.mode === 'continuous') {
      const list = reg.continuousQuestionIds ?? [];
      const idx = list.indexOf(qid);
      if (idx !== -1) {
        list.splice(idx, 1);
        removed = true;
      }
    } else {
      for (const col of reg.columns) {
        const idx = col.questionIds.indexOf(qid);
        if (idx !== -1) {
          col.questionIds.splice(idx, 1);
          removed = true;
        }
      }
    }
  }
  return removed;
}

function cloneQuestionForDuplicate(q: PaperQuestion): PaperQuestion {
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

function partitionBalanced(ids: QuestionId[], colCount: number): QuestionId[][] {
  if (colCount <= 1) return [ids.slice()];
  const split = Math.ceil(ids.length / 2);
  return [ids.slice(0, split), ids.slice(split)];
}

/**
 * Pure, atomic layout command executor.
 * - Requires optional expectedRevision guard.
 * - Leaves paper and revisionId unchanged on no-op or error.
 * - Guarantees canonical reading order === flattened layout order.
 */
export function executePaperCommand(
  paper: QuestionPaper,
  command: PaperCommand,
  expectedRevision?: number
): PaperCommandResult {
  const currentRev =
    typeof paper.revisionId === 'number' && Number.isFinite(paper.revisionId)
      ? paper.revisionId
      : 0;
  if (expectedRevision !== undefined && currentRev !== expectedRevision) {
    return {
      ok: false,
      code: 'revision_mismatch',
      message: `Paper changed (expected revision ${expectedRevision}, got ${currentRev}).`,
    };
  }

  if (command.type === 'layout.reset') {
    if (!paper.layout) {
      return { ok: true, paper, changed: false, affectedIds: [], warnings: [] };
    }
    const nextPaper: QuestionPaper = {
      ...paper,
      layout: undefined,
      schemaVersion: 2,
      revisionId: currentRev + 1,
      updatedAt: new Date().toISOString(),
    };
    return { ok: true, paper: nextPaper, changed: true, affectedIds: [], warnings: [] };
  }

  const layout = cloneLayout(resolvePaperLayout(paper));
  const findRegion = (id: string): LayoutRegion | undefined =>
    layout.regions.find((r) => r.id === id);

  switch (command.type) {
    case 'layout.toggleRule': {
      const reg = findRegion(command.regionId);
      if (!reg) {
        return { ok: false, code: 'invalid_region', message: `Region "${command.regionId}" not found.` };
      }
      if (reg.rule === command.rule) {
        return { ok: true, paper, changed: false, affectedIds: [reg.id], warnings: [] };
      }
      reg.rule = command.rule;
      return finalizeCommand(paper, layout, [reg.id]);
    }

    case 'layout.changeMode': {
      const reg = findRegion(command.regionId);
      if (!reg) {
        return { ok: false, code: 'invalid_region', message: `Region "${command.regionId}" not found.` };
      }
      if (reg.mode === command.mode) {
        return { ok: true, paper, changed: false, affectedIds: [reg.id], warnings: [] };
      }

      if (command.mode === 'independent') {
        const allIds = [...(reg.continuousQuestionIds ?? [])];
        const colCount = reg.columns.length === 2 ? 2 : 1;
        const seeded = command.seedColumnQuestionIds;
        let buckets: QuestionId[][];
        if (seeded && seeded.length === colCount) {
          const validSet = new Set(allIds);
          const placed = new Set<string>();
          buckets = seeded.map((list) =>
            list.filter((id) => {
              if (!validSet.has(id) || placed.has(id)) return false;
              placed.add(id);
              return true;
            })
          );
          const leftovers = allIds.filter((id) => !placed.has(id));
          if (leftovers.length > 0) {
            buckets[buckets.length - 1].push(...leftovers);
          }
        } else {
          buckets = partitionBalanced(allIds, colCount);
        }
        reg.mode = 'independent';
        delete reg.continuousQuestionIds;
        reg.columns.forEach((col, i) => {
          col.questionIds = buckets[i] ?? [];
        });
      } else {
        const flattened = reg.columns.flatMap((c) => c.questionIds);
        reg.mode = 'continuous';
        reg.continuousQuestionIds = flattened;
        reg.columns.forEach((col) => {
          col.questionIds = [];
        });
      }
      return finalizeCommand(paper, layout, [reg.id]);
    }

    case 'column.resize': {
      const reg = findRegion(command.regionId);
      if (!reg) {
        return { ok: false, code: 'invalid_region', message: `Region "${command.regionId}" not found.` };
      }
      if (command.weights.length !== reg.columns.length) {
        return {
          ok: false,
          code: 'invalid_weight',
          message: `Expected ${reg.columns.length} column weight(s), received ${command.weights.length}.`,
        };
      }
      if (command.weights.some((w) => !Number.isFinite(w) || w <= 0)) {
        return {
          ok: false,
          code: 'invalid_weight',
          message: 'Column widths must be positive finite numbers.',
        };
      }
      const nextWeights = normalizeColumnWeights(command.weights);
      const nextGap = command.gapMm !== undefined ? clampGapMm(command.gapMm) : reg.gapMm;
      const weightsSame = nextWeights.every((w, i) => Math.abs(w - reg.columns[i].widthWeight) < 0.001);
      if (weightsSame && nextGap === reg.gapMm) {
        return { ok: true, paper, changed: false, affectedIds: [reg.id], warnings: [] };
      }
      reg.columns.forEach((col, i) => {
        col.widthWeight = nextWeights[i];
      });
      reg.gapMm = nextGap;
      return finalizeCommand(paper, layout, [reg.id, ...reg.columns.map((c) => c.id)]);
    }

    case 'column.move': {
      const srcReg = findRegion(command.regionId);
      const dstReg = findRegion(command.destinationRegionId);
      if (!srcReg || !dstReg) {
        return { ok: false, code: 'invalid_region', message: 'Source or destination region not found.' };
      }
      const colIdx = srcReg.columns.findIndex((c) => c.id === command.columnId);
      if (colIdx === -1) {
        return { ok: false, code: 'invalid_column', message: `Column "${command.columnId}" not found.` };
      }

      // Same-region reorder / swap
      if (srcReg.id === dstReg.id) {
        if (srcReg.columns.length < 2) {
          return { ok: true, paper, changed: false, affectedIds: [srcReg.id], warnings: [] };
        }
        const [moved] = srcReg.columns.splice(colIdx, 1);
        if (command.beforeColumnId) {
          const targetIdx = srcReg.columns.findIndex((c) => c.id === command.beforeColumnId);
          srcReg.columns.splice(targetIdx >= 0 ? targetIdx : srcReg.columns.length, 0, moved);
        } else {
          srcReg.columns.push(moved);
        }
        return finalizeCommand(paper, layout, [srcReg.id, moved.id]);
      }

      // Cross-region move: only supported in independent mode and destination max 2 columns
      if (srcReg.mode !== 'independent' || dstReg.mode !== 'independent') {
        return {
          ok: false,
          code: 'unsupported_move',
          message: 'Switch both regions to Independent column mode before moving a column across regions.',
        };
      }
      if (dstReg.columns.length >= 2) {
        return {
          ok: false,
          code: 'unsupported_move',
          message: 'Destination region already has the maximum of 2 columns.',
        };
      }
      const [moved] = srcReg.columns.splice(colIdx, 1);
      if (srcReg.columns.length === 0) {
        layout.regions = layout.regions.filter((r) => r.id !== srcReg.id);
      }
      if (command.beforeColumnId) {
        const targetIdx = dstReg.columns.findIndex((c) => c.id === command.beforeColumnId);
        dstReg.columns.splice(targetIdx >= 0 ? targetIdx : dstReg.columns.length, 0, moved);
      } else {
        dstReg.columns.push(moved);
      }
      return finalizeCommand(paper, layout, [srcReg.id, dstReg.id, moved.id]);
    }

    case 'column.duplicate': {
      const reg = findRegion(command.regionId);
      if (!reg) {
        return { ok: false, code: 'invalid_region', message: `Region "${command.regionId}" not found.` };
      }
      const srcCol = reg.columns.find((c) => c.id === command.columnId);
      if (!srcCol) {
        return { ok: false, code: 'invalid_column', message: `Column "${command.columnId}" not found.` };
      }
      if (reg.columns.length >= 2) {
        return {
          ok: false,
          code: 'unsupported_move',
          message: 'Each region supports up to 2 columns. Merge or reset before adding another.',
        };
      }
      let nextPaper = paper;
      const clonedIds: string[] = [];
      if (reg.mode === 'independent' && command.withContent && srcCol.questionIds.length > 0) {
        const qMap = new Map(paper.questions.map((q) => [q.id, q]));
        const extras: PaperQuestion[] = [];
        for (const qid of srcCol.questionIds) {
          const orig = qMap.get(qid);
          if (orig) {
            const copy = cloneQuestionForDuplicate(orig);
            extras.push(copy);
            clonedIds.push(copy.id);
          }
        }
        nextPaper = { ...paper, questions: [...paper.questions, ...extras] };
      }
      const newCol: ColumnSpec = {
        id: createId('col'),
        widthWeight: 1,
        questionIds: clonedIds,
      };
      reg.columns.forEach((c) => {
        c.widthWeight = 1;
      });
      reg.columns.push(newCol);
      return finalizeCommand(nextPaper, layout, [reg.id, newCol.id, ...clonedIds]);
    }

    case 'column.merge': {
      const reg = findRegion(command.regionId);
      if (!reg) {
        return { ok: false, code: 'invalid_region', message: `Region "${command.regionId}" not found.` };
      }
      if (reg.columns.length < 2) {
        return { ok: true, paper, changed: false, affectedIds: [reg.id], warnings: [] };
      }
      const mergeSet = new Set(command.columnIds);
      const merging = reg.columns.filter((c) => mergeSet.has(c.id));
      if (merging.length < 2) {
        return { ok: false, code: 'invalid_column', message: 'Select at least two columns to merge.' };
      }
      const rawIds = merging.flatMap((c) => c.questionIds);
      let finalIds = rawIds;
      if (reg.mode === 'independent' && command.orderedIds && command.orderedIds.length === rawIds.length) {
        const validSet = new Set(rawIds);
        if (command.orderedIds.every((id) => validSet.has(id))) {
          finalIds = [...command.orderedIds];
        }
      }
      const mergedCol: ColumnSpec = {
        id: merging[0].id,
        widthWeight: 1,
        questionIds: reg.mode === 'independent' ? finalIds : [],
      };
      reg.columns = [mergedCol];
      if (reg.mode === 'continuous' && !reg.continuousQuestionIds) {
        reg.continuousQuestionIds = paper.questions.map((q) => q.id);
      }
      return finalizeCommand(paper, layout, [reg.id, mergedCol.id]);
    }

    case 'question.move': {
      const dstReg = findRegion(command.regionId);
      if (!dstReg) {
        return { ok: false, code: 'invalid_region', message: `Region "${command.regionId}" not found.` };
      }
      const validIds = new Set(paper.questions.map((q) => q.id));
      const uniqueMoveIds: string[] = [];
      for (const id of command.questionIds) {
        if (!validIds.has(id)) {
          return { ok: false, code: 'invalid_question', message: `Question "${id}" not found.` };
        }
        if (!uniqueMoveIds.includes(id)) uniqueMoveIds.push(id);
      }
      if (uniqueMoveIds.length === 0) {
        return { ok: true, paper, changed: false, affectedIds: [], warnings: [] };
      }

      let targetList: string[];
      if (dstReg.mode === 'continuous') {
        if (!dstReg.continuousQuestionIds) dstReg.continuousQuestionIds = [];
        targetList = dstReg.continuousQuestionIds;
      } else {
        const targetCol = command.columnId
          ? dstReg.columns.find((c) => c.id === command.columnId)
          : dstReg.columns[0];
        if (!targetCol) {
          return { ok: false, code: 'invalid_column', message: `Column "${command.columnId}" not found.` };
        }
        targetList = targetCol.questionIds;
      }

      // Guard against inserting relative to one of the moved items itself
      const anchorBefore = command.beforeId && !uniqueMoveIds.includes(command.beforeId) ? command.beforeId : undefined;
      const anchorAfter = command.afterId && !uniqueMoveIds.includes(command.afterId) ? command.afterId : undefined;

      for (const qid of uniqueMoveIds) {
        removeQuestionFromLayout(layout, qid);
      }

      let insertAt = targetList.length;
      if (anchorBefore) {
        const idx = targetList.indexOf(anchorBefore);
        if (idx !== -1) insertAt = idx;
      } else if (anchorAfter) {
        const idx = targetList.indexOf(anchorAfter);
        if (idx !== -1) insertAt = idx + 1;
      }
      targetList.splice(insertAt, 0, ...uniqueMoveIds);

      const prevOrder = flattenLayoutOrder(resolvePaperLayout(paper));
      const nextOrder = flattenLayoutOrder(layout);
      const sameOrder =
        prevOrder.length === nextOrder.length && prevOrder.every((id, i) => id === nextOrder[i]);
      const sameCols = JSON.stringify(resolvePaperLayout(paper)) === JSON.stringify(layout);
      if (sameOrder && sameCols) {
        return { ok: true, paper, changed: false, affectedIds: [], warnings: [] };
      }

      return finalizeCommand(paper, layout, [dstReg.id, ...uniqueMoveIds]);
    }
  }
}
