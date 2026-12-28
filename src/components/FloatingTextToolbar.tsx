import { useCallback, useEffect, useRef, useState } from 'react';
import { Bold, Check, Copy, Italic, Minus, RemoveFormatting, Sigma, Underline } from 'lucide-react';
import { UILang } from '../types';
import { stripInlineFormat } from '../utils/inlineFormat';

interface ToolbarState {
  visible: boolean;
  top: number;
  left: number;
  el: HTMLInputElement | HTMLTextAreaElement;
  start: number;
  end: number;
  selected: string;
  isRtl: boolean;
}

interface FloatingTextToolbarProps {
  uiLang: UILang;
}

const LABELS = {
  bn: {
    bold: 'মোটা (Bold)',
    italic: 'বাঁকা (Italic)',
    underline: 'নিচে দাগ (Underline)',
    math: 'গণিত সূত্র ($...$)',
    blank: 'শূন্যস্থান (____)',
    copy: 'কপি করুন',
    copied: 'কপি হয়েছে',
    clear: 'ফরম্যাট মুছুন',
    aria: 'দ্রুত টেক্সট টুলবার',
  },
  en: {
    bold: 'Bold',
    italic: 'Italic',
    underline: 'Underline',
    math: 'Math formula ($...$)',
    blank: 'Insert blank (____)',
    copy: 'Copy',
    copied: 'Copied',
    clear: 'Clear formatting',
    aria: 'Quick text formatting toolbar',
  },
  ar: {
    bold: 'عريض',
    italic: 'مائل',
    underline: 'تسطير',
    math: 'معادلة رياضية ($...$)',
    blank: 'إدراج فراغ (____)',
    copy: 'نسخ',
    copied: 'تم النسخ',
    clear: 'مسح التنسيق',
    aria: 'شريط تنسيق النص السريع',
  },
} as const;

function applyNativeValue(
  el: HTMLInputElement | HTMLTextAreaElement,
  nextValue: string,
  nextStart: number,
  nextEnd: number
) {
  const proto =
    el instanceof HTMLTextAreaElement
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (setter) {
    setter.call(el, nextValue);
  } else {
    el.value = nextValue;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  window.requestAnimationFrame(() => {
    try {
      el.focus();
      el.setSelectionRange(nextStart, nextEnd);
    } catch {
      // Ignore input types that reject selection ranges
    }
  });
}

function isEditableTextControl(el: EventTarget | null): el is HTMLInputElement | HTMLTextAreaElement {
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) {
    const t = (el.type || 'text').toLowerCase();
    return (t === 'text' || t === 'search') && !el.readOnly && !el.disabled;
  }
  return false;
}

