export type UILang = 'bn' | 'en' | 'ar';
export type PaperLang = 'bn' | 'en' | 'ar';
export type PaperSize = 'A4' | 'A5' | 'B5' | 'Legal';
export type HeaderTemplate = 'classic' | 'boxed' | 'minimal';
export type ColumnScope = 'questions' | 'page';
export type NumberingStyle = 'bn' | 'en' | 'bn-alpha' | 'en-alpha' | 'ar' | 'ar-alpha';
export type QuestionKind = 'section' | 'mcq' | 'cq' | 'short' | 'fill' | 'writing';
export type ActiveRoute = 'landing' | 'app' | 'privacy' | 'terms';

export interface CQPart {
  id: string;
  label: string;
  text: string;
  marks: number;
}

export interface PaperQuestion {
  id: string;
  kind: QuestionKind;
  text: string;
  marks: number;
  // Section fields
  subtitle?: string;
  // MCQ fields
  options?: string[];
  answerIndex?: number;
  mcqCols?: 1 | 2 | 4;
  // CQ fields
  parts?: CQPart[];
  // Short / Fill fields
  lines?: number;
  answerText?: string;
  wordBank?: string[];
  // Writing boxes (Play–Class 1)
  boxCount?: number;
  boxRows?: number;
  traceText?: string;
  // Optional metadata for bank/AI
  topic?: string;
  source?: 'manual' | 'ai';
}

export interface PaperSettings {
  size: PaperSize;
  marginMm: number;
  fontSizePt: number;
  headerTemplate: HeaderTemplate;
  columns: 1 | 2;
  columnScope: ColumnScope;
  showStudentBox: boolean;
  showMarksBox: boolean;
  showRollBox: boolean;
  showDateBox: boolean;
  showLogo: boolean;
  showAnswerKeyPage: boolean;
  paperLang: PaperLang;
  numberingStyle: NumberingStyle;
}

export interface SchoolProfile {
  schoolName: string;
  schoolAddress: string;
  examTitle: string;
  defaultDuration: string;
  defaultInstructions: string;
  logoDataUrl: string;
}

export interface WordFontSettings {
  bnFont: string;
  arFont: string;
  enFont: string;
}

export interface QuestionPaper {
  id: string;
  title: string;
  schoolName: string;
  schoolAddress: string;
  examTitle: string;
  className: string;
  subject: string;
  paperCode: string;
  duration: string;
  fullMarks: number;
  dateText: string;
  instructions: string;
  patternId?: string;
  aiGenerated?: boolean;
  updatedAt: string;
  settings: PaperSettings;
  questions: PaperQuestion[];
}

export interface PatternSectionSpec {
  title: string;
  subtitle?: string;
  kind: Exclude<QuestionKind, 'section'>;
  count: number;
  marksEach: number;
  note?: string;
}

export interface PaperPattern {
  id: string;
  group: 'school' | 'board' | 'generic' | 'custom';
  name: string;
  nameEn: string;
  classRange: string;
  subject: string;
  paperLang: PaperLang;
  numberingStyle: NumberingStyle;
  totalMarks: number;
  duration: string;
  columns: 1 | 2;
  headerTemplate: HeaderTemplate;
  source: string;
  lastChecked: string;
  sections: PatternSectionSpec[];
}

export interface BankQuestion {
  id: string;
  savedAt: string;
  paperLang: PaperLang;
  topic: string;
  question: PaperQuestion;
}

export type AIProviderId =
  | 'openrouter'
  | 'openai'
  | 'anthropic'
  | 'gemini'
  | 'groq'
  | 'deepseek'
  | 'mistral'
  | 'xai'
  | 'custom';

export interface AISettings {
  provider: AIProviderId;
  apiKey: string;
  model: string;
  customBaseUrl: string;
}

export const PAPER_SIZES_MM: Record<PaperSize, { width: number; height: number; label: string }> = {
  A4: { width: 210, height: 297, label: 'A4 (210 × 297 mm)' },
  A5: { width: 148, height: 210, label: 'A5 (148 × 210 mm)' },
  B5: { width: 176, height: 250, label: 'B5 (176 × 250 mm)' },
  Legal: { width: 216, height: 356, label: 'Legal (216 × 356 mm)' },
};

export const WORD_BN_FONTS = [
  'Nirmala UI',
  'Kalpurush',
  'SolaimanLipi',
  'Adorsholipi',
  'Siyam Rupali',
  'Shonar Bangla',
  'Vrinda',
  'Noto Serif Bengali',
  'Hind Siliguri',
];

export const WORD_AR_FONTS = [
  'Sakkal Majalla',
  'Traditional Arabic',
  'Amiri',
  'Scheherazade New',
  'Noto Naskh Arabic',
  'Arial',
  'Times New Roman',
];

export const WORD_EN_FONTS = [
  'Calibri',
  'Times New Roman',
  'Arial',
  'Georgia',
];
