import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, SlidersHorizontal, Sparkles } from 'lucide-react';
import type { QuestionPaper, UILang } from '../types';
import {
  BlueprintTrackedKind,
  ExamBlueprint,
  applyBlueprintToPaper,
  getEffectiveBlueprint,
  parseChaptersText,
  syncBlueprintWithPaper,
} from '../domain/examBlueprint';
import { toLocalDigits } from '../utils/numbering';

interface ExamBlueprintCardProps {
  paper: QuestionPaper;
  uiLang: UILang;
  onUpdatePaper: (next: QuestionPaper, pushUndo?: boolean) => void;
  onSyncToAI?: (blueprint: ExamBlueprint) => void;
  defaultOpen?: boolean;
}

const TRACKED_KINDS: BlueprintTrackedKind[] = ['mcq', 'short', 'fill', 'cq'];

function kindShortLabel(kind: BlueprintTrackedKind, uiLang: UILang): string {
  if (uiLang === 'bn') {
    if (kind === 'mcq') return 'MCQ';
    if (kind === 'short') return 'সংক্ষিপ্ত';
    if (kind === 'fill') return 'শূন্যস্থান';
    return 'সৃজনশীল';
  }
  if (uiLang === 'ar') {
    if (kind === 'mcq') return 'اختياري';
    if (kind === 'short') return 'قصير';
    if (kind === 'fill') return 'فراغ';
    return 'إنشائي';
  }
  if (kind === 'mcq') return 'MCQ';
  if (kind === 'short') return 'Short';
  if (kind === 'fill') return 'Fill';
  return 'CQ';
}

