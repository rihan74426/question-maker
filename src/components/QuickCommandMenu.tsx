import { useEffect, useMemo, useRef, useState } from 'react';
import { Command, Search, X } from 'lucide-react';
import type { UILang } from '../types';
import { filterCommands, QuickCommandItem } from '../commands/registry';

interface QuickCommandMenuProps {
  open: boolean;
  onClose: () => void;
  uiLang: UILang;
  commands: QuickCommandItem[];
}

export default function QuickCommandMenu({
  open,
  onClose,
  uiLang,
  commands,
}: QuickCommandMenuProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => filterCommands(commands, query, uiLang), [commands, query, uiLang]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  if (!open) return null;

  const placeholder =
    uiLang === 'bn'
      ? 'কমান্ড খুঁজুন (যেমন: MCQ, ২ কলাম, ফাঁকা, PDF)...'
      : uiLang === 'ar'
      ? 'ابحث عن أمر...'
      : 'Type a command (e.g., MCQ, 2 columns, spacing, PDF)...';

  const emptyText =
    uiLang === 'bn'
      ? 'কোনো কমান্ড পাওয়া যায়নি।'
      : uiLang === 'ar'
      ? 'لم يتم العثور على أوامر.'
      : 'No matching commands.';

  const runItem = (item?: QuickCommandItem) => {
    if (!item) return;
    onClose();
    item.execute();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-20"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Quick commands"
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border border-[#DCE1E8] bg-white shadow-2xl dark:border-[#334155] dark:bg-[#0F172A]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-[#E2E8F0] px-3.5 py-2.5 dark:border-[#334155]">
          <Search className="h-4 w-4 text-[#64748B]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return; // IME-safe for Bengali/Arabic input
              if (e.key === 'Escape') {
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => Math.min(Math.max(0, filtered.length - 1), i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                runItem(filtered[activeIndex]);
              }
            }}
            placeholder={placeholder}
            className="min-w-0 flex-1 bg-transparent text-sm text-[#0F172A] outline-none placeholder:text-[#94A3B8] dark:text-[#F8FAFC]"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[#64748B] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-72 overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-[#64748B]">{emptyText}</p>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => runItem(item)}
                className={`flex min-h-[40px] w-full items-center justify-between rounded-lg px-3 py-2 text-start text-sm transition ${
                  idx === activeIndex
                    ? 'bg-[#F0FDF9] font-medium text-[#0F5E4D] dark:bg-[#064E3B]/40 dark:text-[#6EE7B7]'
                    : 'text-[#334155] hover:bg-[#F8FAFC] dark:text-[#CBD5E1] dark:hover:bg-[#1E293B]'
                }`}
              >
                <span>{item.label[uiLang]}</span>
                <Command className="h-3.5 w-3.5 opacity-40" />
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
