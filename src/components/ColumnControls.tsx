import { useState } from 'react';
import { ArrowLeftRight, Columns2, Layers, RotateCcw, SlidersHorizontal } from 'lucide-react';
import type { QuestionPaper, UILang } from '../types';
import {
  executePaperCommand,
  getColumnFractions,
  resolvePaperLayout,
} from '../domain/paperLayout';

interface ColumnControlsProps {
  paper: QuestionPaper;
  uiLang: UILang;
  onApplyPaper: (next: QuestionPaper) => void;
  onNotify?: (message: string) => void;
}

const LABELS = {
  en: {
    trigger: 'Columns',
    title: 'Column layout',
    mode: 'Flow mode',
    continuous: 'Continuous',
    continuousDesc: 'Questions flow naturally from Col 1 → Col 2',
    independent: 'Independent',
    independentDesc: 'Each column keeps its own questions & overflow',
    split: 'Column split',
    gap: 'Column gap',
    swap: 'Swap columns',
    reset: 'Reset to default',
    needTwoCols: 'Switch to 2 columns in Page Setup to unlock width & swap controls.',
    col1: 'Col 1',
    col2: 'Col 2',
    swapped: 'Columns swapped.',
    modeIndep: 'Independent column mode enabled.',
    modeCont: 'Continuous flow mode restored.',
    resetDone: 'Layout reset to default.',
  },
  bn: {
    trigger: 'কলাম',
    title: 'কলাম লেআউট',
    mode: 'ফ্লো মোড',
    continuous: 'ধারাবাহিক',
    continuousDesc: 'প্রশ্নগুলো স্বাভাবিকভাবে কলাম ১ → কলাম ২ এ যাবে',
    independent: 'স্বতন্ত্র',
    independentDesc: 'প্রতিটি কলাম নিজের প্রশ্ন ও ওভারফ্লো আলাদা রাখবে',
    split: 'কলামের প্রস্থ অনুপাত',
    gap: 'কলামের ফাঁকা জায়গা',
    swap: 'কলাম অদলবদল',
    reset: 'ডিফল্টে রিসেট',
    needTwoCols: 'প্রস্থ ও অদলবদল ব্যবহার করতে পেজ সেটআপে ২ কলাম চালু করুন।',
    col1: 'কলাম ১',
    col2: 'কলাম ২',
    swapped: 'কলাম অদলবদল করা হয়েছে।',
    modeIndep: 'স্বতন্ত্র কলাম মোড চালু হয়েছে।',
    modeCont: 'ধারাবাহিক ফ্লো মোড চালু হয়েছে।',
    resetDone: 'লেআউট ডিফল্টে ফিরেছে।',
  },
  ar: {
    trigger: 'الأعمدة',
    title: 'تخطيط الأعمدة',
    mode: 'وضع التدفق',
    continuous: 'متصل',
    continuousDesc: 'تتدفق الأسئلة تلقائياً من العمود ١ إلى ٢',
    independent: 'مستقل',
    independentDesc: 'يحتفظ كل عمود بأسئلته وتجاوزه بشكل منفصل',
    split: 'نسبة عرض الأعمدة',
    gap: 'المسافة بين الأعمدة',
    swap: 'تبديل الأعمدة',
    reset: 'إعادة الضبط',
    needTwoCols: 'فعّل عمودين في إعداد الصفحة للتحكم في العرض والتبديل.',
    col1: 'عمود ١',
    col2: 'عمود ٢',
    swapped: 'تم تبديل الأعمدة.',
    modeIndep: 'تم تفعيل وضع الأعمدة المستقلة.',
    modeCont: 'تمت استعادة التدفق المتصل.',
    resetDone: 'تمت إعادة التخطيط للوضع الافتراضي.',
  },
} as const;

