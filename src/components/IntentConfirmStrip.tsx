import { useEffect, useState } from 'react';
import { Check, Pencil, Sparkles, X } from 'lucide-react';
import type { PaperLang, UILang } from '../types';
import type { ContractQuestionType } from '../ai/contract';

export interface IntentDraft {
  className: string;
  subject: string;
  topic: string;
  paperLang: PaperLang;
  fullMarks: number;
  duration: string;
  counts: Record<ContractQuestionType, number>;
}

interface IntentConfirmStripProps {
  uiLang: UILang;
  initial: IntentDraft;
  onConfirm: (draft: IntentDraft) => void;
  onDismiss: () => void;
}

export default function IntentConfirmStrip({
  uiLang,
  initial,
  onConfirm,
  onDismiss,
}: IntentConfirmStripProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<IntentDraft>(initial);

  useEffect(() => {
    setDraft(initial);
  }, [initial]);

  const title =
    uiLang === 'bn'
      ? 'আমি যা বুঝেছি'
      : uiLang === 'ar'
      ? 'ما فهمته'
      : 'I understood';

  const summaryBits = [
    draft.className,
    draft.subject,
    draft.topic,
    `${draft.fullMarks} ${uiLang === 'bn' ? 'নম্বর' : uiLang === 'ar' ? 'درجة' : 'marks'}`,
    draft.duration,
    draft.paperLang.toUpperCase(),
  ].filter(Boolean);

  const countBits = (['mcq', 'short', 'fill', 'cq'] as ContractQuestionType[])
    .filter((k) => draft.counts[k] > 0)
    .map((k) => `${draft.counts[k]} ${k.toUpperCase()}`);

  return (
    <div className="rounded-xl border border-[#0F5E4D]/30 bg-[#F0FDF9]/75 px-3.5 py-2.5 text-xs text-[#17202A]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
            <span className="inline-flex items-center gap-1 font-semibold text-[#0F5E4D]">
              <Sparkles className="h-3.5 w-3.5" />
              {title}:
            </span>
            <span className="text-[#17202A]">{summaryBits.join(' · ')}</span>
            {countBits.length > 0 && (
              <>
                <span className="text-[#94A3B8]">·</span>
                <span className="font-medium tabular-nums text-[#0F5E4D]">
                  {countBits.join(' + ')}
                </span>
              </>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-[#0F5E4D]/30 bg-white px-2 py-1 text-[11px] font-medium text-[#0F5E4D] hover:bg-[#F0FDF9]"
          >
            <Pencil className="h-3 w-3" />
            {uiLang === 'bn' ? 'সংশোধন' : uiLang === 'ar' ? 'تعديل' : 'Edit'}
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm(draft);
              setEditing(false);
            }}
            className="inline-flex min-h-[30px] items-center gap-1 rounded-md bg-[#0F5E4D] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#0B4A3C]"
          >
            <Check className="h-3 w-3" />
            {uiLang === 'bn' ? 'নিশ্চিত' : uiLang === 'ar' ? 'تأكيد' : 'Apply'}
          </button>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss"
            className="rounded p-1 text-[#64748B] hover:bg-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {editing && (
        <div className="mt-2.5 space-y-2 border-t border-[#0F5E4D]/15 pt-2.5">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <input
              type="text"
              value={draft.className}
              onChange={(e) => setDraft({ ...draft, className: e.target.value })}
              placeholder={uiLang === 'bn' ? 'শ্রেণি' : 'Class'}
              className="rounded-lg border border-[#DCE1E8] bg-white px-2 py-1.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
            />
            <input
              type="text"
              value={draft.subject}
              onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
              placeholder={uiLang === 'bn' ? 'বিষয়' : 'Subject'}
              className="rounded-lg border border-[#DCE1E8] bg-white px-2 py-1.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
            />
            <input
              type="text"
              value={draft.topic}
              onChange={(e) => setDraft({ ...draft, topic: e.target.value })}
              placeholder={uiLang === 'bn' ? 'অধ্যায়/টপিক' : 'Chapter / topic'}
              className="col-span-2 rounded-lg border border-[#DCE1E8] bg-white px-2 py-1.5 text-xs focus:border-[#0F5E4D] focus:outline-none sm:col-span-1"
            />
            <select
              value={draft.paperLang}
              onChange={(e) => setDraft({ ...draft, paperLang: e.target.value as PaperLang })}
              className="rounded-lg border border-[#DCE1E8] bg-white px-2 py-1.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
            >
              <option value="bn">বাংলা</option>
              <option value="en">English</option>
              <option value="ar">العربية</option>
            </select>
            <input
              type="number"
              min={1}
              max={500}
              value={draft.fullMarks}
              onChange={(e) => setDraft({ ...draft, fullMarks: Number(e.target.value) || 50 })}
              placeholder={uiLang === 'bn' ? 'পূর্ণমান' : 'Full marks'}
              className="rounded-lg border border-[#DCE1E8] bg-white px-2 py-1.5 text-xs tabular-nums focus:border-[#0F5E4D] focus:outline-none"
            />
            <input
              type="text"
              value={draft.duration}
              onChange={(e) => setDraft({ ...draft, duration: e.target.value })}
              placeholder={uiLang === 'bn' ? 'সময়' : 'Duration'}
              className="rounded-lg border border-[#DCE1E8] bg-white px-2 py-1.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {(['mcq', 'short', 'fill', 'cq'] as ContractQuestionType[]).map((k) => (
              <label key={k} className="space-y-0.5 text-[10.5px] text-[#475569]">
                <span className="uppercase">{k}</span>
                <input
                  type="number"
                  min={0}
                  max={40}
                  value={draft.counts[k]}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      counts: {
                        ...draft.counts,
                        [k]: Math.max(0, Math.round(Number(e.target.value) || 0)),
                      },
                    })
                  }
                  className="w-full rounded border border-[#DCE1E8] bg-white px-1.5 py-1 text-xs tabular-nums focus:border-[#0F5E4D] focus:outline-none"
                />
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
