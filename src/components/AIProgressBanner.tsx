import { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import type { UILang } from '../types';

export interface AIProgressState {
  stage: string;
  model?: string;
  attempt?: number;
  total?: number;
  detail?: string;
  startedAt: number;
}

interface AIProgressBannerProps {
  uiLang: UILang;
  progress: AIProgressState;
  onCancel?: () => void;
}

function shortModelName(slug?: string): string {
  if (!slug) return '';
  const tail = slug.split('/').pop() ?? slug;
  return tail.replace(/:free$/i, '');
}

export default function AIProgressBanner({
  uiLang,
  progress,
  onCancel,
}: AIProgressBannerProps) {
  const [elapsedMs, setElapsedMs] = useState(() => Math.max(0, Date.now() - progress.startedAt));

  useEffect(() => {
    setElapsedMs(Math.max(0, Date.now() - progress.startedAt));
    const timer = window.setInterval(() => {
      setElapsedMs(Math.max(0, Date.now() - progress.startedAt));
    }, 250);
    return () => window.clearInterval(timer);
  }, [progress.startedAt]);

  const secs = (elapsedMs / 1000).toFixed(1);
  const modelLabel = shortModelName(progress.model);
  const attemptLabel =
    progress.attempt && progress.total
      ? `${progress.attempt}/${progress.total}`
      : progress.attempt
      ? `#${progress.attempt}`
      : '';

  const stageFallback =
    progress.stage === 'connecting'
      ? uiLang === 'bn'
        ? 'সার্ভারের সাথে সংযোগ হচ্ছে…'
        : uiLang === 'ar'
        ? 'جارٍ الاتصال بالخادم…'
        : 'Connecting to AI server…'
      : progress.stage === 'validating'
      ? uiLang === 'bn'
        ? 'প্রশ্ন, নম্বর ও অপশন যাচাই হচ্ছে…'
        : uiLang === 'ar'
        ? 'جارٍ التحقق من الأسئلة والدرجات…'
        : 'Checking question counts, types & marks…'
      : progress.stage === 'repairing'
      ? uiLang === 'bn'
        ? 'ভুল প্রশ্নগুলো ঠিক করা হচ্ছে…'
        : uiLang === 'ar'
        ? 'جارٍ إصلاح الأسئلة غير المطابقة…'
        : 'Repairing mismatched slots…'
      : progress.stage === 'fallback'
      ? uiLang === 'bn'
        ? 'ব্যাকআপ ফ্রি মডেলে চেষ্টা হচ্ছে…'
        : uiLang === 'ar'
        ? 'التبديل إلى نموذج بديل…'
        : 'Switching to backup free model…'
      : uiLang === 'bn'
      ? 'ফ্রি AI উত্তর তৈরি করছে…'
      : uiLang === 'ar'
      ? 'جارٍ التوليد عبر الذكاء الاصطناعي…'
      : 'Generating with fast free AI…';

  const metaParts = [modelLabel, attemptLabel, `${secs}s`].filter(Boolean);

  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-lg border border-[#0F5E4D]/30 bg-[#F0FDF9] px-3 py-2.5 text-xs text-[#17202A]"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#0F5E4D]" />
          <div className="min-w-0">
            <div className="truncate font-medium text-[#0F5E4D]">
              {progress.detail || stageFallback}
            </div>
            <div className="mt-0.5 truncate font-mono text-[10.5px] tabular-nums text-[#475569]">
              {metaParts.join(' · ')}
            </div>
          </div>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded border border-[#0F5E4D]/25 bg-white px-2 py-0.5 text-[11px] font-medium text-[#334155] hover:border-[#DC2626] hover:text-[#DC2626]"
          >
            <X className="h-3 w-3" />
            {uiLang === 'bn' ? 'বাতিল' : uiLang === 'ar' ? 'إلغاء' : 'Cancel'}
          </button>
        )}
      </div>
      <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-[#0F5E4D]/15">
        <div
          className="h-full rounded-full bg-[#0F5E4D] transition-all duration-300 motion-reduce:transition-none"
          style={{
            width: `${Math.min(
              94,
              progress.attempt && progress.total
                ? Math.max(18, Math.round((progress.attempt / progress.total) * 78))
                : Math.min(82, 16 + Math.round((elapsedMs / 1000) * 6))
            )}%`,
          }}
        />
      </div>
    </div>
  );
}
