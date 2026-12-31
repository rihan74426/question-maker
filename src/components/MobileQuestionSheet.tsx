import { useEffect, useRef } from 'react';
import { ArrowRightLeft, Copy, Sparkles, Trash2, X } from 'lucide-react';
import { PaperLang, PaperQuestion, UILang } from '../types';
import { calculateQuestionMarks } from '../utils/storage';
import { getKindLabel, toLocalDigits } from '../utils/numbering';

interface MobileQuestionSheetProps {
  open: boolean;
  uiLang: UILang;
  paperLang: PaperLang;
  question: PaperQuestion | null;
  questionNumber: number;
  onClose: () => void;
  onChange: (next: PaperQuestion) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onMove?: (id: string) => void;
  onOpenAI: () => void;
}

export default function MobileQuestionSheet({
  open,
  uiLang,
  paperLang,
  question,
  questionNumber,
  onClose,
  onChange,
  onDuplicate,
  onDelete,
  onMove,
  onOpenAI,
}: MobileQuestionSheetProps) {
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    return () => {
      previousFocusRef.current?.focus?.();
      previousFocusRef.current = null;
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !question) return null;

  const isBn = uiLang === 'bn';
  const isAr = uiLang === 'ar';
  const dir = (question.lang ?? paperLang) === 'ar' ? 'rtl' : 'ltr';
  const marks = calculateQuestionMarks(question);

  const doneLabel = isBn ? 'সম্পন্ন' : isAr ? 'تم' : 'Done';
  const marksLabel = isBn ? 'নম্বর' : isAr ? 'الدرجة' : 'Marks';
  const textPlaceholder =
    question.kind === 'section'
      ? isBn ? 'বিভাগের শিরোনাম লিখুন…' : isAr ? 'عنوان القسم…' : 'Section heading…'
      : isBn ? 'প্রশ্নটি এখানে লিখুন…' : isAr ? 'اكتب نص السؤال هنا…' : 'Write your question here…';

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-[2px] lg:hidden"
      role="dialog"
      aria-modal="true"
      aria-label={getKindLabel(question.kind, uiLang)}
    >
      <button
        type="button"
        aria-label={doneLabel}
        onClick={onClose}
        className="absolute inset-0 cursor-default"
      />
      <div className="relative z-10 flex max-h-[88vh] w-full flex-col rounded-t-3xl bg-white shadow-2xl">
        {/* Grab handle */}
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-[#CBD5E1]" aria-hidden="true" />

        {/* Sheet header */}
        <div className="flex items-center justify-between gap-2 border-b border-[#E5E9F0] px-4 py-2.5">
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-[#17202A]">
              {question.kind === 'section'
                ? getKindLabel('section', uiLang)
                : isBn
                ? `প্রশ্ন ${toLocalDigits(questionNumber, 'bn', true)} · ${getKindLabel(question.kind, uiLang)}`
                : isAr
                ? `سؤال ${questionNumber} · ${getKindLabel(question.kind, uiLang)}`
                : `Question ${questionNumber} · ${getKindLabel(question.kind, uiLang)}`}
            </div>
            {question.kind !== 'section' && question.kind !== 'passage' && (
              <div className="text-[11px] text-[#64748B] tabular-nums">
                {marksLabel}: {toLocalDigits(marks, paperLang)}
              </div>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl bg-[#0F5E4D] px-4 text-xs font-semibold text-white active:scale-[0.98]"
            >
              {doneLabel}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#64748B] hover:bg-[#F1F5F9]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 pb-6">
          {/* Primary text input */}
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#475569]">
              {question.kind === 'section'
                ? isBn ? 'শিরোনাম' : isAr ? 'العنوان' : 'Heading'
                : isBn ? 'প্রশ্নের লেখা' : isAr ? 'نص السؤال' : 'Question text'}
            </span>
            <textarea
              dir={dir}
              rows={question.kind === 'section' ? 2 : 4}
              value={question.text}
              onChange={(e) => onChange({ ...question, text: e.target.value })}
              placeholder={textPlaceholder}
              className="w-full rounded-xl border border-[#CBD5E1] bg-[#FAFBFD] px-3.5 py-3 text-[15px] leading-relaxed text-[#17202A] focus:border-[#0F5E4D] focus:bg-white focus:outline-none"
            />
          </label>

          {/* Passage body */}
          {question.kind === 'passage' && (
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#475569]">
                {isBn ? 'অনুচ্ছেদ' : isAr ? 'النص' : 'Passage text'}
              </span>
              <textarea
                dir={dir}
                rows={5}
                value={question.passageBody ?? ''}
                onChange={(e) => onChange({ ...question, passageBody: e.target.value })}
                className="w-full rounded-xl border border-[#CBD5E1] bg-[#FAFBFD] px-3.5 py-3 text-[15px] leading-relaxed text-[#17202A] focus:border-[#0F5E4D] focus:bg-white focus:outline-none"
              />
            </label>
          )}

          {/* Language & Marks row */}
          {question.kind !== 'section' && (
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#475569]">
                  {isBn ? 'ভাষা' : isAr ? 'اللغة' : 'Language'}
                </span>
                <select
                  value={question.lang ?? paperLang}
                  onChange={(e) =>
                    onChange({ ...question, lang: e.target.value as PaperLang })
                  }
                  className="min-h-[44px] w-full rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm text-[#17202A] focus:border-[#0F5E4D] focus:outline-none"
                >
                  <option value="bn">বাংলা</option>
                  <option value="en">English</option>
                  <option value="ar">العربية</option>
                </select>
              </label>

              {question.kind !== 'passage' && question.kind !== 'cq' && (
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#475569]">{marksLabel}</span>
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    value={question.marks}
                    onChange={(e) =>
                      onChange({
                        ...question,
                        marks: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="min-h-[44px] w-full rounded-xl border border-[#CBD5E1] bg-white px-3 font-mono text-sm text-[#17202A] tabular-nums focus:border-[#0F5E4D] focus:outline-none"
                  />
                </label>
              )}
            </div>
          )}

          {/* MCQ Options */}
          {question.kind === 'mcq' && (
            <div className="space-y-2">
              <div className="text-xs font-medium text-[#475569]">
                {isBn
                  ? 'বিকল্পসমূহ (সঠিক উত্তরটি নির্বাচন করুন)'
                  : isAr
                  ? 'الخيارات (حدد الإجابة الصحيحة)'
                  : 'Options (tap radio to mark correct answer)'}
              </div>
              {(question.options ?? ['', '', '', '']).map((opt, oi) => {
                const isCorrect = question.answerIndex === oi;
                return (
                  <div
                    key={oi}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 ${
                      isCorrect ? 'border-[#0F5E4D] bg-[#F0FDF9]' : 'border-[#DCE1E8] bg-white'
                    }`}
                  >
                    <input
                      type="radio"
                      name={`mobile-ans-${question.id}`}
                      checked={isCorrect}
                      onChange={() => onChange({ ...question, answerIndex: oi })}
                      aria-label={`Mark option ${oi + 1} correct`}
                      className="h-5 w-5 shrink-0 accent-[#0F5E4D]"
                    />
                    <input
                      type="text"
                      dir={dir}
                      value={opt}
                      onChange={(e) => {
                        const nextOpts = [...(question.options ?? ['', '', '', ''])];
                        nextOpts[oi] = e.target.value;
                        onChange({ ...question, options: nextOpts });
                      }}
                      placeholder={`${isBn ? 'অপশন' : isAr ? 'خيار' : 'Option'} ${oi + 1}`}
                      className="min-h-[40px] min-w-0 flex-1 bg-transparent text-[15px] text-[#17202A] focus:outline-none"
                    />
                  </div>
                );
              })}
            </div>
          )}

          {/* CQ Sub-parts */}
          {question.kind === 'cq' && question.parts && question.parts.length > 0 && (
            <div className="space-y-2.5">
              <div className="text-xs font-medium text-[#475569]">
                {isBn ? 'সৃজনশীল অংশ (ক-ঘ)' : isAr ? 'الأجزاء الفرعية' : 'Creative Question Parts'}
              </div>
              {question.parts.map((p, pi) => (
                <div key={p.id} className="space-y-1.5 rounded-xl border border-[#DCE1E8] bg-[#FAFBFD] p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#17202A]">({p.label})</span>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={p.marks}
                      onChange={(e) => {
                        const nextParts = [...question.parts!];
                        nextParts[pi] = { ...p, marks: Math.max(1, Number(e.target.value) || 1) };
                        const total = nextParts.reduce((s, item) => s + item.marks, 0);
                        onChange({ ...question, parts: nextParts, marks: total });
                      }}
                      aria-label={`Marks for ${p.label}`}
                      className="w-16 rounded-lg border border-[#CBD5E1] bg-white px-2 py-1 text-center font-mono text-xs tabular-nums"
                    />
                  </div>
                  <textarea
                    dir={dir}
                    rows={2}
                    value={p.text}
                    onChange={(e) => {
                      const nextParts = [...question.parts!];
                      nextParts[pi] = { ...p, text: e.target.value };
                      onChange({ ...question, parts: nextParts });
                    }}
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-2 text-sm text-[#17202A] focus:border-[#0F5E4D] focus:outline-none"
                  />
                </div>
              ))}
            </div>
          )}

          {/* Answer / Hint for short & fill */}
          {(question.kind === 'short' || question.kind === 'fill') && (
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#475569]">
                {isBn ? 'উত্তর / নির্দেশনা (ঐচ্ছিক)' : isAr ? 'الإجابة النموذجية (اختياري)' : 'Answer / rubric (optional)'}
              </span>
              <input
                type="text"
                dir={dir}
                value={question.answerText ?? ''}
                onChange={(e) => onChange({ ...question, answerText: e.target.value })}
                className="min-h-[44px] w-full rounded-xl border border-[#CBD5E1] bg-[#FAFBFD] px-3 text-sm text-[#17202A] focus:border-[#0F5E4D] focus:bg-white focus:outline-none"
              />
            </label>
          )}
        </div>

        {/* Fixed bottom actions */}
        <div className="flex items-center justify-between gap-2 border-t border-[#E5E9F0] bg-[#FAFBFD] px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenAI();
            }}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#0F5E4D]/35 bg-[#F0FDF9] px-3.5 text-xs font-semibold text-[#0F5E4D]"
          >
            <Sparkles className="h-4 w-4" />
            {isBn ? 'AI সাহায্য' : isAr ? 'مساعدة AI' : 'Ask AI'}
          </button>

          <div className="flex items-center gap-1.5">
            {onMove && (
              <button
                type="button"
                onClick={() => {
                  const id = question.id;
                  onClose();
                  onMove(id);
                }}
                aria-label={isBn ? 'কলামে নিন' : isAr ? 'نقل إلى عمود' : 'Move to column'}
                className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-[#DCE1E8] bg-white px-3 text-xs font-medium text-[#334155]"
              >
                <ArrowRightLeft className="h-4 w-4" />
                <span className="hidden min-[360px]:inline">
                  {isBn ? 'সরান' : isAr ? 'نقل' : 'Move'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onDuplicate(question.id);
                onClose();
              }}
              aria-label={isBn ? 'অনুলিপি' : isAr ? 'نسخ' : 'Duplicate'}
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#DCE1E8] bg-white text-[#334155]"
            >
              <Copy className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                onDelete(question.id);
                onClose();
              }}
              aria-label={isBn ? 'মুছুন' : isAr ? 'حذف' : 'Delete'}
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
