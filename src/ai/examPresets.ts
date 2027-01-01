import type { PaperLang, PaperSettings, UILang } from '../types';

export type ExamPresetCategory =
  | 'primary'
  | 'secondary'
  | 'madrasa'
  | 'english'
  | 'math'
  | 'custom';

export type ExamPresetId =
  | 'play_primary_2up'
  | 'nctb_dense_2col'
  | 'madrasa_mixed'
  | 'english_passage_suite'
  | 'primary_math';

export interface ExamFormatPreset {
  id: ExamPresetId | string;
  category?: ExamPresetCategory;
  classRange?: string;
  questionTypes?: string[];
  marksRules?: string;
  requiredStructures?: string[];
  isCustom?: boolean;
  title: Record<UILang, string>;
  subtitle: Record<UILang, string>;
  defaultLang: PaperLang;
  samplePrompt: Record<PaperLang, string>;
  aiDirective: string;
  recommendedSettings: Partial<PaperSettings>;
}

export const EXAM_FORMAT_PRESETS: ExamFormatPreset[] = [
  {
    id: 'play_primary_2up',
    category: 'primary',
    classRange: 'Play – Class 5',
    questionTypes: ['short', 'fill', 'group', 'grid'],
    marksRules: '50–100 marks (e.g. 10×1, 5×2, oral)',
    requiredStructures: ['2-up half-sheet', 'numbered choice notes'],
    title: {
      bn: 'প্লে–৫ম (হাফ-শিট ২-আপ)',
      en: 'Play–Class 5 (2-up)',
      ar: 'التمهيدي–الخامس (نصف ورقة)',
    },
    subtitle: {
      bn: 'এক A4 আড়াআড়ি পাতায় ২টি প্রশ্নপত্র — মৌখিক, শব্দার্থ ও ছোট প্রশ্ন',
      en: 'Two compact half-sheets per A4 Landscape — oral, word meaning & short items',
      ar: 'ورقتان على A4 أفقي — شفهي، معاني كلمات وأسئلة قصيرة',
    },
    defaultLang: 'bn',
    samplePrompt: {
      bn: '২য় শ্রেণি ইংরেজি ও বাংলা অর্ধ-বার্ষিক পরীক্ষা (১০০ নম্বর): ১০টি শব্দার্থ, ৫টি ইংরেজিতে অনুবাদ, ৫টি বাংলায় অনুবাদ, ৫টি শূন্যস্থান পূরণ এবং ৪ লাইনের একটি কবিতা তৈরি করো।',
      en: 'Class 2 English Half-Yearly Exam (100 marks): word meanings (10 words), translate into English (5), translate into Bangla (5), fill in the blanks (5), and a 4-line poem.',
      ar: 'امتحان الصف الثاني (١٠٠ درجة): معاني كلمات، ترجمة قصيرة، ملء الفراغات، وأسئلة شفهية قصيرة.',
    },
    aiDirective: [
      'Format for a compact Play–Class 5 half-sheet exam (2-up A4 Landscape).',
      'Use crisp, warm, child-friendly wording. Keep sections numbered sequentially with clear choice notes like (যেকোন ৫টি) or (any 5).',
      'Mix oral/short items, word meanings (wordList), translation groups, simple fill-in-the-blanks, and small box grids where helpful.',
      'Never repeat redundant instruction sentences inside the same question.',
    ].join(' '),
    recommendedSettings: {
      size: 'A4',
      orientation: 'landscape',
      columns: 1,
      twoUpLandscape: true,
      marginMm: 9,
      fontSizePt: 10,
      lineSpacing: 1.45,
      questionGapPx: 10,
    },
  },
  {
    id: 'nctb_dense_2col',
    category: 'secondary',
    classRange: 'Class 6 – Class 8',
    questionTypes: ['mcq', 'cq'],
    marksRules: 'MCQ 30×1, CQ 7×10 (1+2+3+4)',
    requiredStructures: ['multi-statement i/ii/iii', 'uddipok CQ'],
    title: {
      bn: '৬ষ্ঠ–৮ম NCTB (২ কলাম ঘন)',
      en: 'Class 6–8 NCTB (2-col)',
      ar: 'السادس–الثامن (عمودان مضغوطان)',
    },
    subtitle: {
      bn: '৩০টি বহুনির্বাচনি (i, ii, iii সহ) ও সৃজনশীল (ক/খ/গ/ঘ)',
      en: 'Dense 2-column exam with i/ii/iii MCQs & CQ (a/b/c/d)',
      ar: 'عمودان مضغوطان مع أسئلة متعددة العبارات وأسئلة إبداعية',
    },
    defaultLang: 'bn',
    samplePrompt: {
      bn: '৮ম শ্রেণি বাংলাদেশ ও বিশ্বপরিচয় পরীক্ষা: ১০টি বহুনির্বাচনি (কমপক্ষে ৩টি বহুপদী i, ii, iii ও উদ্দীপকসহ) এবং ২টি সৃজনশীল প্রশ্ন (ক ১, খ ২, গ ৩, ঘ ৪) তৈরি করো।',
      en: 'Class 8 Social Science & Science exam: 10 MCQs (include at least 3 multi-statement i/ii/iii & stimulus MCQs) and 2 structured CQs with parts (a)[1], (b)[2], (c)[3], (d)[4].',
      ar: 'امتحان الصف الثامن: ١٠ أسئلة اختيار من متعدد (منها أسئلة بعبارات i, ii, iii) وسؤالين مركبين.',
    },
    aiDirective: [
      'Follow dense Class 6–8 NCTB Bangladesh exam layout (2-column A4 Portrait).',
      'Include clear section headings (e.g. বহুনির্বাচনী অভীক্ষা / সৃজনশীল প্রশ্ন).',
      'For MCQs, mix direct recall, short stimulus stems, and multi-statement (i, ii, iii) questions with options "i ও ii", "i ও iii", "ii ও iii", "i, ii ও iii" (or English equivalent).',
      'For CQs, provide a realistic original uddipok stem followed by sub-parts summing exactly to the CQ marks (default 1+2+3+4 = 10, Math 2+4+4 = 10).',
    ].join(' '),
    recommendedSettings: {
      size: 'A4',
      orientation: 'portrait',
      columns: 2,
      columnRule: true,
      twoUpLandscape: false,
      marginMm: 9,
      fontSizePt: 9.5,
      lineSpacing: 1.4,
      questionGapPx: 8,
    },
  },
  {
    id: 'madrasa_mixed',
    category: 'madrasa',
    classRange: 'Class 1 – Alim',
    questionTypes: ['short', 'group', 'cq', 'fill'],
    marksRules: 'Section-wise Arabic/Bangla/Fiqh marks',
    requiredStructures: ['Arabic harakat', 'translation sections'],
    title: {
      bn: 'মাদ্রাসা মিশ্র (বাংলা + আরবি + ইংরেজি)',
      en: 'Madrasa Mixed (BN/AR/EN)',
      ar: 'المدرسة المختلط (بنغالي + عربي + إنجليزي)',
    },
    subtitle: {
      bn: 'কুরআন, হাদিস, ফিকহ, সরফ/নাহু — হরকতসহ আরবি ও বাংলা অনুবাদ',
      en: 'Quran, Hadith, Fiqh, Sarf/Nahu — Arabic with harakat + Bangla translation',
      ar: 'القرآن والحديث والفقه والصرف والنحو بالتشكيل مع الترجمة',
    },
    defaultLang: 'bn',
    samplePrompt: {
      bn: '৮ম শ্রেণি আরবি ২য় পত্র ও ফিকহ পরীক্ষা: সরফ অংশে ২টি প্রশ্ন, নাহু অংশে ২টি প্রশ্ন (হরকতসহ আরবি উদাহরণসহ), ৩টি বাক্য শুদ্ধিকরণ, ৩টি বাংলায় অনুবাদ ও ৩টি আরবিতে অনুবাদ তৈরি করো।',
      en: 'Class 8 Arabic 2nd Paper (Sarf & Nahu) exam: 2 Sarf questions, 2 Nahu questions with vowelized Arabic examples, 3 sentence corrections, 3 Arabic-to-Bangla translations, and 3 Bangla-to-Arabic translations.',
      ar: 'امتحان الصف الثامن في الصرف والنحو: أسئلة في الصرف والنحو مع أمثلة مشكولة، تصحيح الجمل، وترجمة.',
    },
    aiDirective: [
      'Follow authentic Bangladesh Alim/Dakhil Madrasa exam conventions (Quran, Hadith, Fiqh, Sarf, Nahu, Tarjuma).',
      'Include proper Arabic harakat/tashkeel on Arabic verses, hadiths, grammar examples, and words requiring vowelization or i\'rab.',
      'Separate sections cleanly (e.g. সরফ অংশ, নাহু অংশ, তরজুমা, ফিকহুল মুয়াসসার) with respectful Islamic terminology.',
      'Preserve mixed Bangla + Arabic + English cleanly without scrambling script direction or dropping harakat.',
    ].join(' '),
    recommendedSettings: {
      size: 'A4',
      orientation: 'portrait',
      columns: 2,
      columnRule: true,
      twoUpLandscape: false,
      marginMm: 10,
      fontSizePt: 10,
      lineSpacing: 1.5,
      questionGapPx: 10,
    },
  },
  {
    id: 'english_passage_suite',
    category: 'english',
    classRange: 'Class 5 – Class 8',
    questionTypes: ['passage', 'mcq', 'table', 'fill', 'group', 'short'],
    marksRules: '100 marks (Seen/Unseen + Grammar + Writing)',
    requiredStructures: ['bordered wordBank', 'True/False (C/A)', 'matching table'],
    title: {
      bn: 'ইংরেজি প্যাসেজ ও ওয়ার্ড বক্স',
      en: 'English Passage + Word Box',
      ar: 'نص إنجليزي وصندوق كلمات',
    },
    subtitle: {
      bn: 'Seen/Unseen প্যাসেজ, টেবিল, True/False (C/A), Word Box, Preposition Box, Rearrange, Matching',
      en: 'Seen/Unseen passage, table completion, True/False (C/A), Word Box, Preposition count box, Rearrange & Matching',
      ar: 'نص قراءة، جدول، صح/خطأ، صندوق كلمات، حروف جر، ترتيب ومطابقة',
    },
    defaultLang: 'en',
    samplePrompt: {
      bn: 'Class 7 English exam: Seen Passage with 5 MCQs and 5 short questions, Unseen Passage with Table completion and True/False (give C/A), Fill in the blanks with a bordered Word Box (10 words), Preposition cloze with count box (e.g. 2×in, of×3), Re-arrange sentences, and Column A/B matching.',
      en: 'Class 7 English Exam (100 marks): Seen Passage with 5 MCQs & 5 short Qs; Unseen Passage with table completion & True/False (if false, give C/A); Fill in the blanks with a 10-word boxed Word Bank; Preposition fill-in with count box (2×in, of×3, on, from, with, to, about); Rearrange sentences; and Column A/B matching table.',
      ar: 'امتحان اللغة الإنجليزية للصف السابع: نص قراءة، اختيار من متعدد، جدول، صح/خطأ، صندوق كلمات، حروف جر، ترتيب ومطابقة.',
    },
    aiDirective: [
      'Follow authentic Bangladesh Class 5–8 English exam format.',
      'Whenever creating a fill-in-the-blanks with a word box / clues box / preposition box, ALWAYS populate "wordBank" (string array, e.g. ["passed","time","born","maktab","became"] or ["2 × in","of × 3","on","from","with","to","about"]) so the bordered CSS grid renders cleanly.',
      'Never duplicate the instruction line (do NOT write both "Fill in each blank with a suitable word from the box" and "Choose the correct word from the box").',
      'For True/False include "(if false, give the C/A)". For Column A/B matching emit kind "table" with 2 headers.',
      'For rearrange tasks, provide clearly labeled shuffled items (a–j or words separated by "/").',
    ].join(' '),
    recommendedSettings: {
      size: 'A4',
      orientation: 'portrait',
      columns: 2,
      columnRule: true,
      twoUpLandscape: false,
      marginMm: 10,
      fontSizePt: 9.5,
      lineSpacing: 1.42,
      questionGapPx: 9,
    },
  },
  {
    id: 'primary_math',
    category: 'math',
    classRange: 'Class 1 – Class 8',
    questionTypes: ['short', 'grid', 'table', 'cq'],
    marksRules: 'Math CQ 2+4+4 = 10, short 1–2 marks',
    requiredStructures: ['$LaTeX$ fractions', 'geometry/stats table'],
    title: {
      bn: 'প্রাথমিক ও জুনিয়র গণিত',
      en: 'Primary & Junior Math',
      ar: 'الرياضيات الابتدائية والإعدادية',
    },
    subtitle: {
      bn: 'খালি ঘর, ভগ্নাংশ ($LaTeX$), খাড়া যোগ-বিয়োগ, জ্যামিতি ও পরিসংখ্যান ছক',
      en: 'Empty boxes, fractions ($LaTeX$), arithmetic, geometry & statistics table',
      ar: 'مربعات فارغة، كسور، حساب، هندسة وجدول إحصائي',
    },
    defaultLang: 'bn',
    samplePrompt: {
      bn: '৫ম শ্রেণি গণিত পরীক্ষা: ৬টি সংক্ষিপ্ত প্রশ্ন (ল.সা.গু/গ.সা.গু/ভগ্নাংশসহ), ৪টি ছোট অংক সমাধান ($LaTeX$ ভগ্নাংশসহ), ৩টি ডাকের অংক (ওয়ার্ড প্রবলেম) ও ২টি জ্যামিতি অংকন প্রশ্ন তৈরি করো।',
      en: 'Class 5 Mathematics exam: 6 short questions (LCM/GCD/fractions), 4 calculation problems using $LaTeX$ fractions, 3 word problems, and 2 geometry construction questions.',
      ar: 'امتحان الرياضيات للصف الخامس: أسئلة قصيرة، كسور بصيغة LaTeX، مسائل كلامية، وهندسة.',
    },
    aiDirective: [
      'Format for Primary / Junior Bangladesh Mathematics exam.',
      'Wrap all fractions, exponents, roots, operators, and equations in single dollar-sign $LaTeX$ (e.g. $\\frac{5}{6} - \\frac{3}{8}$), double-escaping backslashes inside JSON.',
      'For arithmetic drills, include clean short prompts and empty-box equations (e.g. $24 + 17 = \\square$).',
      'For Class 6–8 math, include a clean frequency/statistics table (kind "table") or structured CQ with parts summing to 10 (2+4+4).',
      'Verify every numerical answer in answerText / explanation is mathematically correct.',
    ].join(' '),
    recommendedSettings: {
      size: 'A4',
      orientation: 'portrait',
      columns: 2,
      columnRule: true,
      twoUpLandscape: false,
      marginMm: 10,
      fontSizePt: 10,
      lineSpacing: 1.5,
      questionGapPx: 10,
    },
  },
];

