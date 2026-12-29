import { ExamStyle, PaperLang, PaperPurpose } from '../types';
import { ContractQuestionType } from './contract';
import { isKindergartenClass } from '../data/patterns';

export interface ParsedTeacherIntent {
  raw: string;
  paperLang?: PaperLang;
  className?: string;
  subject?: string;
  topic?: string;
  fullMarks?: number;
  duration?: string;
  paperPurpose?: PaperPurpose;
  examStyle?: ExamStyle;
  suggestedTypes: ContractQuestionType[];
  counts?: Partial<Record<ContractQuestionType, number>>;
  matchedAnything: boolean;
}

const BN_DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

const AR_DIGITS: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
};

function normalizeDigits(input: string): string {
  return input
    .replace(/[০-৯]/g, (d) => BN_DIGITS[d] ?? d)
    .replace(/[٠-٩]/g, (d) => AR_DIGITS[d] ?? d);
}

// Note: CLASS_PATTERNS run against ASCII-normalized text (so ৬ষ্ঠ becomes 6ষ্ঠ, ১ম becomes 1ম, etc.)
const CLASS_PATTERNS: Array<{ re: RegExp; label: (lang: PaperLang) => string }> = [
  { re: /\bplay\b|প্লে|التمهيدي/i, label: (l) => (l === 'bn' ? 'প্লে' : l === 'ar' ? 'التمهيدي' : 'Play') },
  { re: /\bnursery\b|নার্সারি/i, label: (l) => (l === 'bn' ? 'নার্সারি' : 'Nursery') },
  { re: /\bkg[-\s]?1\b|কেজি[-\s]?1/i, label: (l) => (l === 'bn' ? 'কেজি-১' : 'KG-1') },
  { re: /\bkg[-\s]?2\b|কেজি[-\s]?2/i, label: (l) => (l === 'bn' ? 'কেজি-২' : 'KG-2') },
  { re: /\bkg\b|kindergarten|কেজি|কিন্ডারগার্টেন/i, label: (l) => (l === 'bn' ? 'কেজি' : 'KG') },
  { re: /\bssc\b|এসএসসি|class\s*(?:9|10)|(?:9|10)(?:th)?\s*class|(?:9|10)ম|নবম|দশম/i, label: (l) => (l === 'bn' ? '৯ম–১০ম / SSC' : 'SSC / Class 9–10') },
  { re: /\bhsc\b|এইচএসসি|class\s*(?:11|12)|একাদশ|দ্বাদশ/i, label: (l) => (l === 'bn' ? 'HSC / একাদশ–দ্বাদশ' : 'HSC') },
  { re: /class\s*1\b|grade\s*1\b|1ম\s*শ্রেণি|প্রথম\s*শ্রেণি|الأول/i, label: (l) => (l === 'bn' ? '১ম শ্রেণি' : l === 'ar' ? 'الأول' : 'Class 1') },
  { re: /class\s*2\b|grade\s*2\b|2য়\s*শ্রেণি|দ্বিতীয়\s*শ্রেণি|الثاني/i, label: (l) => (l === 'bn' ? '২য় শ্রেণি' : l === 'ar' ? 'الثاني' : 'Class 2') },
  { re: /class\s*3\b|grade\s*3\b|3য়\s*শ্রেণি|তৃতীয়\s*শ্রেণি|الثالث/i, label: (l) => (l === 'bn' ? '৩য় শ্রেণি' : l === 'ar' ? 'الثالث' : 'Class 3') },
  { re: /class\s*4\b|grade\s*4\b|4র্থ\s*শ্রেণি|চতুর্থ\s*শ্রেণি|الرابع/i, label: (l) => (l === 'bn' ? '৪র্থ শ্রেণি' : l === 'ar' ? 'الرابع' : 'Class 4') },
  { re: /class\s*5\b|grade\s*5\b|5ম\s*শ্রেণি|পঞ্চম\s*শ্রেণি|الخامس/i, label: (l) => (l === 'bn' ? '৫ম শ্রেণি' : l === 'ar' ? 'الخامس' : 'Class 5') },
  { re: /class\s*6\b|grade\s*6\b|6ষ্ঠ\s*শ্রেণি|ষষ্ঠ\s*শ্রেণি|السادس/i, label: (l) => (l === 'bn' ? '৬ষ্ঠ শ্রেণি' : l === 'ar' ? 'السادس' : 'Class 6') },
  { re: /class\s*7\b|grade\s*7\b|7ম\s*শ্রেণি|সপ্তম\s*শ্রেণি|السابع/i, label: (l) => (l === 'bn' ? '৭ম শ্রেণি' : l === 'ar' ? 'السابع' : 'Class 7') },
  { re: /class\s*8\b|grade\s*8\b|8ম\s*শ্রেণি|অষ্টম\s*শ্রেণি|الثامن/i, label: (l) => (l === 'bn' ? '৮ম শ্রেণি' : l === 'ar' ? 'الثامن' : 'Class 8') },
];

