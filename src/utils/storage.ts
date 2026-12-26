import {
  AISettings,
  BankQuestion,
  PaperPattern,
  PaperQuestion,
  QuestionPaper,
  SchoolProfile,
  ThemeMode,
  UILang,
  WordFontSettings,
} from '../types';
import { createSamplePaper } from '../data/patterns';

const KEYS = {
  papers: 'qpm_papers_v3',
  activePaperId: 'qpm_active_paper_v3',
  schoolProfile: 'qpm_school_profile_v3',
  wordFonts: 'qpm_word_fonts_v3',
  aiSettings: 'qpm_ai_settings_v3',
  uiLang: 'qpm_ui_lang_v3',
  customPatterns: 'qpm_custom_patterns_v3',
  bank: 'qpm_question_bank_v3',
  tourDone: 'qpm_tour_done_v3',
  theme: 'qpm_theme_v1',
  workspaceMode: 'qpm_workspace_mode_v1',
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
  schoolName: 'আত্-তালিমুন নববী আলিম মাদ্রাসা',
  schoolNameAlt: 'مدرسة التعليم النبوى العالم',
  schoolAddress: 'বহদ্দারহাট, চট্টগ্রাম',
  examTitle: '২য় সাময়িক পরীক্ষা’২৬',
  defaultDuration: '২ ঘণ্টা ৩০ মিনিট',
  defaultInstructions: '',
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
  model: 'openrouter/free',
  customBaseUrl: '',
};

export function loadAISettings(): AISettings {
  return { ...DEFAULT_AI_SETTINGS, ...readJSON<Partial<AISettings>>(KEYS.aiSettings, {}) };
}

export function saveAISettings(settings: AISettings): void {
  writeJSON(KEYS.aiSettings, settings);
}

const ARABIC_REGIONS = new Set([
  'SA', 'AE', 'EG', 'QA', 'KW', 'BH', 'OM', 'JO', 'LB', 'SY',
  'IQ', 'YE', 'PS', 'SD', 'LY', 'TN', 'DZ', 'MA', 'MR', 'SO',
  'DJ', 'KM',
]);

const ARABIC_TIMEZONES = new Set([
  'Asia/Riyadh', 'Asia/Dubai', 'Africa/Cairo', 'Asia/Qatar', 'Asia/Kuwait',
  'Asia/Bahrain', 'Asia/Muscat', 'Asia/Amman', 'Asia/Beirut', 'Asia/Damascus',
  'Asia/Baghdad', 'Asia/Aden', 'Asia/Gaza', 'Asia/Hebron', 'Africa/Khartoum',
  'Africa/Tripoli', 'Africa/Tunis', 'Africa/Algiers', 'Africa/Casablanca',
  'Africa/El_Aaiun', 'Africa/Nouakchott', 'Africa/Mogadishu', 'Africa/Djibouti',
  'Indian/Comoro',
]);

export function detectDefaultUILang(): UILang {
  if (typeof window === 'undefined') return 'en';

  const locales = [
    ...(Array.isArray(navigator.languages) ? navigator.languages : []),
    navigator.language || '',
  ].filter(Boolean);

  for (const raw of locales) {
    const lower = raw.toLowerCase();
    const primary = lower.split(/[-_]/)[0];
    const region = (lower.split(/[-_]/)[1] || '').toUpperCase();

    if (primary === 'bn' || region === 'BD') return 'bn';
    if (primary === 'ar' || ARABIC_REGIONS.has(region)) return 'ar';
  }

  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (tz === 'Asia/Dhaka' || tz === 'Asia/Dacca') return 'bn';
    if (ARABIC_TIMEZONES.has(tz)) return 'ar';
  } catch {
    // Ignore Intl errors
  }

  return 'en';
}

export function loadUILang(): UILang {
  try {
    const val = window.localStorage.getItem(KEYS.uiLang);
    if (val === 'bn' || val === 'en' || val === 'ar') return val;
  } catch {
    // ignore
  }
  return detectDefaultUILang();
}

export function saveUILang(lang: UILang): void {
  try {
    window.localStorage.setItem(KEYS.uiLang, lang);
  } catch {
    // ignore
  }
}

export function loadTheme(): ThemeMode {
  try {
    const val = window.localStorage.getItem(KEYS.theme);
    if (val === 'light' || val === 'dark') return val;
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
  } catch {
    // ignore
  }
  return 'light';
}

export function saveTheme(mode: ThemeMode): void {
  try {
    window.localStorage.setItem(KEYS.theme, mode);
  } catch {
    // ignore
  }
}

export type WorkspaceMode = 'guided' | 'full';

export function loadWorkspaceMode(): WorkspaceMode {
  try {
    const val = window.localStorage.getItem(KEYS.workspaceMode);
    if (val === 'guided' || val === 'full') return val;
  } catch {
    // ignore
  }
  return 'guided';
}

export function saveWorkspaceMode(mode: WorkspaceMode): void {
  try {
    window.localStorage.setItem(KEYS.workspaceMode, mode);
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
  if (q.kind === 'section' || q.kind === 'passage') return 0;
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