export default function ExamBlueprintCard({
  paper,
  uiLang,
  onUpdatePaper,
  onSyncToAI,
  defaultOpen = false,
}: ExamBlueprintCardProps) {
  const [open, setOpen] = useState(defaultOpen);
  const blueprint = useMemo(() => getEffectiveBlueprint(paper), [paper]);
  const report = useMemo(() => syncBlueprintWithPaper(paper, blueprint), [paper, blueprint]);
  const [chaptersText, setChaptersText] = useState(() => blueprint.chapters.join(', '));

  useEffect(() => {
    setChaptersText(blueprint.chapters.join(', '));
  }, [paper.id, blueprint.chapters.join('|')]);

  const lang = paper.settings.paperLang;
  const useLocal = paper.settings.useLocalDigits;
  const num = (val: number) => toLocalDigits(val, lang, useLocal);

  const commit = (patch: Partial<ExamBlueprint>) => {
    const nextBp: ExamBlueprint = {
      ...blueprint,
      ...patch,
      targetCounts: patch.targetCounts ? { ...blueprint.targetCounts, ...patch.targetCounts } : blueprint.targetCounts,
      marksPerType: patch.marksPerType ? { ...blueprint.marksPerType, ...patch.marksPerType } : blueprint.marksPerType,
      difficultySplit: patch.difficultySplit
        ? { ...blueprint.difficultySplit, ...patch.difficultySplit }
        : blueprint.difficultySplit,
    };
    onUpdatePaper(applyBlueprintToPaper(paper, nextBp), true);
  };

  const title =
    uiLang === 'bn'
      ? 'পরীক্ষার ব্লুপ্রিন্ট'
      : uiLang === 'ar'
      ? 'مخطط الاختبار'
      : 'Exam blueprint';

  const statusText = report.isAligned
    ? uiLang === 'bn'
      ? 'সামঞ্জস্যপূর্ণ'
      : uiLang === 'ar'
      ? 'متوافق'
      : 'Aligned'
    : uiLang === 'bn'
    ? 'সমন্বয় প্রয়োজন'
    : uiLang === 'ar'
    ? 'يحتاج مراجعة'
    : 'Needs check';

  const statusClass = report.isAligned ? 'text-[#0F5E4D]' : 'text-[#92400E]';

  const summaryMarks = report.hasOptionalRules
    ? `${num(report.maxObtainableMarks)}/${num(report.targetMarks)} (${num(report.totalAvailableMarks)} ${
        uiLang === 'bn' ? 'প্রদত্ত' : uiLang === 'ar' ? 'متاح' : 'avail'
      })`
    : `${num(report.maxObtainableMarks)}/${num(report.targetMarks)}`;

  const activeTargets = report.byType
    .filter((item) => item.targetCount > 0 || item.actualCount > 0)
    .map((item) => `${kindShortLabel(item.kind, uiLang)} ${num(item.actualCount)}/${num(item.targetCount)}`);

  return (
    <section className="rounded-xl border border-[#DCE1E8] bg-white">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-[44px] w-full items-center justify-between gap-3 px-4 py-2.5 text-start transition-colors hover:bg-[#FAFBFD]"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#17202A]">
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#0F5E4D]" />
              {title}
            </span>
            <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
            <span className={`text-[11px] font-medium ${statusClass}`}>{statusText}</span>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[#64748B] tabular-nums">
            <span>
              {uiLang === 'bn' ? 'নম্বর' : uiLang === 'ar' ? 'الدرجة' : 'Marks'} {summaryMarks}
            </span>
            {activeTargets.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>{activeTargets.join(' · ')}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>
              {num(blueprint.difficultySplit.easy)}/{num(blueprint.difficultySplit.standard)}/
              {num(blueprint.difficultySplit.challenging)}%
            </span>
          </div>
        </div>
        {open ? (
          <ChevronDown className="h-4 w-4 shrink-0 text-[#5B6575]" />
        ) : (
          <ChevronRight className="h-4 w-4 shrink-0 text-[#5B6575]" />
        )}
      </button>

      {open && (
        <div className="space-y-3 border-t border-[#EEF1F5] px-4 py-3.5 text-xs">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-[#475569]">
                {uiLang === 'bn' ? 'পূর্ণমান লক্ষ্য' : uiLang === 'ar' ? 'الدرجة الكلية' : 'Target marks'}
              </span>
              <input
                type="number"
                min={1}
                max={500}
                value={blueprint.fullMarks}
                onChange={(e) => commit({ fullMarks: Number(e.target.value) || 50 })}
                className="min-h-[38px] w-full rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1.5 text-xs tabular-nums focus:border-[#0F5E4D] focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-[#475569]">
                {uiLang === 'bn' ? 'সময়' : uiLang === 'ar' ? 'الوقت' : 'Duration'}
              </span>
              <input
                type="text"
                value={blueprint.duration}
                onChange={(e) => commit({ duration: e.target.value })}
                placeholder={uiLang === 'bn' ? '২ ঘণ্টা ৩০ মিনিট' : '2h 30m'}
                className="min-h-[38px] w-full rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
              />
            </label>
            <label className="col-span-2 space-y-1 sm:col-span-1">
              <span className="block text-[11px] font-medium text-[#475569]">
                {uiLang === 'bn' ? 'অধ্যায় / টপিক' : uiLang === 'ar' ? 'الفصول / المواضيع' : 'Chapters / topics'}
              </span>
              <input
                type="text"
                value={chaptersText}
                onChange={(e) => setChaptersText(e.target.value)}
                onBlur={() => commit({ chapters: parseChaptersText(chaptersText) })}
                placeholder={uiLang === 'bn' ? 'ভগ্নাংশ, শতকরা' : 'Fractions, Ratio'}
                className="min-h-[38px] w-full rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-[#475569]">
              {uiLang === 'bn'
                ? 'ধরন অনুযায়ী লক্ষ্য (সংখ্যা ও প্রতি প্রশ্নের নম্বর)'
                : uiLang === 'ar'
                ? 'العدد المستهدف والدرجة لكل نوع'
                : 'Target counts & marks per question'}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {TRACKED_KINDS.map((kind) => {
                const item = report.byType.find((r) => r.kind === kind);
                const actual = item?.actualCount ?? 0;
                const target = blueprint.targetCounts[kind];
                const mismatch = target > 0 && actual !== target;
                return (
                  <div
                    key={kind}
                    className="rounded-lg border border-[#E2E6EC] bg-[#FAFBFD] p-2 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-1 text-[11px]">
                      <span className="font-semibold text-[#17202A]">
                        {kindShortLabel(kind, uiLang)}
                      </span>
                      <span className={`tabular-nums ${mismatch ? 'text-[#92400E]' : 'text-[#64748B]'}`}>
                        {num(actual)}/{num(target)}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      <input
                        type="number"
                        min={0}
                        max={60}
                        aria-label={`${kind} count`}
                        value={target}
                        onChange={(e) =>
                          commit({
                            targetCounts: {
                              ...blueprint.targetCounts,
                              [kind]: Math.max(0, Math.round(Number(e.target.value) || 0)),
                            },
                          })
                        }
                        className="min-h-[32px] w-full rounded border border-[#DCE1E8] bg-white px-1.5 py-1 text-[11px] tabular-nums focus:border-[#0F5E4D] focus:outline-none"
                      />
                      <input
                        type="number"
                        min={0.5}
                        step={0.5}
                        max={50}
                        aria-label={`${kind} marks each`}
                        value={blueprint.marksPerType[kind]}
                        onChange={(e) =>
                          commit({
                            marksPerType: {
                              ...blueprint.marksPerType,
                              [kind]: Math.max(0.5, Number(e.target.value) || 1),
                            },
                          })
                        }
                        className="min-h-[32px] w-full rounded border border-[#DCE1E8] bg-white px-1.5 py-1 text-[11px] tabular-nums focus:border-[#0F5E4D] focus:outline-none"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['easy', uiLang === 'bn' ? 'সহজ %' : uiLang === 'ar' ? 'سهل %' : 'Easy %'],
                ['standard', uiLang === 'bn' ? 'মাঝারি %' : uiLang === 'ar' ? 'متوسط %' : 'Standard %'],
                ['challenging', uiLang === 'bn' ? 'কঠিন %' : uiLang === 'ar' ? 'صعب %' : 'Hard %'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="space-y-1">
                <span className="block text-[11px] font-medium text-[#475569]">{label}</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={blueprint.difficultySplit[key]}
                  onChange={(e) =>
                    commit({
                      difficultySplit: {
                        ...blueprint.difficultySplit,
                        [key]: Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0))),
                      },
                    })
                  }
                  className="min-h-[34px] w-full rounded-lg border border-[#DCE1E8] bg-white px-2 py-1 text-xs tabular-nums focus:border-[#0F5E4D] focus:outline-none"
                />
              </label>
            ))}
          </div>

          {report.warnings.length > 0 && (
            <div className="rounded-lg border border-[#D97706]/25 bg-[#FFFBEB] px-3 py-2 text-[11px] leading-relaxed text-[#92400E]">
              {report.warnings.slice(0, 3).join(' · ')}
            </div>
          )}

          {onSyncToAI && (
            <div className="flex justify-end pt-0.5">
              <button
                type="button"
                onClick={() => onSyncToAI(blueprint)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0F5E4D] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#0B4A3C]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {uiLang === 'bn'
                  ? 'AI বিল্ডারে ব্যবহার করুন'
                  : uiLang === 'ar'
                  ? 'تطبيق في مولد الأسئلة'
                  : 'Use in AI builder'}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
