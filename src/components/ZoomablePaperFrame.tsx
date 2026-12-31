import { ReactNode, TouchEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlignJustify,
  ArrowDown,
  ArrowUp,
  Command,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Maximize2,
  Minus,
  Plus,
  Redo2,
  Undo2,
} from 'lucide-react';
import { PAPER_SIZES_MM, PaperOrientation, PaperSettings, PaperSize, QuestionPaper, UILang } from '../types';
import { toLocalDigits } from '../utils/numbering';
import AnchoredPopover from './AnchoredPopover';
import ColumnControls from './ColumnControls';

const MM_TO_PX = 96 / 25.4;
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 2.0;

export function getPaperSheetDimensionsMm(paper: QuestionPaper): {
  widthMm: number;
  heightMm: number;
  marginMm: number;
  label: string;
} {
  if (paper.settings.twoUpLandscape) {
    return {
      widthMm: 297,
      heightMm: 210,
      marginMm: 6,
      label: '2-up A4 (297×210mm)',
    };
  }
  const raw = PAPER_SIZES_MM[paper.settings.size];
  const isLandscape = paper.settings.orientation === 'landscape';
  const widthMm = isLandscape ? raw.height : raw.width;
  const heightMm = isLandscape ? raw.width : raw.height;
  return {
    widthMm,
    heightMm,
    marginMm: paper.settings.marginMm,
    label: `${paper.settings.size}${isLandscape ? ' L' : ''} · ${widthMm}×${heightMm}mm`,
  };
}

export function clampZoomScale(scale: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(scale * 100) / 100));
}

interface ZoomablePaperFrameProps {
  paper: QuestionPaper;
  uiLang: UILang;
  children: ReactNode;
  maxViewportHeightClass?: string;
  /** Exact page count reported by PaperPreview's real pagination engine */
  pageCountOverride?: number;
  /** True when PaperPreview renders discrete physical page sheets (default: true) */
  paginatedMode?: boolean;
  /** Optional Undo / Redo actions pinned on the sticky previewer top bar */
  canUndo?: boolean;
  onUndo?: () => void;
  canRedo?: boolean;
  onRedo?: () => void;
  /** Optional settings updater for quick line/question spacing controls on the sticky bar */
  onUpdateSettings?: (patch: Partial<PaperSettings>) => void;
  /** Optional atomic paper updater for column layout controls (with Undo support) */
  onApplyPaper?: (next: QuestionPaper) => void;
  onNotify?: (msg: string) => void;
  /** Optional quick command menu launcher */
  onOpenCommands?: () => void;
}

