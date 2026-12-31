import { useEffect, useRef } from 'react';
import { ArrowRightLeft, Columns2, X } from 'lucide-react';
import type { PaperQuestion, QuestionPaper, UILang } from '../types';
import { executePaperCommand, resolvePaperLayout } from '../domain/paperLayout';

interface MoveQuestionSheetProps {
  paper: QuestionPaper;
  question: PaperQuestion | null;
  uiLang: UILang;
  onClose: () => void;
  onApplyPaper: (next: QuestionPaper) => void;
  onMoved?: (message: string) => void;
}

const LABELS = {
  en: {
    title: 'Move question to column',
    col1: 'Column 1',
    col2: 'Column 2',
    current: 'Current',
    countSuffix: 'items',
    switchHint: 'Moving to a specific column switches this paper to Independent column mode.',
    movedTo: 'Moved to',
    cancel: 'Cancel',
  },
  bn: {
    title: 'প্রশ্ন অন্য কলামে নিন',
    col1: 'কলাম ১',
    col2: 'কলাম ২',
    current: 'বর্তমান',
    countSuffix: 'টি আইটেম',
    switchHint: 'নির্দিষ্ট কলামে সরালে স্বতন্ত্র কলাম মোড চালু হবে।',
    movedTo: 'সরানো হয়েছে:',
    cancel: 'বাতিল',
  },
  ar: {
    title: 'نقل السؤال إلى عمود',
    col1: 'العمود ١',
    col2: 'العمود ٢',
    current: 'الحالي',
    countSuffix: 'عناصر',
    switchHint: 'النقل إلى عمود محدد يفعّل وضع الأعمدة المستقلة.',
    movedTo: 'تم النقل إلى',
    cancel: 'إلغاء',
  },
} as const;

export default function MoveQuestionSheet({
  paper,
  question,
  uiLang,
  onClose,
  onApplyPaper,
  onMoved,
}: MoveQuestionSheetProps) {
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const firstBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!question) return;
    prevFocusRef.current = document.activeElement as HTMLElement | null;
    window.requestAnimationFrame(() => firstBtnRef.current?.focus?.());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      prevFocusRef.current?.focus?.();
      prevFocusRef.current = null;
    };
  }, [question, onClose]);

  if (!question) return null;
  const t = LABELS[uiLang] ?? LABELS.en;
  const layout = resolvePaperLayout(paper);
  const region = layout.regions[0];
  const isIndependent = region.mode === 'independent';

  const handleMoveToCol = (colIndex: number) => {
    let working = paper;
    let workingRegion = region;
    if (workingRegion.mode !== 'independent') {
      const switched = executePaperCommand(working, {
        type: 'layout.changeMode',
        regionId: workingRegion.id,
        mode: 'independent',
      });
      if (!switched.ok) return;
      working = switched.paper;
      workingRegion = resolvePaperLayout(working).regions[0];
    }
    const targetCol = workingRegion.columns[colIndex];
    if (!targetCol) return;
    const moved = executePaperCommand(working, {
      type: 'question.move',
      questionIds: [question.id],
      regionId: workingRegion.id,
      columnId: targetCol.id,
    });
    if (moved.ok) {
      onApplyPaper(moved.paper);
      onMoved?.(`${t.movedTo} ${colIndex === 0 ? t.col1 : t.col2}`);
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 sm:items-center"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t.title}
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-[#DCE1E8] bg-white p-4 shadow-2xl dark:border-[#334155] dark:bg-[#0F172A]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#111827] dark:text-[#F8FAFC]">
            <ArrowRightLeft className="h-4 w-4 text-[#0F5E4D]" />
            {t.title}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.cancel}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mb-3 line-clamp-2 rounded-lg bg-[#F8FAFC] px-2.5 py-2 text-xs text-[#334155] dark:bg-[#1E293B] dark:text-[#CBD5E1]">
          {question.text || question.kind}
        </p>

        <div className="space-y-2">
          {region.columns.map((col, idx) => {
            const isCurrent = isIndependent && col.questionIds.includes(question.id);
            return (
              <button
                key={col.id}
                ref={idx === 0 ? firstBtnRef : undefined}
                type="button"
                disabled={isCurrent}
                onClick={() => handleMoveToCol(idx)}
                className={`flex min-h-[44px] w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-start text-sm font-medium transition ${
                  isCurrent
                    ? 'cursor-default border-[#0F5E4D]/40 bg-[#F0FDF9] text-[#0F5E4D] dark:bg-[#064E3B]/30 dark:text-[#6EE7B7]'
                    : 'border-[#DCE1E8] bg-white text-[#111827] hover:border-[#0F5E4D] hover:bg-[#F8FAFC] dark:border-[#334155] dark:bg-[#1E293B] dark:text-[#F8FAFC]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Columns2 className="h-4 w-4" />
                  {idx === 0 ? t.col1 : t.col2}
                </span>
                <span className="text-xs font-normal text-[#64748B] dark:text-[#94A3B8]">
                  {isCurrent ? t.current : `${col.questionIds.length} ${t.countSuffix}`}
                </span>
              </button>
            );
          })}
        </div>

        {!isIndependent && (
          <p className="mt-3 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
            {t.switchHint}
          </p>
        )}
      </div>
    </div>
  );
}
