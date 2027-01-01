import { ChangeEvent, FocusEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  Download,
  Eye,
  FileCode2,
  FileJson,
  FileText,
  HelpCircle,
  ImagePlus,
  ListChecks,
  Loader2,
  Mic,
  MicOff,
  Plus,
  Printer,
  Redo2,
  RefreshCw,
  RotateCcw,
  Settings2,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  Wand2,
  WifiOff,
} from 'lucide-react';
import {
  AISettings,
  ExamStyle,
  HeaderTemplate,
  PAPER_SIZES_MM,
  PaperLang,
  PaperOrientation,
  PaperPattern,
  PaperPurpose,
  PaperQuestion,
  PaperSize,
  PreviewTarget,
  QuestionKind,
  QuestionPaper,
  SchoolProfile,
  UILang,
  WordFontSettings,
} from '../types';
import {
  ContractQuestionType,
  DifficultyLevel,
  GeneratePaperRequest,
} from '../ai/contract';
import {
  AIProgressEvent,
  BuiltInAIStatus,
  FriendlyAIError,
  extractTextViaVision,
  generatePaperViaContract,
  generateQuestionsJSON,
} from '../ai/client';
import { classifyAIError } from '../ai/context';
import {
  EXAM_FORMAT_PRESETS,
  ExamPresetId,
  getExamPresetById,
  loadLastTeacherPrefs,
  saveLastTeacherPrefs,
} from '../ai/examPresets';
import { useOnlineStatus } from '../utils/useOnlineStatus';
import AIProgressBanner, { AIProgressState } from './AIProgressBanner';
import {
  buildSlotPlanFromRequest,
  buildTargetedRepairPrompt,
  evaluateSlotResults,
} from '../ai/slotPlanner';
import { parseTeacherIntent } from '../ai/intent';
import { applyLanguageDefaults, createFreshPaper, isKindergartenClass } from '../data/patterns';
import { buildQuestionFromTemplate, QuestionTemplateId } from '../data/questionTemplates';
import { validateAndDownscaleOCRImage } from '../utils/image';
import GuidedQuestionFields from './GuidedQuestionFields';
import QuestionTemplatePicker from './QuestionTemplatePicker';
import {
  createId,
  formatOptionLabel,
  getCQPartLabels,
  guessPatternId,
  toLocalDigits,
} from '../utils/numbering';
import { calculatePaperTotalMarks, calculateQuestionMarks } from '../utils/storage';
import { evaluatePaperQuality } from '../utils/quality';
import { exportPaperToHtml, exportPaperToJson, parsePaperJson } from '../export/html';
import { exportPaperByMode } from '../export/unifiedExport';
import PaperPreview from './PaperPreview';
import ZoomablePaperFrame from './ZoomablePaperFrame';
import QuickCommandMenu from './QuickCommandMenu';
import { buildEditorCommands } from '../commands/registry';
import SaveStatusBadge from './SaveStatusBadge';
import { SaveStatus } from '../utils/idb';
import ExamBlueprintCard from './ExamBlueprintCard';
import IntentConfirmStrip, { IntentDraft } from './IntentConfirmStrip';
import {
  applyBlueprintToPaper,
  getBlueprintPrimaryTypes,
  getEffectiveBlueprint,
} from '../domain/examBlueprint';
import {
  AITransaction,
  AITransactionConflict,
  beginAITransaction,
  deleteQuestionById,
  duplicateQuestionById,
  insertQuestionAt,
  moveQuestionById,
  moveQuestionIndex,
  reorderQuestionTo,
  shufflePaperMcqOptions,
  updateQuestionById,
} from '../domain/paperEngine';
import QuestionAIActions from './QuestionAIActions';

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const MATH_SYMBOLS = [
  { label: 'a/b', insert: '$\\frac{a}{b}$' },
  { label: '√x', insert: '$\\sqrt{x}$' },
  { label: 'x²', insert: '$x^{2}$' },
  { label: 'π', insert: '$\\pi$' },
  { label: '±', insert: '$\\pm$' },
  { label: '×', insert: '$\\times$' },
  { label: '÷', insert: '$\\div$' },
  { label: '≤', insert: '$\\leq$' },
  { label: '≥', insert: '$\\geq$' },
  { label: '°', insert: '°' },
];

const ARABIC_HARAKAT = ['َ', 'ُ', 'ِ', 'ْ', 'ّ', 'ً', 'ٍ', 'ٌ', 'ٰ', 'ـ', 'ة', 'ء'];

const CLASS_CHIPS: Record<PaperLang, string[]> = {
  bn: ['প্লে', 'নার্সারি', '১ম শ্রেণি', '২য় শ্রেণি', '৩য় শ্রেণি', '৪র্থ শ্রেণি', '৫ম শ্রেণি', '৬ষ্ঠ শ্রেণি', '৭ম শ্রেণি', '৮ম শ্রেণি'],
  en: ['Play', 'Nursery', 'Class 1', 'Class 2', 'Class 3', 'Class 4', 'Class 5', 'Class 6', 'Class 7', 'Class 8'],
  ar: ['التمهيدي', 'الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن'],
};

const SUBJECT_CHIPS: Record<PaperLang, string[]> = {
  bn: ['বাংলা', 'গণিত', 'ইংরেজি', 'বিজ্ঞান', 'আরবি', 'ইসলাম ও ফিকহ'],
  en: ['Math', 'English', 'Science', 'Bangla', 'Arabic', 'Islamic Studies'],
  ar: ['اللغة العربية', 'القرآن الكريم', 'الفقه والعقيدة', 'الرياضيات', 'العلوم', 'الإنجليزية'],
};

type BlockId = 'basics' | 'ai' | 'review' | 'export';

interface GuidedWorkspaceProps {
  uiLang: UILang;
  papers: QuestionPaper[];
  activePaper: QuestionPaper;
  patterns: PaperPattern[];
  schoolProfile: SchoolProfile;
  wordFonts: WordFontSettings;
  aiSettings: AISettings;
  builtInAi: BuiltInAIStatus;
  canUndo: boolean;
  canRedo: boolean;
  aiWarnings: string[];
  onDismissAIWarnings: () => void;
  onSwitchToFull: () => void;
  onUpdatePaper: (next: QuestionPaper, pushUndo?: boolean) => void;
  onSelectPaper: (id: string) => void;
  onCreateNewPaper: () => void;
  onApplyPattern: (pattern: PaperPattern) => void;
  onDuplicateAsSetB: () => void;
  onImportPaper: (paper: QuestionPaper) => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenPatterns: () => void;
  onOpenBank: () => void;
  onOpenAI?: (tab?: 'quick' | 'pattern' | 'photo') => void;
  onOpenSettings: (tab?: 'ai' | 'school' | 'fonts' | 'lang') => void;
  onInsertAIQuestions: (
    questions: PaperQuestion[],
    replace: boolean,
    warnings: string[],
    tx?: AITransaction
  ) => void;
  aiConflict?: AITransactionConflict | null;
  onResolveAIConflict?: (action: 'append' | 'replace' | 'dismiss') => void;
  onOpenSetupWizard?: () => void;
  fundamentalsSeed?: {
    nonce: number;
    selectedTypes: ContractQuestionType[];
    counts: Record<ContractQuestionType, number>;
    marksPerQ: Record<ContractQuestionType, number>;
    topic?: string;
    goToAI?: boolean;
  } | null;
  bankQuestionTexts?: string[];
  saveStatus?: SaveStatus;
  onRetrySave?: () => void;
  onExportBackup?: () => void;
}

