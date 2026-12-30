import { ColumnScope } from '../types';

export interface PaginationItem {
  id: string;
  isSection: boolean;
  heightPx: number;
  breakBefore?: 'none' | 'column' | 'page';
  /** Optional Word-like split support for multi-item groups (e.g. 12 fill-ins or short Qs). */
  groupHeadHeightPx?: number;
  subItemHeightsPx?: number[];
}

export interface PaginatedPlacement {
  id: string;
  /** Present when a tall group question is split cleanly across columns/pages. */
  subRange?: { start: number; end: number };
  /** True for continuation chunks after the first slice of a split group. */
  isContinuation?: boolean;
}

export interface PaginatedSheet {
  pageIndex: number;
  /** True when the paper header renders on this page (always page 0). */
  hasHeader: boolean;
  /** Backward-compatible ID list per column. */
  cols: string[][];
  /** Rich placement list per column (includes split group slices). */
  colPlacements?: PaginatedPlacement[][];
}

export interface PaginateOptions {
  items: PaginationItem[];
  columns: 1 | 2;
  columnScope: ColumnScope;
  headerHeightPx: number;
  pageContentHeightPx: number;
  /** Small tolerance to prevent sub-pixel jitter from spilling a fitting last item. */
  tolerancePx?: number;
}

/**
 * Splits a sequential list of measured paper blocks into real physical pages and columns.
 * - 1-column mode: fills Page 1 top-to-bottom, then starts Page 2, etc.
 * - 2-column mode: fills Page 1 Column 1, then Page 1 Column 2, then Page 2 Column 1, etc.
 * - Honors explicit Word-like `breakBefore: 'column' | 'page'`, avoids orphaned section headings,
 *   and splits tall multi-item `group` blocks across columns/pages like a word processor.
 */
export function paginatePaperItems({
  items,
  columns,
  columnScope,
  headerHeightPx,
  pageContentHeightPx,
  tolerancePx = 4,
}: PaginateOptions): PaginatedSheet[] {
  const safePageH = Math.max(120, pageContentHeightPx);
  const safeHeaderH = Math.max(0, Math.min(headerHeightPx, safePageH * 0.72));

  const makeEmptyPage = (pageIndex: number, hasHeader: boolean): PaginatedSheet => ({
    pageIndex,
    hasHeader,
    cols: columns === 2 ? [[], []] : [[]],
    colPlacements: columns === 2 ? [[], []] : [[]],
  });

  if (items.length === 0) {
    return [makeEmptyPage(0, true)];
  }

  const colCapacity = (pageIdx: number, colIdx: number): number => {
    if (columns === 2 && columnScope === 'questions') {
      return pageIdx === 0 ? Math.max(80, safePageH - safeHeaderH) : safePageH;
    }
    if (pageIdx === 0 && colIdx === 0) {
      return Math.max(80, safePageH - safeHeaderH);
    }
    return safePageH;
  };

  const pages: PaginatedSheet[] = [makeEmptyPage(0, true)];
  let pageIdx = 0;
  let colIdx = 0;
  let usedY = 0;

  const pushPlacement = (placement: PaginatedPlacement) => {
    pages[pageIdx].cols[colIdx].push(placement.id);
    pages[pageIdx].colPlacements![colIdx].push(placement);
  };

  const advanceColumn = () => {
    if (columns === 2 && colIdx === 0) {
      colIdx = 1;
      usedY = 0;
    } else {
      pageIdx += 1;
      colIdx = 0;
      usedY = 0;
      pages.push(makeEmptyPage(pageIdx, false));
    }
  };

  const advancePage = () => {
    pageIdx += 1;
    colIdx = 0;
    usedY = 0;
    pages.push(makeEmptyPage(pageIdx, false));
  };

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const itemH = Math.max(12, item.heightPx);
    const curCol = pages[pageIdx].cols[colIdx];
    const isPageEmpty = pages[pageIdx].cols.every((c) => c.length === 0);

    // Explicit Word-style breaks
    if (item.breakBefore === 'page' && !isPageEmpty) {
      advancePage();
    } else if (item.breakBefore === 'column' && curCol.length > 0) {
      advanceColumn();
    }

    let capacity = colCapacity(pageIdx, colIdx);
    let activeCol = pages[pageIdx].cols[colIdx];

    // Word-like splitting for tall group blocks with sub-items
    const subHeights = item.subItemHeightsPx;
    if (subHeights && subHeights.length >= 2 && usedY + itemH > capacity + tolerancePx) {
      const headH = Math.max(0, item.groupHeadHeightPx ?? 28);
      const firstSubH = Math.max(12, subHeights[0]);
      // If not even header + first sub-item fits here and column isn't empty, jump to next column first
      if (activeCol.length > 0 && usedY + headH + firstSubH > capacity + tolerancePx) {
        advanceColumn();
        capacity = colCapacity(pageIdx, colIdx);
        activeCol = pages[pageIdx].cols[colIdx];
      }

      // If it now fits completely in the fresh column, place it whole
      if (usedY + itemH <= capacity + tolerancePx) {
        pushPlacement({ id: item.id });
        usedY += itemH;
        continue;
      }

      // Otherwise flow sub-items continuously across columns/pages
      let cursor = 0;
      let chunkIdx = 0;
      while (cursor < subHeights.length) {
        const curCap = colCapacity(pageIdx, colIdx);
        const curActiveLen = pages[pageIdx].cols[colIdx].length;
        const prefixH = chunkIdx === 0 ? headH : 16; // small continuation line
        let remaining = curCap - usedY - prefixH + tolerancePx;
        if (curActiveLen > 0 && remaining < Math.max(12, subHeights[cursor])) {
          advanceColumn();
          continue;
        }

        let end = cursor;
        let consumed = 0;
        while (end < subHeights.length) {
          const h = Math.max(12, subHeights[end]);
          if (end > cursor && consumed + h > remaining) break;
          consumed += h;
          end += 1;
        }
        // Guarantee forward progress
        if (end === cursor) {
          consumed = Math.max(12, subHeights[cursor]);
          end += 1;
        }

        pushPlacement({
          id: item.id,
          subRange: { start: cursor, end },
          isContinuation: chunkIdx > 0,
        });
        usedY += prefixH + consumed;
        cursor = end;
        chunkIdx += 1;

        if (cursor < subHeights.length) {
          advanceColumn();
        }
      }
      continue;
    }

    // Check fit in current column; always allow at least 1 item in an empty column to guarantee progress
    const doesNotFit = usedY + itemH > capacity + tolerancePx;

    // Keep-with-next: avoid stranding a section heading at the bottom of a column/page
    const nextItem = items[i + 1];
    const wouldOrphanSection =
      item.isSection &&
      nextItem &&
      !nextItem.isSection &&
      nextItem.breakBefore !== 'column' &&
      nextItem.breakBefore !== 'page' &&
      usedY + itemH + Math.max(12, nextItem.heightPx) > capacity + tolerancePx;

    if (activeCol.length > 0 && (doesNotFit || wouldOrphanSection)) {
      advanceColumn();
      capacity = colCapacity(pageIdx, colIdx);
      activeCol = pages[pageIdx].cols[colIdx];
    }

    pushPlacement({ id: item.id });
    usedY += itemH;
  }

  return pages;
}
