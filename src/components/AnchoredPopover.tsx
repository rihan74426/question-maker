import { ReactNode, RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface AnchoredPopoverProps {
  open: boolean;
  anchorRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  widthPx?: number;
  align?: 'start' | 'end';
  ariaLabel: string;
  children: ReactNode;
}

const VIEWPORT_MARGIN = 12;

export default function AnchoredPopover({
  open,
  anchorRef,
  onClose,
  widthPx = 272,
  align = 'end',
  ariaLabel,
  children,
}: AnchoredPopoverProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; maxHeight: number; width: number }>({
    top: 64,
    left: VIEWPORT_MARGIN,
    maxHeight: 420,
    width: widthPx,
  });

  const updatePosition = useCallback(() => {
    const anchor = anchorRef.current;
    if (!anchor || typeof window === 'undefined') return;
    const rect = anchor.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const effectiveWidth = Math.min(widthPx, Math.max(220, vw - VIEWPORT_MARGIN * 2));

    const isRtl = document.documentElement.dir === 'rtl';
    let left =
      align === 'end'
        ? isRtl
          ? rect.left
          : rect.right - effectiveWidth
        : isRtl
        ? rect.right - effectiveWidth
        : rect.left;

    left = Math.max(VIEWPORT_MARGIN, Math.min(vw - effectiveWidth - VIEWPORT_MARGIN, left));

    const panelHeight = panelRef.current?.offsetHeight ?? 280;
    const spaceBelow = vh - rect.bottom - VIEWPORT_MARGIN;
    const spaceAbove = rect.top - VIEWPORT_MARGIN;
    const openUp = spaceBelow < Math.min(panelHeight, 220) && spaceAbove > spaceBelow;

    const top = openUp
      ? Math.max(VIEWPORT_MARGIN, rect.top - Math.min(panelHeight, spaceAbove) - 8)
      : Math.min(vh - 80, rect.bottom + 8);
    const maxHeight = Math.max(160, openUp ? spaceAbove - 8 : spaceBelow - 8);

    setCoords({ top, left, maxHeight, width: effectiveWidth });
  }, [anchorRef, align, widthPx]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const raf = window.requestAnimationFrame(updatePosition);
    return () => window.cancelAnimationFrame(raf);
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onResizeOrScroll = () => updatePosition();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
        anchorRef.current?.focus();
      }
    };
    window.addEventListener('resize', onResizeOrScroll);
    window.addEventListener('scroll', onResizeOrScroll, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', onResizeOrScroll);
      window.removeEventListener('scroll', onResizeOrScroll, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose, updatePosition, anchorRef]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-[70] cursor-default"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-label={ariaLabel}
        style={{
          position: 'fixed',
          top: `${coords.top}px`,
          left: `${coords.left}px`,
          width: `${coords.width}px`,
          maxHeight: `${coords.maxHeight}px`,
        }}
        className="z-[80] overflow-y-auto rounded-xl border border-[#DCE1E8] bg-white p-3.5 text-start text-xs text-[#17202A] shadow-2xl"
      >
        {children}
      </div>
    </>,
    document.body
  );
}