const SUBJECT_PATTERNS: Array<{ re: RegExp; label: (lang: PaperLang) => string }> = [
  { re: /\bmath(?:ematics|s)?\b|গণিত|অঙ্ক|الرياضيات/i, label: (l) => (l === 'bn' ? 'গণিত' : l === 'ar' ? 'الرياضيات' : 'Mathematics') },
  { re: /\benglish\b|ইংরেজি|الإنجليزية/i, label: (l) => (l === 'bn' ? 'ইংরেজি' : l === 'ar' ? 'الإنجليزية' : 'English') },
  { re: /\bbangla\b|\bbengali\b|বাংলা/i, label: (l) => (l === 'bn' ? 'বাংলা' : 'Bangla') },
  { re: /\bscience\b|বিজ্ঞান|العلوم/i, label: (l) => (l === 'bn' ? 'বিজ্ঞান' : l === 'ar' ? 'العلوم' : 'Science') },
  { re: /\bphysics\b|পদার্থবিজ্ঞান/i, label: (l) => (l === 'bn' ? 'পদার্থবিজ্ঞান' : 'Physics') },
  { re: /\bchemistry\b|রসায়ন/i, label: (l) => (l === 'bn' ? 'রসায়ন' : 'Chemistry') },
  { re: /\bbiology\b|জীববিজ্ঞান/i, label: (l) => (l === 'bn' ? 'জীববিজ্ঞান' : 'Biology') },
  { re: /\bbgs\b|bangladesh\s*(?:and|&)\s*global|বাংলাদেশ\s*ও\s*বিশ্বপরিচয়/i, label: (l) => (l === 'bn' ? 'বাংলাদেশ ও বিশ্বপরিচয়' : 'BGS') },
  { re: /\bquran\b|\btajweed\b|কুরআন|তাজবীদ|القرآن/i, label: (l) => (l === 'bn' ? 'কুরআন ও তাজবীদ' : l === 'ar' ? 'القرآن الكريم' : 'Quran & Tajweed') },
  { re: /\bfiqh\b|\bislamic\b|\bislam\b|ফিকহ|ইসলাম|الفقه|العقيدة/i, label: (l) => (l === 'bn' ? 'ইসলাম ও ফিকহ' : l === 'ar' ? 'الفقه والعقيدة' : 'Islamic Studies') },
  { re: /\barabic\b|আরবি|اللغة العربية|عربي/i, label: (l) => (l === 'bn' ? 'আরবি' : l === 'ar' ? 'اللغة العربية' : 'Arabic') },
  { re: /\bict\b|আইসিটি/i, label: (l) => (l === 'bn' ? 'তথ্য ও যোগাযোগ প্রযুক্তি' : 'ICT') },
];

