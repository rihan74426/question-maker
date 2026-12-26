import {
  AISettings,
  BankQuestion,
  PaperPattern,
  PaperQuestion,
  QuestionPaper,
  SchoolProfile,
  UILang,
  WordFontSettings,
} from '../types';
import { createSamplePaper } from '../data/patterns';

const KEYS = {
  papers: 'qpm_papers_v2',
  activePaperId: 'qpm_active_paper_v2',
  schoolProfile: 'qpm_school_profile_v2',
  wordFonts: 'qpm_word_fonts_v2',
  aiSettings: 'qpm_ai_settings_v2',
  uiLang: 'qpm_ui_lang_v2',
  customPatterns: 'qpm_custom_patterns_v2',
  bank: 'qpm_question_bank_v2',
  tourDone: 'qpm_tour_done_v2',
};

function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJSON<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadPapers(): QuestionPaper[] {
  const list = readJSON<QuestionPaper[]>(KEYS.papers, []);
  if (!Array.isArray(list) || list.length === 0) {
    return [createSamplePaper()];
  }
  return list;
}

export function savePapers(papers: QuestionPaper[]): void {
  writeJSON(KEYS.papers, papers);
}

export function loadActivePaperId(papers: QuestionPaper[]): string {
  try {
    const id = window.localStorage.getItem(KEYS.activePaperId);
    if (id && papers.some((p) => p.id === id)) return id;
  } catch {
    // ignore
  }
  return papers[0]?.id ?? '';
}

export function saveActivePaperId(id: string): void {
  try {
    window.localStorage.setItem(KEYS.activePaperId, id);
  } catch {
    // ignore
  }
}

export const DEFAULT_SCHOOL_PROFILE: SchoolProfile = {
  schoolName: 'আদর্শ মাধ্যমিক বিদ্যালয়',
  schoolAddress: 'ধানমন্ডি, ঢাকা-১২০৫',
  examTitle: 'অর্ধবার্ষিক পরীক্ষা — ২০২৬',
  defaultDuration: '২ ঘণ্টা ৩০ মিনিট',
  defaultInstructions: 'সকল প্রশ্নের উত্তর দাও। ডান পাশের সংখ্যা প্রশ্নের পূর্ণমান জ্ঞাপক।',
  logoDataUrl: '',
};

export function loadSchoolProfile(): SchoolProfile {
  return { ...DEFAULT_SCHOOL_PROFILE, ...readJSON<Partial<SchoolProfile>>(KEYS.schoolProfile, {}) };
}

export function saveSchoolProfile(profile: SchoolProfile): void {
  writeJSON(KEYS.schoolProfile, profile);
}

export const DEFAULT_WORD_FONTS: WordFontSettings = {
  bnFont: 'Nirmala UI',
  arFont: 'Sakkal Majalla',
  enFont: 'Calibri',
};

export function loadWordFonts(): WordFontSettings {
  return { ...DEFAULT_WORD_FONTS, ...readJSON<Partial<WordFontSettings>>(KEYS.wordFonts, {}) };
}

export function saveWordFonts(fonts: WordFontSettings): void {
  writeJSON(KEYS.wordFonts, fonts);
}

export const DEFAULT_AI_SETTINGS: AISettings = {
  provider: 'openrouter',
  apiKey: '',
  model: 'google/gemini-2.0-flash-001',
  customBaseUrl: '',
};

export function loadAISettings(): AISettings {
  return { ...DEFAULT_AI_SETTINGS, ...readJSON<Partial<AISettings>>(KEYS.aiSettings, {}) };
}

export function saveAISettings(settings: AISettings): void {
  writeJSON(KEYS.aiSettings, settings);
}

export function loadUILang(): UILang {
  try {
    const val = window.localStorage.getItem(KEYS.uiLang);
    if (val === 'bn' || val === 'en' || val === 'ar') return val;
  } catch {
    // ignore
  }
  return 'bn';
}

export function saveUILang(lang: UILang): void {
  try {
    window.localStorage.setItem(KEYS.uiLang, lang);
  } catch {
    // ignore
  }
}

export function loadCustomPatterns(): PaperPattern[] {
  const list = readJSON<PaperPattern[]>(KEYS.customPatterns, []);
  return Array.isArray(list) ? list : [];
}

export function saveCustomPatterns(patterns: PaperPattern[]): void {
  writeJSON(KEYS.customPatterns, patterns);
}

export function loadBank(): BankQuestion[] {
  const list = readJSON<BankQuestion[]>(KEYS.bank, []);
  return Array.isArray(list) ? list : [];
}

export function saveBank(items: BankQuestion[]): void {
  writeJSON(KEYS.bank, items);
}

export function loadTourDone(): boolean {
  try {
    return window.localStorage.getItem(KEYS.tourDone) === '1';
  } catch {
    return true;
  }
}

export function saveTourDone(): void {
  try {
    window.localStorage.setItem(KEYS.tourDone, '1');
  } catch {
    // ignore
  }
}

export function calculateQuestionMarks(q: PaperQuestion): number {
  if (q.kind === 'section') return 0;
  if (q.kind === 'cq' && q.parts && q.parts.length > 0) {
    return q.parts.reduce((sum, p) => sum + (Number(p.marks) || 0), 0);
  }
  return Number(q.marks) || 0;
}

export function calculatePaperTotalMarks(paper: QuestionPaper): number {
  return paper.questions.reduce((sum, q) => sum + calculateQuestionMarks(q), 0);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function safeFilename(title: string, ext: string): string {
  const cleaned = title
    .trim()
    .replace(/[^\p{L}\p{N}\s_-]+/gu, '')
    .replace(/\s+/g, '-')
    .slice(0, 60);
  return `${cleaned || 'question-paper'}.${ext}`;
}