export default function ZoomablePaperFrame({
  paper,
  uiLang,
  children,
  maxViewportHeightClass = 'lg:max-h-[calc(100vh-10.5rem)]',
  pageCountOverride,
  paginatedMode = true,
  canUndo = false,
  onUndo,
  canRedo = false,
  onRedo,
  onUpdateSettings,
  onApplyPaper,
  onNotify,
  onOpenCommands,
}: ZoomablePaperFrameProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const pinchRef = useRef<{ startDist: number; startZoom: number } | null>(null);

  const dims = useMemo(() => getPaperSheetDimensionsMm(paper), [paper]);
  const sheetWidthPx = dims.widthMm * MM_TO_PX;
  const sheetMinHeightPx = dims.heightMm * MM_TO_PX;
  const marginPx = dims.marginMm * MM_TO_PX;

  const [viewportWidth, setViewportWidth] = useState<number>(640);
  const [contentHeightPx, setContentHeightPx] = useState<number>(sheetMinHeightPx);
  const [mode, setMode] = useState<'fit' | 'width' | 'manual'>('fit');
  const [manualZoom, setManualZoom] = useState<number>(1);
  const [cleanPrintView, setCleanPrintView] = useState(false);
  const [spacingOpen, setSpacingOpen] = useState(false);
  const [layoutOpen, setLayoutOpen] = useState(false);
  const spacingTriggerRef = useRef<HTMLButtonElement>(null);
  const layoutTriggerRef = useRef<HTMLButtonElement>(null);

  const lineSpacingVal =
    typeof paper.settings.lineSpacing === 'number' && Number.isFinite(paper.settings.lineSpacing)
      ? Math.max(1.2, Math.min(2.6, paper.settings.lineSpacing))
      : 1.72;
  const questionGapVal =
    typeof paper.settings.questionGapPx === 'number' && Number.isFinite(paper.settings.questionGapPx)
      ? Math.max(4, Math.min(48, paper.settings.questionGapPx))
      : 16;

  const fitScale = useMemo(() => {
    const pad = viewportWidth < 640 ? 16 : 28;
    const avail = Math.max(200, viewportWidth - pad);
    return Math.max(MIN_ZOOM, Math.min(1.25, avail / sheetWidthPx));
  }, [viewportWidth, sheetWidthPx]);

  // Readable edit width scale: slightly zoomed in on narrow phones so text stays legible
  const editWidthScale = useMemo(() => {
    if (viewportWidth >= 640) return Math.max(fitScale, 0.92);
    return clampZoomScale(Math.max(fitScale, Math.min(0.88, (viewportWidth * 1.45) / sheetWidthPx)));
  }, [viewportWidth, fitScale, sheetWidthPx]);

  const activeScale =
    mode === 'fit' ? fitScale : mode === 'width' ? editWidthScale : manualZoom;
  const percent = Math.round(activeScale * 100);

  useLayoutEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 0) setViewportWidth(w);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const measure = () => {
      const h = el.scrollHeight;
      if (h > 0) setContentHeightPx(Math.max(h, sheetMinHeightPx));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [sheetMinHeightPx, paper, dims.widthMm, pageCountOverride]);

  const extraPageTolerancePx = 14;
  const fallbackPages = Math.max(
    1,
    Math.ceil((contentHeightPx - extraPageTolerancePx) / sheetMinHeightPx)
  );
  const estimatedPages =
    typeof pageCountOverride === 'number' && pageCountOverride >= 1
      ? pageCountOverride
      : fallbackPages;

  const pageBreakPositions = useMemo(() => {
    if (paginatedMode) return [];
    const marks: number[] = [];
    if (estimatedPages <= 1) return marks;
    for (let p = 1; p < estimatedPages; p++) {
      const y = p * sheetMinHeightPx;
      if (y < contentHeightPx - 24) marks.push(y);
    }
    return marks;
  }, [paginatedMode, estimatedPages, sheetMinHeightPx, contentHeightPx]);

  const stepZoom = useCallback(
    (delta: number) => {
      setMode('manual');
      setManualZoom((prev) => clampZoomScale((mode === 'manual' ? prev : activeScale) + delta));
    },
    [mode, activeScale]
  );

  const resetFit = useCallback(() => {
    setMode('fit');
  }, []);

  const setEditWidth = useCallback(() => {
    setMode('width');
  }, []);

  const setActualSize = useCallback(() => {
    setMode('manual');
    setManualZoom(1);
  }, []);

  const scrollPreviewTop = useCallback(() => {
    viewportRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const scrollPreviewBottom = useCallback(() => {
    const el = viewportRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, []);

  const getTouchDist = (e: TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) return 0;
    const dx = e.touches[0].clientX - e.touches[1].clientX;
    const dy = e.touches[0].clientY - e.touches[1].clientY;
    return Math.hypot(dx, dy);
  };

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      pinchRef.current = {
        startDist: getTouchDist(e),
        startZoom: activeScale,
      };
    }
  };

  const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchRef.current && pinchRef.current.startDist > 0) {
      const dist = getTouchDist(e);
      if (dist > 0) {
        const next = clampZoomScale(pinchRef.current.startZoom * (dist / pinchRef.current.startDist));
        setMode('manual');
        setManualZoom(next);
      }
    }
  };

  const handleTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) {
      pinchRef.current = null;
    }
  };

  const scaledWidth = Math.ceil(sheetWidthPx * activeScale);
  const scaledHeight = Math.ceil(contentHeightPx * activeScale);
  const pageCountLabel =
    uiLang === 'bn'
      ? `${toLocalDigits(estimatedPages, 'bn', true)} পৃষ্ঠা`
      : uiLang === 'ar'
      ? `${estimatedPages} ${estimatedPages === 1 ? 'صفحة' : 'صفحات'}`
      : `${estimatedPages} ${estimatedPages === 1 ? 'page' : 'pages'}`;

  const colsLabel =
    paper.settings.columns === 2
      ? uiLang === 'bn'
        ? '২ কলাম'
        : uiLang === 'ar'
        ? 'عمودان'
        : '2 col'
      : uiLang === 'bn'
      ? '১ কলাম'
      : uiLang === 'ar'
      ? 'عمود ١'
      : '1 col';

  const zoomOutLabel = uiLang === 'bn' ? 'ছোট করুন' : uiLang === 'ar' ? 'تصغير' : 'Zoom out';
  const zoomInLabel = uiLang === 'bn' ? 'বড় করুন' : uiLang === 'ar' ? 'تكبير' : 'Zoom in';
  const fitLabel = uiLang === 'bn' ? 'ফিট' : uiLang === 'ar' ? 'ملاءمة' : 'Fit';
  const fitTitle = uiLang === 'bn' ? 'স্ক্রিনে ফিট করুন' : uiLang === 'ar' ? 'ملاءمة عرض الصفحة' : 'Fit page width';
  const printViewLabel =
    uiLang === 'bn' ? 'প্রিন্ট রূপ' : uiLang === 'ar' ? 'عرض الطباعة' : 'Print view';

  return (
    <div className="qpm-zoom-stage rounded-xl border border-[#DCE1E8] bg-[#E8ECF2]">
      {/* Single clean grouped toolbar — popovers render via body portal so they never clip */}
      <div className="no-print qpm-zoom-toolbar relative z-20 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 rounded-t-xl border-b border-[#DCE1E8] bg-white px-2.5 py-2 text-[11px] text-[#475569] sm:px-3">
        <div className="flex min-w-0 items-center gap-1.5 truncate font-mono tabular-nums">
          <span className="truncate font-semibold text-[#17202A]">{dims.label}</span>
          <span className="text-[#94A3B8]" aria-hidden="true">·</span>
          <span>{colsLabel}</span>
          <span className="text-[#94A3B8]" aria-hidden="true">·</span>
          <span
            className={`font-sans font-semibold ${
              estimatedPages > 1 ? 'text-[#92400E]' : 'text-[#0F5E4D]'
            }`}
          >
            {pageCountLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1 sm:flex-nowrap">
          {onUndo && (
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              title={uiLang === 'bn' ? 'পিছনে যান (Undo)' : uiLang === 'ar' ? 'تراجع' : 'Undo'}
              aria-label={uiLang === 'bn' ? 'পিছনে যান' : uiLang === 'ar' ? 'تراجع' : 'Undo'}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#DCE1E8] bg-[#F8FAFC] text-[#334155] transition-colors hover:border-[#0F5E4D] hover:text-[#0F5E4D] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
          )}
          {onRedo && (
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              title={uiLang === 'bn' ? 'সামনে যান (Redo)' : uiLang === 'ar' ? 'إعادة' : 'Redo'}
              aria-label={uiLang === 'bn' ? 'সামনে যান' : uiLang === 'ar' ? 'إعادة' : 'Redo'}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#DCE1E8] bg-[#F8FAFC] text-[#334155] transition-colors hover:border-[#0F5E4D] hover:text-[#0F5E4D] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          )}
          {onUpdateSettings && (
            <>
              <button
                ref={layoutTriggerRef}
                type="button"
                onClick={() => {
                  setSpacingOpen(false);
                  setLayoutOpen((v) => !v);
                }}
                aria-expanded={layoutOpen}
                aria-label={uiLang === 'bn' ? 'পৃষ্ঠার মাপ ও বিন্যাস' : uiLang === 'ar' ? 'إعدادات الصفحة' : 'Page setup'}
                className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                  layoutOpen
                    ? 'border-[#0F5E4D] bg-[#F0FDF9] text-[#0F5E4D]'
                    : 'border-[#DCE1E8] bg-[#F8FAFC] text-[#334155] hover:border-[#0F5E4D] hover:text-[#0F5E4D]'
                }`}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">
                  {uiLang === 'bn' ? 'পৃষ্ঠা' : uiLang === 'ar' ? 'الصفحة' : 'Page'}
                </span>
              </button>
              <AnchoredPopover
                open={layoutOpen}
                anchorRef={layoutTriggerRef}
                onClose={() => setLayoutOpen(false)}
                widthPx={268}
                ariaLabel={uiLang === 'bn' ? 'পৃষ্ঠার মাপ ও বিন্যাস' : uiLang === 'ar' ? 'إعدادات الصفحة' : 'Page setup'}
              >
                <div className="space-y-3">
                  <div className="font-semibold text-[#17202A]">
                    {uiLang === 'bn' ? 'পৃষ্ঠার মাপ ও বিন্যাস' : uiLang === 'ar' ? 'إعدادات الصفحة' : 'Page setup'}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#475569]">
                        {uiLang === 'bn' ? 'মাপ' : uiLang === 'ar' ? 'الحجم' : 'Size'}
                      </span>
                      <select
                        value={paper.settings.size}
                        onChange={(e) => onUpdateSettings({ size: e.target.value as PaperSize })}
                        className="h-8 w-full rounded-lg border border-[#DCE1E8] bg-white px-2 text-xs text-[#17202A]"
                      >
                        {(Object.keys(PAPER_SIZES_MM) as PaperSize[]).map((sz) => (
                          <option key={sz} value={sz}>{PAPER_SIZES_MM[sz].label}</option>
                        ))}
                      </select>
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#475569]">
                        {uiLang === 'bn' ? 'দিক' : uiLang === 'ar' ? 'الاتجاه' : 'Orientation'}
                      </span>
                      <select
                        value={paper.settings.orientation || 'portrait'}
                        onChange={(e) => onUpdateSettings({ orientation: e.target.value as PaperOrientation })}
                        className="h-8 w-full rounded-lg border border-[#DCE1E8] bg-white px-2 text-xs text-[#17202A]"
                      >
                        <option value="portrait">{uiLang === 'bn' ? 'লম্বা' : uiLang === 'ar' ? 'عمودي' : 'Portrait'}</option>
                        <option value="landscape">{uiLang === 'bn' ? 'আড়াআড়ি' : uiLang === 'ar' ? 'أفقي' : 'Landscape'}</option>
                      </select>
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {([1, 2] as const).map((cols) => (
                      <button
                        key={cols}
                        type="button"
                        onClick={() => onUpdateSettings({ columns: cols })}
                        className={`h-8 rounded-lg border text-xs font-medium transition-colors ${
                          paper.settings.columns === cols
                            ? 'border-[#0F5E4D] bg-[#0F5E4D] text-white'
                            : 'border-[#DCE1E8] bg-[#F8FAFC] text-[#334155] hover:border-[#0F5E4D]'
                        }`}
                      >
                        {cols === 1
                          ? uiLang === 'bn' ? '১ কলাম' : uiLang === 'ar' ? 'عمود ١' : '1 column'
                          : uiLang === 'bn' ? '২ কলাম' : uiLang === 'ar' ? 'عمودان' : '2 columns'}
                      </button>
                    ))}
                  </div>
                  <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-[#DCE1E8] px-2.5 py-2">
                    <span className="text-[11px] font-medium text-[#334155]">
                      {uiLang === 'bn'
                        ? 'A4 আড়াআড়িতে ২ কপি (প্লে–৫ম)'
                        : uiLang === 'ar'
                        ? 'نسختان على ورقة A4 أفقية'
                        : '2-up half-sheets (Play–5)'}
                    </span>
                    <input
                      type="checkbox"
                      checked={Boolean(paper.settings.twoUpLandscape)}
                      onChange={(e) => onUpdateSettings({ twoUpLandscape: e.target.checked })}
                      className="h-4 w-4 accent-[#0F5E4D]"
                    />
                  </label>
                  {!paper.settings.twoUpLandscape && (
                    <label className="block space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-[#475569]">
                        <span>{uiLang === 'bn' ? 'মার্জিন (mm)' : uiLang === 'ar' ? 'الهامش (mm)' : 'Margins (mm)'}</span>
                        <span className="font-mono font-semibold text-[#17202A] tabular-nums">{paper.settings.marginMm}mm</span>
                      </div>
                      <input
                        type="range"
                        min={5}
                        max={22}
                        step={1}
                        value={paper.settings.marginMm}
                        onChange={(e) => onUpdateSettings({ marginMm: Number(e.target.value) })}
                        className="w-full accent-[#0F5E4D]"
                      />
                    </label>
                  )}
                </div>
              </AnchoredPopover>
            </>
          )}
          {onApplyPaper && (
            <ColumnControls
              paper={paper}
              uiLang={uiLang}
              onApplyPaper={onApplyPaper}
              onNotify={onNotify}
            />
          )}
          {onUpdateSettings && (
            <>
              <button
                ref={spacingTriggerRef}
                type="button"
                onClick={() => {
                  setLayoutOpen(false);
                  setSpacingOpen((v) => !v);
                }}
                aria-expanded={spacingOpen}
                title={
                  uiLang === 'bn'
                    ? 'লাইন ও প্রশ্নের ফাঁকা জায়গা'
                    : uiLang === 'ar'
                    ? 'تباعد الأسطر والأسئلة'
                    : `Spacing (${lineSpacingVal.toFixed(2)} / ${questionGapVal}px)`
                }
                aria-label={
                  uiLang === 'bn'
                    ? 'লাইন ও প্রশ্নের ফাঁকা জায়গা'
                    : uiLang === 'ar'
                    ? 'تباعد الأسطر والأسئلة'
                    : 'Line and question spacing'
                }
                className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                  spacingOpen
                    ? 'border-[#0F5E4D] bg-[#0F5E4D] text-white'
                    : 'border-[#DCE1E8] bg-[#F8FAFC] text-[#334155] hover:border-[#0F5E4D] hover:text-[#0F5E4D]'
                }`}
              >
                <AlignJustify className="h-3.5 w-3.5" />
                <span className="hidden md:inline">
                  {uiLang === 'bn' ? 'ফাঁকা' : uiLang === 'ar' ? 'تباعد' : 'Spacing'}
                </span>
              </button>
              <AnchoredPopover
                open={spacingOpen}
                anchorRef={spacingTriggerRef}
                onClose={() => setSpacingOpen(false)}
                widthPx={256}
                ariaLabel={uiLang === 'bn' ? 'লাইন ও প্রশ্নের ফাঁকা জায়গা' : uiLang === 'ar' ? 'تباعد الأسطر والأسئلة' : 'Line and question spacing'}
              >
                <div className="space-y-2.5">
                  <div className="font-semibold text-[#17202A]">
                    {uiLang === 'bn'
                      ? 'লাইন ও প্রশ্নের ফাঁকা জায়গা'
                      : uiLang === 'ar'
                      ? 'تباعد الأسطر والأسئلة'
                      : 'Line & question spacing'}
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {[
                      {
                        label: uiLang === 'bn' ? 'কম' : uiLang === 'ar' ? 'ضيق' : 'Tight',
                        ls: 1.45,
                        gap: 10,
                      },
                      {
                        label: uiLang === 'bn' ? 'স্বাভাবিক' : uiLang === 'ar' ? 'عادي' : 'Normal',
                        ls: 1.72,
                        gap: 16,
                      },
                      {
                        label: uiLang === 'bn' ? 'বেশি' : uiLang === 'ar' ? 'واسع' : 'Roomy',
                        ls: 2.05,
                        gap: 26,
                      },
                    ].map((preset) => {
                      const active =
                        Math.abs(lineSpacingVal - preset.ls) < 0.04 &&
                        Math.abs(questionGapVal - preset.gap) <= 1;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() =>
                            onUpdateSettings({ lineSpacing: preset.ls, questionGapPx: preset.gap })
                          }
                          className={`rounded-md border px-1.5 py-1.5 text-[11px] font-medium transition-colors ${
                            active
                              ? 'border-[#0F5E4D] bg-[#F0FDF9] text-[#0F5E4D]'
                              : 'border-[#DCE1E8] bg-[#F8FAFC] text-[#475569] hover:border-[#0F5E4D]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                  <label className="block space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-[#475569]">
                      <span>{uiLang === 'bn' ? 'লাইনের দূরত্ব' : uiLang === 'ar' ? 'تباعد الأسطر' : 'Line spacing'}</span>
                      <input
                        type="number"
                        min={1.2}
                        max={2.6}
                        step={0.05}
                        value={lineSpacingVal}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          if (Number.isFinite(n)) {
                            onUpdateSettings({
                              lineSpacing: Math.max(1.2, Math.min(2.6, Math.round(n * 100) / 100)),
                            });
                          }
                        }}
                        className="w-16 rounded border border-[#DCE1E8] px-1.5 py-0.5 text-end font-mono text-[11px] text-[#17202A] tabular-nums focus:border-[#0F5E4D] focus:outline-none"
                      />
                    </div>
                    <input
                      type="range"
                      min={1.2}
                      max={2.6}
                      step={0.05}
                      value={lineSpacingVal}
                      onChange={(e) => onUpdateSettings({ lineSpacing: Number(e.target.value) })}
                      className="w-full accent-[#0F5E4D]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-[#475569]">
                      <span>{uiLang === 'bn' ? 'প্রশ্নের ফাঁকা' : uiLang === 'ar' ? 'فراغ الأسئلة' : 'Question gap (px)'}</span>
                      <input
                        type="number"
                        min={4}
                        max={48}
                        step={2}
                        value={questionGapVal}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          if (Number.isFinite(n)) {
                            onUpdateSettings({
                              questionGapPx: Math.max(4, Math.min(48, Math.round(n))),
                            });
                          }
                        }}
                        className="w-16 rounded border border-[#DCE1E8] px-1.5 py-0.5 text-end font-mono text-[11px] text-[#17202A] tabular-nums focus:border-[#0F5E4D] focus:outline-none"
                      />
                    </div>
                    <input
                      type="range"
                      min={4}
                      max={48}
                      step={2}
                      value={questionGapVal}
                      onChange={(e) => onUpdateSettings({ questionGapPx: Number(e.target.value) })}
                      className="w-full accent-[#0F5E4D]"
                    />
                  </label>
                </div>
              </AnchoredPopover>
            </>
          )}
          {onOpenCommands && (
            <button
              type="button"
              onClick={onOpenCommands}
              title={
                uiLang === 'bn'
                  ? 'কুইক কমান্ড (Ctrl+K)'
                  : uiLang === 'ar'
                  ? 'أوامر سريعة (Ctrl+K)'
                  : 'Quick commands (Ctrl+K)'
              }
              aria-label="Quick commands"
              className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[#DCE1E8] bg-[#F8FAFC] px-2 text-xs font-medium text-[#334155] transition-colors hover:border-[#0F5E4D] hover:text-[#0F5E4D]"
            >
              <Command className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={scrollPreviewTop}
            title={uiLang === 'bn' ? 'প্রিভিউয়ের উপরে যান' : uiLang === 'ar' ? 'الانتقال للأعلى' : 'Jump to top of preview'}
            aria-label={uiLang === 'bn' ? 'উপরে যান' : uiLang === 'ar' ? 'للأعلى' : 'Jump to top'}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#DCE1E8] bg-[#F8FAFC] text-[#334155] transition-colors hover:border-[#0F5E4D] hover:text-[#0F5E4D]"
          >
            <ArrowUp className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={scrollPreviewBottom}
            title={uiLang === 'bn' ? 'প্রিভিউয়ের নিচে যান' : uiLang === 'ar' ? 'الانتقال للأسفل' : 'Jump to bottom of preview'}
            aria-label={uiLang === 'bn' ? 'নিচে যান' : uiLang === 'ar' ? 'للأسفل' : 'Jump to bottom'}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#DCE1E8] bg-[#F8FAFC] text-[#334155] transition-colors hover:border-[#0F5E4D] hover:text-[#0F5E4D]"
          >
            <ArrowDown className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => setCleanPrintView((v) => !v)}
            title={
              uiLang === 'bn'
                ? 'এডিট চিহ্ন ছাড়া হুবহু প্রিন্ট রূপ দেখুন'
                : uiLang === 'ar'
                ? 'معاينة الطباعة الصافية بدون علامات التحرير'
                : 'Preview exact printed sheet without edit hints'
            }
            aria-pressed={cleanPrintView}
            className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors ${
              cleanPrintView
                ? 'border-[#0F5E4D] bg-[#0F5E4D] text-white'
                : 'border-[#DCE1E8] bg-[#F8FAFC] text-[#334155] hover:border-[#0F5E4D] hover:text-[#0F5E4D]'
            }`}
          >
            {cleanPrintView ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
            <span className="hidden sm:inline">{printViewLabel}</span>
          </button>
          <button
            type="button"
            onClick={() => stepZoom(-0.15)}
            aria-label={zoomOutLabel}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#DCE1E8] bg-[#F8FAFC] text-[#334155] hover:border-[#0F5E4D] hover:text-[#0F5E4D]"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={resetFit}
            title={fitTitle}
            className="min-w-[44px] rounded-md border border-[#DCE1E8] bg-white px-1.5 py-1 text-center font-mono text-[11px] font-medium text-[#17202A] tabular-nums hover:border-[#0F5E4D]"
          >
            {percent}%
          </button>
          <button
            type="button"
            onClick={() => stepZoom(0.15)}
            aria-label={zoomInLabel}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#DCE1E8] bg-[#F8FAFC] text-[#334155] hover:border-[#0F5E4D] hover:text-[#0F5E4D]"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={resetFit}
            className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium ${
              mode === 'fit'
                ? 'border-[#0F5E4D] bg-[#F0FDF9] text-[#0F5E4D]'
                : 'border-[#DCE1E8] bg-white text-[#475569] hover:border-[#0F5E4D]'
            }`}
          >
            <Maximize2 className="h-3 w-3" />
            {fitLabel}
          </button>
          <button
            type="button"
            onClick={setEditWidth}
            className={`inline-flex h-7 items-center rounded-md border px-2 text-[11px] font-medium sm:hidden ${
              mode === 'width'
                ? 'border-[#0F5E4D] bg-[#F0FDF9] text-[#0F5E4D]'
                : 'border-[#DCE1E8] bg-white text-[#475569] hover:border-[#0F5E4D]'
            }`}
          >
            {uiLang === 'bn' ? 'পড়ার মাপ' : uiLang === 'ar' ? 'عرض القراءة' : 'Read'}
          </button>
          <button
            type="button"
            onClick={setActualSize}
            className={`hidden h-7 items-center rounded-md border px-2 font-mono text-[11px] font-medium sm:inline-flex ${
              mode === 'manual' && Math.abs(manualZoom - 1) < 0.01
                ? 'border-[#0F5E4D] bg-[#F0FDF9] text-[#0F5E4D]'
                : 'border-[#DCE1E8] bg-white text-[#475569] hover:border-[#0F5E4D]'
            }`}
          >
            100%
          </button>
        </div>
      </div>

      {/* Scrollable, pinch-zoomable true-to-print sheet viewport */}
      <div
        ref={viewportRef}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className={`qpm-zoom-viewport overflow-auto px-2 pb-4 pt-3 sm:px-4 sm:pb-6 sm:pt-4 ${maxViewportHeightClass}`}
      >
        <div
          className="qpm-zoom-sizer mx-auto"
          style={{
            width: `${scaledWidth}px`,
            height: `${scaledHeight}px`,
            position: 'relative',
          }}
        >
          <div
            ref={contentRef}
            className={`qpm-zoom-canvas relative ${cleanPrintView ? 'clean-print-view' : ''}`}
            style={{
              width: `${sheetWidthPx}px`,
              transform: `scale(${activeScale})`,
              transformOrigin: 'top left',
            }}
          >
            {children}

            {/* Screen-only faint margin frame for legacy non-paginated mode */}
            {!paginatedMode && !cleanPrintView && !paper.settings.twoUpLandscape && (
              <div
                aria-hidden="true"
                className="no-print preview-margin-guide pointer-events-none absolute z-10"
                style={{
                  top: `${marginPx}px`,
                  left: `${marginPx}px`,
                  width: `${sheetWidthPx - marginPx * 2}px`,
                  height: `${sheetMinHeightPx - marginPx * 2}px`,
                }}
              />
            )}

            {/* Screen-only dashed page-break guides for legacy non-paginated mode */}
            {!paginatedMode &&
              !cleanPrintView &&
              pageBreakPositions.map((topPx, idx) => (
                <div
                  key={idx}
                  aria-hidden="true"
                  className="no-print preview-page-break-guide pointer-events-none absolute inset-x-0 z-20 flex items-center justify-center"
                  style={{ top: `${topPx}px` }}
                >
                  <div className="w-full border-t-2 border-dashed border-[#D97706]/70" />
                  <span className="absolute rounded-full border border-[#D97706]/50 bg-[#FFFBEB] px-2.5 py-0.5 font-sans text-[10px] font-semibold text-[#92400E] shadow-xs">
                    {uiLang === 'bn'
                      ? `পৃষ্ঠা ${toLocalDigits(idx + 1, 'bn', true)} শেষ · পৃষ্ঠা ${toLocalDigits(idx + 2, 'bn', true)}`
                      : uiLang === 'ar'
                      ? `نهاية صفحة ${idx + 1} · صفحة ${idx + 2}`
                      : `Page ${idx + 1} ends · Page ${idx + 2}`}
                  </span>
                </div>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}
