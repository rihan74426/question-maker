import { ColumnScope } from '../types';

export interface PaginationItem {
  id: string;
  isSection: boolean;
  heightPx: number;
  breakBefore?: 'none' | 'column' | 'page';
}

export interface PaginatedSheet {
  pageIndex: number;
  /** True when the paper header renders on this page (always page 0). */
  hasHeader: boolean;
  /** For columns === 2, cols[0] is first column (start), cols[1] is second column (end). */
  cols: string[][];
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
 * - Honors explicit Word-like `breakBefore: 'column' | 'page'` and avoids orphaned section headings.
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
  const safeHeaderH = Math.max(0, headerHeightPx);
  const makeEmptyPage = (pageIndex: number, hasHeader: boolean): PaginatedSheet => ({
    pageIndex,
    hasHeader,
    cols: columns === 2 ? [[], []] : [[]],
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

    activeCol.push(item.id);
    usedY += itemH;
  }

  return pages;
}
