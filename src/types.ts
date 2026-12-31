import type { ExamBlueprint } from './domain/examBlueprint';

export type UILang = 'bn' | 'en' | 'ar';
export type ThemeMode = 'light' | 'dark';
export type PaperLang = 'bn' | 'en' | 'ar';
export type PaperSize = 'A4' | 'A5' | 'B5' | 'Legal';
export type PaperOrientation = 'portrait' | 'landscape';
export type HeaderTemplate = 'madrasa' | 'classic' | 'boxed' | 'minimal';
export type ColumnScope = 'questions' | 'page';
export type PaperPurpose = 'question-paper' | 'write-on-sheet';
export type ExamStyle =
  | 'institution'
  | 'nctb-board'
  | 'madrasa'
  | 'coaching-mcq'
  | 'coaching-cq'
  | 'kindergarten';
export type NumberingStyle =
  | 'bn'
  | 'en'
  | 'bn-alpha'
  | 'en-alpha'
  | 'ar'
  | 'ar-alpha'
  | 'bullet'
  | 'none';
export type TextAlignOption = 'start' | 'center' | 'end' | 'justify';
export type McqColsOption = 'auto' | 1 | 2 | 4;
export type SubItemStyle = 'bn-paren' | 'en-paren' | 'roman' | 'bn-num' | 'ar-num' | 'ar-alpha';
export type GridMode = 'empty' | 'fill' | 'label-eq' | 'arrange';
export type DrawingShapeId =
  | 'rectangle'
  | 'balloon'
  | 'flower'
  | 'kite'
  | 'mango'
  | 'triangle'
  | 'circle'
  | 'star'
  | 'house'
  | 'fish'
  | 'tree';

export type QuestionKind =
  | 'section'
  | 'mcq'
  | 'group'
  | 'cq'
  | 'passage'
  | 'grid'
  | 'table'
  | 'drawing'
  | 'short'
  | 'fill'
  | 'writing';

export type ActiveRoute = 'landing' | 'app' | 'privacy' | 'terms';

export interface CQPart {
  id: string;
  label: string;
  text: string;
  marks: number;
}

export interface GroupSubItem {
  id: string;
  text: string;
  marks?: number;
}

export interface DrawingItem {
  id: string;
  shape: DrawingShapeId;
  caption: string;
}

export interface PaperQuestion {
  id: string;
  kind: QuestionKind;
  text: string;
  marks: number;
  // Optional per-question language override (for mixed Bangla + Arabic papers)
  lang?: PaperLang;
  // Shared optional choice hint e.g. "(যেকোন ৫টি)" or "(any 5)"
  choiceNote?: string;
  // Section fields
  subtitle?: string;
  requiredCount?: number; // e.g., answer any 5 of 7 supplied questions in this section
  compulsoryCount?: number; // optional compulsory question count within the section
  // MCQ fields
  stem?: string;
  statements?: string[]; // For i), ii), iii) multi-statement MCQs
  statementPrompt?: string; // e.g. "নিচের কোনটি সঠিক?"
  options?: string[];
  answerIndex?: number;
  mcqCols?: McqColsOption;
  // Group / Sub-item list fields (word meanings, 10 fill-ins, 10 short Qs, translations, etc.)
  subItems?: GroupSubItem[];
  subStyle?: SubItemStyle;
  subCols?: 1 | 2 | 3;
  wordList?: string; // Comma-separated words rendered cleanly (e.g. Word meaning list or word bank)
  wordListBoxed?: boolean;
  // Passage / Reading text fields
  passageTitle?: string;
  passageBody?: string;
  // Smart Box Grid fields (Play / Nursery / Class 1–2)
  gridMode?: GridMode;
  gridCols?: number;
  gridRows?: number;
  gridCells?: string[]; // For fill-in or label=box entries
  gridArrangeText?: string; // Jumbled tokens shown above boxes
  // Matching / Frequency / Info Table fields
  tableHeaders?: string[];
  tableRows?: string[][];
  tableCompact?: boolean;
  // Drawing / Coloring shapes (Play–Class 1)
  drawings?: DrawingItem[];
  // CQ fields
  parts?: CQPart[];
  // Short / Fill fields
  lines?: number;
  answerText?: string;
  wordBank?: string[];
  // Legacy Writing boxes (kept for backward compatibility)
  boxCount?: number;
  boxRows?: number;
  traceText?: string;
  // Optional layout controls (Word-like breaks & per-line text alignment)
  breakBefore?: 'none' | 'column' | 'page';
  align?: TextAlignOption;
  lineAligns?: Record<string, TextAlignOption>;
  // Optional metadata for bank/AI
  topic?: string;
  difficulty?: 'easy' | 'standard' | 'challenging';
  source?: 'manual' | 'ai';
}

