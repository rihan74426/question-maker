import { useMemo, useState } from 'react';
import { CheckCircle2, Plus, Search, Trash2, X } from 'lucide-react';
import { BankQuestion, PaperQuestion, UILang } from '../types';
import { getKindLabel } from '../utils/numbering';
import MathText from './MathText';

interface BankModalProps {
  open: boolean;
  uiLang: UILang;
  items: BankQuestion[];
  onClose: () => void;
  onInsertQuestion: (q: PaperQuestion, itemId?: string) => void;
  onDeleteItem: (id: string) => void;
  onToggleVerified?: (id: string) => void;
}

export default function BankModal({
  open,
  uiLang,
  items,
  onClose,
  onInsertQuestion,
  onDeleteItem,
  onToggleVerified,
}: BankModalProps) {
  const [query, setQuery] = useState('');
  const [langFilter, setLangFilter] = useState<'all' | 'bn' | 'en' | 'ar'>('all');
  const [diffFilter, setDiffFilter] = useState<'all' | 'easy' | 'standard' | 'challenging'>('all');
  const [verifiedOnly, setVerifiedOnly] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (langFilter !== 'all' && item.paperLang !== langFilter) return false;
      if (diffFilter !== 'all' && (item.difficulty ?? item.question.difficulty) !== diffFilter) {
        return false;
      }
      if (verifiedOnly && !item.verified) return false;
      if (q) {
        const hay = `${item.question.text} ${item.topic} ${item.className ?? ''} ${item.subject ?? ''} ${item.chapter ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, query, langFilter, diffFilter, verifiedOnly]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/50 p-2.5 backdrop-blur-[1px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Question Bank"
    >
      <div className="flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#DCE1E8] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#E2E6EC] px-5 py-3.5">
          <h2 className="font-display text-lg font-semibold text-[#17202A]">
            {uiLang === 'bn' ? 'প্রশ্ন ব্যাংক' : uiLang === 'ar' ? 'بنك الأسئلة' : 'Question Bank'} ({items.length})
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-[#5B6575] hover:bg-[#F1F4F9]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-[#EEF1F5] bg-[#F8FAFC] px-5 py-3">
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3B8]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                uiLang === 'bn'
                  ? 'প্রশ্ন, অধ্যায় বা শ্রেণি খুঁজুন...'
                  : uiLang === 'ar'
                  ? 'ابحث في الأسئلة أو الفصول...'
                  : 'Search questions, class, chapter...'
              }
              className="w-full rounded-lg border border-[#DCE1E8] bg-white py-1.5 pr-3 pl-8 text-xs focus:border-[#0F5E4D] focus:outline-none"
            />
          </div>
          <select
            value={langFilter}
            onChange={(e) => setLangFilter(e.target.value as typeof langFilter)}
            className="rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="all">{uiLang === 'bn' ? 'সব ভাষা' : uiLang === 'ar' ? 'جميع اللغات' : 'All langs'}</option>
            <option value="bn">বাংলা</option>
            <option value="en">English</option>
            <option value="ar">العربية</option>
          </select>
          <select
            value={diffFilter}
            onChange={(e) => setDiffFilter(e.target.value as typeof diffFilter)}
            className="rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="all">{uiLang === 'bn' ? 'সব মান' : uiLang === 'ar' ? 'كل المستويات' : 'All levels'}</option>
            <option value="easy">{uiLang === 'bn' ? 'সহজ' : uiLang === 'ar' ? 'سهل' : 'Easy'}</option>
            <option value="standard">{uiLang === 'bn' ? 'মাঝারি' : uiLang === 'ar' ? 'متوسط' : 'Standard'}</option>
            <option value="challenging">{uiLang === 'bn' ? 'কঠিন' : uiLang === 'ar' ? 'صعب' : 'Hard'}</option>
          </select>
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[#475569]">
            <input
              type="checkbox"
              checked={verifiedOnly}
              onChange={(e) => setVerifiedOnly(e.target.checked)}
              className="rounded border-[#CBD5E1] accent-[#0F5E4D]"
            />
            {uiLang === 'bn' ? 'যাচাইকৃত' : uiLang === 'ar' ? 'مُتحقق' : 'Verified'}
          </label>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {filtered.length === 0 ? (
            <p className="py-12 text-center text-sm text-[#64748B]">
              {items.length === 0
                ? uiLang === 'bn'
                  ? 'আপনার প্রশ্ন ব্যাংক এখনো খালি। যেকোনো প্রশ্নের বুকমার্ক আইকনে চাপ দিয়ে এখানে সংরক্ষণ করুন।'
                  : uiLang === 'ar'
                  ? 'بنك الأسئلة فارغ. اضغط على أيقونة الحفظ في أي سؤال لإعادة استخدامه لاحقًا.'
                  : 'Your question bank is empty. Click the bookmark icon on any question to reuse it later.'
                : uiLang === 'bn'
                ? 'মিলে যাওয়া কোনো সংরক্ষিত প্রশ্ন পাওয়া যায়নি।'
                : uiLang === 'ar'
                ? 'لم يتم العثور على أسئلة مطابقة.'
                : 'No matching saved questions.'}
            </p>
          ) : (
            <ul className="divide-y divide-[#EEF1F5]">
              {filtered.map((item) => {
                const effDiff = item.difficulty ?? item.question.difficulty;
                const meta = [
                  getKindLabel(item.question.kind, uiLang),
                  item.paperLang.toUpperCase(),
                  `${item.question.marks} ${uiLang === 'bn' ? 'নম্বর' : uiLang === 'ar' ? 'درجة' : 'marks'}`,
                  item.className,
                  item.subject,
                  item.chapter || item.topic,
                  effDiff ? effDiff : undefined,
                  item.usageCount && item.usageCount > 0
                    ? uiLang === 'bn'
                      ? `ব্যবহৃত ${item.usageCount} বার`
                      : uiLang === 'ar'
                      ? `استُخدم ${item.usageCount}`
                      : `Used ${item.usageCount}×`
                    : undefined,
                ].filter(Boolean);

                return (
                  <li key={item.id} className="flex items-start justify-between gap-4 py-3.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[#64748B] tabular-nums">
                        <span>{meta.join(' · ')}</span>
                        {item.verified && (
                          <span className="inline-flex items-center gap-0.5 font-medium text-[#0F5E4D]">
                            · <CheckCircle2 className="h-3 w-3" />{' '}
                            {uiLang === 'bn' ? 'যাচাইকৃত' : uiLang === 'ar' ? 'مُتحقق' : 'Verified'}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm text-[#17202A]">
                        <MathText text={item.question.text} />
                      </p>
                      {item.answerSummary && (
                        <p className="mt-0.5 text-[11px] text-[#0F5E4D]">
                          ✓ {item.answerSummary}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {onToggleVerified && (
                        <button
                          type="button"
                          onClick={() => onToggleVerified(item.id)}
                          title={uiLang === 'bn' ? 'যাচাই চিহ্ন দিন' : 'Toggle verified'}
                          aria-label="Toggle verified"
                          className={`rounded-lg p-1.5 ${
                            item.verified
                              ? 'text-[#0F5E4D] hover:bg-[#F0FDF9]'
                              : 'text-[#94A3B8] hover:bg-[#F1F4F9] hover:text-[#475569]'
                          }`}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onInsertQuestion(item.question, item.id);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#0F5E4D] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#0B473A]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {uiLang === 'bn' ? 'বসান' : uiLang === 'ar' ? 'إدراج' : 'Insert'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteItem(item.id)}
                        aria-label={uiLang === 'bn' ? 'মুছে ফেলুন' : uiLang === 'ar' ? 'حذف' : 'Remove from bank'}
                        className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
