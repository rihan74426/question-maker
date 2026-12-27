import { ReactNode, TouchEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minus, Plus } from 'lucide-react';
import { PAPER_SIZES_MM, QuestionPaper, UILang } from '../types';

const MM_TO_PX = 96 / 25.4;
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 2.0;

export function getPaperSheetDimensionsMm(paper: QuestionPaper): {
  widthMm: number;
  heightMm: number;
  label: string;
} {
  if (paper.settings.twoUpLandscape) {
    return {
      widthMm: 285,
      heightMm: 198,
      label: '2-up A4 (285 × 198 mm)',
    };
  }
  const raw = PAPER_SIZES_MM[paper.settings.size];
  const isLandscape = paper.settings.orientation === 'landscape';
  const widthMm = isLandscape ? raw.height : raw.width;
  const heightMm = isLandscape ? raw.width : raw.height;
  return {
    widthMm,
    heightMm,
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
}

export default function ZoomablePaperFrame({
  paper,
  uiLang,
  children,
  maxViewportHeightClass = 'lg:max-h-[calc(100vh-10.5rem)]',
}: ZoomablePaperFrameProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const pinchRef = useRef<{ startDist: number; startZoom: number } | null>(null);

  const dims = useMemo(() => getPaperSheetDimensionsMm(paper), [paper]);
  const sheetWidthPx = dims.widthMm * MM_TO_PX;
  const sheetMinHeightPx = dims.heightMm * MM_TO_PX;

  const [viewportWidth, setViewportWidth] = useState<number>(640);
  const [contentHeightPx, setContentHeightPx] = useState<number>(sheetMinHeightPx);
  const [mode, setMode] = useState<'fit' | 'manual'>('fit');
  const [manualZoom, setManualZoom] = useState<number>(1);

  const fitScale = useMemo(() => {
    const pad = viewportWidth < 640 ? 16 : 28;
    const avail = Math.max(200, viewportWidth - pad);
    return Math.max(MIN_ZOOM, Math.min(1.25, avail / sheetWidthPx));
  }, [viewportWidth, sheetWidthPx]);

  const activeScale = mode === 'fit' ? fitScale : manualZoom;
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
  }, [sheetMinHeightPx, paper, dims.widthMm]);

  const stepZoom = useCallback(
    (delta: number) => {
      setMode('manual');
      setManualZoom((prev) => clampZoomScale((mode === 'fit' ? fitScale : prev) + delta));
    },
    [mode, fitScale]
  );

  const resetFit = useCallback(() => {
    setMode('fit');
  }, []);

  const setActualSize = useCallback(() => {
    setMode('manual');
    setManualZoom(1);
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
        startZoom: mode === 'fit' ? fitScale : manualZoom,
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

  return (
    <div className="qpm-zoom-stage overflow-hidden rounded-xl border border-[#DCE1E8] bg-[#E8ECF2]">
      {/* Compact zoom & paper-spec toolbar */}
      <div className="no-print qpm-zoom-toolbar flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE1E8] bg-white px-2.5 py-1.5 text-[11px] text-[#475569] sm:px-3">
        <div className="flex min-w-0 items-center gap-1.5 truncate font-mono tabular-nums">
          <span className="truncate font-semibold text-[#17202A]">{dims.label}</span>
          <span className="text-[#94A3B8]">·</span>
          <span>{colsLabel}</span>
          {!paper.settings.twoUpLandscape && (
            <>
              <span className="hidden text-[#94A3B8] sm:inline">·</span>
              <span className="hidden sm:inline">{paper.settings.marginMm}mm</span>
            </>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => stepZoom(-0.15)}
            aria-label={uiLang === 'bn' ? 'ছোট করুন' : 'Zoom out'}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#DCE1E8] bg-[#F8FAFC] text-[#334155] hover:border-[#0F5E4D] hover:text-[#0F5E4D]"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={resetFit}
            title={uiLang === 'bn' ? 'স্ক্রিনে ফিট করুন' : 'Fit page width'}
            className="min-w-[44px] rounded-md border border-[#DCE1E8] bg-white px-1.5 py-1 text-center font-mono text-[11px] font-medium text-[#17202A] tabular-nums hover:border-[#0F5E4D]"
          >
            {percent}%
          </button>
          <button
            type="button"
            onClick={() => stepZoom(0.15)}
            aria-label={uiLang === 'bn' ? 'বড় করুন' : 'Zoom in'}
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
            {uiLang === 'bn' ? 'ফিট' : 'Fit'}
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
        className={`qpm-zoom-viewport overflow-auto p-2 sm:p-3.5 ${maxViewportHeightClass}`}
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
            className="qpm-zoom-canvas"
            style={{
              width: `${sheetWidthPx}px`,
              transform: `scale(${activeScale})`,
              transformOrigin: 'top left',
            }}
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