export interface PaperSettings {
  size: PaperSize;
  orientation?: PaperOrientation;
  marginMm: number;
  fontSizePt: number;
  lineSpacing?: number; // Line height multiplier (default 1.72, range 1.2–2.6)
  questionGapPx?: number; // Extra vertical space between questions in px (default 16, range 4–48)
  headerTemplate: HeaderTemplate;
  columns: 1 | 2;
  columnScope: ColumnScope;
  columnRule?: boolean; // Vertical line between 2 columns
  restartNumbering?: boolean; // Restart numbering at each section
  useLocalDigits?: boolean; // Toggle Bangla/Arabic digits vs ASCII digits
  mcqColsDefault?: McqColsOption; // Auto-fit or fixed 1/2/4 columns for MCQs
  twoUpLandscape?: boolean; // Print 2 half-sheets side-by-side on A4 landscape
  showStudentBox: boolean;
  showMarksBox: boolean;
  showRollBox: boolean;
  showDateBox: boolean;
  showLogo: boolean;
  showAnswerKeyPage: boolean;
  marksBrackets?: boolean; // Show "[10]" vs clean "১০" like the attached PDFs
  paperLang: PaperLang;
  numberingStyle: NumberingStyle;
  paperPurpose?: PaperPurpose;
  examStyle?: ExamStyle;
}

export interface SchoolProfile {
  schoolName: string;
  schoolNameAlt: string; // e.g. Arabic or English secondary name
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

export type ColumnId = string;
export type RegionId = string;
export type QuestionId = string;

export interface ColumnSpec {
  id: ColumnId;
  /** Positive relative width weight normalized across usable width (default 1 per column). */
  widthWeight: number;
  /** Independent mode only: unique ordered ownership of question IDs in this column. */
  questionIds: QuestionId[];
}

export interface LayoutRegion {
  id: RegionId;
  mode: 'continuous' | 'independent';
  scope: ColumnScope;
  gapMm: number;
  rule: boolean;
  /** Logical reading order columns (v1 supports 1–2 columns per region). */
  columns: ColumnSpec[];
  /** Continuous mode only: ordered question IDs flowing naturally across columns. */
  continuousQuestionIds?: QuestionId[];
  breakBefore?: 'auto' | 'page';
}

export interface PaperLayout {
  version: 1;
  regions: LayoutRegion[];
}

export interface LayoutDiagnostic {
  code: 'oversize' | 'orphan' | 'invalid-width' | 'missing-font' | 'invalid-owner';
  questionId?: QuestionId;
  regionId?: RegionId;
  message?: string;
}

export interface QuestionPaper {
  id: string;
  title: string;
  schoolName: string;
  schoolNameAlt?: string;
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
  schemaVersion?: number;
  revisionId?: number;
  blueprint?: ExamBlueprint;
  headerAligns?: Partial<Record<PreviewHeaderField, TextAlignOption>>;
  layout?: PaperLayout;
  aiGenerated?: boolean;
  updatedAt: string;
  settings: PaperSettings;
  questions: PaperQuestion[];
}

export type PreviewHeaderField =
  | 'schoolName'
  | 'schoolNameAlt'
  | 'schoolAddress'
  | 'examTitle'
  | 'className'
  | 'subject'
  | 'paperCode'
  | 'duration'
  | 'fullMarks'
  | 'instructions';

export type PreviewTarget =
  | { kind: 'header'; field: PreviewHeaderField }
  | { kind: 'section'; questionId: string }
  | { kind: 'question'; questionId: string }
  | { kind: 'option'; questionId: string; optionIndex: number }
  | { kind: 'cqPart'; questionId: string; partId: string };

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
  group: 'school' | 'board' | 'coaching' | 'generic' | 'custom';
  name: string;
  nameEn: string;
  classRange: string;
  subject: string;
  paperLang: PaperLang;
  numberingStyle: NumberingStyle;
  paperPurpose?: PaperPurpose;
  totalMarks: number;
  duration: string;
  columns: 1 | 2;
  headerTemplate: HeaderTemplate;
  source: string;
  lastChecked: string;
  sections: PatternSectionSpec[];
  // Optional exact pre-built questions matching real exam papers
  presetQuestions?: PaperQuestion[];
}

export interface BankQuestion {
  id: string;
  savedAt: string;
  paperLang: PaperLang;
  topic: string;
  className?: string;
  subject?: string;
  chapter?: string;
  difficulty?: 'easy' | 'standard' | 'challenging';
  answerSummary?: string;
  verified?: boolean;
  lastUsedAt?: string;
  usageCount?: number;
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

export interface ReusableBlock {
  id: string;
  title: string;
  description?: string;
  language: PaperLang;
  subject?: string;
  className?: string;
  questions: PaperQuestion[];
  createdAt: string;
  updatedAt: string;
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

export const WORD_EN_FONTS = ['Calibri', 'Times New Roman', 'Arial', 'Georgia'];