const CUSTOM_PRESETS_KEY = 'qpm_custom_exam_presets_v1';
const LAST_TEACHER_PREFS_KEY = 'qpm_last_teacher_prefs_v1';

export interface LastTeacherPrefs {
  className?: string;
  subject?: string;
  presetId?: string;
}

export function loadCustomExamPresets(): ExamFormatPreset[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is ExamFormatPreset =>
        Boolean(p && typeof p.id === 'string' && typeof p.aiDirective === 'string' && p.title)
    );
  } catch {
    return [];
  }
}

export function saveCustomExamPreset(preset: ExamFormatPreset): ExamFormatPreset[] {
  const existing = loadCustomExamPresets().filter((p) => p.id !== preset.id);
  const next = [{ ...preset, isCustom: true, category: 'custom' as const }, ...existing].slice(0, 20);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

export function deleteCustomExamPreset(id: string): ExamFormatPreset[] {
  const next = loadCustomExamPresets().filter((p) => p.id !== id);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }
  return next;
}

export function getAllExamPresets(): ExamFormatPreset[] {
  return [...loadCustomExamPresets(), ...EXAM_FORMAT_PRESETS];
}

export function getExamPresetById(id: string | null | undefined): ExamFormatPreset | undefined {
  if (!id) return undefined;
  return getAllExamPresets().find((p) => p.id === id);
}

export function loadLastTeacherPrefs(): LastTeacherPrefs {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LAST_TEACHER_PREFS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as LastTeacherPrefs) : {};
  } catch {
    return {};
  }
}

export function saveLastTeacherPrefs(patch: LastTeacherPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    const prev = loadLastTeacherPrefs();
    window.localStorage.setItem(LAST_TEACHER_PREFS_KEY, JSON.stringify({ ...prev, ...patch }));
  } catch {
    // ignore storage errors
  }
}
