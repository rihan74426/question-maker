import { McqColsOption, NumberingStyle, PaperLang, QuestionKind, SubItemStyle, UILang } from '../types';

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

const BN_LETTERS = ['ক', 'খ', 'গ', 'ঘ', 'ঙ', 'চ', 'ছ', 'জ', 'ঝ', 'ঞ', 'ট', 'ঠ', 'ড', 'ঢ', 'ণ', 'ত', 'থ', 'দ', 'ধ', 'ন'];
const AR_LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي', 'ك', 'ل', 'م', 'ن', 'س', 'ع', 'ف', 'ص', 'ق', 'ر'];
const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii', 'xiii', 'xiv', 'xv', 'xvi', 'xvii', 'xviii', 'xix', 'xx'];

export function toLocalDigits(
  num: number | string,
  lang: PaperLang | NumberingStyle,
  useLocal = true
): string {
  const s = String(num);
  if (!useLocal) return s;
  if (lang === 'bn' || lang === 'bn-alpha') {
    return s.replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
  }
  if (lang === 'ar' || lang === 'ar-alpha') {
    return s.replace(/\d/g, (d) => AR_DIGITS[Number(d)] ?? d);
  }
  return s;
}

export function formatQuestionNumber(
  index: number,
  style: NumberingStyle,
  useLocal = true
): string {
  const n = index + 1;
  switch (style) {
    case 'bn':
      return `${toLocalDigits(n, 'bn', useLocal)}।`;
    case 'en':
      return `${n}.`;
    case 'bn-alpha':
      return `${BN_LETTERS[index] ?? toLocalDigits(n, 'bn', useLocal)}।`;
    case 'en-alpha':
      return `(${String.fromCharCode(97 + (index % 26))})`;
    case 'ar':
      return `${toLocalDigits(n, 'ar', useLocal)}-`;
    case 'ar-alpha':
      return `${AR_LETTERS[index] ?? toLocalDigits(n, 'ar', useLocal)}-`;
    case 'bullet':
      return '•';
    case 'none':
      return '';
    default:
      return `${n}.`;
  }
}

export function formatOptionLabel(index: number, lang: PaperLang): string {
  if (lang === 'bn') return `${BN_LETTERS[index] ?? String(index + 1)})`;
  if (lang === 'ar') return `(${AR_LETTERS[index] ?? String(index + 1)})`;
  return `${String.fromCharCode(97 + (index % 26))})`;
}

export function formatSubItemLabel(index: number, style: SubItemStyle): string {
  switch (style) {
    case 'bn-paren':
      return `${BN_LETTERS[index] ?? toLocalDigits(index + 1, 'bn')})`;
    case 'en-paren':
      return `${String.fromCharCode(97 + (index % 26))})`;
    case 'roman':
      return `${ROMAN[index] ?? String(index + 1)})`;
    case 'bn-num':
      return `${toLocalDigits(index + 1, 'bn')})`;
    case 'ar-num':
      return `(${toLocalDigits(index + 1, 'ar')})`;
    case 'ar-alpha':
      return `(${AR_LETTERS[index] ?? toLocalDigits(index + 1, 'ar')})`;
    default:
      return `${index + 1})`;
  }
}

export function formatMarksBadge(
  marks: number,
  lang: PaperLang,
  brackets = false,
  useLocal = true
): string {
  if (marks <= 0) return '';
  const digits = toLocalDigits(marks, lang, useLocal);
  return brackets ? `[${digits}]` : digits;
}

export function resolveMcqCols(
  options: string[] | undefined,
  questionOverride: McqColsOption | undefined,
  paperDefault: McqColsOption | undefined,
  pageCols: 1 | 2
): 1 | 2 | 4 {
  const mode: McqColsOption = questionOverride ?? paperDefault ?? 'auto';
  if (mode !== 'auto') return mode;
  const maxLen = Math.max(0, ...(options ?? []).map((o) => [...(o || '')].length));
  if (pageCols > 1) return maxLen <= 14 ? 2 : 1;
  return maxLen <= 10 ? 4 : maxLen <= 28 ? 2 : 1;
}

export function guessPatternId(className: string, subject: string): string {
  const sub = subject.trim().toLowerCase();
  const clsRaw = className.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d))).toLowerCase();
  const grade = Number((clsRaw.match(/\d+/) ?? ['-1'])[0]);

  if (/প্লে|play|নার্সারী|নার্সারি|nursery/.test(clsRaw)) {
    if (/ড্র|draw|রং|color/.test(sub)) return 'pat_play_drawing';
    if (/ইংরেজি|english/.test(sub)) return 'pat_play_english';
    if (/নার্সারী|নার্সারি|nursery/.test(clsRaw)) return 'pat_nursery_mix';
    return 'pat_play_arabic_write';
  }
  if (/[\u0600-\u06ff]/.test(subject) || /আরবি|arabic|কুরআন|quran|তাজবীদ/.test(sub)) {
    return 'pat_arabic_full';
  }
  if (/গণিত|math/.test(sub)) {
    return grade >= 1 && grade <= 2 ? 'pat_class_1_2' : 'pat_maths';
  }
  if (/ইংরেজি|english/.test(sub)) {
    return grade >= 1 && grade <= 2 ? 'pat_class_1_2' : 'pat_class_4_5_eng';
  }
  if (grade >= 1 && grade <= 2) return 'pat_class_1_2';
  if (grade >= 3 && grade <= 5) return 'pat_class_3_5_bn';
  if (grade >= 6 && grade <= 8) return 'pat_class_6_8_bn_cq';
  return 'pat_class_3_5_bn';
}

export function getCQPartLabels(lang: PaperLang): string[] {
  if (lang === 'bn') return ['ক', 'খ', 'গ', 'ঘ'];
  if (lang === 'ar') return ['أ', 'ب', 'ج', 'د'];
  return ['a', 'b', 'c', 'd'];
}

export function getKindLabel(kind: QuestionKind, uiLang: UILang): string {
  const map: Record<QuestionKind, Record<UILang, string>> = {
    section: { bn: 'বিভাগ', en: 'Section', ar: 'قسم' },
    mcq: { bn: 'বহুনির্বাচনি', en: 'MCQ', ar: 'اختيار من متعدد' },
    group: { bn: 'সমষ্টিগত (ক, খ, গ)', en: 'Sub-list Group', ar: 'قائمة فرعية' },
    cq: { bn: 'সৃজনশীল (CQ)', en: 'CQ / Stem', ar: 'سؤال إبداعي' },
    passage: { bn: 'অনুচ্ছেদ / Passage', en: 'Passage', ar: 'نص قراءة' },
    grid: { bn: 'স্মার্ট ঘর (বক্স)', en: 'Box Grid', ar: 'شبكة مربعات' },
    table: { bn: 'ছক / ডান-বাম মিল', en: 'Table / Match', ar: 'جدول / مطابقة' },
    drawing: { bn: 'চিত্র / রং করা', en: 'Drawing', ar: 'رسم وتلوين' },
    short: { bn: 'সংক্ষিপ্ত / এক লাইন', en: 'Short / Oral', ar: 'قصير / شفهي' },
    fill: { bn: 'শূন্যস্থান', en: 'Fill Blank', ar: 'فراغ' },
    writing: { bn: 'লেখার ঘর', en: 'Writing Boxes', ar: 'مربعات الكتابة' },
  };
  return map[kind][uiLang];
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