export default function ColumnControls({
  paper,
  uiLang,
  onApplyPaper,
  onNotify,
}: ColumnControlsProps) {
  const [open, setOpen] = useState(false);
  const t = LABELS[uiLang] ?? LABELS.en;
  const layout = resolvePaperLayout(paper);
  const region = layout.regions[0];
  const isTwoCol = paper.settings.columns === 2 && region.columns.length === 2;
  const fractions = isTwoCol ? getColumnFractions(region.columns) : [1];
  const col1Pct = Math.round((fractions[0] ?? 0.5) * 100);

  const runCmd = (
    cmd: Parameters<typeof executePaperCommand>[1],
    toastMsg?: string
  ) => {
    const res = executePaperCommand(paper, cmd);
    if (res.ok && res.changed) {
      onApplyPaper(res.paper);
      if (toastMsg && onNotify) onNotify(toastMsg);
    } else if (!res.ok && onNotify) {
      onNotify(res.message);
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={t.title}
        className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition ${
          open || region.mode === 'independent'
            ? 'border-[#0F5E4D] bg-[#F0FDF9] text-[#0F5E4D] dark:border-[#10B981] dark:bg-[#064E3B]/40 dark:text-[#6EE7B7]'
            : 'border-[#DCE1E8] bg-white text-[#374151] hover:bg-[#F3F4F6] dark:border-[#334155] dark:bg-[#1E293B] dark:text-[#E2E8F0]'
        }`}
      >
        <Columns2 className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">{t.trigger}</span>
        {region.mode === 'independent' && (
          <span className="h-1.5 w-1.5 rounded-full bg-[#0F5E4D] dark:bg-[#34D399]" />
        )}
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-label={t.title}
            className="absolute end-0 top-10 z-50 w-72 rounded-xl border border-[#DCE1E8] bg-white p-3.5 text-start shadow-xl dark:border-[#334155] dark:bg-[#0F172A]"
          >
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#111827] dark:text-[#F8FAFC]">
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#0F5E4D]" />
                {t.title}
              </div>
              {paper.layout && (
                <button
                  type="button"
                  onClick={() => runCmd({ type: 'layout.reset' }, t.resetDone)}
                  className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A] dark:hover:bg-[#1E293B] dark:hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  {t.reset}
                </button>
              )}
            </div>

            {!isTwoCol ? (
              <p className="rounded-lg bg-[#F8FAFC] p-2.5 text-xs text-[#475569] dark:bg-[#1E293B] dark:text-[#CBD5E1]">
                {t.needTwoCols}
              </p>
            ) : (
              <div className="space-y-3.5">
                {/* Mode selector */}
                <div>
                  <div className="mb-1.5 flex items-center gap-1 text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
                    <Layers className="h-3 w-3" />
                    {t.mode}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['continuous', 'independent'] as const).map((m) => {
                      const active = region.mode === m;
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() =>
                            runCmd(
                              {
                                type: 'layout.changeMode',
                                regionId: region.id,
                                mode: m,
                              },
                              m === 'independent' ? t.modeIndep : t.modeCont
                            )
                          }
                          className={`rounded-lg border px-2 py-1.5 text-xs font-medium transition ${
                            active
                              ? 'border-[#0F5E4D] bg-[#0F5E4D] text-white'
                              : 'border-[#DCE1E8] bg-white text-[#334155] hover:bg-[#F8FAFC] dark:border-[#334155] dark:bg-[#1E293B] dark:text-[#CBD5E1]'
                          }`}
                        >
                          {m === 'continuous' ? t.continuous : t.independent}
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-1 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                    {region.mode === 'independent' ? t.independentDesc : t.continuousDesc}
                  </p>
                </div>

                {/* Width ratio presets & slider */}
                <div>
                  <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
                    <span>{t.split}</span>
                    <span className="tabular-nums text-[#0F172A] dark:text-[#F8FAFC]">
                      {col1Pct}% / {100 - col1Pct}%
                    </span>
                  </div>
                  <div className="mb-2 grid grid-cols-3 gap-1">
                    {[
                      [50, 50],
                      [60, 40],
                      [40, 60],
                    ].map(([a, b]) => (
                      <button
                        key={`${a}-${b}`}
                        type="button"
                        onClick={() =>
                          runCmd({
                            type: 'column.resize',
                            regionId: region.id,
                            weights: [a / 50, b / 50],
                          })
                        }
                        className={`rounded border py-1 text-[11px] font-medium tabular-nums transition ${
                          Math.abs(col1Pct - a) <= 2
                            ? 'border-[#0F5E4D] bg-[#F0FDF9] text-[#0F5E4D] dark:bg-[#064E3B]/40 dark:text-[#6EE7B7]'
                            : 'border-[#E2E8F0] text-[#475569] hover:bg-[#F8FAFC] dark:border-[#334155] dark:text-[#CBD5E1]'
                        }`}
                      >
                        {a}/{b}
                      </button>
                    ))}
                  </div>
                  <input
                    type="range"
                    min={30}
                    max={70}
                    step={2}
                    value={col1Pct}
                    onChange={(e) => {
                      const pct = Number(e.target.value);
                      runCmd({
                        type: 'column.resize',
                        regionId: region.id,
                        weights: [pct / 50, (100 - pct) / 50],
                      });
                    }}
                    aria-label={t.split}
                    className="h-1.5 w-full cursor-pointer accent-[#0F5E4D]"
                  />
                  <div className="mt-0.5 flex justify-between text-[10px] text-[#94A3B8]">
                    <span>{t.col1}</span>
                    <span>{t.col2}</span>
                  </div>
                </div>

                {/* Column gap */}
                <div>
                  <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-[#475569] dark:text-[#94A3B8]">
                    <span>{t.gap}</span>
                    <span className="tabular-nums text-[#0F172A] dark:text-[#F8FAFC]">
                      {region.gapMm} mm
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={20}
                    step={1}
                    value={region.gapMm}
                    onChange={(e) =>
                      runCmd({
                        type: 'column.resize',
                        regionId: region.id,
                        weights: region.columns.map((c) => c.widthWeight),
                        gapMm: Number(e.target.value),
                      })
                    }
                    aria-label={t.gap}
                    className="h-1.5 w-full cursor-pointer accent-[#0F5E4D]"
                  />
                </div>

                {/* Swap columns */}
                <button
                  type="button"
                  onClick={() =>
                    runCmd(
                      {
                        type: 'column.move',
                        regionId: region.id,
                        columnId: region.columns[0].id,
                        destinationRegionId: region.id,
                      },
                      t.swapped
                    )
                  }
                  className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-[#DCE1E8] bg-[#F8FAFC] text-xs font-medium text-[#1E293B] transition hover:bg-[#E2E8F0] dark:border-[#334155] dark:bg-[#1E293B] dark:text-[#E2E8F0] dark:hover:bg-[#334155]"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  {t.swap}
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