export default function FloatingTextToolbar({ uiLang }: FloatingTextToolbarProps) {
  const [state, setState] = useState<ToolbarState | null>(null);
  const [copied, setCopied] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const labels = LABELS[uiLang];

  const updateFromActiveElement = useCallback(() => {
    const el = document.activeElement;
    if (!isEditableTextControl(el)) {
      setState(null);
      return;
    }
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    if (end <= start) {
      setState(null);
      return;
    }
    const selected = el.value.slice(start, end);
    if (!selected.trim()) {
      setState(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      setState(null);
      return;
    }
    const barWidth = 286;
    const desiredTop = rect.top - 46;
    const top = desiredTop < 8 ? Math.min(window.innerHeight - 52, rect.bottom + 8) : desiredTop;
    const center = rect.left + rect.width / 2;
    const left = Math.max(8, Math.min(window.innerWidth - barWidth - 8, center - barWidth / 2));
    const isRtl =
      el.dir === 'rtl' ||
      window.getComputedStyle(el).direction === 'rtl' ||
      /[\u0600-\u06FF]/.test(selected);

    setState({
      visible: true,
      top,
      left,
      el,
      start,
      end,
      selected,
      isRtl,
    });
  }, []);

  useEffect(() => {
    const onSelectionChange = () => updateFromActiveElement();
    const onMouseUp = () => window.setTimeout(updateFromActiveElement, 10);
    const onKeyUp = () => window.setTimeout(updateFromActiveElement, 10);
    const onScrollOrResize = () => setState(null);
    const onFocusOut = (e: FocusEvent) => {
      const next = e.relatedTarget as Node | null;
      if (next && barRef.current?.contains(next)) return;
      window.setTimeout(() => {
        if (!isEditableTextControl(document.activeElement)) {
          setState(null);
        }
      }, 60);
    };

    document.addEventListener('selectionchange', onSelectionChange);
    document.addEventListener('mouseup', onMouseUp);
    document.addEventListener('keyup', onKeyUp);
    document.addEventListener('focusout', onFocusOut);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      document.removeEventListener('selectionchange', onSelectionChange);
      document.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('keyup', onKeyUp);
      document.removeEventListener('focusout', onFocusOut);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [updateFromActiveElement]);

  if (!state || !state.visible) return null;

  const wrapSelection = (before: string, after: string) => {
    const { el, start, end, selected } = state;
    const val = el.value;
    const alreadyWrapped =
      selected.startsWith(before) &&
      selected.endsWith(after) &&
      selected.length > before.length + after.length;
    const surroundingWrapped =
      val.slice(Math.max(0, start - before.length), start) === before &&
      val.slice(end, end + after.length) === after;

    if (alreadyWrapped) {
      const unwrapped = selected.slice(before.length, selected.length - after.length);
      const next = val.slice(0, start) + unwrapped + val.slice(end);
      applyNativeValue(el, next, start, start + unwrapped.length);
    } else if (surroundingWrapped) {
      const next = val.slice(0, start - before.length) + selected + val.slice(end + after.length);
      applyNativeValue(el, next, start - before.length, end - before.length);
    } else {
      const wrapped = `${before}${selected}${after}`;
      const next = val.slice(0, start) + wrapped + val.slice(end);
      applyNativeValue(el, next, start + before.length, end + before.length);
    }
    setState(null);
  };

  const replaceWithBlank = () => {
    const { el, start, end } = state;
    const blank = '__________';
    const next = el.value.slice(0, start) + blank + el.value.slice(end);
    applyNativeValue(el, next, start + blank.length, start + blank.length);
    setState(null);
  };

  const insertSymbol = (sym: string) => {
    const { el, start, end } = state;
    const next = el.value.slice(0, start) + state.selected + sym + el.value.slice(end);
    const cursor = start + state.selected.length + sym.length;
    applyNativeValue(el, next, cursor, cursor);
    setState(null);
  };

  const clearFormat = () => {
    const { el, start, end, selected } = state;
    const cleaned = stripInlineFormat(selected);
    const next = el.value.slice(0, start) + cleaned + el.value.slice(end);
    applyNativeValue(el, next, start, start + cleaned.length);
    setState(null);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(state.selected);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 900);
    } catch {
      // Ignore clipboard failures in restricted browsers
    }
  };

  const keepSelection = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div
      ref={barRef}
      role="toolbar"
      aria-label={labels.aria}
      style={{ top: `${state.top}px`, left: `${state.left}px` }}
      onMouseDown={keepSelection}
      className="no-print fixed z-[70] flex items-center gap-0.5 rounded-lg border border-[#CBD5E1] bg-white px-1.5 py-1 text-[#1E293B] shadow-lg"
    >
      <button
        type="button"
        title={labels.bold}
        aria-label={labels.bold}
        onClick={() => wrapSelection('**', '**')}
        className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-[#F0FDF9] hover:text-[#0F5E4D]"
      >
        <Bold className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        title={labels.italic}
        aria-label={labels.italic}
        onClick={() => wrapSelection('*', '*')}
        className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-[#F0FDF9] hover:text-[#0F5E4D]"
      >
        <Italic className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        title={labels.underline}
        aria-label={labels.underline}
        onClick={() => wrapSelection('__', '__')}
        className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-[#F0FDF9] hover:text-[#0F5E4D]"
      >
        <Underline className="h-3.5 w-3.5" />
      </button>

      <span className="mx-0.5 h-4 w-px bg-[#E2E8F0]" aria-hidden="true" />

      <button
        type="button"
        title={labels.math}
        aria-label={labels.math}
        onClick={() => wrapSelection('$', '$')}
        className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-[#F0FDF9] hover:text-[#0F5E4D]"
      >
        <Sigma className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        title={labels.blank}
        aria-label={labels.blank}
        onClick={replaceWithBlank}
        className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-[#F0FDF9] hover:text-[#0F5E4D]"
      >
        <Minus className="h-3.5 w-3.5" />
      </button>
      {state.isRtl ? (
        <button
          type="button"
          title="َ"
          onClick={() => insertSymbol('َ')}
          className="inline-flex h-7 w-7 items-center justify-center rounded text-sm font-semibold hover:bg-[#F0FDF9] hover:text-[#0F5E4D]"
        >
          بَ
        </button>
      ) : (
        <button
          type="button"
          title="°"
          onClick={() => insertSymbol('°')}
          className="inline-flex h-7 w-7 items-center justify-center rounded font-mono text-xs font-semibold hover:bg-[#F0FDF9] hover:text-[#0F5E4D]"
        >
          °
        </button>
      )}

      <span className="mx-0.5 h-4 w-px bg-[#E2E8F0]" aria-hidden="true" />

      <button
        type="button"
        title={copied ? labels.copied : labels.copy}
        aria-label={labels.copy}
        onClick={() => void handleCopy()}
        className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-[#F0FDF9] hover:text-[#0F5E4D]"
      >
        {copied ? <Check className="h-3.5 w-3.5 text-[#0F5E4D]" /> : <Copy className="h-3.5 w-3.5" />}
      </button>
      <button
        type="button"
        title={labels.clear}
        aria-label={labels.clear}
        onClick={clearFormat}
        className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
      >
        <RemoveFormatting className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