const TYPE_COUNT_PATTERNS: Array<{ type: ContractQuestionType; re: RegExp }> = [
  { type: 'mcq', re: /(\d{1,2})\s*(?:টি\s*)?(?:mcq|mcqs|objective|বহুনির্বাচনি|নৈর্ব্যক্তিক|اختيار)/i },
  { type: 'cq', re: /(\d{1,2})\s*(?:টি\s*)?(?:cq|cqs|creative|সৃজনশীল|مركب)/i },
  { type: 'short', re: /(\d{1,2})\s*(?:টি\s*)?(?:short(?:\s+questions?)?|সংক্ষিপ্ত|قصير)/i },
  { type: 'fill', re: /(\d{1,2})\s*(?:টি\s*)?(?:fill(?:\s+in(?:\s+the)?\s+blanks?)?|blanks?|শূন্যস্থান|فراغ)/i },
];

/**
 * Lightweight, zero-latency multilingual intent parser for teacher prompts.
 * Extracts class, subject, marks, duration (including hours + minutes),
 * explicit language preference, exam style, paper purpose, suggested question
 * types, and requested per-type counts.
 */
export function parseTeacherIntent(raw: string, fallbackLang: PaperLang = 'en'): ParsedTeacherIntent {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      raw: '',
      suggestedTypes: [],
      matchedAnything: false,
    };
  }

  const normalized = normalizeDigits(trimmed);

  // Detect explicit language preference phrases before script-only detection
  const hasArabic = /[\u0600-\u06FF]/.test(trimmed);
  const hasBangla = /[\u0980-\u09FF]/.test(trimmed);
  let explicitLang: PaperLang | undefined;
  if (/(?:\bwith\s+)?(?:bangla|bengali)\s+(?:preferred|language|medium|version)|\bin\s+(?:bangla|bengali)\b|বাংলায়|বাংলা\s*মাধ্যম/i.test(trimmed)) {
    explicitLang = 'bn';
  } else if (/(?:\bwith\s+)?arabic\s+(?:preferred|language|medium|version)|\bin\s+arabic\b|আরবিতে|بالعربية/i.test(trimmed)) {
    explicitLang = 'ar';
  } else if (/(?:\bwith\s+)?english\s+(?:preferred|language|medium|version)|\bin\s+english\b|ইংরেজিতে/i.test(trimmed)) {
    explicitLang = 'en';
  }
  const paperLang: PaperLang =
    explicitLang ?? (hasArabic ? 'ar' : hasBangla ? 'bn' : fallbackLang === 'en' ? 'en' : 'en');

  // Detect class
  let className: string | undefined;
  for (const entry of CLASS_PATTERNS) {
    if (entry.re.test(normalized)) {
      className = entry.label(paperLang);
      break;
    }
  }

  // Detect subject
  let subject: string | undefined;
  for (const entry of SUBJECT_PATTERNS) {
    if (entry.re.test(normalized)) {
      subject = entry.label(paperLang);
      break;
    }
  }

  // Detect marks (e.g., "50 marks", "পূর্ণমান ১০০", "100 নম্বর", "درجة 40")
  let fullMarks: number | undefined;
  const marksMatch =
    normalized.match(/(\d{1,3})\s*(?:marks?|নম্বর|মান|درجة)/i) ??
    normalized.match(/(?:marks?|পূর্ণমান|মোট নম্বর|الدرجة)\s*[:=\-]?\s*(\d{1,3})/i);
  if (marksMatch) {
    const num = Number(marksMatch[1]);
    if (Number.isFinite(num) && num >= 5 && num <= 300) {
      fullMarks = num;
    }
  }

  // Detect duration (combines hours + minutes when both are present, e.g. "৩ ঘণ্টা ৩০ মিনিট")
  let duration: string | undefined;
  const hourMatch = normalized.match(/(\d(?:\.\d)?)\s*(?:hours?|hrs?|ঘণ্টা|ঘন্টা|ساعة|ساعات)/i);
  const minMatch = normalized.match(/(\d{1,3})\s*(?:minutes?|mins?|মিনিট|دقيقة)/i);
  if (hourMatch && minMatch) {
    const h = hourMatch[1];
    const m = minMatch[1];
    duration =
      paperLang === 'bn'
        ? `${h} ঘণ্টা ${m} মিনিট`
        : paperLang === 'ar'
        ? `${h} ساعة و${m} دقيقة`
        : `${h} hour${h === '1' ? '' : 's'} ${m} min`;
  } else if (hourMatch) {
    const h = hourMatch[1];
    duration =
      paperLang === 'bn'
        ? `${h} ঘণ্টা`
        : paperLang === 'ar'
        ? `${h} ساعة`
        : `${h} hour${h === '1' ? '' : 's'}`;
  } else if (minMatch) {
    const m = minMatch[1];
    duration = paperLang === 'bn' ? `${m} মিনিট` : paperLang === 'ar' ? `${m} دقيقة` : `${m} min`;
  }

  // Detect suggested question types and per-type counts
  const suggestedTypes: ContractQuestionType[] = [];
  if (/\bmcq\b|mcqs|objective|বহুনির্বাচনি|নৈর্ব্যক্তিক|اختيار/i.test(normalized)) suggestedTypes.push('mcq');
  if (/\bcq\b|cqs|creative|সৃজনশীল|مركب/i.test(normalized)) suggestedTypes.push('cq');
  if (/\bshort\b|সংক্ষিপ্ত|قصير/i.test(normalized)) suggestedTypes.push('short');
  if (/\bfill\b|blank|শূন্যস্থান|فراغ/i.test(normalized)) suggestedTypes.push('fill');

  const counts: Partial<Record<ContractQuestionType, number>> = {};
  for (const entry of TYPE_COUNT_PATTERNS) {
    const m = normalized.match(entry.re);
    if (m?.[1]) {
      const n = Number(m[1]);
      if (Number.isInteger(n) && n >= 1 && n <= 30) {
        counts[entry.type] = n;
        if (!suggestedTypes.includes(entry.type)) {
          suggestedTypes.push(entry.type);
        }
      }
    }
  }
  const hasCounts = Object.keys(counts).length > 0;

  // Detect exam style & paper purpose
  const isKg = className ? isKindergartenClass(className) : false;
  let examStyle: ExamStyle | undefined;
  if (isKg) {
    examStyle = 'kindergarten';
  } else if (/coaching|কোচিং/i.test(normalized)) {
    examStyle = suggestedTypes.includes('cq') && !suggestedTypes.includes('mcq') ? 'coaching-cq' : 'coaching-mcq';
  } else if (/madrasa|মাদ্রাসা|দিনি|المدرسة الإسلامية/i.test(normalized)) {
    examStyle = 'madrasa';
  } else if (/nctb|board|বোর্ড/i.test(normalized)) {
    examStyle = 'nctb-board';
  }

  const paperPurpose: PaperPurpose | undefined = isKg
    ? 'write-on-sheet'
    : className
    ? 'question-paper'
    : undefined;

  // Derive a clean topic hint if user separated phrases with —, -, ·, :, or "about"
  let topic: string | undefined;
  const aboutMatch = trimmed.match(/(?:about|on|chapter|অধ্যায়|বিষয়ে)\s+([^,.]+)/i);
  if (aboutMatch?.[1]) {
    topic = aboutMatch[1].trim().slice(0, 120);
  } else {
    const parts = trimmed.split(/[—–·|,:]/).map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      // Pick the last segment that isn't purely marks/duration/count metadata
      const cleanedCandidate = [...parts]
        .reverse()
        .find((seg) => !/^(?:পূর্ণমান\s*)?[0-9০-৯]+\s*(?:marks?|নম্বর|মান|ঘণ্টা|মিনিট|hours?|mins?)/i.test(seg));
      if (cleanedCandidate) {
        topic = cleanedCandidate.slice(0, 120);
      }
    }
  }

  const matchedAnything = Boolean(
    className ||
      subject ||
      fullMarks ||
      duration ||
      suggestedTypes.length > 0 ||
      hasCounts ||
      examStyle ||
      explicitLang
  );

  return {
    raw: trimmed,
    paperLang: matchedAnything || hasArabic || hasBangla ? paperLang : undefined,
    className,
    subject,
    topic,
    fullMarks,
    duration,
    paperPurpose,
    examStyle,
    suggestedTypes,
    counts: hasCounts ? counts : undefined,
    matchedAnything,
  };
}
