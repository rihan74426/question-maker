import { ColumnSpec, PAPER_SIZES_MM, PaperOrientation, PaperSize } from '../types';
import { getColumnFractions } from '../domain/paperLayout';

/** Standard CSS reference DPI (96 px per 25.4 mm). */
export const PX_PER_MM = 96 / 25.4;
/** OOXML Word twips (1440 twips per inch = 56.6929 twips per mm). */
export const TWIPS_PER_MM = 1440 / 25.4;

export function mmToPx(mm: number): number {
  return Math.round(mm * PX_PER_MM * 100) / 100;
}

export function pxToMm(px: number): number {
  return Math.round((px / PX_PER_MM) * 100) / 100;
}

export function mmToTwips(mm: number): number {
  return Math.round(mm * TWIPS_PER_MM);
}

export function pxToTwips(px: number): number {
  return mmToTwips(pxToMm(px));
}

export interface SheetGeometryMm {
  widthMm: number;
  heightMm: number;
  marginMm: number;
  usableWidthMm: number;
  usableHeightMm: number;
}

export function getSheetGeometryMm(
  size: PaperSize,
  orientation: PaperOrientation = 'portrait',
  marginMm = 12
): SheetGeometryMm {
  const base = PAPER_SIZES_MM[size] ?? PAPER_SIZES_MM.A4;
  const widthMm = orientation === 'landscape' ? base.height : base.width;
  const heightMm = orientation === 'landscape' ? base.width : base.height;
  const safeMargin = Math.max(4, Math.min(35, Number.isFinite(marginMm) ? marginMm : 12));
  return {
    widthMm,
    heightMm,
    marginMm: safeMargin,
    usableWidthMm: Math.max(40, widthMm - safeMargin * 2),
    usableHeightMm: Math.max(60, heightMm - safeMargin * 2),
  };
}

export function computeColumnWidthsMm(
  usableWidthMm: number,
  columns: ColumnSpec[],
  gapMm = 7
): number[] {
  if (columns.length <= 1) return [usableWidthMm];
  const safeGap = Math.max(0, Math.min(gapMm, usableWidthMm * 0.25));
  const netWidth = Math.max(20, usableWidthMm - safeGap * (columns.length - 1));
  const fractions = getColumnFractions(columns);
  return fractions.map((f) => Math.round(netWidth * f * 100) / 100);
}

export function computeColumnWidthsPx(
  usableWidthPx: number,
  columns: ColumnSpec[],
  gapPx = mmToPx(7)
): number[] {
  if (columns.length <= 1) return [usableWidthPx];
  const safeGap = Math.max(0, Math.min(gapPx, usableWidthPx * 0.25));
  const netWidth = Math.max(40, usableWidthPx - safeGap * (columns.length - 1));
  const fractions = getColumnFractions(columns);
  return fractions.map((f) => Math.round(netWidth * f * 100) / 100);
}