const COPY = {
  bn: {
    guidedMode: 'সহজ মোড',
    fullEditor: 'সম্পূর্ণ এডিটর',
    buildTab: 'লিখুন',
    previewTab: 'প্রিভিউ',
    undo: 'পিছনে যান',
    startFresh: 'নতুন করে শুরু',
    confirmResetLabel: 'সব মুছে নতুন শুরু?',
    confirmYes: 'মুছে ফেলুন',
    confirmCancel: 'বাতিল',
    paperCleared: 'প্রশ্নপত্র পরিষ্কার করা হয়েছে (পিছনে যান বাটনে ফিরে পাবেন)',
    langSwitched: 'ভাষা অনুযায়ী ডিফল্ট তথ্য আপডেট হয়েছে',
    previewHint: 'যেকোনো লাইনে ক্লিক করে ঘরে যান · ডাবল ক্লিকে এখানেই এডিট করুন',
    livePreview: 'লাইভ প্রশ্নপত্র',
    totalMarks: 'মোট নম্বর',
    targetMarks: 'পূর্ণমান',
    aiBanner: 'প্রিন্ট করার আগে প্রতিটি প্রশ্ন ও উত্তর অবশ্যই যাচাই করে নিন।',
    basicsTitle: '১. পরীক্ষার মূল তথ্য',
    basicsGuide: 'প্রশ্নের ভাষা, শ্রেণি ও বিষয় নির্বাচন করুন। ডানপাশের প্রশ্নপত্র সাথে সাথেই আপডেট হবে।',
    aiTitle: '২. সহজেই প্রশ্ন তৈরি করুন',
    aiGuide: 'কোন ধরনের ও কয়টি প্রশ্ন চান তা বাছাই করে নিচের বড় বাটনে ট্যাপ করুন। কোনো সেটআপ লাগবে না।',
    reviewTitle: '৩. প্রশ্ন দেখুন ও ঠিক করুন',
    reviewGuide: 'এখানে প্রতিটি প্রশ্নের লেখা, নম্বর বা সঠিক উত্তর বদলাতে পারবেন। ভুল হলে “পিছনে যান” বাটনে ট্যাপ করুন।',
    exportTitle: '৪. প্রিন্ট ও ডাউনলোড',
    exportGuide: 'কাজ শেষ হলে PDF হিসেবে প্রিন্ট করুন অথবা Word (.docx) ফাইল হিসেবে ডাউনলোড করুন।',
    paperLang: 'প্রশ্নের ভাষা',
    classLabel: 'শ্রেণি',
    subjectLabel: 'বিষয়',
    schoolLabel: 'প্রতিষ্ঠানের নাম',
    examTitleLabel: 'পরীক্ষার নাম',
    timeLabel: 'সময়',
    fullMarksLabel: 'পূর্ণমান',
    patternSuggestion: 'এই শ্রেণি ও বিষয়ের জন্য তৈরি ফরম্যাট পাওয়া গেছে:',
    applyPattern: 'ব্যবহার করুন',
    topicLabel: 'অধ্যায় / বিষয়বস্তু (ঐচ্ছিক)',
    topicPlaceholder: 'যেমন: ভগ্নাংশ, সালোকসংশ্লেষণ, অথবা খালি রাখুন',
    qTypesLabel: 'কী ধরনের প্রশ্ন চান?',
    difficultyLabel: 'কঠিনতা',
    easy: 'সহজ',
    standard: 'মাঝারি',
    challenging: 'কঠিন',
    countLabel: 'সংখ্যা',
    marksEachLabel: 'প্রতি প্রশ্নে নম্বর',
    makeQuestions: 'আমার প্রশ্ন তৈরি করুন',
    makingQuestions: 'প্রশ্ন তৈরি হচ্ছে...',
    replaceExisting: 'আগের প্রশ্নগুলো বাদ দিয়ে নতুনগুলো বসান',
    tryAgain: 'আবার চেষ্টা করুন',
    errGenFailed: 'এই মুহূর্তে পরিষ্কার প্রশ্ন তৈরি করা যায়নি। দয়া করে আবার চেষ্টা করুন — আপনার আগের প্রশ্নপত্র বদলানো হয়নি।',
    errBusy: 'ফ্রি সহায়কটি এখন একটু ব্যস্ত। কয়েক সেকেন্ড অপেক্ষা করে আবার চেষ্টা করুন।',
    errDailyQuota: 'আজকের বিল্ট-ইন ফ্রি AI কোটা শেষ হয়ে গেছে। আপনি চাইলে সেটিংসে নিজের ফ্রি API কী যুক্ত করতে পারেন অথবা আগামীকাল আবার চেষ্টা করুন।',
    errNoKey: 'স্বয়ংক্রিয় প্রশ্ন তৈরির সুবিধা এখনো চালু করা হয়নি। আপনি নিজে প্রশ্ন যোগ করতে পারেন অথবা সেটিংসে নিজের কী যুক্ত করতে পারেন।',
    openSettings: 'সেটিংস খুলুন',
    photoToggle: 'বইয়ের পাতার ছবি থেকে প্রশ্ন তৈরি করুন',
    photoHelper: 'পরিষ্কার আলোতে, টেবিলের ওপর সোজা রেখে বইয়ের একটি কলামের ছবি তুলুন। ছবি আমাদের সার্ভারে সংরক্ষণ করা হয় না।',
    photoCopyright: 'শুধু নিজের ক্লাসের প্রশ্ন তৈরির জন্য পাঠ্যবইয়ের ছবি ব্যবহার করুন।',
    choosePhoto: 'ছবি তুলুন / বাছাই করুন',
    readPhoto: 'ছবি থেকে লেখা পড়ুন',
    readingPhoto: 'লেখা পড়া হচ্ছে...',
    blurryPhoto: 'ছবিটি ঝাপসা বা লেখা কম মনে হচ্ছে। দয়া করে সোজা ও উজ্জ্বল আলোতে আবার ছবি তুলুন।',
    reviewExtracted: 'ছবি থেকে পড়া লেখা (প্রশ্ন তৈরির আগে যাচাই ও ঠিক করুন)',
    makeFromPhoto: 'এই লেখা থেকে প্রশ্ন তৈরি করুন',
    emptyQuestions: 'উপরের শ্রেণি ও বিষয় বেছে নিয়ে “আমার প্রশ্ন তৈরি করুন” ট্যাপ করুন, অথবা নিচ থেকে নিজে প্রশ্ন যোগ করুন।',
    checkMcqHint: 'সঠিক উত্তরটি যাচাই করুন',
    mathSymbols: 'গণিত / আরবি চিহ্ন',
    addSingle: 'একটি প্রশ্ন যোগ করুন',
    printPdf: 'প্রিন্ট / PDF সেভ',
    downloadWord: 'Word (.docx) ডাউনলোড',
    makeSetB: 'সেট খ (শাফল)',
    includeAnswerKey: 'উত্তরমালা পাতা যুক্ত করুন (শিক্ষক কপি)',
    twoUpLabel: 'এক পাতায় ২টি অর্ধেক প্রশ্ন (কাটিং প্রিন্ট)',
    iphoneTip: 'আইফোন বা সাফারিতে প্রিন্ট টিপস',
    advancedTitle: 'আরও অপশন (Advanced)',
    advancedDesc: 'কলাম, কাগজের আকার, ফন্ট, আরবি সংখ্যা, সংরক্ষিত প্রশ্নপত্র ও ব্যাকআপ',
    localDigits: 'স্থানীয় সংখ্যা ব্যবহার করুন (যেমন: ১, ২ বা ١, ٢)',
    localDigitsHint: 'আরবি প্রশ্নপত্রে সংখ্যা উল্টে যাওয়া এড়াতে ডিফল্টভাবে ইংরেজি সংখ্যা থাকে।',
    typeMcq: 'বহুনির্বাচনি (MCQ)',
    typeShort: 'সংক্ষিপ্ত প্রশ্ন',
    typeFill: 'শূন্যস্থান পূরণ',
    typeCq: 'সৃজনশীল / বর্ণনামূলক',
    purposeQuestion: 'এটি কি উত্তরপত্রও হবে?',
    purposePaperTitle: 'শুধু প্রশ্নপত্র',
    purposePaperDesc: 'উচ্চতর শ্রেণি — শিক্ষার্থীরা আলাদা খাতা / OMR শীটে লিখবে',
    purposeSheetTitle: 'প্রশ্নপত্রেই উত্তর লিখবে',
    purposeSheetDesc: 'প্লে / নার্সারি / কেজি — নাম-রোল বক্স ও লেখার লাইন থাকবে',
    examStyleLabel: 'প্রশ্নের ধরন (বাংলাদেশ স্ট্যান্ডার্ড)',
    styleInstitution: 'নিজ প্রতিষ্ঠান',
    styleNctb: 'NCTB বোর্ড',
    styleMadrasa: 'মাদ্রাসা',
    styleCoachingMcq: 'কোচিং MCQ',
    styleCoachingCq: 'কোচিং CQ',
    styleKindergarten: 'কিন্ডারগার্টেন',
  },
  en: {
    guidedMode: 'Guided',
    fullEditor: 'Full Editor',
    buildTab: 'Edit',
    previewTab: 'Preview',
    undo: 'Undo',
    startFresh: 'Start Fresh',
    confirmResetLabel: 'Clear paper?',
    confirmYes: 'Clear',
    confirmCancel: 'Cancel',
    paperCleared: 'Paper cleared (click Undo anytime to bring it back)',
    langSwitched: 'Defaults updated to match the selected language',
    previewHint: 'Click any line to jump to its field · Double-click to edit right here',
    livePreview: 'Live Paper Preview',
    totalMarks: 'Total Marks',
    targetMarks: 'Full Marks',
    aiBanner: 'Check every question and answer before printing.',
    basicsTitle: '1. Exam Basics',
    basicsGuide: 'Pick the paper language, class, and subject. The printable sheet on the right updates right away.',
    aiTitle: '2. Build Questions Easily',
    aiGuide: 'Choose what kinds of questions you want and tap the big button below. No technical setup needed.',
    reviewTitle: '3. Review & Easy Edit',
    reviewGuide: 'Edit wording, marks, or check the right MCQ answer here. Tap Undo anytime if you change your mind.',
    exportTitle: '4. Print & Download',
    exportGuide: 'When you are happy with the paper, print to PDF or download an editable Word (.docx) file.',
    paperLang: 'Paper Language',
    classLabel: 'Class',
    subjectLabel: 'Subject',
    schoolLabel: 'School / Madrasa Name',
    examTitleLabel: 'Exam Title',
    timeLabel: 'Time',
    fullMarksLabel: 'Full Marks',
    patternSuggestion: 'Ready layout found for this class and subject:',
    applyPattern: 'Use it',
    topicLabel: 'Topic / Chapter (optional)',
    topicPlaceholder: 'e.g., Fractions, Photosynthesis, or leave blank',
    qTypesLabel: 'What kinds of questions?',
    difficultyLabel: 'Difficulty',
    easy: 'Easy',
    standard: 'Standard',
    challenging: 'Challenging',
    countLabel: 'How many',
    marksEachLabel: 'Marks each',
    makeQuestions: 'Make My Questions',
    makingQuestions: 'Building questions...',
    replaceExisting: 'Replace current questions instead of adding below',
    tryAgain: 'Try Again',
    errGenFailed: "Couldn't build a clean set of questions just now. Please tap Try Again — your existing paper was not changed.",
    errBusy: 'The free helper is busy right now. Wait a few seconds and tap Try Again.',
    errDailyQuota: "Today's built-in free AI daily quota is used up. You can add your own free API key in Settings or try again tomorrow.",
    errNoKey: 'The built-in helper is not turned on yet. You can add questions manually below or add your own key in Settings.',
    openSettings: 'Open Settings',
    photoToggle: 'Use a Textbook Photo',
    photoHelper: 'Take a clear photo of one column, flat on a desk, in bright light. Photos are never stored on our server.',
    photoCopyright: 'Only use textbook photos to prepare questions for your own class.',
    choosePhoto: 'Take / Choose Photo',
    readPhoto: 'Read Text From Photo',
    readingPhoto: 'Reading photo...',
    blurryPhoto: 'That photo looks blurry or very short. Please retake it flat, well-lit, and one column at a time.',
    reviewExtracted: 'Text from your photo (review and fix before making questions)',
    makeFromPhoto: 'Make Questions From This Text',
    emptyQuestions: 'Pick your class and subject above, then tap Make My Questions — or add a single question below.',
    checkMcqHint: 'Tap to mark the right answer',
    mathSymbols: 'Math / Arabic Symbols',
    addSingle: 'Add one question',
    printPdf: 'Print / Save PDF',
    downloadWord: 'Download Word (.docx)',
    makeSetB: 'Make Set B (Shuffle)',
    includeAnswerKey: 'Include Answer Key page (teacher copy)',
    twoUpLabel: '2-on-1 half sheet (landscape cut)',
    iphoneTip: 'iPhone / Safari print tip',
    advancedTitle: 'Advanced Options',
    advancedDesc: 'Columns, paper size, fonts, local digits, saved papers, and backup',
    localDigits: 'Use local digits (e.g. ১, ২ or ١, ٢)',
    localDigitsHint: 'Arabic papers keep Western digits by default so marks and numbers never mirror inside RTL.',
    typeMcq: 'Multiple Choice (MCQ)',
    typeShort: 'Short Answer',
    typeFill: 'Fill in the Blank',
    typeCq: 'Creative / Structured',
    purposeQuestion: 'Is this paper also an answer sheet?',
    purposePaperTitle: 'Question Paper Only',
    purposePaperDesc: 'Higher classes — answers written on separate script / OMR',
    purposeSheetTitle: 'Write-on Worksheet',
    purposeSheetDesc: 'Kindergarten / Play–KG — includes Name/Roll box & lines',
    examStyleLabel: 'Exam Style (Bangladesh Standard)',
    styleInstitution: 'My Institution',
    styleNctb: 'NCTB Board',
    styleMadrasa: 'Madrasa',
    styleCoachingMcq: 'Coaching MCQ',
    styleCoachingCq: 'Coaching CQ',
    styleKindergarten: 'Kindergarten',
  },
  ar: {
    guidedMode: 'الوضع المبسّط',
    fullEditor: 'المحرر الكامل',
    buildTab: 'تعديل',
    previewTab: 'معاينة',
    undo: 'تراجع',
    startFresh: 'بدء جديد',
    confirmResetLabel: 'مسح الورقة؟',
    confirmYes: 'مسح',
    confirmCancel: 'إلغاء',
    paperCleared: 'تم مسح الورقة (يمكنك الضغط على تراجع لاستعادتها)',
    langSwitched: 'تم تحديث القيم الافتراضية لتناسب اللغة الجديدة',
    previewHint: 'اضغط على أي سطر للانتقال إلى حقله · أو انقر مرتين للتعديل هنا',
    livePreview: 'معاينة الورقة مباشرة',
    totalMarks: 'مجموع الدرجات',
    targetMarks: 'الدرجة الكاملة',
    aiBanner: 'تحقق من كل سؤال وإجابة قبل الطباعة.',
    basicsTitle: '١. أساسيات الاختبار',
    basicsGuide: 'اختر لغة الورقة والصف والمادة، وستتحدث ورقة الاختبار مباشرة على الشاشة.',
    aiTitle: '٢. أنشئ الأسئلة بسهولة',
    aiGuide: 'اختر أنواع الأسئلة وعددها ثم اضغط الزر الرئيسي بالأسفل. لا حاجة لأي إعداد تقني.',
    reviewTitle: '٣. مراجعة وتعديل سهل',
    reviewGuide: 'عدّل الصياغة أو الدرجات أو الإجابة الصحيحة هنا. يمكنك التراجع في أي وقت.',
    exportTitle: '٤. الطباعة والتنزيل',
    exportGuide: 'عند الانتهاء اطبع الورقة كملف PDF أو نزّلها بصيغة Word القابلة للتعديل.',
    paperLang: 'لغة الورقة',
    classLabel: 'الصف',
    subjectLabel: 'المادة',
    schoolLabel: 'اسم المدرسة / المعهد',
    examTitleLabel: 'عنوان الاختبار',
    timeLabel: 'الوقت',
    fullMarksLabel: 'الدرجة الكاملة',
    patternSuggestion: 'يتوفر نموذج جاهز لهذا الصف والمادة:',
    applyPattern: 'استخدام',
    topicLabel: 'الدرس / الموضوع (اختياري)',
    topicPlaceholder: 'مثال: الكسور، البناء الضوئي، أو اتركه فارغًا',
    qTypesLabel: 'ما أنواع الأسئلة المطلوبة؟',
    difficultyLabel: 'مستوى الصعوبة',
    easy: 'سهل',
    standard: 'متوسط',
    challenging: 'صعب',
    countLabel: 'العدد',
    marksEachLabel: 'درجة السؤال',
    makeQuestions: 'أنشئ الأسئلة الآن',
    makingQuestions: 'جاري إعداد الأسئلة...',
    replaceExisting: 'استبدال الأسئلة الحالية بدلاً من الإضافة أسفلها',
    tryAgain: 'حاول مرة أخرى',
    errGenFailed: 'تعذر إعداد مجموعة أسئلة سليمة الآن. اضغط حاول مرة أخرى — لم تتغير ورقتك الحالية.',
    errBusy: 'المساعد المجاني مشغول حاليًا. انتظر ثوانٍ قليلة ثم حاول مرة أخرى.',
    errDailyQuota: 'تم استنفاد الحصة اليومية المجانية المدمجة للذكاء الاصطناعي. يمكنك إضافة مفتاحك المجاني في الإعدادات أو المحاولة غدًا.',
    errNoKey: 'المساعد المدمج غير مفعّل بعد. يمكنك إضافة الأسئلة يدويًا أو إدخال مفتاحك في الإعدادات.',
    openSettings: 'فتح الإعدادات',
    photoToggle: 'استخدم صورة من الكتاب',
    photoHelper: 'التقط صورة واضحة لعمود واحد، بشكل مسطح وإضاءة جيدة. لا تُحفظ الصور على الخادم.',
    photoCopyright: 'استخدم صور الكتاب لإعداد أسئلة لصفك الدراسي فقط.',
    choosePhoto: 'التقط / اختر صورة',
    readPhoto: 'اقرأ النص من الصورة',
    readingPhoto: 'جاري قراءة الصورة...',
    blurryPhoto: 'تبدو الصورة غير واضحة أو النص قصيرًا جدًا. التقطها مجددًا بشكل مسطح وفي إضاءة جيدة.',
    reviewExtracted: 'النص المستخرج (راجعه وعدّله قبل إنشاء الأسئلة)',
    makeFromPhoto: 'أنشئ أسئلة من هذا النص',
    emptyQuestions: 'اختر الصف والمادة أعلاه ثم اضغط أنشئ الأسئلة الآن — أو أضف سؤالًا يدويًا بالأسفل.',
    checkMcqHint: 'اضغط لتحديد الإجابة الصحيحة',
    mathSymbols: 'رموز الرياضيات / التشكيل',
    addSingle: 'إضافة سؤال واحد',
    printPdf: 'طباعة / حفظ PDF',
    downloadWord: 'تنزيل Word (.docx)',
    makeSetB: 'إنشاء نموذج ب (خلط)',
    includeAnswerKey: 'إضافة صفحة نموذج الإجابة',
    twoUpLabel: 'نسختان في صفحة واحدة (أفقي)',
    iphoneTip: 'نصيحة الطباعة على iPhone',
    advancedTitle: 'خيارات متقدمة',
    advancedDesc: 'الأعمدة، حجم الورقة، الخطوط، الأرقام المحلية، والنسخ الاحتياطي',
    localDigits: 'استخدام الأرقام العربية المشرقية (١، ٢)',
    localDigitsHint: 'تبقى الأرقام القياسية افتراضيًا في الأوراق العربية حتى لا تنعكس داخل النص من اليمين لليسار.',
    typeMcq: 'اختيار من متعدد',
    typeShort: 'سؤال قصير',
    typeFill: 'أكمل الفراغ',
    typeCq: 'سؤال مقالي / مركب',
    purposeQuestion: 'هل هذه الورقة أيضًا ورقة إجابة؟',
    purposePaperTitle: 'ورقة أسئلة فقط',
    purposePaperDesc: 'للصفوف العليا — الإجابة في دفتر منفصل أو OMR',
    purposeSheetTitle: 'ورقة عمل للكتابة عليها',
    purposeSheetDesc: 'رياض الأطفال — تتضمن خانة الاسم/الرقم وأسطر الكتابة',
    examStyleLabel: 'نمط الاختبار',
    styleInstitution: 'مدرستي / معهدي',
    styleNctb: 'المنهج الوطني',
    styleMadrasa: 'مدرسة دينية',
    styleCoachingMcq: 'اختبار MCQ',
    styleCoachingCq: 'اختبار CQ',
    styleKindergarten: 'رياض الأطفال',
  },
} as const;

