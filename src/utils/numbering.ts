import { NumberingStyle, PaperLang, QuestionKind, UILang } from '../types';

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

const BN_LETTERS = ['ক', 'খ', 'গ', 'ঘ', 'ঙ', 'চ', 'ছ', 'জ', 'ঝ', 'ঞ', 'ট', 'ঠ', 'ড', 'ঢ', 'ণ', 'ত', 'থ', 'দ', 'ধ', 'ন'];
const AR_LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي', 'ك', 'ل', 'م', 'ن', 'س', 'ع', 'ف', 'ص', 'ق', 'ر'];

export function toLocalDigits(num: number | string, lang: PaperLang | NumberingStyle): string {
  const s = String(num);
  if (lang === 'bn' || lang === 'bn-alpha') {
    return s.replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
  }
  if (lang === 'ar' || lang === 'ar-alpha') {
    return s.replace(/\d/g, (d) => AR_DIGITS[Number(d)] ?? d);
  }
  return s;
}

export function formatQuestionNumber(index: number, style: NumberingStyle): string {
  const n = index + 1;
  switch (style) {
    case 'bn':
      return `${toLocalDigits(n, 'bn')}।`;
    case 'en':
      return `${n}.`;
    case 'bn-alpha':
      return `${BN_LETTERS[index] ?? toLocalDigits(n, 'bn')}।`;
    case 'en-alpha':
      return `(${String.fromCharCode(97 + (index % 26))})`;
    case 'ar':
      return `${toLocalDigits(n, 'ar')}-`;
    case 'ar-alpha':
      return `${AR_LETTERS[index] ?? toLocalDigits(n, 'ar')}-`;
    default:
      return `${n}.`;
  }
}

export function formatOptionLabel(index: number, lang: PaperLang): string {
  if (lang === 'bn') return `(${BN_LETTERS[index] ?? String(index + 1)})`;
  if (lang === 'ar') return `(${AR_LETTERS[index] ?? String(index + 1)})`;
  return `(${String.fromCharCode(97 + (index % 26))})`;
}

export function getCQPartLabels(lang: PaperLang): string[] {
  if (lang === 'bn') return ['ক', 'খ', 'গ', 'ঘ'];
  if (lang === 'ar') return ['أ', 'ب', 'ج', 'د'];
  return ['a', 'b', 'c', 'd'];
}

export function getKindLabel(kind: QuestionKind, uiLang: UILang): string {
  const map: Record<QuestionKind, Record<UILang, string>> = {
    section: { bn: 'বিভাগ / শিরোনাম', en: 'Section', ar: 'قسم' },
    mcq: { bn: 'বহুনির্বাচনি (MCQ)', en: 'MCQ', ar: 'اختيار من متعدد' },
    cq: { bn: 'সৃজনশীল (CQ)', en: 'Creative / CQ', ar: 'سؤال إبداعي' },
    short: { bn: 'সংক্ষিপ্ত প্রশ্ন', en: 'Short Answer', ar: 'سؤال قصير' },
    fill: { bn: 'শূন্যস্থান পূরণ', en: 'Fill in Blank', ar: 'املأ الفراغ' },
    writing: { bn: 'লেখার ঘর (প্লে–১ম)', en: 'Writing Boxes', ar: 'مربعات الكتابة' },
  };
  return map[kind][uiLang];
}

export function getMarksLabel(marks: number, lang: PaperLang): string {
  return toLocalDigits(marks, lang);
}

export function getSectionOrdinal(sectionIndex: number, lang: PaperLang): string {
  if (lang === 'bn') return `${BN_LETTERS[sectionIndex] ?? toLocalDigits(sectionIndex + 1, 'bn')}-বিভাগ`;
  if (lang === 'ar') return `القسم ${AR_LETTERS[sectionIndex] ?? toLocalDigits(sectionIndex + 1, 'ar')}`;
  return `Section ${String.fromCharCode(65 + (sectionIndex % 26))}`;
}

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}
