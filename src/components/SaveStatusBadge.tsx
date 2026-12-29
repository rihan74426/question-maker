import { AlertTriangle, Check, Download, Loader2 } from 'lucide-react';
import { UILang } from '../types';
import { SaveStatus } from '../utils/idb';

interface SaveStatusBadgeProps {
  uiLang: UILang;
  status?: SaveStatus;
  onRetry?: () => void;
  onExportBackup?: () => void;
  className?: string;
}

export default function SaveStatusBadge({
  uiLang,
  status,
  onRetry,
  onExportBackup,
  className = '',
}: SaveStatusBadgeProps) {
  const state = status?.state ?? 'idle';

  if (state === 'saving') {
    return (
      <span
        className={`inline-flex items-center gap-1 text-[11px] text-[#5B6575] ${className}`}
        aria-live="polite"
      >
        <Loader2 className="h-3 w-3 animate-spin" />
        {uiLang === 'bn' ? 'সেভ হচ্ছে…' : uiLang === 'ar' ? 'جارٍ الحفظ…' : 'Saving…'}
      </span>
    );
  }

  if (state === 'error') {
    return (
      <span
        className={`inline-flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[#B91C1C] ${className}`}
        role="alert"
        title={status?.error}
      >
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
        <span>
          {uiLang === 'bn' ? 'সেভ হয়নি' : uiLang === 'ar' ? 'فشل الحفظ' : 'Save failed'}
        </span>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="underline underline-offset-2 hover:text-[#991B1B]"
          >
            {uiLang === 'bn' ? 'আবার চেষ্টা' : uiLang === 'ar' ? 'إعادة' : 'Retry'}
          </button>
        )}
        {onExportBackup && (
          <button
            type="button"
            onClick={onExportBackup}
            className="inline-flex items-center gap-0.5 underline underline-offset-2 hover:text-[#991B1B]"
          >
            <Download className="h-3 w-3" />
            {uiLang === 'bn' ? 'ব্যাকআপ' : uiLang === 'ar' ? 'نسخة' : 'Backup'}
          </button>
        )}
      </span>
    );
  }

  if (state === 'saved') {
    const label =
      uiLang === 'bn' ? 'সেভ হয়েছে' : uiLang === 'ar' ? 'تم الحفظ' : 'Saved';
    return (
      <span
        className={`inline-flex items-center gap-1 text-[11px] text-[#0F5E4D] ${className}`}
        aria-live="polite"
        title={
          status?.backend === 'indexeddb'
            ? 'Saved offline in browser database (IndexedDB)'
            : 'Saved in browser storage'
        }
      >
        <Check className="h-3 w-3" />
        {label}
      </span>
    );
  }

  return null;
}