export default function GuidedWorkspace({
  uiLang,
  papers,
  activePaper,
  patterns,
  schoolProfile,
  wordFonts,
  aiSettings,
  builtInAi,
  canUndo,
  canRedo,
  aiWarnings,
  onDismissAIWarnings,
  onSwitchToFull,
  onUpdatePaper,
  onSelectPaper,
  onCreateNewPaper,
  onApplyPattern,
  onDuplicateAsSetB,
  onImportPaper,
  onUndo,
  onRedo,
  onOpenPatterns,
  onOpenBank,
  onOpenAI,
  onOpenSettings,
  onInsertAIQuestions,
  aiConflict,
  onResolveAIConflict,
  onOpenSetupWizard,
  fundamentalsSeed,
  bankQuestionTexts,
  saveStatus,
  onRetrySave,
  onExportBackup,
}: GuidedWorkspaceProps) {
  const t = COPY[uiLang];
  const paperLang = activePaper.settings.paperLang;
  const paperPurpose: PaperPurpose = activePaper.settings.paperPurpose ?? 'question-paper';
  const examStyle: ExamStyle =
    activePaper.settings.examStyle ??
    (paperPurpose === 'write-on-sheet' ? 'kindergarten' : 'institution');
  const totalMarks = useMemo(() => calculatePaperTotalMarks(activePaper), [activePaper]);
  const useCustomKey = Boolean(aiSettings.apiKey.trim());

  const [mobilePane, setMobilePane] = useState<'build' | 'preview'>('build');
  const [openBlock, setOpenBlock] = useState<BlockId>('basics');
  const [showGuideTip, setShowGuideTip] = useState<boolean>(true);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [commandMenuOpen, setCommandMenuOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandMenuOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Block 2: AI Builder state
  const [topic, setTopic] = useState('');
  const [selectedTypes, setSelectedTypes] = useState<ContractQuestionType[]>(['mcq', 'short']);
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('standard');
  const [counts, setCounts] = useState<Record<ContractQuestionType, number>>({
    mcq: 5,
    short: 2,
    fill: 3,
    cq: 1,
  });
  const [marksPerQ, setMarksPerQ] = useState<Record<ContractQuestionType, number>>({
    mcq: 1,
    short: 2,
    fill: 1,
    cq: 10,
  });

  const [intentDraft, setIntentDraft] = useState<IntentDraft | null>(null);
  const [aiStatusMsg, setAiStatusMsg] = useState<string | null>(null);
  const [aiProgress, setAiProgress] = useState<AIProgressState | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!fundamentalsSeed) return;
    setSelectedTypes(
      fundamentalsSeed.selectedTypes.length > 0 ? fundamentalsSeed.selectedTypes : ['mcq', 'short']
    );
    setCounts({ ...fundamentalsSeed.counts });
    setMarksPerQ({ ...fundamentalsSeed.marksPerQ });
    if (fundamentalsSeed.topic) {
      setTopic(fundamentalsSeed.topic);
    }
    setIntentDraft({
      className: activePaper.className,
      subject: activePaper.subject,
      topic: fundamentalsSeed.topic ?? '',
      paperLang: activePaper.settings.paperLang,
      fullMarks: activePaper.fullMarks,
      duration: activePaper.duration,
      counts: { ...fundamentalsSeed.counts },
    });
    if (fundamentalsSeed.goToAI) {
      setOpenBlock('ai');
      setMobilePane('build');
    }
  }, [fundamentalsSeed?.nonce]);
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<{ code: string; message: string; retryable: boolean } | null>(null);

  const isOnline = useOnlineStatus();
  // Photo OCR sub-section inside Block 2
  const [photoSectionOpen, setPhotoSectionOpen] = useState(false);
  const [selectedPresetId, setSelectedPresetId] = useState<ExamPresetId | string | null>(
    () => loadLastTeacherPrefs().presetId ?? null
  );
  useEffect(() => {
    if (activePaper.className || activePaper.subject || selectedPresetId) {
      saveLastTeacherPrefs({
        className: activePaper.className || undefined,
        subject: activePaper.subject || undefined,
        presetId: selectedPresetId || undefined,
      });
    }
  }, [activePaper.className, activePaper.subject, selectedPresetId]);
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [extractedText, setExtractedText] = useState('');
  const [photoBlurry, setPhotoBlurry] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  // Voice mic
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const voiceSupported = useMemo(() => getSpeechRecognitionCtor() !== null, []);

  // Block 3: Review & Easy Edit
  const [symbolsOpenFor, setSymbolsOpenFor] = useState<string | null>(null);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());
  const [reviewFilter, setReviewFilter] = useState<'all' | 'mcq' | 'short' | 'fill' | 'cq' | 'other'>('all');
  const lastInputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const lastInputQIdRef = useRef<string | null>(null);

  // Block 4: Export & Workspace actions
  const [exportingDocx, setExportingDocx] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [selectedTarget, setSelectedTarget] = useState<PreviewTarget | null>(null);
  const [previewPageCount, setPreviewPageCount] = useState<number>(1);
  const importRef = useRef<HTMLInputElement>(null);
  const leftColumnRef = useRef<HTMLDivElement>(null);

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 2800);
  };

  const suggestedPattern = useMemo(() => {
    if (!activePaper.className.trim() && !activePaper.subject.trim()) return null;
    const guessedId = guessPatternId(activePaper.className, activePaper.subject);
    if (guessedId === activePaper.patternId) return null;
    return patterns.find((p) => p.id === guessedId) ?? null;
  }, [activePaper.className, activePaper.subject, activePaper.patternId, patterns]);

  const updatePaperField = <K extends keyof QuestionPaper>(key: K, value: QuestionPaper[K]) => {
    onUpdatePaper({
      ...activePaper,
      updatedAt: new Date().toISOString(),
      [key]: value,
    });
  };

  const updateSettings = (patch: Partial<QuestionPaper['settings']>) => {
    onUpdatePaper({
      ...activePaper,
      updatedAt: new Date().toISOString(),
      settings: { ...activePaper.settings, ...patch },
    });
  };

  const handleSelectPaperPurpose = (purpose: PaperPurpose) => {
    const isSheet = purpose === 'write-on-sheet';
    onUpdatePaper({
      ...activePaper,
      updatedAt: new Date().toISOString(),
      settings: {
        ...activePaper.settings,
        paperPurpose: purpose,
        examStyle: isSheet
          ? 'kindergarten'
          : examStyle === 'kindergarten'
          ? 'institution'
          : examStyle,
        showStudentBox: isSheet,
        showMarksBox: isSheet,
        showRollBox: isSheet,
        showDateBox: isSheet,
      },
    });
  };

  const handleSelectClassChip = (cls: string) => {
    const isKg = isKindergartenClass(cls);
    const nextPurpose: PaperPurpose = isKg ? 'write-on-sheet' : 'question-paper';
    onUpdatePaper({
      ...activePaper,
      className: cls,
      updatedAt: new Date().toISOString(),
      settings: {
        ...activePaper.settings,
        paperPurpose: nextPurpose,
        examStyle: isKg
          ? 'kindergarten'
          : activePaper.settings.examStyle === 'kindergarten'
          ? 'institution'
          : activePaper.settings.examStyle ?? 'institution',
        showStudentBox: isKg,
        showMarksBox: isKg,
        showRollBox: isKg,
        showDateBox: isKg,
      },
    });
  };

  const handlePaperLangChange = (lang: PaperLang) => {
    if (lang === paperLang) return;
    const next = applyLanguageDefaults(activePaper, lang);
    onUpdatePaper(next, true);
    setTopic('');
    setSelectedTarget(null);
    flash(t.langSwitched);
  };

  const handleConfirmClearPaper = () => {
    const fresh = createFreshPaper(paperLang, activePaper.id);
    onUpdatePaper(fresh, true);
    setTopic('');
    setAiError(null);
    setExtractedText('');
    setPhotoDataUrl('');
    setPhotoBlurry(false);
    setPhotoError(null);
    setSelectedTarget(null);
    setConfirmClear(false);
    setOpenBlock('basics');
    setMobilePane('build');
    flash(t.paperCleared);
    onOpenSetupWizard?.();
  };

  const focusOriginField = (target: PreviewTarget | null) => {
    setSelectedTarget(target);
    if (!target) return;

    const targetBlock: BlockId = target.kind === 'header' ? 'basics' : 'review';
    setOpenBlock(targetBlock);
    setMobilePane('build');
    if (target.kind !== 'header') {
      setReviewFilter('all');
      setCollapsedIds((prev) => {
        if (!prev.has(target.questionId)) return prev;
        const next = new Set(prev);
        next.delete(target.questionId);
        return next;
      });
    }

    const key =
      target.kind === 'header'
        ? `header:${target.field}`
        : target.kind === 'option'
        ? `opt:${target.questionId}:${target.optionIndex}`
        : `q:${target.questionId}`;

    window.setTimeout(() => {
      const root = leftColumnRef.current ?? document;
      const el =
        root.querySelector<HTMLElement>(`[data-origin-key="${key}"]`) ??
        (target.kind === 'header'
          ? root.querySelector<HTMLElement>('[data-origin-key="header:schoolName"]')
          : root.querySelector<HTMLElement>(`[data-origin-key="q:${target.questionId}"]`));
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.focus({ preventScroll: true });
        el.classList.remove('origin-pulse');
        void el.offsetWidth;
        el.classList.add('origin-pulse');
        window.setTimeout(() => el.classList.remove('origin-pulse'), 1000);
      }
    }, 60);
  };

  const handleInlineMoveQuestion = (questionId: string, dir: -1 | 1) => {
    const next = moveQuestionById(activePaper, questionId, dir);
    if (next !== activePaper) onUpdatePaper(next, true);
  };

  const handleInlineReorderQuestion = (fromId: string, toId: string, position: 'before' | 'after') => {
    const next = reorderQuestionTo(activePaper, fromId, toId, position);
    if (next !== activePaper) onUpdatePaper(next, true);
  };

  const handleClickBlock = (id: BlockId) => {
    setOpenBlock((prev) => (prev === id ? prev : id));
    setShowGuideTip(true);
  };

  const toggleType = (type: ContractQuestionType) => {
    setSelectedTypes((prev) => {
      if (prev.includes(type)) {
        if (prev.length === 1) return prev; // Keep at least 1 selected
        return prev.filter((item) => item !== type);
      }
      return [...prev, type];
    });
  };

  const mapFriendlyError = (err: unknown): { code: string; message: string; retryable: boolean } => {
    if (err instanceof FriendlyAIError) {
      if (err.code === 'ai_not_configured') {
        return { code: err.code, message: t.errNoKey, retryable: false };
      }
      if (err.code === 'daily_quota_reached') {
        return { code: err.code, message: t.errDailyQuota, retryable: false };
      }
      if (err.code === 'provider_busy' || err.code === 'rate_limited') {
        return { code: err.code, message: t.errBusy, retryable: true };
      }
      if (err.code === 'generation_failed') {
        return { code: err.code, message: t.errGenFailed, retryable: true };
      }
      return {
        code: err.code,
        message: err.message && err.message !== err.code ? err.message : t.errGenFailed,
        retryable: err.retryable,
      };
    }
    const classified = classifyAIError(err);
    if (classified.code === 'network' || classified.code === 'rate_limited') {
      return { code: classified.code, message: t.errBusy, retryable: true };
    }
    if (classified.code === 'no_key') {
      return { code: classified.code, message: t.errNoKey, retryable: false };
    }
    return {
      code: classified.code,
      message: classified.userMessage || t.errGenFailed,
      retryable: classified.retryable,
    };
  };

  const handleGenerate = async (overrideTopic?: string) => {
    const effectiveSubject = activePaper.subject.trim() || (paperLang === 'bn' ? 'সাধারণ' : paperLang === 'ar' ? 'مادة عامة' : 'General');
    const effectiveClass = activePaper.className.trim() || (paperLang === 'bn' ? '৬ষ্ঠ শ্রেণি' : paperLang === 'ar' ? 'السادس' : 'Class 6');

    const activeCounts: Record<ContractQuestionType, number> = {
      mcq: selectedTypes.includes('mcq') ? counts.mcq : 0,
      short: selectedTypes.includes('short') ? counts.short : 0,
      fill: selectedTypes.includes('fill') ? counts.fill : 0,
      cq: selectedTypes.includes('cq') ? counts.cq : 0,
    };

    const activePreset = getExamPresetById(selectedPresetId);
    const request: GeneratePaperRequest = {
      subject: effectiveSubject.slice(0, 64),
      class: effectiveClass.slice(0, 32),
      topic: (overrideTopic ?? topic).trim().slice(0, 4000) || undefined,
      language: paperLang,
      questionTypes: selectedTypes,
      difficulty,
      counts: activeCounts,
      marksPerQuestion: marksPerQ,
      paperPurpose,
      examStyle,
      ...(activePreset ? { presetDirective: activePreset.aiDirective } : {}),
    };

    if (totalSelectedCount > 30) {
      setAiError({
        code: 'invalid_request',
        message:
          uiLang === 'bn'
            ? 'একবারে সর্বোচ্চ ৩০টি প্রশ্ন তৈরি করা যায়। দয়া করে সংখ্যা কমিয়ে আবার চেষ্টা করুন।'
            : uiLang === 'ar'
            ? 'يمكن إنشاء ٣٠ سؤالًا كحد أقصى في المرة الواحدة. يرجى تقليل العدد.'
            : 'You can generate up to 30 questions at a time. Please lower the total count.',
        retryable: false,
      });
      return;
    }

    const tx = beginAITransaction(activePaper, 'generate');
    aiAbortRef.current?.abort();
    const ctrl = new AbortController();
    aiAbortRef.current = ctrl;
    const reqStartedAt = Date.now();
    const onProgress = (evt: AIProgressEvent) => {
      setAiProgress((prev) => ({
        stage: evt.stage,
        model: evt.model ?? prev?.model,
        attempt: evt.attempt ?? prev?.attempt,
        total: evt.total ?? prev?.total,
        detail: evt.detail,
        startedAt: prev?.startedAt ?? reqStartedAt,
      }));
      if (evt.detail) setAiStatusMsg(evt.detail);
    };
    setAiError(null);
    setAiBusy(true);
    setAiProgress({
      stage: 'connecting',
      startedAt: reqStartedAt,
      detail:
        uiLang === 'bn'
          ? `${totalSelectedCount}টি প্রশ্ন তৈরি হচ্ছে...`
          : uiLang === 'ar'
          ? `جارٍ إنشاء ${totalSelectedCount} أسئلة...`
          : `Generating ${totalSelectedCount} questions...`,
    });
    setAiStatusMsg(
      uiLang === 'bn'
        ? `${totalSelectedCount}টি প্রশ্ন তৈরি হচ্ছে...`
        : uiLang === 'ar'
        ? `جارٍ إنشاء ${totalSelectedCount} أسئلة...`
        : `Generating ${totalSelectedCount} questions...`
    );
    try {
      const avoidTexts = [
        ...(replaceExisting ? [] : activePaper.questions.filter((q) => q.kind !== 'section').map((q) => q.text)),
        ...(bankQuestionTexts ?? []),
      ];
      const plan = buildSlotPlanFromRequest(request, { avoidTexts });
      const result = await generatePaperViaContract(request, aiSettings, useCustomKey, {
        onProgress,
        signal: ctrl.signal,
      });

      const evalFirst = evaluateSlotResults(plan, result.questions);
      let finalQuestions = evalFirst.validQuestions;
      const warnings: string[] = [t.aiBanner];

      if (!evalFirst.allSlotsSatisfied && evalFirst.failures.length > 0 && evalFirst.failures.length <= 8) {
        onProgress({
          stage: 'repairing',
          detail:
            uiLang === 'bn'
              ? `${result.questions.length}টি প্রশ্ন যাচাই হয়েছে · ${evalFirst.failures.length}টি ঠিক করা হচ্ছে...`
              : uiLang === 'ar'
              ? `جارٍ إصلاح ${evalFirst.failures.length} أسئلة...`
              : `Checking ${plan.slots.length} questions · repairing ${evalFirst.failures.length}...`,
        });
        try {
          const repairPrompt = buildTargetedRepairPrompt(plan, evalFirst.failures);
          const repaired = await generateQuestionsJSON(
            aiSettings,
            repairPrompt,
            paperLang,
            paperPurpose,
            useCustomKey,
            { onProgress, signal: ctrl.signal }
          );
          const repairPlan = { ...plan, slots: evalFirst.failures.map((f) => f.slot) };
          const evalRepair = evaluateSlotResults(repairPlan, repaired.questions);
          finalQuestions = [...finalQuestions, ...evalRepair.validQuestions];
          if (evalRepair.failures.length > 0) {
            warnings.push(
              uiLang === 'bn'
                ? `${evalRepair.failures.length}টি প্রশ্ন পুরোপুরি মেলেনি — দয়া করে যাচাই করুন।`
                : `${evalRepair.failures.length} slot(s) still need quick review.`
            );
          }
        } catch (repairErr) {
          if (repairErr instanceof Error && repairErr.name === 'AbortError') throw repairErr;
          warnings.push(
            uiLang === 'bn'
              ? `${evalFirst.failures.length}টি প্রশ্ন মেরামত করা যায়নি — যাচাই করে সম্পাদনা করুন।`
              : `${evalFirst.failures.length} question(s) could not be auto-repaired — please review.`
          );
        }
      }

      if (finalQuestions.length === 0) {
        finalQuestions = result.questions;
      }

      onInsertAIQuestions(finalQuestions, replaceExisting, warnings, tx);
      setOpenBlock('review');
      flash(
        uiLang === 'bn'
          ? `${finalQuestions.length}টি প্রশ্ন যোগ হয়েছে`
          : uiLang === 'ar'
          ? `تمت إضافة ${finalQuestions.length} أسئلة`
          : `Added ${finalQuestions.length} questions`
      );
    } catch (err) {
      if (!(err instanceof Error && err.name === 'AbortError')) {
        setAiError(mapFriendlyError(err));
      }
    } finally {
      setAiBusy(false);
      setAiStatusMsg(null);
      setAiProgress(null);
      aiAbortRef.current = null;
    }
  };

  const handleVoiceToggle = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = paperLang === 'bn' ? 'bn-BD' : paperLang === 'ar' ? 'ar-SA' : 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript ?? '';
      if (transcript.trim()) {
        setTopic((prev) => (prev ? `${prev} ${transcript.trim()}` : transcript.trim()).slice(0, 4000));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const handlePhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError(null);
    setPhotoBlurry(false);
    setExtractedText('');
    try {
      const processed = await validateAndDownscaleOCRImage(file);
      setPhotoDataUrl(processed.dataUrl);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Could not use this photo.');
    }
  };

  const handleReadPhoto = async () => {
    if (!photoDataUrl) return;
    aiAbortRef.current?.abort();
    const ctrl = new AbortController();
    aiAbortRef.current = ctrl;
    const reqStartedAt = Date.now();
    setPhotoError(null);
    setPhotoBlurry(false);
    setPhotoBusy(true);
    setAiProgress({
      stage: 'connecting',
      startedAt: reqStartedAt,
      detail: uiLang === 'bn' ? 'ছবির লেখা পড়া হচ্ছে…' : 'Reading photo text…',
    });
    try {
      const res = await extractTextViaVision(photoDataUrl, paperLang, aiSettings, useCustomKey, {
        signal: ctrl.signal,
        onProgress: (evt) =>
          setAiProgress((prev) => ({
            stage: evt.stage,
            model: evt.model ?? prev?.model,
            attempt: evt.attempt ?? prev?.attempt,
            total: evt.total ?? prev?.total,
            detail: evt.detail,
            startedAt: prev?.startedAt ?? reqStartedAt,
          })),
      });
      setExtractedText(res.text);
      setPhotoBlurry(res.blurry);
    } catch (err) {
      if (!(err instanceof Error && err.name === 'AbortError')) {
        const mapped = mapFriendlyError(err);
        setPhotoError(mapped.message);
      }
    } finally {
      setPhotoBusy(false);
      setAiProgress(null);
      aiAbortRef.current = null;
    }
  };

  const handleUsePhotoAsTopic = () => {
    if (!extractedText.trim()) return;
    const snippet = extractedText.replace(/\s+/g, ' ').trim().slice(0, 4000);
    setTopic(snippet);
    const parsed = parseTeacherIntent(snippet, paperLang);
    setIntentDraft({
      className: parsed.className || activePaper.className,
      subject: parsed.subject || activePaper.subject,
      topic: snippet.slice(0, 80),
      paperLang: parsed.paperLang || paperLang,
      fullMarks: parsed.fullMarks || activePaper.fullMarks,
      duration: parsed.duration || activePaper.duration,
      counts: { ...counts },
    });
    setPhotoSectionOpen(false);
    flash(uiLang === 'bn' ? 'টেক্সট টপিক বক্সে যোগ হয়েছে' : 'Text copied to prompt box');
  };

  const handleMakeFromPhotoText = () => {
    if (!extractedText.trim()) return;
    const snippet = extractedText.replace(/\s+/g, ' ').trim().slice(0, 4000);
    setTopic(snippet);
    handleGenerate(snippet);
  };

  const handleRecreateFromPhoto = async () => {
    if (!extractedText.trim()) return;
    const tx = beginAITransaction(activePaper, 'ocr');
    aiAbortRef.current?.abort();
    const ctrl = new AbortController();
    aiAbortRef.current = ctrl;
    const reqStartedAt = Date.now();
    setPhotoError(null);
    setAiBusy(true);
    setAiProgress({
      stage: 'connecting',
      startedAt: reqStartedAt,
      detail: uiLang === 'bn' ? 'ছবি থেকে প্রশ্নপত্র তৈরি হচ্ছে…' : 'Recreating structured paper…',
    });
    try {
      const prompt = `Recreate the photographed exam sheet below as structured editable questions. Preserve the original wording, section headings, question order, options, sub-parts, and marks faithfully. Do NOT invent new questions that are not in the OCR text:\n\n${extractedText}`;
      const result = await generateQuestionsJSON(
        aiSettings,
        prompt,
        paperLang,
        paperPurpose,
        useCustomKey,
        {
          signal: ctrl.signal,
          onProgress: (evt) =>
            setAiProgress((prev) => ({
              stage: evt.stage,
              model: evt.model ?? prev?.model,
              attempt: evt.attempt ?? prev?.attempt,
              total: evt.total ?? prev?.total,
              detail: evt.detail,
              startedAt: prev?.startedAt ?? reqStartedAt,
            })),
        }
      );
      onInsertAIQuestions(result.questions, replaceExisting, result.warnings, tx);
      setOpenBlock('review');
      flash(
        uiLang === 'bn'
          ? `ছবি থেকে ${result.questions.length}টি প্রশ্ন রূপান্তর হয়েছে`
          : `Recreated ${result.questions.length} questions from photo`
      );
    } catch (err) {
      if (!(err instanceof Error && err.name === 'AbortError')) {
        setPhotoError(mapFriendlyError(err).message);
      }
    } finally {
      setAiBusy(false);
      setAiProgress(null);
      aiAbortRef.current = null;
    }
  };

  // Block 3 question editing helpers (shared paperEngine)
  const updateQuestion = (id: string, patch: Partial<PaperQuestion>) => {
    onUpdatePaper(updateQuestionById(activePaper, id, patch));
  };

  const removeQuestion = (id: string) => {
    onUpdatePaper(deleteQuestionById(activePaper, id));
  };

  const moveQuestion = (idx: number, dir: -1 | 1) => {
    const next = moveQuestionIndex(activePaper, idx, idx + dir);
    if (next !== activePaper) onUpdatePaper(next);
  };

  const duplicateQuestion = (idx: number) => {
    const src = activePaper.questions[idx];
    if (!src) return;
    const { paper: nextPaper, copy } = duplicateQuestionById(activePaper, src.id);
    if (!copy) return;
    onUpdatePaper(nextPaper);
    flash(uiLang === 'bn' ? 'প্রশ্নটি কপি হয়েছে' : uiLang === 'ar' ? 'تم نسخ السؤال' : 'Question duplicated');
  };

  const handleShuffleMcqOptions = () => {
    onUpdatePaper(shufflePaperMcqOptions(activePaper));
    flash(
      uiLang === 'bn'
        ? 'MCQ অপশনগুলো এলোমেলো করা হয়েছে'
        : uiLang === 'ar'
        ? 'تم خلط خيارات الاختيار من متعدد'
        : 'MCQ options shuffled'
    );
  };

  const toggleCollapseCard = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const focusNewlyAddedQuestion = (qId: string) => {
    setOpenBlock('review');
    setReviewFilter('all');
    setMobilePane('build');
    setCollapsedIds((prev) => {
      if (!prev.has(qId)) return prev;
      const next = new Set(prev);
      next.delete(qId);
      return next;
    });
    window.setTimeout(() => {
      const el = leftColumnRef.current?.querySelector<HTMLElement>(`[data-origin-key="q:${qId}"]`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.focus({ preventScroll: true });
      }
    }, 60);
  };

  const addSingleQuestion = (kind: QuestionKind, insertIndex?: number) => {
    const labels = getCQPartLabels(paperLang);
    const q: PaperQuestion =
      kind === 'section'
        ? {
            id: createId('sec'),
            kind: 'section',
            text:
              paperLang === 'bn'
                ? 'ক বিভাগ — বহুনির্বাচনি'
                : paperLang === 'ar'
                ? 'القسم الأول'
                : 'Section A — Objective',
            subtitle: '',
            marks: 0,
          }
        : kind === 'passage'
        ? {
            id: createId('psg'),
            kind: 'passage',
            text:
              paperLang === 'bn'
                ? 'নিচের অনুচ্ছেদটি পড়ে প্রশ্নগুলোর উত্তর দাও:'
                : paperLang === 'ar'
                ? 'اقرأ الفقرة التالية وأجب عن الأسئلة:'
                : 'Read the passage below and answer the questions:',
            passageTitle: '',
            passageBody: '',
            marks: 0,
          }
        : kind === 'group'
        ? {
            id: createId('q'),
            kind: 'group',
            text: '',
            marks: 0,
            subCols: 1,
            subStyle: paperLang === 'bn' ? 'bn-paren' : paperLang === 'ar' ? 'ar-alpha' : 'en-paren',
            subItems: [
              { id: createId('si'), text: '', marks: 1 },
              { id: createId('si'), text: '', marks: 1 },
            ],
          }
        : kind === 'table'
        ? {
            id: createId('q'),
            kind: 'table',
            text: '',
            marks: 5,
            tableHeaders:
              paperLang === 'bn'
                ? ['কলাম ক', 'কলাম খ']
                : paperLang === 'ar'
                ? ['العمود أ', 'العمود ب']
                : ['Column A', 'Column B'],
            tableRows: [
              ['', ''],
              ['', ''],
            ],
          }
        : kind === 'grid'
        ? {
            id: createId('q'),
            kind: 'grid',
            text: '',
            marks: 5,
            gridMode: 'empty',
            gridCols: 5,
            gridRows: 1,
            gridCells: ['', '', '', '', ''],
          }
        : kind === 'drawing'
        ? {
            id: createId('q'),
            kind: 'drawing',
            text:
              paperLang === 'bn'
                ? 'ছবিটি রং করো:'
                : paperLang === 'ar'
                ? 'لوّن الشكل:'
                : 'Color the picture:',
            marks: 5,
            drawings: [{ id: createId('dr'), shape: 'mango', caption: '' }],
          }
        : kind === 'writing'
        ? {
            id: createId('q'),
            kind: 'writing',
            text: '',
            marks: 5,
            boxCount: 6,
            boxRows: 2,
          }
        : kind === 'mcq'
        ? {
            id: createId('q'),
            kind: 'mcq',
            text: '',
            marks: 1,
            options: ['', '', '', ''],
            answerIndex: 0,
            mcqCols: 'auto',
          }
        : kind === 'fill'
        ? { id: createId('q'), kind: 'fill', text: '___', marks: 1 }
        : kind === 'cq'
        ? {
            id: createId('q'),
            kind: 'cq',
            text: '',
            marks: 10,
            parts: [
              { id: createId('p'), label: labels[0], text: '', marks: 1 },
              { id: createId('p'), label: labels[1], text: '', marks: 2 },
              { id: createId('p'), label: labels[2], text: '', marks: 3 },
              { id: createId('p'), label: labels[3], text: '', marks: 4 },
            ],
          }
        : {
            id: createId('q'),
            kind: 'short',
            text: '',
            marks: 2,
            lines: paperPurpose === 'write-on-sheet' ? 2 : 0,
          };

    onUpdatePaper(insertQuestionAt(activePaper, q, insertIndex));
    focusNewlyAddedQuestion(q.id);
  };

  const addFromTemplate = (tplId: QuestionTemplateId) => {
    const q = buildQuestionFromTemplate(tplId, paperLang, paperPurpose);
    onUpdatePaper(insertQuestionAt(activePaper, q));
    focusNewlyAddedQuestion(q.id);
    flash(
      uiLang === 'bn'
        ? 'প্রশ্ন যোগ হয়েছে — নিচে এডিট করুন'
        : uiLang === 'ar'
        ? 'تمت إضافة السؤال'
        : 'Question added — edit details below'
    );
  };

  const handleTrackFocus = (e: FocusEvent<HTMLInputElement | HTMLTextAreaElement>, qId: string) => {
    lastInputRef.current = e.currentTarget;
    lastInputQIdRef.current = qId;
  };

  const insertSymbol = (token: string, qId: string, currentValue: string, onApply: (v: string) => void) => {
    const el = lastInputRef.current;
    if (el && el.isConnected && lastInputQIdRef.current === qId) {
      const start = el.selectionStart ?? el.value.length;
      const end = el.selectionEnd ?? start;
      const nextVal = el.value.slice(0, start) + token + el.value.slice(end);
      const proto =
        el instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) {
        setter.call(el, nextVal);
      } else {
        el.value = nextVal;
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      const caret = start + token.length;
      window.requestAnimationFrame(() => {
        el.focus();
        try {
          el.setSelectionRange(caret, caret);
        } catch {
          // ignore inputs without selection range support
        }
      });
    } else {
      onApply(`${currentValue}${token}`);
    }
  };

  const handleDocxExport = async () => {
    setExportingDocx(true);
    try {
      // Loaded on demand so the Word library does not slow the first visit
      const { exportPaperToDocx } = await import('../export/docx');
      await exportPaperToDocx(activePaper, wordFonts, schoolProfile.logoDataUrl);
      flash('Word (.docx) downloaded');
    } catch {
      flash('Could not build Word file. Please try again.');
    } finally {
      setExportingDocx(false);
    }
  };

  const handleImportJson = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = parsePaperJson(String(reader.result ?? ''));
        onImportPaper({ ...parsed, id: createId('paper'), updatedAt: new Date().toISOString() });
        flash(
          uiLang === 'bn'
            ? 'প্রশ্নপত্র লোড হয়েছে'
            : uiLang === 'ar'
            ? 'تم تحميل الورقة'
            : 'Paper loaded'
        );
      } catch {
        flash(
          uiLang === 'bn'
            ? 'JSON ব্যাকআপ ফাইলটি সঠিক নয়'
            : uiLang === 'ar'
            ? 'ملف النسخة الاحتياطية غير صالح'
            : 'Invalid JSON backup file'
        );
      }
    };
    reader.readAsText(file);
  };

  const typeLabel = (type: ContractQuestionType) =>
    type === 'mcq' ? t.typeMcq : type === 'short' ? t.typeShort : type === 'fill' ? t.typeFill : t.typeCq;

  const useLocal =
    activePaper.settings.useLocalDigits !== undefined
      ? activePaper.settings.useLocalDigits
      : paperLang !== 'ar';

  const blockSummaries: Record<BlockId, string> = {
    basics: [
      paperLang === 'bn' ? 'বাংলা' : paperLang === 'ar' ? 'العربية' : 'English',
      activePaper.className || '—',
      activePaper.subject || '—',
    ].join(' · '),
    ai: selectedTypes
      .map((tp) => `${counts[tp]} ${tp.toUpperCase()}`)
      .join(' + '),
    review: `${activePaper.questions.filter((q) => q.kind !== 'section' && q.kind !== 'passage').length} ${
      uiLang === 'bn' ? 'টি প্রশ্ন' : uiLang === 'ar' ? 'أسئلة' : 'questions'
    } · ${toLocalDigits(totalMarks, paperLang, useLocal)} ${t.totalMarks}`,
    export: activePaper.settings.showAnswerKeyPage
      ? `PDF · Word · + ${uiLang === 'bn' ? 'উত্তরমালা' : 'Answer Key'}`
      : 'PDF · Word (.docx)',
  };

  const totalSelectedCount = selectedTypes.reduce((sum, tp) => sum + counts[tp], 0);
  const blockGuides: Record<BlockId, string> = {
    basics: t.basicsGuide,
    ai: t.aiGuide,
    review: t.reviewGuide,
    export: t.exportGuide,
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] overflow-x-hidden bg-[#F4F5F7] pb-20 lg:pb-0">
      {/* Calm Workspace Sub-bar (sticky on mobile so Build/Preview stays one tap away) */}
      <div className="no-print sticky top-16 z-20 border-b border-[#E2E6EC] bg-white/95 backdrop-blur-sm lg:static lg:bg-white">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-3 py-2 sm:gap-3 sm:px-6 sm:py-2.5 lg:px-8">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <div className="inline-flex rounded-lg border border-[#DCE1E8] bg-[#F8FAFC] p-0.5">
              <button
                type="button"
                className="rounded-md bg-[#0F5E4D] px-3 py-1.5 text-xs font-medium text-white"
                aria-pressed="true"
              >
                {t.guidedMode}
              </button>
              <button
                type="button"
                onClick={onSwitchToFull}
                className="rounded-md px-3 py-1.5 text-xs font-medium text-[#475569] transition-colors hover:text-[#17202A]"
              >
                {t.fullEditor}
              </button>
            </div>

            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              title={`${t.undo} (Ctrl+Z)`}
              aria-label={t.undo}
              className="inline-flex items-center gap-1 rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#475569] hover:border-[#0F5E4D] hover:text-[#0F5E4D] disabled:opacity-40"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t.undo}</span>
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              title="Redo (Ctrl+Y)"
              aria-label="Redo"
              className="inline-flex items-center justify-center rounded-lg border border-[#DCE1E8] bg-white p-1.5 text-[#475569] hover:border-[#0F5E4D] hover:text-[#0F5E4D] disabled:opacity-40"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>

            {confirmClear ? (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#DC2626]/30 bg-[#FEF2F2] px-2.5 py-1 text-xs">
                <span className="font-medium text-[#991B1B]">{t.confirmResetLabel}</span>
                <button
                  type="button"
                  onClick={handleConfirmClearPaper}
                  className="rounded bg-[#B91C1C] px-2 py-0.5 text-[11px] font-semibold text-white hover:opacity-90"
                >
                  {t.confirmYes}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="rounded border border-[#DCE1E8] bg-white px-2 py-0.5 text-[11px] font-medium text-[#475569]"
                >
                  {t.confirmCancel}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                title={t.startFresh}
                aria-label={t.startFresh}
                className="inline-flex items-center gap-1 rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#475569] hover:border-[#B91C1C] hover:text-[#B91C1C]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t.startFresh}</span>
              </button>
            )}

            {onOpenSetupWizard && (
              <button
                type="button"
                onClick={onOpenSetupWizard}
                aria-label={uiLang === 'bn' ? 'সেটআপ গাইড' : uiLang === 'ar' ? 'معالج الإعداد' : 'Setup Guide'}
                className="inline-flex items-center gap-1 rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#475569] hover:border-[#0F5E4D] hover:text-[#0F5E4D]"
              >
                <ListChecks className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">
                  {uiLang === 'bn' ? 'সেটআপ গাইড' : uiLang === 'ar' ? 'معالج الإعداد' : 'Setup Guide'}
                </span>
              </button>
            )}
          </div>

          {/* Mobile Build / Preview Switch */}
          <div className="inline-flex w-full rounded-lg border border-[#DCE1E8] bg-[#F8FAFC] p-0.5 sm:w-auto lg:hidden">
            <button
              type="button"
              onClick={() => setMobilePane('build')}
              className={`min-h-[38px] flex-1 rounded-md px-3 py-1.5 text-xs font-medium sm:flex-none ${
                mobilePane === 'build' ? 'bg-white text-[#17202A] shadow-xs' : 'text-[#5B6575]'
              }`}
            >
              {t.buildTab}
            </button>
            <button
              type="button"
              onClick={() => setMobilePane('preview')}
              className={`min-h-[38px] flex-1 rounded-md px-3 py-1.5 text-xs font-medium sm:flex-none ${
                mobilePane === 'preview' ? 'bg-white text-[#17202A] shadow-xs' : 'text-[#5B6575]'
              }`}
            >
              {t.previewTab}
            </button>
          </div>

          <div className="hidden items-center gap-3 text-xs text-[#5B6575] lg:flex">
            <SaveStatusBadge
              uiLang={uiLang}
              status={saveStatus}
              onRetry={onRetrySave}
              onExportBackup={onExportBackup}
            />
            <span className="font-mono tabular-nums">
              {t.totalMarks}: <strong className="text-[#17202A]">{toLocalDigits(totalMarks, paperLang, useLocal)}</strong>
              {activePaper.fullMarks > 0 && ` / ${toLocalDigits(activePaper.fullMarks, paperLang, useLocal)}`}
            </span>
            {activePaper.fullMarks > 0 && totalMarks > 0 && Math.abs(totalMarks - activePaper.fullMarks) > 0.01 && (
              <button
                type="button"
                onClick={() => {
                  updatePaperField('fullMarks', totalMarks);
                  flash(
                    uiLang === 'bn'
                      ? `পূর্ণমান ${toLocalDigits(totalMarks, paperLang, useLocal)} করা হয়েছে`
                      : uiLang === 'ar'
                      ? `تم ضبط الدرجة الكاملة إلى ${totalMarks}`
                      : `Full Marks updated to ${totalMarks}`
                  );
                }}
                className="rounded border border-[#D97706]/40 bg-[#FFFBEB] px-2 py-0.5 text-[11px] font-medium text-[#92400E] hover:opacity-90"
              >
                {uiLang === 'bn'
                  ? `পূর্ণমান ${toLocalDigits(totalMarks, paperLang, useLocal)} করুন`
                  : uiLang === 'ar'
                  ? `ضبط الدرجة ${totalMarks}`
                  : `Match ${totalMarks}`}
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F5E4D] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#0B473A]"
            >
              <Printer className="h-3.5 w-3.5" />
              {uiLang === 'bn' ? 'প্রিন্ট' : uiLang === 'ar' ? 'طباعة' : 'Print'}
            </button>
          </div>
        </div>
      </div>

      {!isOnline && (
        <div className="no-print mx-auto max-w-[1440px] px-4 pt-3 sm:px-6 lg:px-8">
          <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900">
            <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              {uiLang === 'bn'
                ? 'ইন্টারনেট সংযোগ নেই। হাতে প্রশ্ন তৈরি ও এডিট চালু আছে; সংযোগ ফিরলে AI ও ছবি বিশ্লেষণ চালু হবে।'
                : uiLang === 'ar'
                ? 'لا يوجد اتصال بالإنترنت. التحرير اليدوي متاح؛ سيعود الذكاء الاصطناعي عند عودة الاتصال.'
                : 'You are offline. Manual editing still works; AI & photo features pause until internet returns.'}
            </span>
          </div>
        </div>
      )}

      {notice && (
        <div className="no-print mx-auto max-w-[1440px] px-4 pt-3 sm:px-6 lg:px-8">
          <div className="rounded-lg border border-[#0F5E4D]/30 bg-[#F0FDF9] px-3.5 py-2 text-xs font-medium text-[#0F5E4D]">
            {notice}
          </div>
        </div>
      )}

      {/* Main Split Grid: Calm Guided Left (~45%), Sticky White Live Paper Right (~55%) */}
      <div className="print-flat mx-auto grid max-w-[1440px] grid-cols-1 items-start gap-6 px-4 py-5 sm:px-6 lg:grid-cols-12 lg:px-8">
        {/* LEFT COLUMN: 4 Click-to-Learn Blocks + Collapsed Advanced Drawer */}
        <div
          ref={leftColumnRef}
          className={`no-print space-y-3.5 lg:col-span-5 ${
            mobilePane === 'preview' ? 'hidden lg:block' : 'block'
          }`}
        >
          {/* Compact 4-step progress strip for quick orientation & jumping */}
          <div className="grid grid-cols-4 gap-1 rounded-xl border border-[#DCE1E8] bg-white p-1 text-[11px]">
            {(
              [
                { id: 'basics', bn: '১. তথ্য', en: '1. Basics', ar: '١. الأساسيات' },
                { id: 'ai', bn: '২. তৈরি', en: '2. Build', ar: '٢. الأسئلة' },
                { id: 'review', bn: '৩. দেখুন', en: '3. Review', ar: '٣. مراجعة' },
                { id: 'export', bn: '৪. প্রিন্ট', en: '4. Print', ar: '٤. طباعة' },
              ] as const
            ).map((step) => {
              const active = openBlock === step.id;
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => handleClickBlock(step.id)}
                  className={`rounded-lg px-2 py-1.5 text-center font-medium transition-colors ${
                    active
                      ? 'bg-[#0F5E4D] font-semibold text-white'
                      : 'text-[#5B6575] hover:bg-[#F8FAFC] hover:text-[#17202A]'
                  }`}
                >
                  {step[uiLang]}
                </button>
              );
            })}
          </div>

          {/* Mobile marks mismatch quick fix */}
          {activePaper.fullMarks > 0 && totalMarks > 0 && Math.abs(totalMarks - activePaper.fullMarks) > 0.01 && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[#D97706]/35 bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E] lg:hidden">
              <span className="font-mono tabular-nums">
                {t.totalMarks}: {toLocalDigits(totalMarks, paperLang, useLocal)} / {toLocalDigits(activePaper.fullMarks, paperLang, useLocal)}
              </span>
              <button
                type="button"
                onClick={() => updatePaperField('fullMarks', totalMarks)}
                className="shrink-0 rounded border border-[#D97706]/40 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#92400E]"
              >
                {uiLang === 'bn'
                  ? `পূর্ণমান ${toLocalDigits(totalMarks, paperLang, useLocal)} করুন`
                  : uiLang === 'ar'
                  ? `ضبط الدرجة ${totalMarks}`
                  : `Match ${totalMarks}`}
              </button>
            </div>
          )}

          {/* Quiet AI verification banner */}
          {(activePaper.aiGenerated || aiWarnings.length > 0) && (
            <div className="flex items-start justify-between gap-3 rounded-xl border border-[#D97706]/35 bg-[#FFFBEB] px-3.5 py-2.5 text-xs leading-relaxed text-[#92400E]">
              <span>{t.aiBanner}</span>
              {aiWarnings.length > 0 && (
                <button
                  type="button"
                  onClick={onDismissAIWarnings}
                  className="shrink-0 font-semibold underline"
                >
                  {uiLang === 'bn' ? 'ঠিক আছে' : uiLang === 'ar' ? 'حسنًا' : 'OK'}
                </button>
              )}
            </div>
          )}

          {/* Revision-safe AI conflict notice */}
          {aiConflict && onResolveAIConflict && (
            <div className="space-y-2 rounded-xl border border-[#D97706]/45 bg-[#FFFBEB] px-3.5 py-3 text-xs text-[#92400E]">
              <div className="leading-relaxed">
                {uiLang === 'bn'
                  ? 'AI প্রশ্ন তৈরির সময় আপনি এই প্রশ্নপত্রে পরিবর্তন করেছেন। আপনার পরিবর্তন নিরাপদ রাখতে নতুন প্রশ্নগুলো নিচে যোগ করতে পারেন।'
                  : uiLang === 'ar'
                  ? 'تم تعديل هذه الورقة أثناء إنشاء الأسئلة بالذكاء الاصطناعي. للحفاظ على تعديلاتك يمكنك إضافة الأسئلة الجديدة في الأسفل.'
                  : 'You edited this paper while AI was generating. Keep your edits safe by appending the new questions instead of replacing.'}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onResolveAIConflict('append')}
                  className="min-h-[34px] rounded-lg bg-[#0F5E4D] px-3 py-1 font-medium text-white hover:bg-[#0B4A3C]"
                >
                  {uiLang === 'bn'
                    ? 'আমার এডিট রেখে যোগ করুন'
                    : uiLang === 'ar'
                    ? 'احتفظ بتعديلاتي وأضف'
                    : 'Keep edits & append'}
                </button>
                <button
                  type="button"
                  onClick={() => onResolveAIConflict('replace')}
                  className="min-h-[34px] rounded-lg border border-[#D97706]/45 bg-white px-3 py-1 font-medium text-[#92400E] hover:bg-[#FEF3C7]"
                >
                  {uiLang === 'bn' ? 'তবুও প্রতিস্থাপন' : uiLang === 'ar' ? 'استبدال على أي حال' : 'Replace anyway'}
                </button>
                <button
                  type="button"
                  onClick={() => onResolveAIConflict('dismiss')}
                  className="min-h-[34px] px-2 py-1 font-medium underline"
                >
                  {uiLang === 'bn' ? 'বাতিল' : uiLang === 'ar' ? 'إلغاء' : 'Dismiss'}
                </button>
              </div>
            </div>
          )}

          {/* Shared Exam Blueprint Summary */}
          <ExamBlueprintCard
            paper={activePaper}
            uiLang={uiLang}
            onUpdatePaper={onUpdatePaper}
            onSyncToAI={(bp) => {
              const primaryTypes = getBlueprintPrimaryTypes(bp);
              setSelectedTypes(primaryTypes);
              setCounts(bp.targetCounts);
              setMarksPerQ(bp.marksPerType);
              if (bp.chapters.length > 0) setTopic(bp.chapters.join(', '));
              setOpenBlock('ai');
              flash(
                uiLang === 'bn'
                  ? 'ব্লুপ্রিন্ট AI বিল্ডারে সিঙ্ক হয়েছে'
                  : uiLang === 'ar'
                  ? 'تمت مزامنة المخطط مع المولد'
                  : 'Blueprint synced to AI builder'
              );
            }}
          />

          {/* Hybrid Intent Confirmation Strip ("I understood...") */}
          {intentDraft && (
            <IntentConfirmStrip
              uiLang={uiLang}
              initial={intentDraft}
              onDismiss={() => setIntentDraft(null)}
              onConfirm={(draft) => {
                const bp = getEffectiveBlueprint(activePaper);
                const updatedPaper = applyBlueprintToPaper(
                  {
                    ...activePaper,
                    className: draft.className || activePaper.className,
                    subject: draft.subject || activePaper.subject,
                    fullMarks: draft.fullMarks || activePaper.fullMarks,
                    duration: draft.duration || activePaper.duration,
                    settings: { ...activePaper.settings, paperLang: draft.paperLang },
                  },
                  {
                    ...bp,
                    className: draft.className || bp.className,
                    subject: draft.subject || bp.subject,
                    paperLang: draft.paperLang,
                    fullMarks: draft.fullMarks || bp.fullMarks,
                    duration: draft.duration || bp.duration,
                    targetCounts: { ...draft.counts },
                    chapters: draft.topic ? [draft.topic] : bp.chapters,
                  }
                );
                onUpdatePaper(updatedPaper);
                setCounts({ ...draft.counts });
                const activeTypes = (['mcq', 'short', 'fill', 'cq'] as ContractQuestionType[]).filter(
                  (k) => draft.counts[k] > 0
                );
                if (activeTypes.length > 0) setSelectedTypes(activeTypes);
                if (draft.topic) setTopic(draft.topic);
                setIntentDraft(null);
                setOpenBlock('ai');
                flash(
                  uiLang === 'bn'
                    ? 'আপনার তথ্য প্রশ্নপত্রে যুক্ত হয়েছে'
                    : uiLang === 'ar'
                    ? 'تم تطبيق التفاصيل على الورقة'
                    : 'Details applied to paper & AI builder'
                );
              }}
            />
          )}

          {/* BLOCK 1: EXAM BASICS */}
          <section className="overflow-hidden rounded-xl border border-[#DCE1E8] bg-white">
            <button
              type="button"
              onClick={() => handleClickBlock('basics')}
              className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-start transition-colors hover:bg-[#FAFBFD]"
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#17202A]">{t.basicsTitle}</div>
                <div className="mt-0.5 truncate text-xs text-[#64748B]">{blockSummaries.basics}</div>
              </div>
              {openBlock === 'basics' ? (
                <ChevronDown className="h-4 w-4 shrink-0 text-[#5B6575]" />
              ) : (
                <ChevronRight className="h-4 w-4 shrink-0 text-[#5B6575]" />
              )}
            </button>

            {openBlock === 'basics' && (
              <div className="space-y-4 border-t border-[#EEF1F5] px-4 py-4">
                {showGuideTip && (
                  <p className="rounded-lg bg-[#F0FDF9] px-3 py-2 text-xs leading-relaxed text-[#0F5E4D]">
                    {blockGuides.basics}
                  </p>
                )}

                {/* Paper Language */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#475569]">{t.paperLang}</label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'bn', label: 'বাংলা' },
                        { id: 'en', label: 'English' },
                        { id: 'ar', label: 'العربية' },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handlePaperLangChange(item.id)}
                        className={`min-h-[42px] rounded-lg border px-3 text-sm font-medium transition-colors ${
                          paperLang === item.id
                            ? 'border-[#0F5E4D] bg-[#F0FDF9] text-[#0F5E4D]'
                            : 'border-[#DCE1E8] bg-white text-[#17202A] hover:border-[#94A3B8]'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Class quick chips */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#475569]">{t.classLabel}</label>
                  <div className="flex flex-wrap gap-1.5">
                    {CLASS_CHIPS[paperLang].map((cls) => (
                      <button
                        key={cls}
                        type="button"
                        onClick={() => handleSelectClassChip(cls)}
                        className={`min-h-[36px] rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                          activePaper.className === cls
                            ? 'border-[#0F5E4D] bg-[#0F5E4D] text-white'
                            : 'border-[#DCE1E8] bg-[#FAFBFD] text-[#334155] hover:border-[#0F5E4D]'
                        }`}
                      >
                        {cls}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    data-origin-key="header:className"
                    onFocus={() => setSelectedTarget({ kind: 'header', field: 'className' })}
                    value={activePaper.className}
                    onChange={(e) => updatePaperField('className', e.target.value)}
                    placeholder={t.classLabel}
                    className="mt-1 w-full rounded-lg border border-[#DCE1E8] bg-white px-3 py-2 text-sm text-[#17202A] focus:border-[#0F5E4D] focus:outline-none"
                  />
                </div>

                {/* Question Paper vs. Write-on Answer Sheet */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#475569]">
                    {t.purposeQuestion}
                  </label>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => handleSelectPaperPurpose('question-paper')}
                      className={`rounded-lg border px-3 py-2.5 text-start transition-colors ${
                        paperPurpose === 'question-paper'
                          ? 'border-[#0F5E4D] bg-[#F0FDF9] text-[#0F5E4D]'
                          : 'border-[#DCE1E8] bg-[#FAFBFD] text-[#334155] hover:border-[#0F5E4D]'
                      }`}
                    >
                      <div className="text-xs font-semibold">{t.purposePaperTitle}</div>
                      <div className="mt-0.5 text-[11px] leading-snug opacity-80">
                        {t.purposePaperDesc}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectPaperPurpose('write-on-sheet')}
                      className={`rounded-lg border px-3 py-2.5 text-start transition-colors ${
                        paperPurpose === 'write-on-sheet'
                          ? 'border-[#0F5E4D] bg-[#F0FDF9] text-[#0F5E4D]'
                          : 'border-[#DCE1E8] bg-[#FAFBFD] text-[#334155] hover:border-[#0F5E4D]'
                      }`}
                    >
                      <div className="text-xs font-semibold">{t.purposeSheetTitle}</div>
                      <div className="mt-0.5 text-[11px] leading-snug opacity-80">
                        {t.purposeSheetDesc}
                      </div>
                    </button>
                  </div>
                </div>

                {/* Subject quick chips */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#475569]">{t.subjectLabel}</label>
                  <div className="flex flex-wrap gap-1.5">
                    {SUBJECT_CHIPS[paperLang].map((sub) => (
                      <button
                        key={sub}
                        type="button"
                        onClick={() => updatePaperField('subject', sub)}
                        className={`min-h-[36px] rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                          activePaper.subject === sub
                            ? 'border-[#0F5E4D] bg-[#0F5E4D] text-white'
                            : 'border-[#DCE1E8] bg-[#FAFBFD] text-[#334155] hover:border-[#0F5E4D]'
                        }`}
                      >
                        {sub}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    data-origin-key="header:subject"
                    onFocus={() => setSelectedTarget({ kind: 'header', field: 'subject' })}
                    value={activePaper.subject}
                    onChange={(e) => updatePaperField('subject', e.target.value)}
                    placeholder={t.subjectLabel}
                    className="mt-1 w-full rounded-lg border border-[#DCE1E8] bg-white px-3 py-2 text-sm text-[#17202A] focus:border-[#0F5E4D] focus:outline-none"
                  />
                </div>

                {suggestedPattern && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E2E6EC] bg-[#F8FAFC] px-3 py-2 text-xs text-[#475569]">
                    <span>
                      {t.patternSuggestion}{' '}
                      <strong className="text-[#17202A]">
                        {uiLang === 'bn' ? suggestedPattern.name : suggestedPattern.nameEn}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => onApplyPattern(suggestedPattern)}
                      className="font-semibold text-[#0F5E4D] hover:underline"
                    >
                      {t.applyPattern}
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-xs font-medium text-[#475569]">{t.schoolLabel}</label>
                    <input
                      type="text"
                      data-origin-key="header:schoolName"
                      onFocus={() => setSelectedTarget({ kind: 'header', field: 'schoolName' })}
                      value={activePaper.schoolName}
                      onChange={(e) => updatePaperField('schoolName', e.target.value)}
                      className="w-full rounded-lg border border-[#DCE1E8] px-3 py-2 text-sm focus:border-[#0F5E4D] focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-xs font-medium text-[#475569]">{t.examTitleLabel}</label>
                    <input
                      type="text"
                      data-origin-key="header:examTitle"
                      onFocus={() => setSelectedTarget({ kind: 'header', field: 'examTitle' })}
                      value={activePaper.examTitle}
                      onChange={(e) => updatePaperField('examTitle', e.target.value)}
                      className="w-full rounded-lg border border-[#DCE1E8] px-3 py-2 text-sm focus:border-[#0F5E4D] focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#475569]">{t.timeLabel}</label>
                    <input
                      type="text"
                      data-origin-key="header:duration"
                      onFocus={() => setSelectedTarget({ kind: 'header', field: 'duration' })}
                      value={activePaper.duration}
                      onChange={(e) => updatePaperField('duration', e.target.value)}
                      className="w-full rounded-lg border border-[#DCE1E8] px-3 py-2 text-sm focus:border-[#0F5E4D] focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#475569]">{t.fullMarksLabel}</label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      data-origin-key="header:fullMarks"
                      onFocus={() => setSelectedTarget({ kind: 'header', field: 'fullMarks' })}
                      value={activePaper.fullMarks}
                      onChange={(e) =>
                        updatePaperField('fullMarks', Math.max(1, Number(e.target.value) || 0))
                      }
                      className="w-full rounded-lg border border-[#DCE1E8] px-3 py-2 font-mono text-sm tabular-nums focus:border-[#0F5E4D] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#EEF1F5] pt-3">
                  <button
                    type="button"
                    onClick={() => setOpenBlock('ai')}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0F5E4D] px-4 text-xs font-semibold text-white hover:bg-[#0B473A]"
                  >
                    {uiLang === 'bn'
                      ? 'পরবর্তী: প্রশ্ন তৈরি করুন →'
                      : uiLang === 'ar'
                      ? 'التالي: إنشاء الأسئلة ←'
                      : 'Next: Build Questions →'}
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* BLOCK 2: BUILD QUESTIONS WITH AI */}
          <section className="overflow-hidden rounded-xl border border-[#DCE1E8] bg-white">
            <button
              type="button"
              onClick={() => handleClickBlock('ai')}
              className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-start transition-colors hover:bg-[#FAFBFD]"
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#17202A]">{t.aiTitle}</div>
                <div className="mt-0.5 truncate text-xs text-[#64748B]">{blockSummaries.ai}</div>
              </div>
              {openBlock === 'ai' ? (
                <ChevronDown className="h-4 w-4 shrink-0 text-[#5B6575]" />
              ) : (
                <ChevronRight className="h-4 w-4 shrink-0 text-[#5B6575]" />
              )}
            </button>

            {openBlock === 'ai' && (
              <div className="space-y-4 border-t border-[#EEF1F5] px-4 py-4">
                {showGuideTip && (
                  <p className="rounded-lg bg-[#F0FDF9] px-3 py-2 text-xs leading-relaxed text-[#0F5E4D]">
                    {blockGuides.ai}
                  </p>
                )}

                {!useCustomKey && builtInAi.builtInAiConfigured && (
                  <p className="text-[11px] text-[#0F5E4D]">
                    {uiLang === 'bn'
                      ? 'ফ্রি বিল্ট-ইন হেল্পার চালু আছে — কোনো API Key লাগবে না।'
                      : uiLang === 'ar'
                      ? 'المساعد المجاني جاهز — لا حاجة لمفتاح API.'
                      : 'Free built-in helper is ready — no API key needed.'}
                  </p>
                )}

                {/* One-Tap Exam Format Presets matching real school/madrasa exam layouts */}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-[#334155]">
                      {uiLang === 'bn'
                        ? 'রেডি পরীক্ষার ফরম্যাট বাছুন'
                        : uiLang === 'ar'
                        ? 'اختر نموذج امتحان جاهز'
                        : 'Ready exam format'}
                    </label>
                    {onOpenAI && (
                      <button
                        type="button"
                        onClick={() => onOpenAI('photo')}
                        className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-[#0F5E4D]/35 bg-[#F0FDF9] px-2.5 text-[11px] font-semibold text-[#0F5E4D] hover:bg-[#CCFBF1]"
                      >
                        <Camera className="h-3.5 w-3.5" />
                        {uiLang === 'bn'
                          ? 'একাধিক ছবি দিয়ে প্রশ্ন'
                          : uiLang === 'ar'
                          ? 'عدة صور للذكاء'
                          : 'Multi-photo AI'}
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {EXAM_FORMAT_PRESETS.map((preset) => {
                      const active = selectedPresetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            if (active) {
                              setSelectedPresetId(null);
                              return;
                            }
                            setSelectedPresetId(preset.id);
                            updateSettings(preset.recommendedSettings);
                          }}
                          className={`rounded-lg border px-2.5 py-2 text-start transition-colors ${
                            active
                              ? 'border-[#0F5E4D] bg-[#F0FDF9] text-[#0F5E4D]'
                              : 'border-[#DCE1E8] bg-white text-[#334155] hover:border-[#0F5E4D]'
                          }`}
                        >
                          <div className="text-xs font-semibold leading-snug">
                            {preset.title[uiLang] ?? preset.title.en}
                          </div>
                          <div className="mt-0.5 line-clamp-1 text-[10px] text-[#64748B]">
                            {preset.subtitle[uiLang] ?? preset.subtitle.en}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Bangladeshi Exam Style selector */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#475569]">
                    {t.examStyleLabel}
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'institution', label: t.styleInstitution },
                        { id: 'nctb-board', label: t.styleNctb },
                        { id: 'madrasa', label: t.styleMadrasa },
                        { id: 'coaching-mcq', label: t.styleCoachingMcq },
                        { id: 'coaching-cq', label: t.styleCoachingCq },
                        { id: 'kindergarten', label: t.styleKindergarten },
                      ] as const
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => updateSettings({ examStyle: st.id })}
                        className={`min-h-[34px] rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                          examStyle === st.id
                            ? 'border-[#0F5E4D] bg-[#0F5E4D] text-white'
                            : 'border-[#DCE1E8] bg-[#FAFBFD] text-[#334155] hover:border-[#0F5E4D]'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Topic + optional voice mic */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#475569]">{t.topicLabel}</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={4000}
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      placeholder={t.topicPlaceholder}
                      className="flex-1 rounded-lg border border-[#DCE1E8] bg-white px-3 py-2 text-sm focus:border-[#0F5E4D] focus:outline-none"
                    />
                    {voiceSupported && (
                      <button
                        type="button"
                        onClick={handleVoiceToggle}
                        aria-label="Speak topic"
                        className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                          listening
                            ? 'border-[#B91C1C] bg-[#FEF2F2] text-[#B91C1C]'
                            : 'border-[#DCE1E8] bg-white text-[#475569] hover:border-[#0F5E4D] hover:text-[#0F5E4D]'
                        }`}
                      >
                        {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                      </button>
                    )}
                  </div>
                </div>

                {/* Question type toggle cards */}
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-[#475569]">{t.qTypesLabel}</label>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {(['mcq', 'short', 'fill', 'cq'] as ContractQuestionType[]).map((tp) => {
                      const active = selectedTypes.includes(tp);
                      return (
                        <div
                          key={tp}
                          className={`rounded-lg border p-2.5 transition-colors ${
                            active
                              ? 'border-[#0F5E4D] bg-[#F0FDF9]/70'
                              : 'border-[#DCE1E8] bg-[#FAFBFD]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => toggleType(tp)}
                            className="flex w-full items-center justify-between gap-2 text-start text-xs font-semibold text-[#17202A]"
                          >
                            <span>{typeLabel(tp)}</span>
                            <span
                              className={`flex h-5 w-5 items-center justify-center rounded border ${
                                active
                                  ? 'border-[#0F5E4D] bg-[#0F5E4D] text-white'
                                  : 'border-[#CBD5E1] bg-white'
                              }`}
                            >
                              {active && <Check className="h-3.5 w-3.5" />}
                            </span>
                          </button>

                          {active && (
                            <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-[#475569]">
                              <label className="flex items-center gap-1.5">
                                {t.countLabel}
                                <input
                                  type="number"
                                  min={1}
                                  max={20}
                                  value={counts[tp]}
                                  onChange={(e) =>
                                    setCounts((prev) => ({
                                      ...prev,
                                      [tp]: Math.max(1, Math.min(20, Number(e.target.value) || 1)),
                                    }))
                                  }
                                  className="w-12 rounded border border-[#DCE1E8] bg-white px-1.5 py-0.5 text-center font-mono tabular-nums"
                                />
                              </label>
                              <label className="flex items-center gap-1.5">
                                ×
                                <input
                                  type="number"
                                  min={1}
                                  max={20}
                                  value={marksPerQ[tp]}
                                  onChange={(e) =>
                                    setMarksPerQ((prev) => ({
                                      ...prev,
                                      [tp]: Math.max(1, Math.min(20, Number(e.target.value) || 1)),
                                    }))
                                  }
                                  className="w-12 rounded border border-[#DCE1E8] bg-white px-1.5 py-0.5 text-center font-mono tabular-nums"
                                />
                              </label>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Difficulty */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#475569]">{t.difficultyLabel}</label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'easy', label: t.easy },
                        { id: 'standard', label: t.standard },
                        { id: 'challenging', label: t.challenging },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setDifficulty(item.id)}
                        className={`min-h-[38px] rounded-lg border px-2 text-xs font-medium transition-colors ${
                          difficulty === item.id
                            ? 'border-[#0F5E4D] bg-[#0F5E4D] text-white'
                            : 'border-[#DCE1E8] bg-white text-[#334155] hover:border-[#0F5E4D]'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-[#475569]">
                  <input
                    type="checkbox"
                    checked={replaceExisting}
                    onChange={(e) => setReplaceExisting(e.target.checked)}
                    className="accent-[#0F5E4D]"
                  />
                  {t.replaceExisting}
                </label>

                {totalSelectedCount > 30 && (
                  <p className="rounded-lg border border-[#D97706]/35 bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E]">
                    {uiLang === 'bn'
                      ? `মোট ${totalSelectedCount}টি প্রশ্ন বাছাই করা হয়েছে — একবারে সর্বোচ্চ ৩০টি প্রশ্ন তৈরি করা যায়।`
                      : uiLang === 'ar'
                      ? `تم اختيار ${totalSelectedCount} سؤالًا — الحد الأقصى ٣٠ سؤالًا في المرة الواحدة.`
                      : `${totalSelectedCount} questions selected — maximum is 30 per request.`}
                  </p>
                )}

                <button
                  type="button"
                  disabled={aiBusy || totalSelectedCount < 1 || totalSelectedCount > 30}
                  onClick={() => handleGenerate()}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F5E4D] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0B473A] disabled:opacity-50"
                >
                  {aiBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                {aiBusy ? (aiStatusMsg ?? t.makingQuestions) : t.makeQuestions}
                </button>

                {(aiBusy || photoBusy) && aiProgress && (
                  <AIProgressBanner
                    uiLang={uiLang}
                    progress={aiProgress}
                    onCancel={() => aiAbortRef.current?.abort()}
                  />
                )}

                {aiError && (
                  <div className="space-y-2 rounded-lg border border-[#DC2626]/30 bg-[#FEF2F2] px-3.5 py-2.5 text-xs leading-relaxed text-[#991B1B]">
                    <p>{aiError.message}</p>
                    <div className="flex flex-wrap gap-3">
                      {aiError.retryable && (
                        <button
                          type="button"
                          onClick={() => handleGenerate()}
                          className="inline-flex items-center gap-1 font-semibold underline"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          {t.tryAgain}
                        </button>
                      )}
                      {(aiError.code === 'ai_not_configured' || aiError.code === 'daily_quota_reached') && (
                        <button
                          type="button"
                          onClick={() => onOpenSettings('ai')}
                          className="font-semibold underline"
                        >
                          {t.openSettings}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Collapsible Textbook Photo Option */}
                <div className="border-t border-[#EEF1F5] pt-3">
                  <button
                    type="button"
                    onClick={() => setPhotoSectionOpen((v) => !v)}
                    className="flex w-full items-center justify-between text-xs font-medium text-[#334155] hover:text-[#0F5E4D]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Camera className="h-4 w-4 text-[#0F5E4D]" />
                      {t.photoToggle}
                    </span>
                    {photoSectionOpen ? (
                      <ChevronDown className="h-4 w-4" />
                    ) : (
                      <ChevronRight className="h-4 w-4" />
                    )}
                  </button>

                  {photoSectionOpen && (
                    <div className="mt-3 space-y-3 rounded-lg border border-[#E2E6EC] bg-[#FAFBFD] p-3">
                      <p className="text-xs leading-relaxed text-[#475569]">{t.photoHelper}</p>
                      <p className="text-[11px] text-[#64748B]">{t.photoCopyright}</p>

                      <input
                        ref={galleryInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/*"
                        onChange={handlePhotoChange}
                        className="hidden"
                      />
                      <input
                        ref={photoInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        capture="environment"
                        onChange={handlePhotoChange}
                        className="hidden"
                      />

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => galleryInputRef.current?.click()}
                          className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#DCE1E8] bg-white px-3.5 text-xs font-medium text-[#17202A] hover:border-[#0F5E4D] sm:flex-none"
                        >
                          <ImagePlus className="h-3.5 w-3.5 text-[#0F5E4D]" />
                          {uiLang === 'bn'
                            ? 'গ্যালারি / ফাইল'
                            : uiLang === 'ar'
                            ? 'اختيار صورة'
                            : 'Choose Image'}
                        </button>
                        <button
                          type="button"
                          onClick={() => photoInputRef.current?.click()}
                          className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#DCE1E8] bg-white px-3.5 text-xs font-medium text-[#17202A] hover:border-[#0F5E4D] sm:flex-none"
                        >
                          <Camera className="h-3.5 w-3.5 text-[#0F5E4D]" />
                          {uiLang === 'bn'
                            ? 'ক্যামেরায় তুলুন'
                            : uiLang === 'ar'
                            ? 'التقاط صورة'
                            : 'Take Photo'}
                        </button>
                        {photoDataUrl && (
                          <button
                            type="button"
                            disabled={photoBusy}
                            onClick={handleReadPhoto}
                            className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#0F5E4D] px-3.5 text-xs font-semibold text-white hover:bg-[#0B473A] disabled:opacity-50 sm:w-auto"
                          >
                            {photoBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Wand2 className="h-3.5 w-3.5" />
                            )}
                            {photoBusy ? t.readingPhoto : t.readPhoto}
                          </button>
                        )}
                      </div>

                      {photoDataUrl && (
                        <img
                          src={photoDataUrl}
                          alt="Selected textbook column"
                          className="max-h-36 rounded-lg border border-[#E2E6EC] object-contain"
                        />
                      )}

                      {photoError && (
                        <p className="rounded-lg border border-[#DC2626]/30 bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
                          {photoError}
                        </p>
                      )}

                      {photoBlurry && (
                        <p className="rounded-lg border border-[#D97706]/35 bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E]">
                          {t.blurryPhoto}
                        </p>
                      )}

                      {/* Mandatory Editable Review Gate */}
                      {extractedText && (
                        <div className="space-y-2 border-t border-[#E2E6EC] pt-2.5">
                          <label className="block text-xs font-medium text-[#475569]">
                            {t.reviewExtracted}
                          </label>
                          <textarea
                            rows={5}
                            dir="auto"
                            value={extractedText}
                            onChange={(e) => {
                              setExtractedText(e.target.value);
                              if (photoBlurry && e.target.value.replace(/\s+/g, '').length >= 40) {
                                setPhotoBlurry(false);
                              }
                            }}
                            className="w-full rounded-lg border border-[#DCE1E8] bg-white px-3 py-2 text-xs leading-relaxed focus:border-[#0F5E4D] focus:outline-none"
                          />
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                            <button
                              type="button"
                              disabled={aiBusy || !extractedText.trim()}
                              onClick={handleUsePhotoAsTopic}
                              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#DCE1E8] bg-white px-3 text-xs font-medium text-[#17202A] hover:border-[#0F5E4D] hover:text-[#0F5E4D] disabled:opacity-50"
                            >
                              {uiLang === 'bn'
                                ? '১. টেক্সট বক্সে নাও'
                                : uiLang === 'ar'
                                ? '١. استخدام كنص'
                                : '1. Extract text'}
                            </button>
                            <button
                              type="button"
                              disabled={aiBusy || !extractedText.trim()}
                              onClick={handleMakeFromPhotoText}
                              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[#0F5E4D] px-3 text-xs font-semibold text-white hover:bg-[#0B473A] disabled:opacity-50"
                            >
                              <Sparkles className="h-3.5 w-3.5" />
                              {uiLang === 'bn'
                                ? '২. নতুন প্রশ্ন'
                                : uiLang === 'ar'
                                ? '٢. أسئلة جديدة'
                                : '2. Ground questions'}
                            </button>
                            <button
                              type="button"
                              disabled={aiBusy || !extractedText.trim()}
                              onClick={handleRecreateFromPhoto}
                              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#0F5E4D]/40 bg-[#F0FDF9] px-3 text-xs font-semibold text-[#0F5E4D] hover:bg-[#CCFBF1] disabled:opacity-50"
                            >
                              {uiLang === 'bn'
                                ? '৩. হুবহু পেপার'
                                : uiLang === 'ar'
                                ? '٣. إعادة الورقة'
                                : '3. Recreate paper'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end border-t border-[#EEF1F5] pt-2">
                  <button
                    type="button"
                    onClick={() => setOpenBlock('review')}
                    className="text-xs font-medium text-[#0F5E4D] hover:underline"
                  >
                    {uiLang === 'bn'
                      ? 'নিজে প্রশ্ন যোগ / যাচাই করুন →'
                      : uiLang === 'ar'
                      ? 'إضافة أو مراجعة الأسئلة يدويًا ←'
                      : 'Add or review questions manually →'}
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* BLOCK 3: REVIEW & EASY EDIT */}
          <section className="overflow-hidden rounded-xl border border-[#DCE1E8] bg-white">
            <button
              type="button"
              onClick={() => handleClickBlock('review')}
              className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-start transition-colors hover:bg-[#FAFBFD]"
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#17202A]">{t.reviewTitle}</div>
                <div className="mt-0.5 truncate text-xs text-[#64748B]">{blockSummaries.review}</div>
              </div>
              {openBlock === 'review' ? (
                <ChevronDown className="h-4 w-4 shrink-0 text-[#5B6575]" />
              ) : (
                <ChevronRight className="h-4 w-4 shrink-0 text-[#5B6575]" />
              )}
            </button>

            {openBlock === 'review' && (
              <div className="space-y-3 border-t border-[#EEF1F5] px-4 py-4">
                {showGuideTip && (
                  <p className="rounded-lg bg-[#F0FDF9] px-3 py-2 text-xs leading-relaxed text-[#0F5E4D]">
                    {blockGuides.review}
                  </p>
                )}

                {activePaper.questions.length > 0 && (() => {
                  const qr = evaluatePaperQuality(activePaper);
                  const checkLabel = (id: (typeof qr.items)[number]['id']) => {
                    if (uiLang === 'bn') {
                      if (id === 'count') return 'প্রশ্ন';
                      if (id === 'marks') return 'নম্বর';
                      if (id === 'duplicates') return 'ডুপ্লিকেট';
                      if (id === 'answers') return 'উত্তরহীন MCQ';
                      if (id === 'incompleteOptions') return 'অপূর্ণ অপশন';
                      if (id === 'incompleteParts') return 'অপূর্ণ CQ';
                      if (id === 'missingBlanks') return 'শূন্যস্থান নেই';
                      if (id === 'malformedTables') return 'টেবিল ত্রুটি';
                      if (id === 'optionalRules') return 'বিকল্প নিয়ম';
                      return 'ফাঁকা প্রশ্ন';
                    }
                    if (uiLang === 'ar') {
                      if (id === 'count') return 'الأسئلة';
                      if (id === 'marks') return 'الدرجات';
                      if (id === 'duplicates') return 'مكرر';
                      if (id === 'answers') return 'بدون إجابة';
                      if (id === 'incompleteOptions') return 'خيارات ناقصة';
                      if (id === 'incompleteParts') return 'أجزاء CQ ناقصة';
                      if (id === 'missingBlanks') return 'بدون فراغ';
                      if (id === 'malformedTables') return 'خطأ جدول';
                      if (id === 'optionalRules') return 'قاعدة اختيار';
                      return 'نص فارغ';
                    }
                    if (id === 'count') return 'Questions';
                    if (id === 'marks') return 'Marks';
                    if (id === 'duplicates') return 'Duplicates';
                    if (id === 'answers') return 'Missing key';
                    if (id === 'incompleteOptions') return 'Bad options';
                    if (id === 'incompleteParts') return 'CQ parts';
                    if (id === 'missingBlanks') return 'Missing blank';
                    if (id === 'malformedTables') return 'Table rows';
                    if (id === 'optionalRules') return 'Choice rule';
                    return 'Blank';
                  };
                  return (
                    <div className="rounded-lg border border-[#DCE1E8] bg-[#FAFBFD] px-3 py-2.5 text-[11.5px]">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                        {qr.items.map((item) => (
                          <span
                            key={item.id}
                            className={`inline-flex items-center gap-1 font-medium ${
                              item.status === 'pass'
                                ? 'text-[#0F5E4D]'
                                : item.status === 'warn'
                                ? 'text-[#92400E]'
                                : 'text-[#64748B]'
                            }`}
                          >
                            <span aria-hidden="true">
                              {item.status === 'pass' ? '✓' : item.status === 'warn' ? '!' : '·'}
                            </span>
                            <span>{checkLabel(item.id)}:</span>
                            <span className="font-mono tabular-nums">{item.detail}</span>
                          </span>
                        ))}
                      </div>
                      {qr.issues.length > 0 && (
                        <ul className="mt-2 space-y-0.5 border-t border-[#E5E9F0] pt-1.5 text-[11px] text-[#92400E]">
                          {qr.issues.slice(0, 4).map((iss, i) => (
                            <li key={`${iss.checkId}-${i}`}>· {iss.message}</li>
                          ))}
                          {qr.issues.length > 4 && (
                            <li className="text-[#64748B]">+ {qr.issues.length - 4} more issue(s)</li>
                          )}
                        </ul>
                      )}
                      <p className="mt-1 text-[11px] text-[#64748B]">
                        {uiLang === 'bn'
                          ? 'স্বয়ংক্রিয় গঠনগত যাচাই — প্রিন্টের আগে নিজে প্রশ্ন ও উত্তর মিলিয়ে নিন।'
                          : uiLang === 'ar'
                          ? 'فحوصات تلقائية للشكل فقط — يُرجى مراجعة الأسئلة والإجابات قبل الطباعة.'
                          : 'Automated structure checks only — review questions and answers before printing.'}
                      </p>
                    </div>
                  );
                })()}

                {activePaper.questions.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#FAFBFD] px-4 py-6 text-center text-xs leading-relaxed text-[#64748B]">
                    {t.emptyQuestions}
                  </div>
                ) : (() => {
                  const matchesFilter = (kind: QuestionKind) => {
                    if (reviewFilter === 'all') return true;
                    if (reviewFilter === 'other') return !['mcq', 'short', 'fill', 'cq'].includes(kind);
                    return kind === reviewFilter;
                  };
                  const visibleEntries = activePaper.questions
                    .map((q, idx) => ({ q, idx }))
                    .filter(({ q }) => matchesFilter(q.kind));
                  const allCollapsed =
                    activePaper.questions.length > 0 &&
                    activePaper.questions.every((q) => collapsedIds.has(q.id));
                  const hasMcq = activePaper.questions.some((q) => q.kind === 'mcq');

                  return (
                    <div className="space-y-3">
                      {activePaper.questions.length > 2 && (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          {activePaper.questions.length > 4 ? (
                            <div className="inline-flex flex-wrap gap-1 rounded-lg bg-[#F1F4F9] p-0.5">
                              {(['all', 'mcq', 'short', 'fill', 'cq', 'other'] as const).map((f) => (
                                <button
                                  key={f}
                                  type="button"
                                  onClick={() => setReviewFilter(f)}
                                  className={`rounded-md px-2 py-1 font-medium transition-colors ${
                                    reviewFilter === f
                                      ? 'bg-white text-[#17202A] shadow-xs'
                                      : 'text-[#5B6575] hover:text-[#17202A]'
                                  }`}
                                >
                                  {f === 'all'
                                    ? uiLang === 'bn' ? 'সব' : uiLang === 'ar' ? 'الكل' : 'All'
                                    : f === 'other'
                                    ? uiLang === 'bn' ? 'অন্যান্য' : uiLang === 'ar' ? 'أخرى' : 'Other'
                                    : f.toUpperCase()}
                                </button>
                              ))}
                            </div>
                          ) : (
                            <span className="text-[#64748B]">
                              {activePaper.questions.length}{' '}
                              {uiLang === 'bn' ? 'টি ব্লক' : uiLang === 'ar' ? 'عناصر' : 'blocks'}
                            </span>
                          )}
                          <div className="flex items-center gap-2">
                            {hasMcq && (
                              <button
                                type="button"
                                onClick={handleShuffleMcqOptions}
                                className="inline-flex items-center gap-1 font-medium text-[#0F5E4D] hover:underline"
                              >
                                <Shuffle className="h-3 w-3" />
                                {uiLang === 'bn' ? 'শাফল MCQ' : uiLang === 'ar' ? 'خلط الخيارات' : 'Shuffle MCQ'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setCollapsedIds(
                                  allCollapsed ? new Set() : new Set(activePaper.questions.map((q) => q.id))
                                )
                              }
                              className="inline-flex items-center gap-1 font-medium text-[#0F5E4D] hover:underline"
                            >
                              {allCollapsed ? (
                                <>
                                  <ChevronsUpDown className="h-3.5 w-3.5" />
                                  {uiLang === 'bn' ? 'সব খুলুন' : uiLang === 'ar' ? 'توسيع الكل' : 'Expand all'}
                                </>
                              ) : (
                                <>
                                  <ChevronsDownUp className="h-3.5 w-3.5" />
                                  {uiLang === 'bn' ? 'সব ছোট করুন' : uiLang === 'ar' ? 'طي الكل' : 'Collapse all'}
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      )}

                      {visibleEntries.map(({ q, idx }) => {
                        const qLang = q.lang || paperLang;
                        const isSymbolsOpen = symbolsOpenFor === q.id;
                        const isCollapsed = collapsedIds.has(q.id);
                        const missingMcqAnswer =
                          q.kind === 'mcq' &&
                          (typeof q.answerIndex !== 'number' ||
                            q.answerIndex < 0 ||
                            q.answerIndex >= (q.options?.length ?? 0));
                        return (
                          <div
                            key={q.id}
                            onFocusCapture={(e) => {
                              const el = e.target;
                              if (
                                el instanceof HTMLTextAreaElement ||
                                (el instanceof HTMLInputElement &&
                                  (el.type === 'text' || el.type === 'search' || !el.type))
                              ) {
                                handleTrackFocus(
                                  { currentTarget: el } as FocusEvent<HTMLInputElement | HTMLTextAreaElement>,
                                  q.id
                                );
                              }
                            }}
                            className={`rounded-lg border p-3 ${
                              missingMcqAnswer
                                ? 'border-[#D97706]/50 bg-[#FFFBEB]/40'
                                : 'border-[#E2E6EC] bg-[#FAFBFD]'
                            }`}
                          >
                            <div className={`flex items-center justify-between gap-2 ${isCollapsed ? '' : 'mb-2'}`}>
                              <button
                                type="button"
                                onClick={() => toggleCollapseCard(q.id)}
                                className="flex min-w-0 flex-1 items-center gap-1.5 text-start text-xs font-semibold text-[#17202A]"
                              >
                                {isCollapsed ? (
                                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#64748B]" />
                                ) : (
                                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#64748B]" />
                                )}
                                <span className="shrink-0">
                                  #{idx + 1} · {q.kind.toUpperCase()}
                                </span>
                                {missingMcqAnswer && (
                                  <span className="shrink-0 font-medium text-[#92400E]">
                                    · {uiLang === 'bn' ? 'উত্তর বাছুন' : uiLang === 'ar' ? 'اختر الإجابة' : 'Pick answer'}
                                  </span>
                                )}
                                {isCollapsed && (
                                  <span className="truncate font-normal text-[#64748B]">
                                    — {q.passageTitle || q.text || '(empty)'}
                                  </span>
                                )}
                              </button>
                              <div className="flex shrink-0 items-center gap-1">
                                {q.kind !== 'section' && q.kind !== 'cq' && q.kind !== 'passage' && (
                                  <input
                                    type="number"
                                    min={1}
                                    max={50}
                                    aria-label="Marks"
                                    value={q.marks}
                                    onChange={(e) =>
                                      updateQuestion(q.id, {
                                        marks: Math.max(0, Number(e.target.value) || 0),
                                      })
                                    }
                                    className="w-12 rounded border border-[#DCE1E8] bg-white px-1.5 py-0.5 text-center font-mono text-xs tabular-nums"
                                  />
                                )}
                                {q.kind === 'cq' && (
                                  <span className="font-mono text-xs text-[#64748B] tabular-nums">
                                    {calculateQuestionMarks(q)}m
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => moveQuestion(idx, -1)}
                                  disabled={idx === 0}
                                  aria-label="Move up"
                                  className="rounded p-1 text-[#64748B] hover:bg-white disabled:opacity-30"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => moveQuestion(idx, 1)}
                                  disabled={idx === activePaper.questions.length - 1}
                                  aria-label="Move down"
                                  className="rounded p-1 text-[#64748B] hover:bg-white disabled:opacity-30"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => duplicateQuestion(idx)}
                                  title={uiLang === 'bn' ? 'কপি করুন' : uiLang === 'ar' ? 'نسخ' : 'Duplicate'}
                                  aria-label="Duplicate question"
                                  className="rounded p-1 text-[#64748B] hover:bg-white hover:text-[#0F5E4D]"
                                >
                                  <Copy className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removeQuestion(q.id)}
                                  aria-label="Delete question"
                                  className="rounded p-1 text-[#94A3B8] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            {!isCollapsed && (
                              <>
                                <textarea
                                  rows={q.kind === 'cq' ? 3 : 2}
                                  dir={qLang === 'ar' ? 'rtl' : 'ltr'}
                                  data-qid={q.id}
                                  data-origin-key={`q:${q.id}`}
                                  onFocus={() => {
                                    setSelectedTarget({
                                      kind: q.kind === 'section' ? 'section' : 'question',
                                      questionId: q.id,
                                    });
                                  }}
                                  value={q.text}
                                  onChange={(e) => updateQuestion(q.id, { text: e.target.value })}
                                  className="w-full rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-2 text-sm leading-relaxed focus:border-[#0F5E4D] focus:outline-none"
                                />

                                {/* MCQ options with clear flagged correct answer (§5.5 Trust Guardrail) */}
                                {q.kind === 'mcq' && q.options && (
                                  <div className="mt-2 space-y-1.5">
                                    {q.options.map((opt, optIdx) => {
                                      const isAns = typeof q.answerIndex === 'number' && q.answerIndex === optIdx;
                                      return (
                                        <div key={optIdx} className="flex items-center gap-2">
                                          <button
                                            type="button"
                                            onClick={() => updateQuestion(q.id, { answerIndex: optIdx })}
                                            title={t.checkMcqHint}
                                            aria-pressed={isAns}
                                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border text-xs font-semibold transition-colors ${
                                              isAns
                                                ? 'border-[#0F5E4D] bg-[#0F5E4D] text-white'
                                                : 'border-[#DCE1E8] bg-white text-[#475569] hover:border-[#0F5E4D]'
                                            }`}
                                          >
                                            {isAns ? <Check className="h-3.5 w-3.5" /> : formatOptionLabel(optIdx, qLang).replace(/[()]/g, '')}
                                          </button>
                                          <input
                                            type="text"
                                            dir={qLang === 'ar' ? 'rtl' : 'ltr'}
                                            data-origin-key={`opt:${q.id}:${optIdx}`}
                                            onFocus={() =>
                                              setSelectedTarget({
                                                kind: 'option',
                                                questionId: q.id,
                                                optionIndex: optIdx,
                                              })
                                            }
                                            value={opt}
                                            onChange={(e) => {
                                              const nextOpts = [...(q.options ?? [])];
                                              nextOpts[optIdx] = e.target.value;
                                              updateQuestion(q.id, { options: nextOpts });
                                            }}
                                            className={`flex-1 rounded-md border px-2.5 py-1 text-xs focus:border-[#0F5E4D] focus:outline-none ${
                                              isAns
                                                ? 'border-[#0F5E4D]/50 bg-[#F0FDF9] font-medium text-[#17202A]'
                                                : 'border-[#DCE1E8] bg-white'
                                            }`}
                                          />
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}

                                {/* Rich inline editors for every question type */}
                                <GuidedQuestionFields
                                  q={q}
                                  qLang={qLang}
                                  uiLang={uiLang}
                                  onUpdate={(patch) => updateQuestion(q.id, patch)}
                                />

                                {/* Contextual per-question AI actions (hide on section/drawing) */}
                                {q.kind !== 'section' && q.kind !== 'drawing' && (
                                  <div className="mt-1.5 flex items-center gap-2">
                                    <QuestionAIActions
                                      paper={activePaper}
                                      question={q}
                                      qLang={qLang}
                                      uiLang={uiLang}
                                      paperPurpose={paperPurpose}
                                      aiSettings={aiSettings}
                                      onApplyPatch={(patch) => updateQuestion(q.id, patch)}
                                      onOpenAISettings={() => onOpenSettings('ai')}
                                    />
                                  </div>
                                )}

                                {/* Optional tucked Math / Arabic helper */}
                                <div className="mt-2">
                                  <button
                                    type="button"
                                    onClick={() => setSymbolsOpenFor(isSymbolsOpen ? null : q.id)}
                                    className="text-[11px] font-medium text-[#5B6575] hover:text-[#0F5E4D]"
                                  >
                                    {isSymbolsOpen ? '▾ ' : '▸ '}
                                    {t.mathSymbols}
                                  </button>
                                  {isSymbolsOpen && (
                                    <div className="mt-1.5 flex flex-wrap gap-1">
                                      {(qLang === 'ar' ? ARABIC_HARAKAT : MATH_SYMBOLS.map((m) => m.label)).map(
                                        (lbl, symIdx) => {
                                          const token = qLang === 'ar' ? lbl : MATH_SYMBOLS[symIdx].insert;
                                          return (
                                            <button
                                              key={lbl}
                                              type="button"
                                              onClick={() =>
                                                insertSymbol(token, q.id, q.text, (v) =>
                                                  updateQuestion(q.id, { text: v })
                                                )
                                              }
                                              className="min-h-[34px] rounded border border-[#DCE1E8] bg-white px-2.5 py-0.5 text-xs hover:border-[#0F5E4D]"
                                            >
                                              {lbl}
                                            </button>
                                          );
                                        }
                                      )}
                                    </div>
                                  )}
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}

                {/* Expanded question add — all 28 authentic PDF question types */}
                <div className="border-t border-[#EEF1F5] pt-3">
                  <div className="mb-1.5 text-xs font-medium text-[#475569]">{t.addSingle}</div>
                  <QuestionTemplatePicker
                    uiLang={uiLang}
                    onSelectTemplate={addFromTemplate}
                  />
                </div>

                {activePaper.questions.length > 0 && (
                  <div className="flex items-center justify-end border-t border-[#EEF1F5] pt-3">
                    <button
                      type="button"
                      onClick={() => setOpenBlock('export')}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0F5E4D] px-4 text-xs font-semibold text-white hover:bg-[#0B473A]"
                    >
                      {uiLang === 'bn'
                        ? 'পরবর্তী: প্রিন্ট ও ডাউনলোড →'
                        : uiLang === 'ar'
                        ? 'التالي: الطباعة والتنزيل ←'
                        : 'Next: Print & Download →'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* BLOCK 4: PRINT & DOWNLOAD */}
          <section className="overflow-hidden rounded-xl border border-[#DCE1E8] bg-white">
            <button
              type="button"
              onClick={() => handleClickBlock('export')}
              className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-start transition-colors hover:bg-[#FAFBFD]"
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#17202A]">{t.exportTitle}</div>
                <div className="mt-0.5 truncate text-xs text-[#64748B]">{blockSummaries.export}</div>
              </div>
              {openBlock === 'export' ? (
                <ChevronDown className="h-4 w-4 shrink-0 text-[#5B6575]" />
              ) : (
                <ChevronRight className="h-4 w-4 shrink-0 text-[#5B6575]" />
              )}
            </button>

            {openBlock === 'export' && (
              <div className="space-y-3 border-t border-[#EEF1F5] px-4 py-4">
                {showGuideTip && (
                  <p className="rounded-lg bg-[#F0FDF9] px-3 py-2 text-xs leading-relaxed text-[#0F5E4D]">
                    {blockGuides.export}
                  </p>
                )}

                <div className="grid grid-cols-1 gap-2.5">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F5E4D] px-4 text-sm font-semibold text-white hover:bg-[#0B473A]"
                  >
                    <Printer className="h-4 w-4" />
                    {t.printPdf}
                  </button>
                  <button
                    type="button"
                    disabled={exportingDocx}
                    onClick={handleDocxExport}
                    className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-[#DCE1E8] bg-white px-4 text-sm font-semibold text-[#17202A] hover:border-[#0F5E4D] disabled:opacity-50"
                  >
                    {exportingDocx ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <FileText className="h-4 w-4 text-[#0F5E4D]" />
                    )}
                    {t.downloadWord}
                  </button>
                  <button
                    type="button"
                    onClick={() => exportPaperToHtml(activePaper, schoolProfile.logoDataUrl)}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#DCE1E8] bg-white px-4 text-sm font-medium text-[#17202A] hover:border-[#0F5E4D]"
                  >
                    <FileCode2 className="h-4 w-4 text-[#0F5E4D]" />
                    {uiLang === 'bn'
                      ? 'শিক্ষার্থীর প্রশ্নপত্র (HTML)'
                      : uiLang === 'ar'
                      ? 'ورقة الطالب (HTML)'
                      : 'Student Paper (HTML)'}
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => exportPaperByMode(activePaper, 'answer-key')}
                      className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-[#0F5E4D]/35 bg-[#F0FDF9] px-3 text-xs font-semibold text-[#0F5E4D] hover:bg-[#CCFBF1]"
                    >
                      {uiLang === 'bn' ? 'উত্তরপত্র ও রুব্রিক' : uiLang === 'ar' ? 'مفتاح الحل' : 'Answer Key'}
                    </button>
                    <button
                      type="button"
                      onClick={() => exportPaperByMode(activePaper, 'blueprint')}
                      className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-[#DCE1E8] bg-white px-3 text-xs font-medium text-[#334155] hover:border-[#0F5E4D]"
                    >
                      {uiLang === 'bn' ? 'পরীক্ষার ব্লুপ্রিন্ট' : uiLang === 'ar' ? 'مخطط الامتحان' : 'Exam Blueprint'}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onDuplicateAsSetB();
                      flash(
                        uiLang === 'bn'
                          ? 'শাফল করা অপশনসহ সেট খ তৈরি হয়েছে'
                          : uiLang === 'ar'
                          ? 'تم إنشاء نموذج ب بترتيب خيارات مختلف'
                          : 'Set B created with shuffled options'
                      );
                    }}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#DCE1E8] bg-[#FAFBFD] px-4 text-sm font-medium text-[#17202A] hover:border-[#0F5E4D]"
                  >
                    <Shuffle className="h-4 w-4 text-[#0F5E4D]" />
                    {t.makeSetB}
                  </button>
                </div>

                <div className="space-y-2 border-t border-[#EEF1F5] pt-3">
                  <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[#334155]">
                    <input
                      type="checkbox"
                      checked={activePaper.settings.showAnswerKeyPage}
                      onChange={(e) => updateSettings({ showAnswerKeyPage: e.target.checked })}
                      className="accent-[#0F5E4D]"
                    />
                    {t.includeAnswerKey}
                  </label>
                  <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[#334155]">
                    <input
                      type="checkbox"
                      checked={Boolean(activePaper.settings.twoUpLandscape)}
                      onChange={(e) => updateSettings({ twoUpLandscape: e.target.checked })}
                      className="accent-[#0F5E4D]"
                    />
                    {t.twoUpLabel}
                  </label>
                </div>

                <button
                  type="button"
                  onClick={() => setShowIosGuide((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5B6575] hover:text-[#0F5E4D]"
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                  {t.iphoneTip}
                </button>
                {showIosGuide && (
                  <p className="rounded-lg bg-[#F8FAFC] px-3 py-2 text-xs leading-relaxed text-[#475569]">
                    {uiLang === 'bn' ? (
                      <>
                        আইফোন সাফারিতে: <strong>প্রিন্ট</strong> ট্যাপ করুন, প্রিভিউ ছবিতে দুই আঙুলে জুম করে পুরো পাতা খুলুন, তারপর Share আইকনে চাপ দিয়ে <strong>Save to Files</strong> বাছুন।
                      </>
                    ) : uiLang === 'ar' ? (
                      <>
                        على Safari في iPhone: اضغط <strong>طباعة</strong>، كبّر المعاينة بإصبعين، ثم اضغط مشاركة واختر <strong>حفظ في الملفات</strong>.
                      </>
                    ) : (
                      <>
                        On iPhone Safari: tap <strong>Print</strong>, pinch out on the paper preview to open it full screen, then tap the Share icon and choose <strong>Save to Files</strong>.
                      </>
                    )}
                  </p>
                )}
              </div>
            )}
          </section>

          {/* COLLAPSED ADVANCED OPTIONS DRAWER */}
          <section className="overflow-hidden rounded-xl border border-[#DCE1E8] bg-white">
            <button
              type="button"
              onClick={() => setAdvancedOpen((v) => !v)}
              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-start hover:bg-[#FAFBFD]"
            >
              <div className="flex items-center gap-2.5">
                <SlidersHorizontal className="h-4 w-4 text-[#5B6575]" />
                <div>
                  <div className="text-xs font-semibold text-[#17202A]">{t.advancedTitle}</div>
                  <div className="text-[11px] text-[#64748B]">{t.advancedDesc}</div>
                </div>
              </div>
              {advancedOpen ? (
                <ChevronDown className="h-4 w-4 shrink-0 text-[#5B6575]" />
              ) : (
                <ChevronRight className="h-4 w-4 shrink-0 text-[#5B6575]" />
              )}
            </button>

            {advancedOpen && (
              <div className="space-y-4 border-t border-[#EEF1F5] px-4 py-4 text-xs">
                {/* Layout */}
                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="font-medium text-[#475569]">
                      {uiLang === 'bn' ? 'কাগজের আকার' : uiLang === 'ar' ? 'حجم الورقة' : 'Paper size'}
                    </span>
                    <select
                      value={activePaper.settings.size}
                      onChange={(e) => updateSettings({ size: e.target.value as PaperSize })}
                      className="w-full rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1.5"
                    >
                      {(Object.keys(PAPER_SIZES_MM) as PaperSize[]).map((sz) => (
                        <option key={sz} value={sz}>
                          {PAPER_SIZES_MM[sz].label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="font-medium text-[#475569]">
                      {uiLang === 'bn' ? 'কাগজের দিক' : uiLang === 'ar' ? 'الاتجاه' : 'Orientation'}
                    </span>
                    <select
                      value={activePaper.settings.orientation || 'portrait'}
                      onChange={(e) =>
                        updateSettings({ orientation: e.target.value as PaperOrientation })
                      }
                      className="w-full rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1.5"
                    >
                      <option value="portrait">
                        {uiLang === 'bn' ? 'লম্বালম্বি (Portrait)' : uiLang === 'ar' ? 'عمودي' : 'Portrait'}
                      </option>
                      <option value="landscape">
                        {uiLang === 'bn' ? 'আড়াআড়ি (Landscape)' : uiLang === 'ar' ? 'أفقي' : 'Landscape'}
                      </option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="font-medium text-[#475569]">
                      {uiLang === 'bn' ? 'কলাম' : uiLang === 'ar' ? 'الأعمدة' : 'Columns'}
                    </span>
                    <select
                      value={activePaper.settings.columns}
                      onChange={(e) =>
                        updateSettings({ columns: Number(e.target.value) === 2 ? 2 : 1 })
                      }
                      className="w-full rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1.5"
                    >
                      <option value={1}>
                        {uiLang === 'bn' ? '১ কলাম' : uiLang === 'ar' ? 'عمود واحد' : '1 column'}
                      </option>
                      <option value={2}>
                        {uiLang === 'bn' ? '২ কলাম' : uiLang === 'ar' ? 'عمودان' : '2 columns'}
                      </option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="font-medium text-[#475569]">
                      {uiLang === 'bn' ? 'শিরোনামের ধরন' : uiLang === 'ar' ? 'نمط الترويسة' : 'Header style'}
                    </span>
                    <select
                      value={activePaper.settings.headerTemplate}
                      onChange={(e) =>
                        updateSettings({ headerTemplate: e.target.value as HeaderTemplate })
                      }
                      className="w-full rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1.5"
                    >
                      <option value="madrasa">
                        {uiLang === 'bn' ? 'মাদ্রাসা (মাঝখানে)' : uiLang === 'ar' ? 'مدرسة (وسط)' : 'Madrasa Centered'}
                      </option>
                      <option value="classic">
                        {uiLang === 'bn' ? 'ক্লাসিক' : uiLang === 'ar' ? 'كلاسيكي' : 'Classic'}
                      </option>
                      <option value="boxed">
                        {uiLang === 'bn' ? 'বক্স করা' : uiLang === 'ar' ? 'مؤطّر' : 'Boxed'}
                      </option>
                      <option value="minimal">
                        {uiLang === 'bn' ? 'সাধারণ' : uiLang === 'ar' ? 'بسيط' : 'Minimal'}
                      </option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="font-medium text-[#475569]">
                      {uiLang === 'bn' ? 'ফন্টের আকার (pt)' : uiLang === 'ar' ? 'حجم الخط (pt)' : 'Font size (pt)'}
                    </span>
                    <input
                      type="number"
                      min={8}
                      max={16}
                      step={0.5}
                      value={activePaper.settings.fontSizePt}
                      onChange={(e) =>
                        updateSettings({
                          fontSizePt: Math.max(8, Math.min(16, Number(e.target.value) || 11)),
                        })
                      }
                      className="w-full rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1.5 font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-medium text-[#475569]">
                      {uiLang === 'bn' ? 'মার্জিন (mm)' : uiLang === 'ar' ? 'الهوامش (mm)' : 'Margin (mm)'}
                    </span>
                    <input
                      type="number"
                      min={6}
                      max={28}
                      value={activePaper.settings.marginMm}
                      onChange={(e) =>
                        updateSettings({
                          marginMm: Math.max(6, Math.min(28, Number(e.target.value) || 14)),
                        })
                      }
                      className="w-full rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1.5 font-mono"
                    />
                  </label>
                </div>

                <div className="space-y-2 border-t border-[#EEF1F5] pt-3">
                  <label className="flex cursor-pointer items-start gap-2.5 text-[#334155]">
                    <input
                      type="checkbox"
                      checked={useLocal}
                      onChange={(e) => updateSettings({ useLocalDigits: e.target.checked })}
                      className="mt-0.5 accent-[#0F5E4D]"
                    />
                    <span>
                      <span className="block font-medium">{t.localDigits}</span>
                      <span className="block text-[11px] text-[#64748B]">{t.localDigitsHint}</span>
                    </span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2.5 text-[#334155]">
                    <input
                      type="checkbox"
                      checked={activePaper.settings.columnRule !== false}
                      onChange={(e) => updateSettings({ columnRule: e.target.checked })}
                      className="accent-[#0F5E4D]"
                    />
                    {uiLang === 'bn'
                      ? '২ কলামের মাঝে দাগ দেখাও'
                      : uiLang === 'ar'
                      ? 'إظهار خط فاصل بين العمودين'
                      : 'Show vertical divider line between 2 columns'}
                  </label>
                  <label className="flex cursor-pointer items-center gap-2.5 text-[#334155]">
                    <input
                      type="checkbox"
                      checked={Boolean(activePaper.settings.restartNumbering)}
                      onChange={(e) => updateSettings({ restartNumbering: e.target.checked })}
                      className="accent-[#0F5E4D]"
                    />
                    {uiLang === 'bn'
                      ? 'প্রতি বিভাগে নম্বর ১ থেকে শুরু করো'
                      : uiLang === 'ar'
                      ? 'إعادة الترقيم في كل قسم'
                      : 'Restart numbering at each section'}
                  </label>
                </div>

                {/* Saved papers & tools */}
                <div className="space-y-2 border-t border-[#EEF1F5] pt-3">
                  <div className="flex items-center gap-2">
                    <select
                      value={activePaper.id}
                      onChange={(e) => onSelectPaper(e.target.value)}
                      className="flex-1 rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1.5"
                    >
                      {papers.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={onCreateNewPaper}
                      className="rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1.5 font-medium hover:border-[#0F5E4D]"
                    >
                      + {uiLang === 'bn' ? 'নতুন' : uiLang === 'ar' ? 'جديد' : 'New'}
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={onOpenPatterns}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE1E8] bg-white px-3 py-1.5 font-medium hover:border-[#0F5E4D]"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      {uiLang === 'bn' ? 'প্যাটার্ন' : uiLang === 'ar' ? 'النماذج' : 'Patterns'}
                    </button>
                    <button
                      type="button"
                      onClick={onOpenBank}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE1E8] bg-white px-3 py-1.5 font-medium hover:border-[#0F5E4D]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {uiLang === 'bn' ? 'প্রশ্ন ব্যাংক' : uiLang === 'ar' ? 'بنك الأسئلة' : 'Question Bank'}
                    </button>
                    <button
                      type="button"
                      onClick={() => exportPaperToJson(activePaper)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE1E8] bg-white px-3 py-1.5 font-medium hover:border-[#0F5E4D]"
                    >
                      <FileJson className="h-3.5 w-3.5" />
                      {uiLang === 'bn' ? 'JSON ব্যাকআপ' : uiLang === 'ar' ? 'نسخة JSON' : 'Backup JSON'}
                    </button>
                    <input
                      ref={importRef}
                      type="file"
                      accept="application/json,.json"
                      onChange={handleImportJson}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => importRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE1E8] bg-white px-3 py-1.5 font-medium hover:border-[#0F5E4D]"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      {uiLang === 'bn' ? 'JSON খুলুন' : uiLang === 'ar' ? 'فتح JSON' : 'Load JSON'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenSettings('ai')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE1E8] bg-white px-3 py-1.5 font-medium hover:border-[#0F5E4D]"
                    >
                      <Settings2 className="h-3.5 w-3.5" />
                      {uiLang === 'bn'
                        ? 'AI ও ফন্ট সেটিংস'
                        : uiLang === 'ar'
                        ? 'إعدادات AI والخطوط'
                        : 'AI & Fonts Settings'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN: Sticky Live White Printable Paper Preview */}
        <div
          className={`print-show lg:col-span-7 lg:sticky lg:top-[4.75rem] ${
            mobilePane === 'build' ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className="no-print mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5B6575]">
            <div>
              <span className="font-medium text-[#17202A]">{t.livePreview}</span>
              <span className="ms-2 hidden text-[11px] text-[#64748B] sm:inline">
                {t.previewHint}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono tabular-nums">
                {activePaper.settings.size} · {toLocalDigits(totalMarks, paperLang, useLocal)} {t.totalMarks}
              </span>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1 rounded-md bg-[#0F5E4D] px-2.5 py-1 text-[11px] font-semibold text-white lg:hidden"
              >
                <Printer className="h-3 w-3" />
                {uiLang === 'bn' ? 'প্রিন্ট' : uiLang === 'ar' ? 'طباعة' : 'Print'}
              </button>
            </div>
          </div>
          <ZoomablePaperFrame
            paper={activePaper}
            uiLang={uiLang}
            pageCountOverride={previewPageCount}
            canUndo={canUndo}
            onUndo={onUndo}
            canRedo={canRedo}
            onRedo={onRedo}
            onUpdateSettings={updateSettings}
            onApplyPaper={(next) => onUpdatePaper(next, true)}
            onNotify={flash}
            onOpenCommands={() => setCommandMenuOpen(true)}
          >
            <PaperPreview
              paper={activePaper}
              schoolProfile={schoolProfile}
              showInlineAnswers={false}
              includeAnswerKeyPage={activePaper.settings.showAnswerKeyPage}
              compactScale={false}
              interactive
              selectedTarget={selectedTarget}
              onSelectTarget={focusOriginField}
              onInlineUpdatePaper={(next) => onUpdatePaper(next, true)}
              onInlineMoveQuestion={handleInlineMoveQuestion}
              onInlineReorderQuestion={handleInlineReorderQuestion}
              onInlineDeleteQuestion={removeQuestion}
              onInlineAddQuestion={(kind) => addSingleQuestion(kind)}
              onInlineInsertQuestionAt={(idx, kind) => addSingleQuestion(kind, idx)}
              onPageCountChange={setPreviewPageCount}
              onOpenSetupWizard={onOpenSetupWizard}
            />
          </ZoomablePaperFrame>
        </div>
      </div>

      <QuickCommandMenu
        open={commandMenuOpen}
        onClose={() => setCommandMenuOpen(false)}
        uiLang={uiLang}
        commands={buildEditorCommands({
          addQuestion: (kind) => addSingleQuestion(kind),
          setColumns: (cols) => updateSettings({ columns: cols }),
          setSpacing: (lineSpacing, questionGapPx) =>
            updateSettings({ lineSpacing, questionGapPx }),
          onUndo: canUndo ? onUndo : undefined,
          onRedo: canRedo ? onRedo : undefined,
          onPrint: () => window.print(),
          onExportJson: () => exportPaperToJson(activePaper),
        })}
      />
      {/* Phone-first sticky bottom action bar (360px thumb reach) */}
      <nav
        aria-label={uiLang === 'bn' ? 'মোবাইল দ্রুত অ্যাকশন' : 'Mobile quick actions'}
        className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-[var(--rd-border)] bg-[var(--rd-surface)] shadow-[0_-2px_10px_rgba(15,23,42,0.06)] lg:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <div className="grid grid-cols-4 gap-0.5 px-1.5 py-1">
          <button
            type="button"
            onClick={() => {
              setMobilePane('build');
              setOpenBlock('review');
              leftColumnRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            className={`flex min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-medium transition-colors ${
              mobilePane === 'build' && openBlock === 'review'
                ? 'bg-[var(--rd-accent-soft)] text-[var(--rd-accent)]'
                : 'text-[var(--rd-text-soft)]'
            }`}
          >
            <Plus className="h-4 w-4" />
            <span>{uiLang === 'bn' ? 'প্রশ্ন' : uiLang === 'ar' ? 'إضافة' : 'Add'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (onOpenAI) {
                onOpenAI('photo');
              } else {
                setMobilePane('build');
                setOpenBlock('ai');
              }
            }}
            className="flex min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-medium text-[var(--rd-text-soft)] transition-colors hover:bg-[var(--rd-surface-hover)]"
          >
            <Camera className="h-4 w-4 text-[var(--rd-accent)]" />
            <span>{uiLang === 'bn' ? 'AI / ছবি' : uiLang === 'ar' ? 'صور / AI' : 'AI / Photo'}</span>
          </button>
          <button
            type="button"
            onClick={() => setMobilePane(mobilePane === 'preview' ? 'build' : 'preview')}
            className={`flex min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-medium transition-colors ${
              mobilePane === 'preview'
                ? 'bg-[var(--rd-accent-soft)] text-[var(--rd-accent)]'
                : 'text-[var(--rd-text-soft)]'
            }`}
          >
            <Eye className="h-4 w-4" />
            <span>
              {mobilePane === 'preview'
                ? uiLang === 'bn'
                  ? 'লিখুন'
                  : uiLang === 'ar'
                  ? 'تحرير'
                  : 'Edit'
                : uiLang === 'bn'
                ? 'প্রিভিউ'
                : uiLang === 'ar'
                ? 'معاينة'
                : 'Preview'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMobilePane('build');
              setOpenBlock('export');
              leftColumnRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            className={`flex min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-medium transition-colors ${
              mobilePane === 'build' && openBlock === 'export'
                ? 'bg-[var(--rd-accent-soft)] text-[var(--rd-accent)]'
                : 'text-[var(--rd-text-soft)]'
            }`}
          >
            <Printer className="h-4 w-4" />
            <span>{uiLang === 'bn' ? 'প্রিন্ট' : uiLang === 'ar' ? 'طباعة' : 'Export'}</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
