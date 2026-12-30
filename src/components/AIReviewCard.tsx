import { Check, X } from 'lucide-react';
import { PaperLang, PaperQuestion, UILang } from '../types';
import { calculateQuestionMarks } from '../utils/storage';
import { getKindLabel, toLocalDigits } from '../utils/numbering';

interface AIReviewCardProps {
  uiLang: UILang;
  paperLang: PaperLang;
  questions: PaperQuestion[];
  warnings: string[];
  onInsert: () => void;
  onDiscard: () => void;
}

/**
 * Calm teacher-facing review gate between AI generation and paper insertion.
 * Keeps existing paper content untouched until the teacher confirms.
 */
export default function AIReviewCard({
  uiLang,
  paperLang,
  questions,
  warnings,
  onInsert,
  onDiscard,
}: AIReviewCardProps) {
  if (questions.length === 0) return null;

  const isBn = uiLang === 'bn';
  const isAr = uiLang === 'ar';
  const totalMarks = questions.reduce((sum, q) => sum + calculateQuestionMarks(q), 0);

  return (
    <div className="no-print rounded-xl border border-[#0F5E4D]/35 bg-[#F4FBF8] p-3.5 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-[13px] font-semibold text-[#0F5E4D]">
            {isBn
              ? `AI ${toLocalDigits(questions.length, 'bn', true)}টি প্রশ্ন তৈরি করেছে`
              : isAr
              ? `أنشأ الذكاء الاصطناعي ${questions.length} أسئلة`
              : `AI generated ${questions.length} question${questions.length === 1 ? '' : 's'}`}
          </div>
          <p className="mt-0.5 text-[11px] text-[#475569] tabular-nums">
            {isBn
              ? `মোট ${toLocalDigits(totalMarks, 'bn', true)} নম্বর · যোগ করার আগে দেখে নিন`
              : isAr
              ? `المجموع ${totalMarks} درجة · راجعها قبل الإدراج`
              : `${totalMarks} marks total · Review before inserting into your paper`}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onDiscard}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#475569] hover:text-[#17202A]"
          >
            <X className="h-3.5 w-3.5" />
            {isBn ? 'বাদ দিন' : isAr ? 'إلغاء' : 'Discard'}
          </button>
          <button
            type="button"
            onClick={onInsert}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#0F5E4D] px-3 py-1 text-xs font-semibold text-white hover:bg-[#0B473A]"
          >
            <Check className="h-3.5 w-3.5" />
            {isBn ? 'প্রশ্নপত্রে যোগ করুন' : isAr ? 'إدراج الأسئلة' : 'Insert questions'}
          </button>
        </div>
      </div>

      <ol className="mt-2.5 max-h-56 space-y-1.5 overflow-y-auto border-t border-[#0F5E4D]/15 pt-2.5">
        {questions.map((q, idx) => (
          <li
            key={q.id}
            dir={paperLang === 'ar' ? 'rtl' : 'ltr'}
            className="flex items-start justify-between gap-2 rounded-lg bg-white px-2.5 py-2 text-[#17202A]"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-1.5">
                <span className="shrink-0 font-semibold tabular-nums text-[#0F5E4D]">
                  {toLocalDigits(idx + 1, paperLang)}.
                </span>
                <span className="line-clamp-2 text-[12.5px] leading-snug">{q.text}</span>
              </div>
              {q.kind === 'mcq' && q.options && q.options.length > 0 && (
                <div className="mt-1 truncate text-[11px] text-[#64748B]">
                  {q.options.filter(Boolean).join(' · ')}
                </div>
              )}
            </div>
            <span className="shrink-0 font-mono text-[11px] text-[#64748B] tabular-nums">
              {getKindLabel(q.kind, uiLang)} · {toLocalDigits(calculateQuestionMarks(q), paperLang)}
            </span>
          </li>
        ))}
      </ol>

      {warnings.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-[11px] text-[#92400E]">
          {warnings.map((w, i) => (
            <li key={i}>· {w}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
