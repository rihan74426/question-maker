import { ChangeEvent, FocusEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  BookOpen,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  Download,
  FileCode2,
  FileJson,
  FileText,
  GripVertical,
  HelpCircle,
  ListChecks,
  Loader2,
  Mic,
  MicOff,
  MoreHorizontal,
  PenLine,
  Plus,
  Printer,
  Redo2,
  RotateCcw,
  RotateCw,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import {
  AISettings,
  DrawingShapeId,
  GridMode,
  HeaderTemplate,
  McqColsOption,
  NumberingStyle,
  PAPER_SIZES_MM,
  PaperLang,
  PaperOrientation,
  PaperPurpose,
  PaperQuestion,
  PaperSize,
  PreviewTarget,
  QuestionKind,
  QuestionPaper,
  SchoolProfile,
  SubItemStyle,
  UILang,
  WordFontSettings,
} from '../types';
import { STRINGS } from '../i18n/strings';
import { applyLanguageDefaults, createFreshPaper } from '../data/patterns';
import { buildQuestionFromTemplate, QuestionTemplateId } from '../data/questionTemplates';
import {
  createId,
  formatSubItemLabel,
  getCQPartLabels,
  getKindLabel,
  toLocalDigits,
} from '../utils/numbering';
import { calculatePaperTotalMarks, calculateQuestionMarks } from '../utils/storage';
import { evaluatePaperQuality } from '../utils/quality';
import {
  AIProgressEvent,
  BuiltInAIStatus,
  FriendlyAIError,
  generateQuestionsJSON,
} from '../ai/client';
import { buildAIContext, classifyAIError } from '../ai/context';
import { exportPaperToHtml, exportPaperToJson, parsePaperJson } from '../export/html';
import { exportPaperByMode } from '../export/unifiedExport';
import { DRAWING_SHAPE_OPTIONS } from './DrawingShape';
import PaperPreview from './PaperPreview';
import ZoomablePaperFrame from './ZoomablePaperFrame';
import SaveStatusBadge from './SaveStatusBadge';
import { SaveStatus } from '../utils/idb';
import ExamBlueprintCard from './ExamBlueprintCard';
import AIProgressBanner, { AIProgressState } from './AIProgressBanner';
import AIReviewCard from './AIReviewCard';
import MobileQuestionSheet from './MobileQuestionSheet';
import MoveQuestionSheet from './MoveQuestionSheet';
import QuickCommandMenu from './QuickCommandMenu';
import AnchoredPopover from './AnchoredPopover';
import { buildEditorCommands } from '../commands/registry';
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
  setSectionRequiredCount,
  shufflePaperMcqOptions,
  updateQuestionById,
} from '../domain/paperEngine';
import QuestionTemplatePicker from './QuestionTemplatePicker';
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
  { label: '2⅓', insert: '$2\\frac{1}{3}$' },
  { label: '√x', insert: '$\\sqrt{x}$' },
  { label: 'x²', insert: '$x^{2}$' },
  { label: 'x₁', insert: '$x_{1}$' },
  { label: '(a+b)²', insert: '$(a+b)^{2}$' },
  { label: 'x=', insert: '$x = \\frac{-b \\pm \\sqrt{b^{2}-4ac}}{2a}$' },
  { label: 'π', insert: '$\\pi$' },
  { label: '±', insert: '$\\pm$' },
  { label: '×', insert: '$\\times$' },
  { label: '÷', insert: '$\\div$' },
  { label: '≤', insert: '$\\leq$' },
  { label: '≥', insert: '$\\geq$' },
  { label: '≠', insert: '$\\neq$' },
  { label: '°', insert: '°' },
  { label: '∠', insert: '$\\angle$' },
  { label: '△', insert: '$\\triangle$' },
  { label: '∑', insert: '$\\sum$' },
];

const ARABIC_HARAKAT = ['َ', 'ُ', 'ِ', 'ْ', 'ّ', 'ً', 'ٍ', 'ٌ', 'ٰ', 'ـ', 'ة', 'ء'];

const QUICK_ASK_CHIPS = [
  {
    label: 'ভগ্নাংশ MCQ+CQ',
    prompt: '৬ষ্ঠ শ্রেণি গণিত ভগ্নাংশ অধ্যায় থেকে ৫টি MCQ ও ১টি সৃজনশীল (CQ) প্রশ্ন দাও',
  },
  {
    label: 'Quadratic eq',
    prompt: 'Create 4 MCQs and 2 short questions on quadratic equations using LaTeX',
  },
  {
    label: 'Full paper',
    prompt: 'Create a complete 50-mark question paper with MCQ, short questions, and fill-in-the-blanks',
  },
  {
    label: 'বিজ্ঞান MCQ',
    prompt: '৭ম শ্রেণি বিজ্ঞান থেকে ৫টি বহুপদী সমাপ্তিসূচকসহ MCQ প্রশ্ন তৈরি করো',
  },
];

const QUICK_ADD_KINDS: QuestionKind[] = [
  'section',
  'mcq',
  'group',
  'cq',
  'passage',
  'grid',
  'table',
  'drawing',
  'short',
  'fill',
];

interface PaperEditorWorkspaceProps {
  uiLang: UILang;
  papers: QuestionPaper[];
  activePaper: QuestionPaper;
  schoolProfile: SchoolProfile;
  wordFonts: WordFontSettings;
  aiSettings: AISettings;
  builtInAi?: BuiltInAIStatus;
  canUndo: boolean;
  canRedo: boolean;
  aiWarnings: string[];
  onDismissAIWarnings: () => void;
  onUpdatePaper: (next: QuestionPaper, pushUndo?: boolean) => void;
  onSelectPaper: (id: string) => void;
  onCreateNewPaper: () => void;
  onDuplicateAsSetB: () => void;
  onDeletePaper: (id: string) => void;
  onImportPaper: (paper: QuestionPaper) => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenPatterns: () => void;
  onOpenBank: () => void;
  onOpenAI: () => void;
  onOpenAISettings: () => void;
  onInsertAIQuestions: (
    questions: PaperQuestion[],
    replace: boolean,
    warnings: string[],
    tx?: AITransaction
  ) => void;
  aiConflict?: AITransactionConflict | null;
  onResolveAIConflict?: (action: 'append' | 'replace' | 'dismiss') => void;
  onOpenTour: () => void;
  onSaveQuestionToBank: (q: PaperQuestion) => void;
  onSwitchToGuided?: () => void;
  onOpenSetupWizard?: () => void;
  saveStatus?: SaveStatus;
  onRetrySave?: () => void;
  onExportBackup?: () => void;
}

export default function PaperEditorWorkspace({
  uiLang,
  papers,
  activePaper,
  schoolProfile,
  wordFonts,
  aiSettings,
  canUndo,
  canRedo,
  aiWarnings,
  onDismissAIWarnings,
  onUpdatePaper,
  onSelectPaper,
  onCreateNewPaper,
  onDuplicateAsSetB,
  onDeletePaper,
  onImportPaper,
  onUndo,
  onRedo,
  onOpenPatterns,
  onOpenBank,
  onOpenAI,
  onOpenAISettings,
  onInsertAIQuestions,
  aiConflict,
  onResolveAIConflict,
  onOpenTour,
  onSaveQuestionToBank,
  onSwitchToGuided,
  onOpenSetupWizard,
  saveStatus,
  onRetrySave,
  onExportBackup,
}: PaperEditorWorkspaceProps) {
  const s = STRINGS[uiLang];
  const [paneMode, setPaneMode] = useState<'split' | 'edit' | 'preview'>('split');
  const [headerOpen, setHeaderOpen] = useState(false);
  const [confirmDeletePaper, setConfirmDeletePaper] = useState(false);
  const [showPaperSettings, setShowPaperSettings] = useState(false);
  const [showInlineAnswers, setShowInlineAnswers] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [exportingDocx, setExportingDocx] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [commandMenuOpen, setCommandMenuOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandMenuOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  const [focusedQId, setFocusedQId] = useState<string | null>(null);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());
  const [bulkOpenId, setBulkOpenId] = useState<string | null>(null);
  const [bulkText, setBulkText] = useState('');
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [quickPrompt, setQuickPrompt] = useState('');
  const [quickBusy, setQuickBusy] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [quickErrorNeedsKey, setQuickErrorNeedsKey] = useState(false);
  const [quickUndoReady, setQuickUndoReady] = useState(false);
  const [listening, setListening] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [selectedTarget, setSelectedTarget] = useState<PreviewTarget | null>(null);
  const [previewPageCount, setPreviewPageCount] = useState<number>(1);
  const [showTemplates, setShowTemplates] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportBtnRef = useRef<HTMLButtonElement>(null);
  const moreBtnRef = useRef<HTMLButtonElement>(null);
  const [showBlueprint, setShowBlueprint] = useState(false);
  const [showSymbols, setShowSymbols] = useState(false);
  const [showQualityDetails, setShowQualityDetails] = useState(false);
  const [showQuickAI, setShowQuickAI] = useState(false);
  const [aiProgress, setAIProgress] = useState<AIProgressState | null>(null);
  const [pendingAIReview, setPendingAIReview] = useState<{
    questions: PaperQuestion[];
    warnings: string[];
    tx: AITransaction;
  } | null>(null);
  const [mobileSheetQId, setMobileSheetQId] = useState<string | null>(null);
  const [moveSheetQId, setMoveSheetQId] = useState<string | null>(null);
  const [mobileDrawer, setMobileDrawer] = useState<null | 'add' | 'paper' | 'export'>(null);
  const quickAbortRef = useRef<AbortController | null>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const leftColumnRef = useRef<HTMLElement>(null);
  const lastEditableRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const pendingSubFocusIdRef = useRef<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const voiceSupported = useMemo(() => getSpeechRecognitionCtor() !== null, []);

  const totalMarks = useMemo(() => calculatePaperTotalMarks(activePaper), [activePaper]);
  const hasMarksMismatch =
    activePaper.fullMarks > 0 && Math.abs(totalMarks - activePaper.fullMarks) > 0.01;

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 2600);
  };

  const updateSettings = (patch: Partial<QuestionPaper['settings']>) => {
    onUpdatePaper({
      ...activePaper,
      updatedAt: new Date().toISOString(),
      settings: { ...activePaper.settings, ...patch },
    });
  };

  const handleConfirmClearPaper = () => {
    const fresh = createFreshPaper(activePaper.settings.paperLang, activePaper.id);
    onUpdatePaper(fresh, true);
    setSelectedTarget(null);
    setFocusedQId(null);
    setConfirmClear(false);
    flash(
      uiLang === 'bn'
        ? 'প্রশ্নপত্র পরিষ্কার করা হয়েছে (Undo দিয়ে ফিরে পাবেন)'
        : uiLang === 'ar'
        ? 'تم مسح الورقة (اضغط تراجع للاستعادة)'
        : 'Paper cleared (click Undo anytime to bring it back)'
    );
    onOpenSetupWizard?.();
  };

  const handleInlineMoveQuestion = (questionId: string, dir: -1 | 1) => {
    const next = moveQuestionById(activePaper, questionId, dir);
    if (next !== activePaper) onUpdatePaper(next, true);
  };

  const handleInlineReorderQuestion = (fromId: string, toId: string, position: 'before' | 'after') => {
    const next = reorderQuestionTo(activePaper, fromId, toId, position);
    if (next !== activePaper) onUpdatePaper(next, true);
  };

  const focusOriginField = (target: PreviewTarget | null) => {
    setSelectedTarget(target);
    if (!target) return;

    if (paneMode === 'preview') setPaneMode('split');

    if (target.kind === 'header') {
      setHeaderOpen(true);
    } else {
      setFocusedQId(target.questionId);
      setCollapsedIds((prev) => {
        if (!prev.has(target.questionId)) return prev;
        const next = new Set(prev);
        next.delete(target.questionId);
        return next;
      });
    }

    const key =
      target.kind === 'header' ? `header:${target.field}` : `q:${target.questionId}`;

    window.setTimeout(() => {
      const root = leftColumnRef.current ?? document;
      const el = root.querySelector<HTMLElement>(`[data-origin-key="${key}"]`);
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

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const collapseAll = () => {
    setCollapsedIds(new Set(activePaper.questions.map((q) => q.id)));
  };

  const expandAll = () => {
    setCollapsedIds(new Set());
  };

  const addQuestion = (kind: QuestionKind, insertIndex?: number) => {
    const lang = activePaper.settings.paperLang;
    const cqLabels = getCQPartLabels(lang);
    const defaultSubStyle: SubItemStyle =
      lang === 'bn' ? 'bn-paren' : lang === 'ar' ? 'ar-alpha' : 'en-paren';
    let q: PaperQuestion;

    if (kind === 'section') {
      q = {
        id: createId('sec'),
        kind: 'section',
        text: lang === 'bn' ? 'নতুন বিভাগ' : lang === 'ar' ? 'قسم جديد' : 'New Section',
        subtitle: '',
        marks: 0,
      };
    } else if (kind === 'mcq') {
      q = {
        id: createId('q'),
        kind: 'mcq',
        text: '',
        marks: 1,
        options: ['', '', '', ''],
        answerIndex: 0,
        mcqCols: 'auto',
      };
    } else if (kind === 'group') {
      q = {
        id: createId('q'),
        kind: 'group',
        text:
          lang === 'bn'
            ? 'নিচের প্রশ্নগুলোর উত্তর দাও:'
            : lang === 'ar'
            ? 'أجب عن الأسئلة التالية:'
            : 'Answer the following questions:',
        choiceNote: lang === 'bn' ? '(যেকোন ৫টি)' : lang === 'ar' ? '(خمسة فقط)' : '(any 5)',
        marks: 10,
        subStyle: defaultSubStyle,
        subCols: 1,
        subItems: [
          { id: createId('si'), text: '' },
          { id: createId('si'), text: '' },
          { id: createId('si'), text: '' },
        ],
      };
    } else if (kind === 'passage') {
      q = {
        id: createId('q'),
        kind: 'passage',
        text:
          lang === 'bn'
            ? 'নিচের অনুচ্ছেদটি পড়ো এবং প্রশ্নগুলোর উত্তর দাও:'
            : lang === 'ar'
            ? 'اقرأ النص التالي ثم أجب عن الأسئلة:'
            : 'Read the passage and answer the questions:',
        passageTitle: lang === 'en' ? 'Seen Passage' : '',
        passageBody: '',
        marks: 0,
      };
    } else if (kind === 'grid') {
      q = {
        id: createId('q'),
        kind: 'grid',
        text:
          lang === 'bn'
            ? 'খালিঘরে সঠিক বর্ণ/সংখ্যা লেখো:'
            : lang === 'ar'
            ? 'املأ الفراغ في المربعات:'
            : 'Fill in the missing letters/numbers:',
        marks: 20,
        gridMode: 'fill',
        gridCols: 6,
        gridRows: 1,
        gridCells: ['A', '', 'C', '', 'E', ''],
      };
    } else if (kind === 'table') {
      q = {
        id: createId('q'),
        kind: 'table',
        text:
          lang === 'bn'
            ? 'ডানবাম মিলাও:'
            : lang === 'ar'
            ? 'صل العمود الأول بالثاني:'
            : 'Match Column A with Column B:',
        marks: 5,
        tableHeaders: [
          lang === 'bn' ? 'কলাম ক' : 'Column A',
          lang === 'bn' ? 'কলাম খ' : 'Column B',
        ],
        tableRows: [
          ['', ''],
          ['', ''],
          ['', ''],
        ],
        tableCompact: false,
      };
    } else if (kind === 'drawing') {
      q = {
        id: createId('q'),
        kind: 'drawing',
        text: lang === 'bn' ? 'চিত্রে নিজে রং করো:' : 'Colour the pictures below:',
        marks: 40,
        subStyle: defaultSubStyle,
        drawings: [
          { id: createId('dr'), shape: 'flower', caption: lang === 'bn' ? 'চিত্রঃ ফুল' : 'Flower' },
          { id: createId('dr'), shape: 'kite', caption: lang === 'bn' ? 'চিত্রঃ ঘুড়ি' : 'Kite' },
        ],
      };
    } else if (kind === 'cq') {
      q = {
        id: createId('q'),
        kind: 'cq',
        text: '',
        marks: 10,
        parts: [
          { id: createId('p'), label: cqLabels[0], text: '', marks: 1 },
          { id: createId('p'), label: cqLabels[1], text: '', marks: 2 },
          { id: createId('p'), label: cqLabels[2], text: '', marks: 3 },
          { id: createId('p'), label: cqLabels[3], text: '', marks: 4 },
        ],
      };
    } else if (kind === 'fill') {
      q = { id: createId('q'), kind: 'fill', text: '____', marks: 1, answerText: '' };
    } else if (kind === 'writing') {
      q = {
        id: createId('q'),
        kind: 'writing',
        text: lang === 'bn' ? 'বক্সে দেখে লেখো:' : lang === 'ar' ? 'اكتب في المربعات:' : 'Trace and write:',
        marks: 10,
        traceText: lang === 'bn' ? 'অ আ ই ঈ' : lang === 'ar' ? 'أ ب ت ث' : 'A B C D',
        boxCount: 6,
        boxRows: 2,
      };
    } else {
      q = {
        id: createId('q'),
        kind: 'short',
        text: '',
        marks: 2,
        lines: 0,
        answerText: '',
      };
    }

    onUpdatePaper(insertQuestionAt(activePaper, q, insertIndex));
    setFocusedQId(q.id);
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      next.delete(q.id);
      return next;
    });
  };

  const updateQuestion = (id: string, next: PaperQuestion) => {
    onUpdatePaper(updateQuestionById(activePaper, id, () => next));
  };

  const deleteQuestion = (id: string) => {
    onUpdatePaper(deleteQuestionById(activePaper, id));
  };

  const duplicateQuestion = (id: string) => {
    const { paper: nextPaper, copy } = duplicateQuestionById(activePaper, id);
    if (copy) onUpdatePaper(nextPaper);
  };

  const moveQuestion = (fromIdx: number, toIdx: number) => {
    const next = moveQuestionIndex(activePaper, fromIdx, toIdx);
    if (next !== activePaper) onUpdatePaper(next);
  };

  const handleShuffleMcqOptions = () => {
    onUpdatePaper(shufflePaperMcqOptions(activePaper));
    flash('MCQ options shuffled (answer keys updated).');
  };

  const toggleMultiStatementMcq = (q: PaperQuestion) => {
    if (q.statements && q.statements.length > 0) {
      updateQuestion(q.id, {
        ...q,
        statements: undefined,
        statementPrompt: undefined,
      });
      return;
    }
    const isBn = activePaper.settings.paperLang === 'bn';
    updateQuestion(q.id, {
      ...q,
      statements: ['', '', ''],
      statementPrompt: isBn ? 'নিচের কোনটি সঠিক?' : 'Which of the following is correct?',
      options: isBn
        ? ['i ও ii', 'i ও iii', 'ii ও iii', 'i, ii ও iii']
        : ['i & ii', 'i & iii', 'ii & iii', 'i, ii & iii'],
      mcqCols: 4,
    });
  };

  const applyBulkPasteToGroup = (q: PaperQuestion) => {
    const lines = bulkText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;
    const newItems = lines.map((line) => ({
      id: createId('si'),
      text: line.replace(/^[ক-হa-zA-Z0-9১-৯٠-٩]+\s*[).।:-]\s*/, ''),
    }));
    updateQuestion(q.id, {
      ...q,
      subItems: [...(q.subItems || []), ...newItems],
    });
    setBulkText('');
    setBulkOpenId(null);
    flash(`Added ${newItems.length} sub-items.`);
  };

  const handleCaptureEditable = (e: FocusEvent<HTMLDivElement>) => {
    const target = e.target;
    if (target instanceof HTMLTextAreaElement) {
      lastEditableRef.current = target;
      return;
    }
    if (
      target instanceof HTMLInputElement &&
      (target.type === 'text' || target.type === 'search' || !target.type)
    ) {
      lastEditableRef.current = target;
    }
  };

  const insertTokenIntoFocused = (token: string) => {
    const el = lastEditableRef.current;
    if (el && el.isConnected) {
      const start = el.selectionStart ?? el.value.length;
      const end = el.selectionEnd ?? start;
      const nextValue = el.value.slice(0, start) + token + el.value.slice(end);
      const proto =
        el instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) {
        setter.call(el, nextValue);
      } else {
        el.value = nextValue;
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      const caret = start + token.length;
      window.requestAnimationFrame(() => {
        el.focus();
        try {
          el.setSelectionRange(caret, caret);
        } catch {
          // Ignore inputs that do not support selection ranges
        }
      });
      return;
    }

    const targetId = focusedQId ?? activePaper.questions[activePaper.questions.length - 1]?.id;
    if (!targetId) return;
    const target = activePaper.questions.find((q) => q.id === targetId);
    if (!target) return;
    updateQuestion(target.id, {
      ...target,
      text: `${target.text}${target.text && !target.text.endsWith(' ') ? ' ' : ''}${token}`,
    });
  };

  const toggleVoiceInput = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang =
      activePaper.settings.paperLang === 'bn'
        ? 'bn-BD'
        : activePaper.settings.paperLang === 'ar'
        ? 'ar-SA'
        : 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setQuickPrompt((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const handleCancelQuickAsk = () => {
    quickAbortRef.current?.abort();
    quickAbortRef.current = null;
    setQuickBusy(false);
    setAIProgress(null);
    flash(
      uiLang === 'bn'
        ? 'বাতিল করা হয়েছে — আপনার প্রশ্নপত্র নিরাপদ।'
        : uiLang === 'ar'
        ? 'تم الإلغاء — ورقتك محفوظة بأمان.'
        : 'Cancelled — your paper is safe.'
    );
  };

  const handleQuickAsk = async (promptOverride?: string) => {
    const query = (promptOverride ?? quickPrompt).trim();
    if (!query) return;
    quickAbortRef.current?.abort();
    const abortController = new AbortController();
    quickAbortRef.current = abortController;
    setQuickError(null);
    setQuickErrorNeedsKey(false);
    setPendingAIReview(null);
    const tx = beginAITransaction(activePaper, 'prompt');
    const useCustomKey = Boolean(aiSettings.apiKey.trim());
    const startedAt = Date.now();
    setQuickBusy(true);
    setAIProgress({
      stage: 'connecting',
      detail:
        uiLang === 'bn'
          ? 'প্রশ্ন তৈরির জন্য প্রস্তুতি নিচ্ছে…'
          : uiLang === 'ar'
          ? 'جارٍ التحضير لإنشاء الأسئلة…'
          : 'Preparing your request…',
      startedAt,
    });
    try {
      const ctx = buildAIContext(activePaper, {
        scope: 'paper',
        prompt: query,
      });
      const res = await generateQuestionsJSON(
        aiSettings,
        `[Context: Class="${ctx.className || 'General'}", Subject="${ctx.subject || 'General'}", Scope="paper", ReqId="${ctx.requestId}"]\n${ctx.prompt}`,
        activePaper.settings.paperLang,
        activePaper.settings.paperPurpose ?? 'question-paper',
        useCustomKey,
        {
          signal: abortController.signal,
          onProgress: (evt: AIProgressEvent) =>
            setAIProgress({
              stage: evt.stage,
              model: evt.model,
              attempt: evt.attempt,
              total: evt.total,
              detail: evt.detail,
              startedAt,
            }),
        }
      );
      // Stage for teacher review before mutating the paper
      setPendingAIReview({
        questions: res.questions,
        warnings: res.warnings,
        tx,
      });
      setQuickPrompt('');
    } catch (err) {
      if (abortController.signal.aborted) return;
      if (err instanceof FriendlyAIError) {
        setQuickErrorNeedsKey(
          err.code === 'ai_not_configured' || err.code === 'daily_quota_reached'
        );
        setQuickError(err.message);
      } else {
        const classified = classifyAIError(err);
        setQuickErrorNeedsKey(classified.code === 'no_key');
        setQuickError(classified.userMessage);
      }
    } finally {
      if (quickAbortRef.current === abortController) {
        quickAbortRef.current = null;
      }
      setQuickBusy(false);
      setAIProgress(null);
    }
  };

  const handleConfirmPendingAI = () => {
    if (!pendingAIReview) return;
    onInsertAIQuestions(
      pendingAIReview.questions,
      false,
      pendingAIReview.warnings,
      pendingAIReview.tx
    );
    setQuickUndoReady(true);
    const count = pendingAIReview.questions.length;
    setPendingAIReview(null);
    flash(
      uiLang === 'bn'
        ? `${toLocalDigits(count, 'bn')}টি প্রশ্ন যোগ হয়েছে।`
        : uiLang === 'ar'
        ? `تمت إضافة ${count} أسئلة.`
        : `${count} question${count === 1 ? '' : 's'} added.`
    );
  };

  const addFromTemplate = (tplId: QuestionTemplateId) => {
    const q = buildQuestionFromTemplate(
      tplId,
      activePaper.settings.paperLang,
      activePaper.settings.paperPurpose ?? 'question-paper'
    );
    onUpdatePaper({
      ...activePaper,
      updatedAt: new Date().toISOString(),
      questions: [...activePaper.questions, q],
    });
    setFocusedQId(q.id);
    flash(uiLang === 'bn' ? 'প্রশ্ন যোগ হয়েছে।' : 'Template question added.');
  };

  const handleExportDocx = async () => {
    setExportingDocx(true);
    try {
      // Loaded on demand so the Word library does not slow the first visit
      const { exportPaperToDocx } = await import('../export/docx');
      await exportPaperToDocx(activePaper, wordFonts, schoolProfile.logoDataUrl);
      flash('Word (.docx) downloaded.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Word export failed.');
    } finally {
      setExportingDocx(false);
    }
  };

  const handleImportJsonFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = parsePaperJson(String(reader.result ?? ''));
        onImportPaper({ ...parsed, id: createId('paper'), updatedAt: new Date().toISOString() });
        flash('JSON paper loaded.');
      } catch {
        flash('Invalid JSON paper file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const allCollapsed =
    activePaper.questions.length > 0 && collapsedIds.size === activePaper.questions.length;

  return (
    <div className="print-shell mx-auto max-w-[1440px] px-3 pb-24 pt-4 sm:px-5 lg:px-6 lg:pb-6">
      {/* Calm Single-Row Paper-First Toolbar */}
      <div className="no-print mb-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DCE1E8] bg-white px-2.5 py-2 sm:px-3">
          {/* Left: Paper switcher, New, Undo/Redo, Honest Save Status */}
          <div className="flex min-w-0 items-center gap-1.5">
            <select
              aria-label={s.papers}
              value={activePaper.id}
              onChange={(e) => onSelectPaper(e.target.value)}
              className="min-w-0 max-w-[155px] rounded-lg border border-[#DCE1E8] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-medium text-[#17202A] focus:border-[#0F5E4D] focus:outline-none sm:max-w-[200px]"
            >
              {papers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title || `${p.className} ${p.subject}`}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={onCreateNewPaper}
              title={s.newPaper}
              className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[#DCE1E8] px-2.5 text-xs font-medium text-[#334155] hover:bg-[#F8FAFC]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{uiLang === 'bn' ? 'নতুন' : uiLang === 'ar' ? 'جديد' : 'New'}</span>
            </button>

            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              title={s.undo}
              aria-label={s.undo}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#475569] hover:bg-[#F1F4F9] disabled:opacity-30"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              title={s.redo}
              aria-label={s.redo}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#475569] hover:bg-[#F1F4F9] disabled:opacity-30"
            >
              <Redo2 className="h-4 w-4" />
            </button>

            <SaveStatusBadge
              uiLang={uiLang}
              status={saveStatus}
              onRetry={onRetrySave}
              onExportBackup={onExportBackup}
              className="hidden px-1 xl:inline-flex"
            />
          </div>

          {/* Center: Compact Physical Paper Controls (Desktop) */}
          <div className="hidden items-center gap-1.5 rounded-lg border border-[#E5E9F0] bg-[#F8FAFC] px-1.5 py-1 md:flex">
            <select
              aria-label="Paper size"
              value={activePaper.settings.size}
              onChange={(e) => updateSettings({ size: e.target.value as PaperSize })}
              className="rounded-md bg-transparent px-1.5 py-1 text-xs font-semibold text-[#17202A] focus:outline-none"
            >
              {(Object.keys(PAPER_SIZES_MM) as PaperSize[]).map((sz) => (
                <option key={sz} value={sz}>
                  {sz}
                </option>
              ))}
            </select>
            <span className="h-4 w-px bg-[#DCE1E8]" aria-hidden="true" />
            <button
              type="button"
              onClick={() => {
                const nextOrient: PaperOrientation =
                  (activePaper.settings.orientation ?? 'portrait') === 'portrait'
                    ? 'landscape'
                    : 'portrait';
                updateSettings({ orientation: nextOrient });
                flash(
                  uiLang === 'bn'
                    ? nextOrient === 'landscape'
                      ? 'ল্যান্ডস্কেপ মোডে ঘোরানো হয়েছে'
                      : 'পোর্ট্রেট মোডে ঘোরানো হয়েছে'
                    : nextOrient === 'landscape'
                    ? 'Rotated to Landscape'
                    : 'Rotated to Portrait'
                );
              }}
              title={
                (activePaper.settings.orientation ?? 'portrait') === 'portrait'
                  ? 'Switch to Landscape'
                  : 'Switch to Portrait'
              }
              className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md px-2 text-xs font-medium text-[#334155] hover:bg-white hover:text-[#0F5E4D]"
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span>
                {(activePaper.settings.orientation ?? 'portrait') === 'landscape'
                  ? uiLang === 'bn' ? 'আড়াআড়ি' : uiLang === 'ar' ? 'أفقي' : 'Landscape'
                  : uiLang === 'bn' ? 'লম্বা' : uiLang === 'ar' ? 'عمودي' : 'Portrait'}
              </span>
            </button>
            <span className="h-4 w-px bg-[#DCE1E8]" aria-hidden="true" />
            <button
              type="button"
              onClick={() =>
                updateSettings({
                  columns: activePaper.settings.columns === 2 ? 1 : 2,
                  columnScope: 'questions',
                })
              }
              className="inline-flex h-7 items-center whitespace-nowrap rounded-md px-2 text-xs font-medium text-[#334155] hover:bg-white hover:text-[#0F5E4D] tabular-nums"
              title="Toggle 1 or 2 columns"
            >
              {activePaper.settings.columns === 2
                ? uiLang === 'bn' ? '২ কলাম' : uiLang === 'ar' ? 'عمودان' : '2 col'
                : uiLang === 'bn' ? '১ কলাম' : uiLang === 'ar' ? 'عمود ١' : '1 col'}
            </button>
            <span className="h-4 w-px bg-[#DCE1E8]" aria-hidden="true" />
            <select
              aria-label="Margin preset"
              value={
                activePaper.settings.marginMm <= 10
                  ? '9'
                  : activePaper.settings.marginMm >= 18
                  ? '20'
                  : '14'
              }
              onChange={(e) => updateSettings({ marginMm: Number(e.target.value) })}
              className="rounded-md bg-transparent px-1.5 py-1 text-xs font-medium text-[#475569] focus:outline-none"
            >
              <option value="9">{uiLang === 'bn' ? 'সরু' : uiLang === 'ar' ? 'ضيق' : 'Narrow'}</option>
              <option value="14">{uiLang === 'bn' ? 'স্বাভাবিক' : uiLang === 'ar' ? 'عادي' : 'Normal'}</option>
              <option value="20">{uiLang === 'bn' ? 'প্রশস্ত' : uiLang === 'ar' ? 'واسع' : 'Wide'}</option>
            </select>
            <span className="h-4 w-px bg-[#DCE1E8]" aria-hidden="true" />
            <label
              title={
                uiLang === 'bn'
                  ? 'লাইনের দূরত্ব (Line spacing)'
                  : uiLang === 'ar'
                  ? 'تباعد الأسطر'
                  : 'Line spacing (1.2 – 2.6)'
              }
              className="inline-flex items-center gap-1 px-1 text-[11px] font-medium text-[#475569]"
            >
              <span>{uiLang === 'bn' ? 'লাইন' : uiLang === 'ar' ? 'سطر' : 'Line'}</span>
              <input
                type="number"
                aria-label={uiLang === 'bn' ? 'লাইনের দূরত্ব' : uiLang === 'ar' ? 'تباعد الأسطر' : 'Line spacing'}
                min={1.2}
                max={2.6}
                step={0.05}
                value={activePaper.settings.lineSpacing ?? 1.72}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isFinite(n)) {
                    updateSettings({
                      lineSpacing: Math.max(1.2, Math.min(2.6, Math.round(n * 100) / 100)),
                    });
                  }
                }}
                className="w-16 rounded border border-[#DCE1E8] bg-white px-1.5 py-0.5 text-center font-mono text-[11px] font-semibold text-[#17202A] tabular-nums focus:border-[#0F5E4D] focus:outline-none"
              />
            </label>
            <label
              title={
                uiLang === 'bn'
                  ? 'প্রশ্নের ফাঁকা জায়গা (Question gap px)'
                  : uiLang === 'ar'
                  ? 'المسافة بين الأسئلة'
                  : 'Space between questions (px)'
              }
              className="inline-flex items-center gap-1 px-1 text-[11px] font-medium text-[#475569]"
            >
              <span>{uiLang === 'bn' ? 'ফাঁকা' : uiLang === 'ar' ? 'فراغ' : 'Gap'}</span>
              <input
                type="number"
                aria-label={uiLang === 'bn' ? 'প্রশ্নের ফাঁকা জায়গা' : uiLang === 'ar' ? 'المسافة بين الأسئلة' : 'Question gap'}
                min={4}
                max={48}
                step={2}
                value={activePaper.settings.questionGapPx ?? 16}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isFinite(n)) {
                    updateSettings({
                      questionGapPx: Math.max(4, Math.min(48, Math.round(n))),
                    });
                  }
                }}
                className="w-14 rounded border border-[#DCE1E8] bg-white px-1.5 py-0.5 text-center font-mono text-[11px] font-semibold text-[#17202A] tabular-nums focus:border-[#0F5E4D] focus:outline-none"
              />
            </label>
          </div>

          {/* Right: View Switch (lg), AI, Export Menu, More Menu, Print CTA */}
          <div className="flex shrink-0 items-center gap-1.5">
            {/* Mobile Edit / Paper toggle */}
            <div className="flex items-center gap-0.5 rounded-lg bg-[#EEF1F5] p-0.5 lg:hidden">
              {(['edit', 'preview'] as const).map((m) => {
                const isActive = paneMode === 'preview' ? m === 'preview' : m === 'edit';
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPaneMode(m)}
                    className={`min-h-[34px] rounded-md px-2.5 py-1 text-xs font-medium ${
                      isActive ? 'bg-white text-[#17202A] shadow-xs' : 'text-[#5B6575]'
                    }`}
                  >
                    {m === 'edit' ? s.edit : uiLang === 'bn' ? 'পৃষ্ঠা' : uiLang === 'ar' ? 'الورقة' : 'Paper'}
                  </button>
                );
              })}
            </div>

            <div className="hidden items-center gap-0.5 rounded-lg bg-[#EEF1F5] p-0.5 lg:flex">
              {(['edit', 'split', 'preview'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPaneMode(m)}
                  className={`rounded-md px-2 py-1 text-xs font-medium ${
                    paneMode === m ? 'bg-white text-[#17202A] shadow-xs' : 'text-[#5B6575]'
                  }`}
                >
                  {m === 'edit' ? s.edit : m === 'split' ? s.split : s.preview}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onOpenAI}
              className="hidden h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-[#0F5E4D]/35 bg-[#F0FDF9] px-2.5 text-xs font-medium text-[#0F5E4D] hover:bg-[#E1F7F1] sm:inline-flex"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>AI</span>
            </button>

            {/* Export dropdown */}
            <div className="relative hidden sm:block">
              <button
                ref={exportBtnRef}
                type="button"
                onClick={() => {
                  setExportMenuOpen((v) => !v);
                  setMoreMenuOpen(false);
                }}
                aria-expanded={exportMenuOpen}
                className="inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-[#DCE1E8] bg-white px-2.5 text-xs font-medium text-[#17202A] hover:bg-[#F8FAFC]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{uiLang === 'bn' ? 'এক্সপোর্ট' : uiLang === 'ar' ? 'تصدير' : 'Export'}</span>
              </button>
              <AnchoredPopover
                open={exportMenuOpen}
                anchorRef={exportBtnRef}
                onClose={() => setExportMenuOpen(false)}
                widthPx={228}
                align="end"
                ariaLabel="Export menu"
              >
                <div className="p-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setExportMenuOpen(false);
                        window.print();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start font-medium text-[#17202A] hover:bg-[#F4F5F7]"
                    >
                      <Printer className="h-3.5 w-3.5 text-[#0F5E4D]" />
                      {s.printPdf}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExportMenuOpen(false);
                        void handleExportDocx();
                      }}
                      disabled={exportingDocx}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start font-medium text-[#17202A] hover:bg-[#F4F5F7] disabled:opacity-50"
                    >
                      <FileText className="h-3.5 w-3.5 text-[#475569]" />
                      {exportingDocx ? '...' : s.exportWord}
                    </button>
                    <div className="my-1 border-t border-[#EEF1F5]" />
                    <button
                      type="button"
                      onClick={() => {
                        setExportMenuOpen(false);
                        exportPaperByMode(activePaper, 'answer-key');
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-[#334155] hover:bg-[#F4F5F7]"
                    >
                      <ListChecks className="h-3.5 w-3.5 text-[#0F5E4D]" />
                      {uiLang === 'bn' ? 'উত্তরপত্র ও মার্কিং গাইড' : uiLang === 'ar' ? 'مفتاح الحل' : 'Answer Key & Guide'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExportMenuOpen(false);
                        exportPaperByMode(activePaper, 'blueprint');
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-[#334155] hover:bg-[#F4F5F7]"
                    >
                      <FileText className="h-3.5 w-3.5 text-[#475569]" />
                      {uiLang === 'bn' ? 'পরীক্ষার ব্লুপ্রিন্ট' : uiLang === 'ar' ? 'مخطط الاختبار' : 'Exam Blueprint'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExportMenuOpen(false);
                        exportPaperToHtml(activePaper, schoolProfile.logoDataUrl);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-[#334155] hover:bg-[#F4F5F7]"
                    >
                      <FileCode2 className="h-3.5 w-3.5 text-[#475569]" />
                      {s.exportHtml}
                    </button>
                    <div className="my-1 border-t border-[#EEF1F5]" />
                    <button
                      type="button"
                      onClick={() => {
                        setExportMenuOpen(false);
                        exportPaperToJson(activePaper);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-[#475569] hover:bg-[#F4F5F7]"
                    >
                      <FileJson className="h-3.5 w-3.5" />
                      {s.exportJson}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExportMenuOpen(false);
                        importRef.current?.click();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-[#475569] hover:bg-[#F4F5F7]"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      {s.importJson}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExportMenuOpen(false);
                        setShowIosGuide((v) => !v);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-[#0F5E4D] hover:bg-[#F0FDF9]"
                    >
                      <HelpCircle className="h-3.5 w-3.5" />
                      iPhone PDF tip
                    </button>
                </div>
              </AnchoredPopover>
            </div>

            {/* ··· More menu (holds secondary tools cleanly off the main surface) */}
            <div className="relative">
              <button
                ref={moreBtnRef}
                type="button"
                onClick={() => {
                  setMoreMenuOpen((v) => !v);
                  setExportMenuOpen(false);
                }}
                aria-expanded={moreMenuOpen}
                aria-label="More actions"
                title="More"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DCE1E8] bg-white text-[#334155] hover:bg-[#F8FAFC]"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
              <AnchoredPopover
                open={moreMenuOpen}
                anchorRef={moreBtnRef}
                onClose={() => setMoreMenuOpen(false)}
                widthPx={228}
                align="end"
                ariaLabel="More actions"
              >
                <div className="p-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setShowPaperSettings((v) => !v);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-[#17202A] hover:bg-[#F4F5F7]"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5 text-[#475569]" />
                      {s.paperSettings}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onOpenPatterns();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-[#17202A] hover:bg-[#F4F5F7]"
                    >
                      <BookOpen className="h-3.5 w-3.5 text-[#475569]" />
                      {s.navPatterns}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onOpenBank();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-[#17202A] hover:bg-[#F4F5F7]"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5 text-[#475569]" />
                      {s.navBank}
                    </button>
                    {onOpenSetupWizard && (
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          onOpenSetupWizard();
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-[#17202A] hover:bg-[#F4F5F7]"
                      >
                        <ListChecks className="h-3.5 w-3.5 text-[#475569]" />
                        {uiLang === 'bn' ? 'সেটআপ গাইড' : uiLang === 'ar' ? 'معالج الإعداد' : 'Setup Guide'}
                      </button>
                    )}
                    <div className="my-1 border-t border-[#EEF1F5]" />
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        handleShuffleMcqOptions();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-[#334155] hover:bg-[#F4F5F7]"
                    >
                      <Shuffle className="h-3.5 w-3.5 text-[#0F5E4D]" />
                      {s.shuffleMcq}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onDuplicateAsSetB();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-[#334155] hover:bg-[#F4F5F7]"
                    >
                      <Copy className="h-3.5 w-3.5 text-[#0F5E4D]" />
                      {s.makeSetB}
                    </button>
                    <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-[#334155] hover:bg-[#F4F5F7]">
                      <input
                        type="checkbox"
                        checked={showInlineAnswers}
                        onChange={(e) => setShowInlineAnswers(e.target.checked)}
                        className="accent-[#0F5E4D]"
                      />
                      {s.answerKey}
                    </label>
                    <div className="my-1 border-t border-[#EEF1F5]" />
                    {onSwitchToGuided && (
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          onSwitchToGuided();
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-[#475569] hover:bg-[#F4F5F7]"
                      >
                        {uiLang === 'bn' ? 'সহজ ধাপে তৈরি করুন' : uiLang === 'ar' ? 'الوضع المبسّط' : 'Guided step view'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onOpenTour();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-[#475569] hover:bg-[#F4F5F7]"
                    >
                      <HelpCircle className="h-3.5 w-3.5" />
                      {s.tourBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setConfirmClear(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-[#B91C1C] hover:bg-[#FEF2F2]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      {uiLang === 'bn' ? 'প্রশ্নপত্র পরিষ্কার করুন' : uiLang === 'ar' ? 'مسح الورقة' : 'Clear paper'}
                    </button>
                </div>
              </AnchoredPopover>
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="hidden h-8 items-center gap-1 whitespace-nowrap rounded-lg bg-[#0F5E4D] px-3 text-xs font-semibold text-white hover:bg-[#0B473A] sm:inline-flex"
            >
              <Printer className="h-3.5 w-3.5" />
              {s.printPdf}
            </button>
          </div>
        </div>

        {/* Hidden JSON file import input */}
        <input
          ref={importRef}
          type="file"
          accept=".json,application/json"
          onChange={handleImportJsonFile}
          className="hidden"
        />

        {/* Quiet inline notices & mismatch fix */}
        {confirmClear && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#DC2626]/30 bg-[#FEF2F2] px-3 py-2 text-xs">
            <span className="font-medium text-[#991B1B]">
              {uiLang === 'bn'
                ? 'এই প্রশ্নপত্রের সব প্রশ্ন মুছে ফেলবেন? (Undo দিয়ে ফিরে পাবেন)'
                : uiLang === 'ar'
                ? 'هل تريد مسح جميع أسئلة هذه الورقة؟'
                : 'Clear all questions from this paper? (You can Undo anytime.)'}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleConfirmClearPaper}
                className="rounded-md bg-[#B91C1C] px-2.5 py-1 font-semibold text-white"
              >
                {uiLang === 'bn' ? 'হ্যাঁ, মুছুন' : uiLang === 'ar' ? 'نعم' : 'Clear'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="rounded-md border border-[#DCE1E8] bg-white px-2.5 py-1 text-[#475569]"
              >
                {uiLang === 'bn' ? 'না' : uiLang === 'ar' ? 'لا' : 'Cancel'}
              </button>
            </div>
          </div>
        )}

        {notice && (
          <div className="rounded-lg border border-[#0F5E4D]/25 bg-[#F0FDF9] px-3 py-1.5 text-xs font-medium text-[#0F5E4D]">
            {notice}
          </div>
        )}

        {showIosGuide && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-[#DCE1E8] bg-white px-4 py-2 text-xs text-[#475569]">
            <span>
              <strong>iPhone / Safari PDF tip:</strong> Tap <em>PDF / Print</em> → pinch out on preview → Share → <em>Save to Files</em>.
            </span>
            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="rounded p-1 text-[#64748B] hover:bg-[#F1F5F9]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {hasMarksMismatch && totalMarks > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#D97706]/30 bg-[#FFFBEB] px-3 py-1.5 text-xs text-[#92400E] tabular-nums">
            <span>
              {s.totalMarks}: <strong>{toLocalDigits(totalMarks, activePaper.settings.paperLang)}</strong> /{' '}
              {toLocalDigits(activePaper.fullMarks, activePaper.settings.paperLang)} · {s.marksMismatch}
            </span>
            <button
              type="button"
              onClick={() => {
                onUpdatePaper({
                  ...activePaper,
                  fullMarks: totalMarks,
                  updatedAt: new Date().toISOString(),
                });
                flash(
                  uiLang === 'bn'
                    ? `পূর্ণমান ${toLocalDigits(totalMarks, activePaper.settings.paperLang)} করা হয়েছে।`
                    : `Full marks updated to ${totalMarks}.`
                );
              }}
              className="rounded-md border border-[#D97706]/40 bg-white px-2 py-0.5 text-[11px] font-semibold text-[#92400E] hover:bg-[#FEF3C7]"
            >
              {uiLang === 'bn'
                ? `পূর্ণমান ${toLocalDigits(totalMarks, activePaper.settings.paperLang)} করুন`
                : `Set to ${totalMarks}`}
            </button>
          </div>
        )}

        {(activePaper.aiGenerated || aiWarnings.length > 0) && (
          <div className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-[#D97706]/35 bg-[#FFFBEB] px-3.5 py-2 text-xs text-[#92400E]">
            <div>
              <strong>{s.aiCheckBanner}</strong>
              {aiWarnings.length > 0 && (
                <ul className="mt-1 list-disc ps-4">
                  {aiWarnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
            {aiWarnings.length > 0 && (
              <button
                type="button"
                onClick={onDismissAIWarnings}
                className="font-medium underline"
              >
                Dismiss
              </button>
            )}
          </div>
        )}

        {aiConflict && onResolveAIConflict && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#D97706]/45 bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#92400E]">
            <span>
              {uiLang === 'bn'
                ? 'AI কাজ করার সময় এই প্রশ্নপত্রটি পরিবর্তিত হয়েছে। প্রতিস্থাপন করার আগে দেখে নিন।'
                : uiLang === 'ar'
                ? 'تغيّرت هذه الورقة أثناء عمل الذكاء الاصطناعي. راجع قبل الاستبدال.'
                : 'This paper changed while AI was working. Review before replacing.'}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onResolveAIConflict('append')}
                className="min-h-[32px] rounded-md bg-[#0F5E4D] px-2.5 py-1 font-medium text-white hover:bg-[#0B4A3C]"
              >
                {uiLang === 'bn' ? 'এডিট রেখে যোগ' : uiLang === 'ar' ? 'احتفاظ وإضافة' : 'Keep & append'}
              </button>
              <button
                type="button"
                onClick={() => onResolveAIConflict('replace')}
                className="min-h-[32px] rounded-md border border-[#D97706]/45 bg-white px-2.5 py-1 font-medium text-[#92400E] hover:bg-[#FEF3C7]"
              >
                {uiLang === 'bn' ? 'প্রতিস্থাপন' : uiLang === 'ar' ? 'استبدال' : 'Replace'}
              </button>
              <button
                type="button"
                onClick={() => onResolveAIConflict('dismiss')}
                className="font-medium underline"
              >
                {uiLang === 'bn' ? 'বাতিল' : uiLang === 'ar' ? 'إلغاء' : 'Dismiss'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Collapsible Paper Settings Drawer */}
      {showPaperSettings && (
        <div className="no-print mb-4 rounded-xl border border-[#DCE1E8] bg-white p-4">
          <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4 lg:grid-cols-6">
            <label className="space-y-1">
              <span className="font-medium text-[#475569]">Paper Size</span>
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
              <span className="font-medium text-[#475569]">Orientation</span>
              <select
                value={activePaper.settings.orientation ?? 'portrait'}
                onChange={(e) =>
                  updateSettings({ orientation: e.target.value as PaperOrientation })
                }
                className="w-full rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1.5"
              >
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-medium text-[#475569]">Paper Type</span>
              <select
                value={activePaper.settings.paperPurpose ?? 'question-paper'}
                onChange={(e) => {
                  const purpose = e.target.value as PaperPurpose;
                  const isSheet = purpose === 'write-on-sheet';
                  updateSettings({
                    paperPurpose: purpose,
                    showStudentBox: isSheet,
                    showRollBox: isSheet,
                    showMarksBox: isSheet,
                    showDateBox: isSheet,
                  });
                  flash(
                    isSheet
                      ? 'Switched to Write-on Worksheet (Kindergarten mode)'
                      : 'Switched to Question Paper only (separate answer script)'
                  );
                }}
                className="w-full rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1.5"
              >
                <option value="question-paper">Question Paper (separate script)</option>
                <option value="write-on-sheet">Write-on Worksheet (KG)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-medium text-[#475569]">Paper Language</span>
              <select
                value={activePaper.settings.paperLang}
                onChange={(e) => {
                  const pl = e.target.value as PaperLang;
                  if (pl === activePaper.settings.paperLang) return;
                  onUpdatePaper(applyLanguageDefaults(activePaper, pl), true);
                  setSelectedTarget(null);
                  flash(
                    uiLang === 'bn'
                      ? 'ভাষা অনুযায়ী ডিফল্ট তথ্য আপডেট হয়েছে'
                      : uiLang === 'ar'
                      ? 'تم تحديث القيم الافتراضية لتناسب اللغة الجديدة'
                      : 'Defaults updated to match the selected language'
                  );
                }}
                className="w-full rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1.5"
              >
                <option value="bn">Bangla (বাংলা)</option>
                <option value="en">English</option>
                <option value="ar">Arabic (العربية RTL)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-medium text-[#475569]">Numbering</span>
              <select
                value={activePaper.settings.numberingStyle}
                onChange={(e) =>
                  updateSettings({ numberingStyle: e.target.value as NumberingStyle })
                }
                className="w-full rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1.5"
              >
                <option value="bn">১। ২। ৩।</option>
                <option value="en">1. 2. 3.</option>
                <option value="bn-alpha">ক। খ। গ।</option>
                <option value="en-alpha">(a) (b) (c)</option>
                <option value="ar">١- ٢- ٣-</option>
                <option value="ar-alpha">أ- ب- ج-</option>
                <option value="bullet">• Bullet</option>
                <option value="none">None</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-medium text-[#475569]">Default MCQ Layout</span>
              <select
                value={String(activePaper.settings.mcqColsDefault ?? 'auto')}
                onChange={(e) => {
                  const val = e.target.value;
                  updateSettings({
                    mcqColsDefault: val === 'auto' ? 'auto' : (Number(val) as 1 | 2 | 4),
                  });
                }}
                className="w-full rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1.5"
              >
                <option value="auto">Auto-fit</option>
                <option value="4">4 in a row</option>
                <option value="2">2 columns</option>
                <option value="1">1 per line</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-medium text-[#475569]">Header Template</span>
              <select
                value={activePaper.settings.headerTemplate}
                onChange={(e) =>
                  updateSettings({ headerTemplate: e.target.value as HeaderTemplate })
                }
                className="w-full rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1.5"
              >
                <option value="madrasa">Madrasa (Bilingual)</option>
                <option value="classic">Classic Centered</option>
                <option value="boxed">Boxed Official</option>
                <option value="minimal">Minimal Header</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-medium text-[#475569]">Columns</span>
              <select
                value={`${activePaper.settings.columns}-${activePaper.settings.columnScope}`}
                onChange={(e) => {
                  const [c, scope] = e.target.value.split('-');
                  updateSettings({
                    columns: Number(c) === 2 ? 2 : 1,
                    columnScope: scope === 'page' ? 'page' : 'questions',
                  });
                }}
                className="w-full rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1.5"
              >
                <option value="1-questions">1 Column</option>
                <option value="2-questions">2 Columns (Questions)</option>
                <option value="2-page">2 Columns (Whole Page)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-medium text-[#475569]">
                Font ({activePaper.settings.fontSizePt}pt)
              </span>
              <input
                type="range"
                min={8.5}
                max={14}
                step={0.5}
                value={activePaper.settings.fontSizePt}
                onChange={(e) => updateSettings({ fontSizePt: Number(e.target.value) })}
                className="mt-2 w-full accent-[#0F5E4D]"
              />
            </label>

            <label className="space-y-1">
              <span className="font-medium text-[#475569]">
                Margin ({activePaper.settings.marginMm}mm)
              </span>
              <input
                type="range"
                min={6}
                max={25}
                step={1}
                value={activePaper.settings.marginMm}
                onChange={(e) => updateSettings({ marginMm: Number(e.target.value) })}
                className="mt-2 w-full accent-[#0F5E4D]"
              />
            </label>

            <label className="space-y-1">
              <span className="font-medium text-[#475569]">
                {uiLang === 'bn'
                  ? `লাইনের দূরত্ব (${(activePaper.settings.lineSpacing ?? 1.72).toFixed(2)})`
                  : uiLang === 'ar'
                  ? `تباعد الأسطر (${(activePaper.settings.lineSpacing ?? 1.72).toFixed(2)})`
                  : `Line Spacing (${(activePaper.settings.lineSpacing ?? 1.72).toFixed(2)})`}
              </span>
              <input
                type="range"
                min={1.2}
                max={2.6}
                step={0.05}
                value={activePaper.settings.lineSpacing ?? 1.72}
                onChange={(e) => updateSettings({ lineSpacing: Number(e.target.value) })}
                className="mt-2 w-full accent-[#0F5E4D]"
              />
            </label>

            <label className="space-y-1">
              <span className="font-medium text-[#475569]">
                {uiLang === 'bn'
                  ? `প্রশ্নের ফাঁকা (${activePaper.settings.questionGapPx ?? 16}px)`
                  : uiLang === 'ar'
                  ? `فراغ الأسئلة (${activePaper.settings.questionGapPx ?? 16}px)`
                  : `Question Gap (${activePaper.settings.questionGapPx ?? 16}px)`}
              </span>
              <input
                type="range"
                min={4}
                max={48}
                step={2}
                value={activePaper.settings.questionGapPx ?? 16}
                onChange={(e) => updateSettings({ questionGapPx: Number(e.target.value) })}
                className="mt-2 w-full accent-[#0F5E4D]"
              />
            </label>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[#EEF1F5] pt-3 text-xs text-[#334155]">
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={activePaper.settings.showStudentBox}
                onChange={(e) => updateSettings({ showStudentBox: e.target.checked })}
                className="accent-[#0F5E4D]"
              />
              Name box
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={activePaper.settings.showRollBox}
                onChange={(e) => updateSettings({ showRollBox: e.target.checked })}
                className="accent-[#0F5E4D]"
              />
              Roll box
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={activePaper.settings.showDateBox}
                onChange={(e) => updateSettings({ showDateBox: e.target.checked })}
                className="accent-[#0F5E4D]"
              />
              Date box
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={activePaper.settings.showMarksBox}
                onChange={(e) => updateSettings({ showMarksBox: e.target.checked })}
                className="accent-[#0F5E4D]"
              />
              Obtained marks box
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={Boolean(activePaper.settings.twoUpLandscape)}
                onChange={(e) => updateSettings({ twoUpLandscape: e.target.checked })}
                className="accent-[#0F5E4D]"
              />
              2-up (A4 Landscape half-sheet)
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={Boolean(activePaper.settings.marksBrackets)}
                onChange={(e) => updateSettings({ marksBrackets: e.target.checked })}
                className="accent-[#0F5E4D]"
              />
              Brackets around marks ([১০])
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={activePaper.settings.columnRule !== false}
                onChange={(e) => updateSettings({ columnRule: e.target.checked })}
                className="accent-[#0F5E4D]"
              />
              Column divider line
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={Boolean(activePaper.settings.restartNumbering)}
                onChange={(e) => updateSettings({ restartNumbering: e.target.checked })}
                className="accent-[#0F5E4D]"
              />
              Restart numbering at each section
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={activePaper.settings.useLocalDigits !== false}
                onChange={(e) => updateSettings({ useLocalDigits: e.target.checked })}
                className="accent-[#0F5E4D]"
              />
              Use Bangla/Arabic digits
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={activePaper.settings.showAnswerKeyPage}
                onChange={(e) => updateSettings({ showAnswerKeyPage: e.target.checked })}
                className="accent-[#0F5E4D]"
              />
              Answer key page
            </label>
            {papers.length > 1 && (
              confirmDeletePaper ? (
                <div className="ms-auto inline-flex items-center gap-1.5 rounded-md border border-[#DC2626]/30 bg-[#FEF2F2] px-2 py-1 text-[11px]">
                  <span className="font-medium text-[#991B1B]">
                    {uiLang === 'bn' ? 'মুছে ফেলবেন?' : uiLang === 'ar' ? 'حذف الورقة؟' : 'Delete paper?'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDeletePaper(false);
                      onDeletePaper(activePaper.id);
                    }}
                    className="rounded bg-[#B91C1C] px-2 py-0.5 font-semibold text-white"
                  >
                    {uiLang === 'bn' ? 'হ্যাঁ' : uiLang === 'ar' ? 'نعم' : 'Yes'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeletePaper(false)}
                    className="rounded border border-[#DCE1E8] bg-white px-2 py-0.5 text-[#475569]"
                  >
                    {uiLang === 'bn' ? 'না' : uiLang === 'ar' ? 'لا' : 'No'}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeletePaper(true)}
                  className="ms-auto inline-flex items-center gap-1 font-medium text-[#B91C1C] hover:underline"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {uiLang === 'bn' ? 'প্রশ্নপত্র মুছুন' : uiLang === 'ar' ? 'حذف الورقة' : 'Delete paper'}
                </button>
              )
            )}
          </div>
        </div>
      )}

      {/* Main Split Grid */}
      <div
        className={`print-flat grid grid-cols-1 gap-5 ${
          paneMode === 'split' ? 'lg:grid-cols-12' : 'lg:grid-cols-1'
        }`}
      >
        {/* LEFT: Paper Metadata + Question Composer */}
        {paneMode !== 'preview' && (
          <section
            ref={leftColumnRef}
            className={`no-print space-y-3.5 ${paneMode === 'split' ? 'lg:col-span-5' : 'mx-auto w-full max-w-3xl'}`}
          >
            {/* Collapsible Exam Blueprint (tucked away until needed) */}
            {showBlueprint && (
              <ExamBlueprintCard
                paper={activePaper}
                uiLang={uiLang}
                onUpdatePaper={onUpdatePaper}
              />
            )}

            {/* Calm One-Box Contextual AI Command */}
            <div className={`rounded-xl border bg-white p-2.5 transition-colors ${showQuickAI || quickBusy || pendingAIReview ? 'border-[#0F5E4D]/35 bg-[#F4FBF8]/70' : 'border-[#DCE1E8]'}`}>
              <div className="flex items-start gap-2">
                <textarea
                  rows={showQuickAI || quickPrompt.length > 0 ? 2 : 1}
                  dir="auto"
                  value={quickPrompt}
                  onFocus={() => setShowQuickAI(true)}
                  onChange={(e) => setQuickPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      e.preventDefault();
                      void handleQuickAsk();
                    }
                  }}
                  placeholder={
                    uiLang === 'bn'
                      ? 'AI-কে বলুন — যেমন: ৫টি MCQ যোগ করো…'
                      : uiLang === 'ar'
                      ? 'اطلب من المساعد — مثال: أضف ٥ أسئلة اختيار…'
                      : 'Ask AI to add questions…'
                  }
                  className={`min-h-[38px] min-w-0 flex-1 resize-none rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-2 text-xs leading-snug focus:border-[#0F5E4D] focus:outline-none ${
                    showQuickAI || quickPrompt.length > 0 ? '' : 'overflow-hidden whitespace-nowrap'
                  }`}
                />
                <div className="flex shrink-0 items-center gap-1.5">
                  {voiceSupported && (
                    <button
                      type="button"
                      onClick={toggleVoiceInput}
                      title={listening ? 'Stop voice input' : 'Voice input'}
                      aria-label={listening ? 'Stop voice input' : 'Voice input'}
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${
                        listening
                          ? 'border-[#B91C1C] bg-[#FEF2F2] text-[#B91C1C]'
                          : 'border-[#DCE1E8] bg-white text-[#475569] hover:border-[#0F5E4D] hover:text-[#0F5E4D]'
                      }`}
                    >
                      {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={quickBusy || !quickPrompt.trim()}
                    onClick={() => void handleQuickAsk()}
                    className="inline-flex h-8 items-center justify-center gap-1 rounded-lg bg-[#0F5E4D] px-3 text-xs font-medium text-white hover:bg-[#0B473A] disabled:opacity-45"
                  >
                    {quickBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    <span>{uiLang === 'bn' ? 'তৈরি' : uiLang === 'ar' ? 'إنشاء' : 'Generate'}</span>
                  </button>
                </div>
              </div>

              {(showQuickAI || quickPrompt.length > 0) && !quickBusy && !pendingAIReview && (
                <div className="mt-2 flex flex-wrap items-center gap-1">
                  {QUICK_ASK_CHIPS.map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => setQuickPrompt(chip.prompt)}
                      className="rounded-md border border-[#E2E8F0] bg-white px-2 py-0.5 text-[11px] text-[#475569] hover:border-[#0F5E4D] hover:text-[#0F5E4D]"
                    >
                      {chip.label}
                    </button>
                  ))}
                  {quickUndoReady && canUndo && (
                    <button
                      type="button"
                      onClick={() => {
                        onUndo();
                        setQuickUndoReady(false);
                      }}
                      className="ms-auto inline-flex items-center gap-1 text-[11px] font-medium text-[#B45309] hover:underline"
                    >
                      <Undo2 className="h-3 w-3" />
                      {uiLang === 'bn' ? 'পিছনে' : uiLang === 'ar' ? 'تراجع' : 'Undo'}
                    </button>
                  )}
                </div>
              )}

              {quickBusy && aiProgress && (
                <div className="mt-2">
                  <AIProgressBanner
                    uiLang={uiLang}
                    progress={aiProgress}
                    onCancel={handleCancelQuickAsk}
                  />
                </div>
              )}

              {quickError && (
                <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1.5 text-[11px] font-medium text-[#B91C1C]">
                  <span>{quickError}</span>
                  {!quickErrorNeedsKey && quickPrompt.trim() && (
                    <button
                      type="button"
                      disabled={quickBusy}
                      onClick={() => void handleQuickAsk()}
                      className="font-semibold underline hover:text-[#991B1B] disabled:opacity-50"
                    >
                      {uiLang === 'bn' ? 'আবার চেষ্টা' : uiLang === 'ar' ? 'إعادة المحاولة' : 'Try Again'}
                    </button>
                  )}
                  {quickErrorNeedsKey && (
                    <button
                      type="button"
                      onClick={onOpenAISettings}
                      className="font-semibold underline"
                    >
                      {uiLang === 'bn' ? 'AI সেটিংস খুলুন' : uiLang === 'ar' ? 'فتح إعدادات AI' : 'Open AI Settings'}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Preview-before-Insert AI Review Gate */}
            {pendingAIReview && (
              <AIReviewCard
                uiLang={uiLang}
                paperLang={activePaper.settings.paperLang}
                questions={pendingAIReview.questions}
                warnings={pendingAIReview.warnings}
                targetMarks={activePaper.fullMarks}
                onInsert={handleConfirmPendingAI}
                onDiscard={() => setPendingAIReview(null)}
                onRemoveQuestion={(id) =>
                  setPendingAIReview((prev) => {
                    if (!prev) return null;
                    const next = prev.questions.filter((q) => q.id !== id);
                    return next.length === 0 ? null : { ...prev, questions: next };
                  })
                }
              />
            )}

            {/* Quiet utility toggles (Blueprint & Math/Harakat kept off the default surface) */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-0.5 text-[11px] text-[#64748B]">
              <button
                type="button"
                onClick={() => setShowBlueprint((v) => !v)}
                className={`font-medium hover:text-[#0F5E4D] ${showBlueprint ? 'text-[#0F5E4D]' : ''}`}
              >
                {showBlueprint
                  ? uiLang === 'bn' ? '− ব্লুপ্রিন্ট লুকান' : '− Hide blueprint'
                  : uiLang === 'bn' ? '+ ব্লুপ্রিন্ট' : '+ Exam blueprint'}
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setShowSymbols((v) => !v)}
                className={`font-medium hover:text-[#0F5E4D] ${showSymbols ? 'text-[#0F5E4D]' : ''}`}
              >
                {showSymbols
                  ? uiLang === 'bn' ? '− চিহ্ন লুকান' : '− Hide symbols'
                  : uiLang === 'bn' ? '+ গণিত / হরকত' : '+ Math / Harakat'}
              </button>
            </div>

            {/* Collapsible Header Info Card */}
            <div className="overflow-hidden rounded-xl border border-[#DCE1E8] bg-white">
              <button
                type="button"
                onClick={() => setHeaderOpen((v) => !v)}
                className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-start transition-colors hover:bg-[#FAFBFD]"
              >
                <div className="min-w-0">
                  <span className="text-xs font-semibold text-[#17202A]">
                    {uiLang === 'bn' ? 'শিরোনাম ও পরীক্ষার তথ্য' : uiLang === 'ar' ? 'ترويسة ومعلومات الاختبار' : 'Header & Exam Info'}
                  </span>
                  <span className="ms-2 truncate text-[11px] text-[#64748B]">
                    {[activePaper.className, activePaper.subject, activePaper.examTitle]
                      .filter(Boolean)
                      .join(' · ') || '—'}
                  </span>
                </div>
                {headerOpen ? (
                  <ChevronDown className="h-4 w-4 shrink-0 text-[#5B6575]" />
                ) : (
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#5B6575]" />
                )}
              </button>
              {headerOpen && (
                <div className="grid grid-cols-1 gap-2 border-t border-[#EEF1F5] p-3.5 sm:grid-cols-2">
                  <input
                    type="text"
                    data-origin-key="header:schoolName"
                    onFocus={() => setSelectedTarget({ kind: 'header', field: 'schoolName' })}
                    value={activePaper.schoolName}
                    onChange={(e) =>
                      onUpdatePaper({ ...activePaper, schoolName: e.target.value })
                    }
                    placeholder={
                      uiLang === 'bn' ? 'প্রতিষ্ঠানের নাম' : uiLang === 'ar' ? 'اسم المدرسة / المعهد' : 'School / Madrasa Name'
                    }
                    className="rounded-lg border border-[#DCE1E8] px-3 py-1.5 text-sm font-medium focus:border-[#0F5E4D] focus:outline-none sm:col-span-2"
                  />
                  <input
                    type="text"
                    dir="auto"
                    data-origin-key="header:schoolNameAlt"
                    onFocus={() => setSelectedTarget({ kind: 'header', field: 'schoolNameAlt' })}
                    value={activePaper.schoolNameAlt ?? ''}
                    onChange={(e) =>
                      onUpdatePaper({ ...activePaper, schoolNameAlt: e.target.value })
                    }
                    placeholder={
                      uiLang === 'bn'
                        ? 'আরবি / বিকল্প নাম (ঐচ্ছিক)'
                        : uiLang === 'ar'
                        ? 'اسم ثانوي / عربي (اختياري)'
                        : 'Arabic / Secondary Name (optional)'
                    }
                    className="rounded-lg border border-[#DCE1E8] px-3 py-1.5 text-xs focus:border-[#0F5E4D] focus:outline-none sm:col-span-2"
                  />
                  <input
                    type="text"
                    data-origin-key="header:examTitle"
                    onFocus={() => setSelectedTarget({ kind: 'header', field: 'examTitle' })}
                    value={activePaper.examTitle}
                    onChange={(e) =>
                      onUpdatePaper({ ...activePaper, examTitle: e.target.value })
                    }
                    placeholder={
                      uiLang === 'bn' ? 'পরীক্ষার নাম' : uiLang === 'ar' ? 'عنوان الاختبار' : 'Exam Title'
                    }
                    className="rounded-lg border border-[#DCE1E8] px-3 py-1.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
                  />
                  <input
                    type="text"
                    data-origin-key="header:schoolAddress"
                    onFocus={() => setSelectedTarget({ kind: 'header', field: 'schoolAddress' })}
                    value={activePaper.schoolAddress}
                    onChange={(e) =>
                      onUpdatePaper({ ...activePaper, schoolAddress: e.target.value })
                    }
                    placeholder={
                      uiLang === 'bn' ? 'ঠিকানা (ঐচ্ছিক)' : uiLang === 'ar' ? 'العنوان (اختياري)' : 'Address (optional)'
                    }
                    className="rounded-lg border border-[#DCE1E8] px-3 py-1.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
                  />
                  <input
                    type="text"
                    data-origin-key="header:className"
                    onFocus={() => setSelectedTarget({ kind: 'header', field: 'className' })}
                    value={activePaper.className}
                    onChange={(e) =>
                      onUpdatePaper({ ...activePaper, className: e.target.value })
                    }
                    placeholder={uiLang === 'bn' ? 'শ্রেণি' : uiLang === 'ar' ? 'الصف' : 'Class'}
                    className="rounded-lg border border-[#DCE1E8] px-3 py-1.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
                  />
                  <input
                    type="text"
                    data-origin-key="header:subject"
                    onFocus={() => setSelectedTarget({ kind: 'header', field: 'subject' })}
                    value={activePaper.subject}
                    onChange={(e) =>
                      onUpdatePaper({ ...activePaper, subject: e.target.value })
                    }
                    placeholder={uiLang === 'bn' ? 'বিষয়' : uiLang === 'ar' ? 'المادة' : 'Subject'}
                    className="rounded-lg border border-[#DCE1E8] px-3 py-1.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
                  />
                  <input
                    type="text"
                    data-origin-key="header:duration"
                    onFocus={() => setSelectedTarget({ kind: 'header', field: 'duration' })}
                    value={activePaper.duration}
                    onChange={(e) =>
                      onUpdatePaper({ ...activePaper, duration: e.target.value })
                    }
                    placeholder={uiLang === 'bn' ? 'সময়' : uiLang === 'ar' ? 'الوقت / المدة' : 'Time / Duration'}
                    className="rounded-lg border border-[#DCE1E8] px-3 py-1.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
                  />
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      data-origin-key="header:fullMarks"
                      onFocus={() => setSelectedTarget({ kind: 'header', field: 'fullMarks' })}
                      value={activePaper.fullMarks}
                      onChange={(e) =>
                        onUpdatePaper({
                          ...activePaper,
                          fullMarks: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      placeholder={uiLang === 'bn' ? 'পূর্ণমান' : uiLang === 'ar' ? 'الدرجة الكاملة' : 'Full Marks'}
                      className="w-full rounded-lg border border-[#DCE1E8] px-3 py-1.5 font-mono text-xs focus:border-[#0F5E4D] focus:outline-none"
                    />
                    <input
                      type="text"
                      data-origin-key="header:paperCode"
                      onFocus={() => setSelectedTarget({ kind: 'header', field: 'paperCode' })}
                      value={activePaper.paperCode}
                      onChange={(e) =>
                        onUpdatePaper({ ...activePaper, paperCode: e.target.value })
                      }
                      placeholder={uiLang === 'bn' ? 'সেট' : uiLang === 'ar' ? 'النموذج' : 'Set'}
                      className="w-24 rounded-lg border border-[#DCE1E8] px-2.5 py-1.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
                    />
                  </div>
                  <input
                    type="text"
                    data-origin-key="header:instructions"
                    onFocus={() => setSelectedTarget({ kind: 'header', field: 'instructions' })}
                    value={activePaper.instructions}
                    onChange={(e) =>
                      onUpdatePaper({ ...activePaper, instructions: e.target.value })
                    }
                    placeholder={
                      uiLang === 'bn' ? 'সাধারণ নির্দেশনা (ঐচ্ছিক)...' : uiLang === 'ar' ? 'تعليمات عامة (اختياري)...' : 'Instructions (optional)...'
                    }
                    className="rounded-lg border border-[#DCE1E8] px-3 py-1.5 text-xs focus:border-[#0F5E4D] focus:outline-none sm:col-span-2"
                  />
                </div>
              )}
            </div>

            {/* Collapsible Math Symbol Bar & Arabic Harakat Bar */}
            {showSymbols && (
              <div className="rounded-xl border border-[#DCE1E8] bg-white px-3 py-2">
                <div className="flex flex-wrap items-center gap-1">
                  <span className="me-1 text-[11px] font-medium text-[#64748B]">Math:</span>
                  {MATH_SYMBOLS.map((sym) => (
                    <button
                      key={sym.label}
                      type="button"
                      onClick={() => insertTokenIntoFocused(sym.insert)}
                      className="rounded border border-[#E2E6EC] bg-[#F8FAFC] px-1.5 py-0.5 font-mono text-[11px] text-[#17202A] hover:border-[#0F5E4D] hover:text-[#0F5E4D]"
                    >
                      {sym.label}
                    </button>
                  ))}
                </div>
                {(activePaper.settings.paperLang === 'ar' ||
                  activePaper.settings.paperLang === 'bn') && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1 border-t border-[#EEF1F5] pt-1.5">
                    <span className="me-1 text-[11px] font-medium text-[#64748B]">Harakat:</span>
                    {ARABIC_HARAKAT.map((ch, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => insertTokenIntoFocused(ch)}
                        className="rounded border border-[#E2E6EC] bg-[#F8FAFC] px-2 py-0.5 text-sm text-[#17202A] hover:border-[#0F5E4D]"
                      >
                        {ch}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Quick-Add Question Toolbar + Expand/Collapse */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {QUICK_ADD_KINDS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => addQuestion(k)}
                    className="inline-flex min-h-[36px] items-center gap-1 whitespace-nowrap rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#17202A] transition-colors hover:border-[#0F5E4D] hover:text-[#0F5E4D]"
                  >
                    <Plus className="h-3 w-3" />
                    {getKindLabel(k, uiLang)}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setShowTemplates((v) => !v)}
                  className="inline-flex min-h-[36px] items-center gap-1 whitespace-nowrap rounded-lg border border-[#0F5E4D]/35 bg-[#F0FDF9] px-2.5 py-1 text-[11.5px] font-semibold text-[#0F5E4D] hover:bg-[#E1F7F1]"
                >
                  {showTemplates ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                  {uiLang === 'bn' ? 'টেমপ্লেট (২৮)' : uiLang === 'ar' ? 'قوالب (28)' : 'Templates (28)'}
                </button>
              </div>
              {showTemplates && (
                <QuestionTemplatePicker
                  uiLang={uiLang}
                  defaultExpanded
                  onSelectTemplate={addFromTemplate}
                />
              )}

              {activePaper.questions.length > 1 && (
                <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                  <span>
                    {activePaper.questions.length}{' '}
                    {uiLang === 'bn' ? 'টি ব্লক' : uiLang === 'ar' ? 'عناصر' : 'blocks'}
                  </span>
                  <button
                    type="button"
                    onClick={allCollapsed ? expandAll : collapseAll}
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
              )}
            </div>

            {/* Quiet Quality Status Indicator (expands only when clicked) */}
            {activePaper.questions.length > 0 &&
              (() => {
                const report = evaluatePaperQuality(activePaper);
                const issueCount = report.issues.length;
                return (
                  <div className="text-[11px]">
                    <button
                      type="button"
                      onClick={() => setShowQualityDetails((v) => !v)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-start transition-colors tabular-nums ${
                        report.allPassed
                          ? 'border-[#0F5E4D]/25 bg-[#F4FBF8] text-[#0F5E4D]'
                          : 'border-[#D97706]/30 bg-[#FFFBEB] text-[#92400E]'
                      }`}
                    >
                      <span className="font-medium">
                        {report.allPassed
                          ? uiLang === 'bn'
                            ? 'প্রশ্নপত্র প্রস্তুত'
                            : uiLang === 'ar'
                            ? 'الورقة جاهزة'
                            : 'Paper ready'
                          : uiLang === 'bn'
                          ? `${toLocalDigits(issueCount, 'bn', true)}টি বিষয় দেখুন`
                          : uiLang === 'ar'
                          ? `${issueCount} ملاحظات للمراجعة`
                          : `${issueCount} ${issueCount === 1 ? 'thing' : 'things'} to review`}
                      </span>
                      <span className="font-mono font-semibold opacity-90">
                        {toLocalDigits(totalMarks, activePaper.settings.paperLang)} /{' '}
                        {toLocalDigits(activePaper.fullMarks, activePaper.settings.paperLang)}
                      </span>
                    </button>
                    {showQualityDetails && issueCount > 0 && (
                      <ul className="mt-1 space-y-1 rounded-lg border border-[#DCE1E8] bg-white px-3 py-2 text-[11px] text-[#92400E]">
                        {report.issues.slice(0, 6).map((iss, i) => (
                          <li key={`${iss.checkId}-${i}`}>· {iss.message}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })()}

            {/* Editable Question Cards (Collapsible + Drag-and-Drop) */}
            <div className="space-y-2.5" onFocusCapture={handleCaptureEditable}>
              {activePaper.questions.map((q, idx) => {
                const isCollapsed = collapsedIds.has(q.id);
                const qMarks = calculateQuestionMarks(q);
                const subStyle =
                  q.subStyle ??
                  (activePaper.settings.paperLang === 'bn'
                    ? 'bn-paren'
                    : activePaper.settings.paperLang === 'ar'
                    ? 'ar-alpha'
                    : 'en-paren');

                return (
                  <div
                    key={q.id}
                    draggable
                    onDragStart={() => setDragIdx(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIdx !== null && dragIdx !== idx) {
                        moveQuestion(dragIdx, idx);
                      }
                      setDragIdx(null);
                    }}
                    onFocus={() => setFocusedQId(q.id)}
                    className={`rounded-xl border bg-white p-3 transition-colors ${
                      focusedQId === q.id ? 'border-[#0F5E4D]' : 'border-[#DCE1E8]'
                    }`}
                  >
                    {/* Card Header Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 sm:flex-nowrap">
                      <div className="flex min-w-[120px] flex-1 items-center gap-1.5 text-xs font-medium text-[#475569]">
                        <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-[#94A3B8]" />
                        <button
                          type="button"
                          onClick={() => toggleCollapse(q.id)}
                          aria-label={isCollapsed ? 'Expand question' : 'Collapse question'}
                          className="rounded p-0.5 text-[#64748B] hover:bg-[#F1F4F9]"
                        >
                          {isCollapsed ? (
                            <ChevronRight className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <span className="shrink-0 font-semibold text-[#17202A]">
                          {getKindLabel(q.kind, uiLang)}
                        </span>
                        {q.kind === 'mcq' &&
                          (typeof q.answerIndex !== 'number' ||
                            q.answerIndex < 0 ||
                            q.answerIndex >= (q.options?.length ?? 0)) && (
                            <span className="shrink-0 text-[11px] font-medium text-[#92400E]">
                              · {uiLang === 'bn' ? 'উত্তর বাছুন' : uiLang === 'ar' ? 'اختر الإجابة' : 'Pick answer'}
                            </span>
                          )}
                        {isCollapsed && (
                          <span className="truncate text-[#64748B]">
                            — {q.passageTitle || q.text || '(empty)'}
                          </span>
                        )}
                        {q.source === 'ai' && (
                          <span className="shrink-0 text-[11px] font-medium text-[#B45309]">· AI</span>
                        )}
                      </div>

                      <div className="ms-auto flex max-w-full shrink-0 flex-wrap items-center justify-end gap-0.5 sm:ms-0 sm:flex-nowrap">
                        {q.kind !== 'section' && (
                          <select
                            aria-label="Question language"
                            title="Per-question language"
                            value={q.lang ?? activePaper.settings.paperLang}
                            onChange={(e) =>
                              updateQuestion(q.id, {
                                ...q,
                                lang: e.target.value as PaperLang,
                              })
                            }
                            className="me-1 rounded border border-[#DCE1E8] bg-[#F8FAFC] px-1 py-0.5 text-[10.5px] font-medium text-[#475569]"
                          >
                            <option value="bn">BN</option>
                            <option value="en">EN</option>
                            <option value="ar">AR</option>
                          </select>
                        )}
                        {q.kind !== 'section' && q.kind !== 'passage' && q.kind !== 'cq' && (
                          <input
                            type="number"
                            min={0}
                            step={0.5}
                            value={q.marks}
                            onChange={(e) =>
                              updateQuestion(q.id, {
                                ...q,
                                marks: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            aria-label="Marks"
                            title="Marks"
                            className="me-1 w-14 rounded border border-[#DCE1E8] px-1.5 py-0.5 text-center font-mono text-xs"
                          />
                        )}
                        {q.kind === 'cq' && (
                          <span className="me-1 font-mono text-[11px] font-semibold text-[#475569]">
                            {qMarks}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => setMobileSheetQId(q.id)}
                          aria-label="Edit in full sheet"
                          title={uiLang === 'bn' ? 'বড় পর্দায় এডিট' : 'Focused edit'}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#0F5E4D] hover:bg-[#F0FDF9] lg:hidden"
                        >
                          <PenLine className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveQuestion(idx, idx - 1)}
                          disabled={idx === 0}
                          aria-label="Move up"
                          className="rounded p-1 text-[#64748B] hover:bg-[#F1F4F9] disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveQuestion(idx, idx + 1)}
                          disabled={idx === activePaper.questions.length - 1}
                          aria-label="Move down"
                          className="rounded p-1 text-[#64748B] hover:bg-[#F1F4F9] disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        {q.kind !== 'section' && (
                          <button
                            type="button"
                            onClick={() => {
                              onSaveQuestionToBank(q);
                              flash(
                                uiLang === 'bn'
                                  ? 'প্রশ্ন ব্যাংকে সংরক্ষিত হয়েছে।'
                                  : uiLang === 'ar'
                                  ? 'تم الحفظ في بنك الأسئلة.'
                                  : 'Saved to question bank.'
                              );
                            }}
                            title={s.saveToBank}
                            aria-label={s.saveToBank}
                            className="rounded p-1 text-[#64748B] hover:bg-[#F0FDF9] hover:text-[#0F5E4D]"
                          >
                            <BookmarkPlus className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => duplicateQuestion(q.id)}
                          aria-label="Duplicate"
                          className="rounded p-1 text-[#64748B] hover:bg-[#F1F4F9]"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteQuestion(q.id)}
                          aria-label="Delete"
                          className="rounded p-1 text-[#64748B] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Expanded Card Body */}
                    {!isCollapsed && (
                      <div className="mt-2 space-y-2">
                        {q.kind !== 'section' && q.kind !== 'drawing' && (
                          <QuestionAIActions
                            paper={activePaper}
                            question={q}
                            qLang={q.lang ?? activePaper.settings.paperLang}
                            uiLang={uiLang}
                            paperPurpose={activePaper.settings.paperPurpose ?? 'question-paper'}
                            aiSettings={aiSettings}
                            onApplyPatch={(patch) => updateQuestion(q.id, { ...q, ...patch })}
                            onOpenAISettings={onOpenAISettings}
                          />
                        )}
                        {q.kind === 'passage' && (
                          <input
                            type="text"
                            dir="auto"
                            value={q.passageTitle ?? ''}
                            onChange={(e) =>
                              updateQuestion(q.id, { ...q, passageTitle: e.target.value })
                            }
                            placeholder="Passage title (e.g. Seen Passage / النص المدروس)"
                            className="w-full rounded-lg border border-[#DCE1E8] px-2.5 py-1 text-xs font-medium focus:border-[#0F5E4D] focus:outline-none"
                          />
                        )}

                        {q.kind === 'mcq' && (
                          <input
                            type="text"
                            dir="auto"
                            value={q.stem ?? ''}
                            onChange={(e) => updateQuestion(q.id, { ...q, stem: e.target.value })}
                            placeholder="Optional stem / উদ্দীপক shown above this MCQ"
                            className="w-full rounded-lg border border-[#EEF1F5] bg-[#FAFAFA] px-2.5 py-1 text-xs focus:border-[#0F5E4D] focus:outline-none"
                          />
                        )}

                        <textarea
                          rows={q.kind === 'section' || q.kind === 'grid' || q.kind === 'drawing' ? 1 : 2}
                          dir={(q.lang ?? activePaper.settings.paperLang) === 'ar' ? 'rtl' : 'ltr'}
                          data-origin-key={`q:${q.id}`}
                          onFocus={() =>
                            setSelectedTarget({
                              kind: q.kind === 'section' ? 'section' : 'question',
                              questionId: q.id,
                            })
                          }
                          value={q.text}
                          onChange={(e) => updateQuestion(q.id, { ...q, text: e.target.value })}
                          placeholder={
                            q.kind === 'section'
                              ? 'Section title...'
                              : q.kind === 'passage'
                              ? 'Instruction (e.g. Read the passage and answer the questions):'
                              : 'Write question text (use $LaTeX$ for equations)...'
                          }
                          className="w-full resize-y rounded-lg border border-[#DCE1E8] px-2.5 py-1.5 text-sm focus:border-[#0F5E4D] focus:outline-none"
                        />

                        {q.kind === 'passage' && (
                          <textarea
                            rows={4}
                            dir="auto"
                            value={q.passageBody ?? ''}
                            onChange={(e) =>
                              updateQuestion(q.id, { ...q, passageBody: e.target.value })
                            }
                            placeholder="Paste reading passage text here..."
                            className="w-full resize-y rounded-lg border border-[#DCE1E8] px-2.5 py-1.5 text-xs leading-relaxed focus:border-[#0F5E4D] focus:outline-none"
                          />
                        )}

                        {q.kind === 'section' && (
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                            <input
                              type="text"
                              value={q.subtitle ?? ''}
                              onChange={(e) => updateQuestion(q.id, { ...q, subtitle: e.target.value })}
                              placeholder="Subtitle / marks note (optional)"
                              className="w-full rounded-lg border border-[#EEF1F5] px-2.5 py-1 text-xs focus:border-[#0F5E4D] focus:outline-none sm:col-span-2"
                            />
                            <input
                              type="number"
                              min={0}
                              max={50}
                              value={q.requiredCount ?? ''}
                              onChange={(e) => {
                                const raw = e.target.value.trim();
                                const num = raw === '' ? undefined : Math.max(0, Math.floor(Number(raw) || 0));
                                onUpdatePaper(
                                  setSectionRequiredCount(activePaper, q.id, num && num > 0 ? num : undefined)
                                );
                              }}
                              aria-label="Required questions to answer"
                              placeholder={
                                uiLang === 'bn'
                                  ? 'যেকোনো (টি)'
                                  : uiLang === 'ar'
                                  ? 'المطلوب'
                                  : 'Answer any #'
                              }
                              className="w-full rounded-lg border border-[#EEF1F5] px-2.5 py-1 text-xs tabular-nums focus:border-[#0F5E4D] focus:outline-none"
                            />
                          </div>
                        )}

                        {q.kind !== 'section' && q.kind !== 'passage' && q.kind !== 'mcq' && (
                          <input
                            type="text"
                            value={q.choiceNote ?? ''}
                            onChange={(e) =>
                              updateQuestion(q.id, { ...q, choiceNote: e.target.value })
                            }
                            placeholder="Optional choice note, e.g. (যেকোন ৫টি) or (any 10)"
                            className="w-full rounded-lg border border-[#EEF1F5] px-2.5 py-1 text-xs focus:border-[#0F5E4D] focus:outline-none"
                          />
                        )}

                        {/* MCQ Editor + i/ii/iii Toggle */}
                        {q.kind === 'mcq' && (
                          <div className="space-y-1.5">
                            {q.statements && q.statements.length > 0 && (
                              <div className="space-y-1 rounded-lg border border-[#E2E6EC] bg-[#F8FAFC] p-2">
                                {q.statements.map((st, sIdx) => (
                                  <div key={sIdx} className="flex items-center gap-1.5">
                                    <span className="w-6 text-xs font-semibold text-[#475569]">
                                      {['i)', 'ii)', 'iii)', 'iv)'][sIdx] ?? `${sIdx + 1})`}
                                    </span>
                                    <input
                                      type="text"
                                      dir="auto"
                                      value={st}
                                      onChange={(e) => {
                                        const nextSt = [...(q.statements || [])];
                                        nextSt[sIdx] = e.target.value;
                                        updateQuestion(q.id, { ...q, statements: nextSt });
                                      }}
                                      placeholder={`Statement ${sIdx + 1}`}
                                      className="min-w-0 flex-1 rounded border border-[#DCE1E8] bg-white px-2 py-1 text-xs focus:border-[#0F5E4D] focus:outline-none"
                                    />
                                  </div>
                                ))}
                                <input
                                  type="text"
                                  value={q.statementPrompt ?? ''}
                                  onChange={(e) =>
                                    updateQuestion(q.id, { ...q, statementPrompt: e.target.value })
                                  }
                                  placeholder="নিচের কোনটি সঠিক?"
                                  className="w-full rounded border border-[#DCE1E8] bg-white px-2 py-1 text-xs font-medium focus:border-[#0F5E4D] focus:outline-none"
                                />
                              </div>
                            )}

                            {q.options && (
                              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                                {q.options.map((opt, optIdx) => (
                                  <div key={optIdx} className="flex items-center gap-1.5">
                                    <input
                                      type="radio"
                                      name={`ans-${q.id}`}
                                      checked={typeof q.answerIndex === 'number' && q.answerIndex === optIdx}
                                      onChange={() =>
                                        updateQuestion(q.id, { ...q, answerIndex: optIdx })
                                      }
                                      title="Mark correct answer"
                                      className="accent-[#0F5E4D]"
                                    />
                                    <input
                                      type="text"
                                      dir={(q.lang ?? activePaper.settings.paperLang) === 'ar' ? 'rtl' : 'ltr'}
                                      value={opt}
                                      onChange={(e) => {
                                        const opts = [...(q.options ?? [])];
                                        opts[optIdx] = e.target.value;
                                        updateQuestion(q.id, { ...q, options: opts });
                                      }}
                                      placeholder={`Option ${optIdx + 1}`}
                                      className="min-w-0 flex-1 rounded border border-[#DCE1E8] px-2 py-1 text-xs focus:border-[#0F5E4D] focus:outline-none"
                                    />
                                  </div>
                                ))}
                              </div>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
                              <button
                                type="button"
                                onClick={() => toggleMultiStatementMcq(q)}
                                className={`rounded border px-2 py-0.5 font-medium ${
                                  q.statements?.length
                                    ? 'border-[#0F5E4D] bg-[#F0FDF9] text-[#0F5E4D]'
                                    : 'border-[#DCE1E8] hover:border-[#0F5E4D] hover:text-[#0F5E4D]'
                                }`}
                              >
                                {q.statements?.length ? 'Remove i/ii/iii' : '+ Insert i/ii/iii'}
                              </button>
                              <div className="flex items-center gap-1">
                                <span>Grid:</span>
                                {(['auto', 1, 2, 4] as McqColsOption[]).map((cols) => (
                                  <button
                                    key={String(cols)}
                                    type="button"
                                    onClick={() => updateQuestion(q.id, { ...q, mcqCols: cols })}
                                    className={`rounded px-1.5 py-0.5 ${
                                      (q.mcqCols ?? 'auto') === cols
                                        ? 'bg-[#E6F2EF] font-semibold text-[#0F5E4D]'
                                        : 'hover:bg-[#F1F4F9]'
                                    }`}
                                  >
                                    {cols === 'auto' ? 'Auto' : `${cols} col`}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Group / Sub-item List Editor with Bulk Quick-Paste */}
                        {q.kind === 'group' && (
                          <div className="space-y-2 rounded-lg border border-[#EEF1F5] bg-[#F8FAFC] p-2.5">
                            <div className="flex flex-wrap items-center gap-2 text-[11px]">
                              <label className="flex items-center gap-1 text-[#475569]">
                                Label:
                                <select
                                  value={subStyle}
                                  onChange={(e) =>
                                    updateQuestion(q.id, {
                                      ...q,
                                      subStyle: e.target.value as SubItemStyle,
                                    })
                                  }
                                  className="rounded border border-[#DCE1E8] bg-white px-1.5 py-0.5"
                                >
                                  <option value="bn-paren">ক) খ) গ)</option>
                                  <option value="en-paren">a) b) c)</option>
                                  <option value="roman">i) ii) iii)</option>
                                  <option value="bn-num">১) ২) ৩)</option>
                                  <option value="ar-num">(١) (٢) (٣)</option>
                                  <option value="ar-alpha">(أ) (ب) (ج)</option>
                                </select>
                              </label>
                              <label className="flex items-center gap-1 text-[#475569]">
                                Cols:
                                <select
                                  value={q.subCols ?? 1}
                                  onChange={(e) =>
                                    updateQuestion(q.id, {
                                      ...q,
                                      subCols: Number(e.target.value) as 1 | 2 | 3,
                                    })
                                  }
                                  className="rounded border border-[#DCE1E8] bg-white px-1.5 py-0.5"
                                >
                                  <option value={1}>1</option>
                                  <option value={2}>2</option>
                                  <option value={3}>3</option>
                                </select>
                              </label>
                              <button
                                type="button"
                                onClick={() => {
                                  setBulkOpenId(bulkOpenId === q.id ? null : q.id);
                                  setBulkText('');
                                }}
                                className="ms-auto rounded border border-[#0F5E4D]/35 bg-white px-2 py-0.5 font-medium text-[#0F5E4D] hover:bg-[#F0FDF9]"
                              >
                                Bulk paste lines
                              </button>
                            </div>

                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                dir="auto"
                                value={q.wordList ?? ''}
                                onChange={(e) =>
                                  updateQuestion(q.id, { ...q, wordList: e.target.value })
                                }
                                placeholder="Optional word list / word bank (comma-separated)"
                                className="min-w-0 flex-1 rounded border border-[#DCE1E8] bg-white px-2 py-1 text-xs"
                              />
                              <label className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-[11px] text-[#475569]">
                                <input
                                  type="checkbox"
                                  checked={Boolean(q.wordListBoxed)}
                                  onChange={(e) =>
                                    updateQuestion(q.id, { ...q, wordListBoxed: e.target.checked })
                                  }
                                  className="accent-[#0F5E4D]"
                                />
                                Boxed
                              </label>
                            </div>

                            {bulkOpenId === q.id && (
                              <div className="space-y-1.5 rounded border border-[#0F5E4D]/30 bg-white p-2">
                                <textarea
                                  rows={4}
                                  dir="auto"
                                  value={bulkText}
                                  onChange={(e) => setBulkText(e.target.value)}
                                  placeholder="Paste one question per line. We'll automatically split & number them (ক/খ/গ or a/b/c)."
                                  className="w-full rounded border border-[#DCE1E8] px-2 py-1 text-xs focus:border-[#0F5E4D] focus:outline-none"
                                />
                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setBulkOpenId(null)}
                                    className="text-xs text-[#64748B]"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => applyBulkPasteToGroup(q)}
                                    className="rounded bg-[#0F5E4D] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#0B473A]"
                                  >
                                    Add lines
                                  </button>
                                </div>
                              </div>
                            )}

                            <div className="space-y-1">
                              {(q.subItems || []).map((item, sIdx) => (
                                <div key={item.id} className="flex items-center gap-1.5">
                                  <span className="w-7 shrink-0 text-center text-xs font-semibold text-[#475569]">
                                    {formatSubItemLabel(sIdx, subStyle)}
                                  </span>
                                  <input
                                    type="text"
                                    dir={(q.lang ?? activePaper.settings.paperLang) === 'ar' ? 'rtl' : 'ltr'}
                                    ref={(el) => {
                                      if (el && pendingSubFocusIdRef.current === item.id) {
                                        pendingSubFocusIdRef.current = null;
                                        el.focus();
                                      }
                                    }}
                                    value={item.text}
                                    onChange={(e) => {
                                      const nextItems = [...(q.subItems || [])];
                                      nextItems[sIdx] = { ...item, text: e.target.value };
                                      updateQuestion(q.id, { ...q, subItems: nextItems });
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' && !e.shiftKey) {
                                        e.preventDefault();
                                        const newId = createId('si');
                                        pendingSubFocusIdRef.current = newId;
                                        const nextItems = [...(q.subItems || [])];
                                        nextItems.splice(sIdx + 1, 0, { id: newId, text: '' });
                                        updateQuestion(q.id, { ...q, subItems: nextItems });
                                      }
                                    }}
                                    placeholder={`Item ${sIdx + 1}`}
                                    className="min-w-0 flex-1 rounded border border-[#DCE1E8] bg-white px-2 py-1 text-xs"
                                  />
                                  <input
                                    type="number"
                                    min={0}
                                    value={item.marks ?? ''}
                                    onChange={(e) => {
                                      const nextItems = [...(q.subItems || [])];
                                      const val = e.target.value;
                                      nextItems[sIdx] = {
                                        ...item,
                                        marks: val ? Math.max(0, Number(val) || 0) : undefined,
                                      };
                                      updateQuestion(q.id, { ...q, subItems: nextItems });
                                    }}
                                    placeholder="mk"
                                    title="Optional per-item mark"
                                    className="w-11 rounded border border-[#DCE1E8] bg-white px-1 py-1 text-center font-mono text-[11px]"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextItems = (q.subItems || []).filter(
                                        (it) => it.id !== item.id
                                      );
                                      updateQuestion(q.id, { ...q, subItems: nextItems });
                                    }}
                                    aria-label="Remove item"
                                    className="rounded p-1 text-[#94A3B8] hover:text-[#B91C1C]"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </div>
                              ))}
                              <button
                                type="button"
                                onClick={() => {
                                  const newId = createId('si');
                                  pendingSubFocusIdRef.current = newId;
                                  updateQuestion(q.id, {
                                    ...q,
                                    subItems: [...(q.subItems || []), { id: newId, text: '' }],
                                  });
                                }}
                                className="inline-flex items-center gap-1 pt-1 text-[11.5px] font-medium text-[#0F5E4D] hover:underline"
                              >
                                <Plus className="h-3 w-3" /> Add sub-item (or press Enter)
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Smart Box Grid Editor (Play / Nursery / Class 1–2) */}
                        {q.kind === 'grid' && (
                          <div className="space-y-2 rounded-lg border border-[#EEF1F5] bg-[#F8FAFC] p-2.5 text-xs">
                            <div className="flex flex-wrap items-center gap-2">
                              <select
                                value={q.gridMode || 'empty'}
                                onChange={(e) =>
                                  updateQuestion(q.id, {
                                    ...q,
                                    gridMode: e.target.value as GridMode,
                                  })
                                }
                                className="rounded border border-[#DCE1E8] bg-white px-2 py-1"
                              >
                                <option value="empty">Empty boxes (write range)</option>
                                <option value="fill">Fill-in boxes (M, , P, , R)</option>
                                <option value="label-eq">Label = Box (১=, ২=, A=)</option>
                                <option value="arrange">Jumbled above boxes</option>
                              </select>
                              <label className="flex items-center gap-1 text-[#475569]">
                                Cols
                                <input
                                  type="number"
                                  min={1}
                                  max={10}
                                  value={q.gridCols || 5}
                                  onChange={(e) =>
                                    updateQuestion(q.id, {
                                      ...q,
                                      gridCols: Math.max(1, Math.min(10, Number(e.target.value) || 1)),
                                    })
                                  }
                                  className="w-12 rounded border border-[#DCE1E8] bg-white px-1.5 py-0.5 text-center font-mono"
                                />
                              </label>
                              <label className="flex items-center gap-1 text-[#475569]">
                                Rows
                                <input
                                  type="number"
                                  min={1}
                                  max={6}
                                  value={q.gridRows || 1}
                                  onChange={(e) =>
                                    updateQuestion(q.id, {
                                      ...q,
                                      gridRows: Math.max(1, Math.min(6, Number(e.target.value) || 1)),
                                    })
                                  }
                                  className="w-12 rounded border border-[#DCE1E8] bg-white px-1.5 py-0.5 text-center font-mono"
                                />
                              </label>
                            </div>

                            {q.gridMode === 'arrange' && (
                              <input
                                type="text"
                                dir="auto"
                                value={q.gridArrangeText ?? ''}
                                onChange={(e) =>
                                  updateQuestion(q.id, { ...q, gridArrangeText: e.target.value })
                                }
                                placeholder="Jumbled tokens above boxes, e.g. h  a  e  b  c  d  f  g"
                                className="w-full rounded border border-[#DCE1E8] bg-white px-2 py-1"
                              />
                            )}

                            {(q.gridMode === 'fill' || q.gridMode === 'label-eq') && (
                              <div>
                                <input
                                  type="text"
                                  dir="auto"
                                  value={(q.gridCells || []).join(', ')}
                                  onChange={(e) =>
                                    updateQuestion(q.id, {
                                      ...q,
                                      gridCells: e.target.value.split(',').map((c) => c.trim()),
                                    })
                                  }
                                  placeholder="Comma-separated boxes, e.g. M, , , P, , R, , T"
                                  className="w-full rounded border border-[#DCE1E8] bg-white px-2 py-1"
                                />
                                <p className="mt-1 text-[10.5px] text-[#64748B]">
                                  Leave an empty space between commas for a blank box.
                                </p>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Table / Matching Editor */}
                        {q.kind === 'table' && (
                          <div className="space-y-2 rounded-lg border border-[#EEF1F5] bg-[#F8FAFC] p-2.5 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const cols =
                                      q.tableHeaders?.length || q.tableRows?.[0]?.length || 2;
                                    updateQuestion(q.id, {
                                      ...q,
                                      tableRows: [
                                        ...(q.tableRows || []),
                                        Array.from({ length: cols }, () => ''),
                                      ],
                                    });
                                  }}
                                  className="rounded border border-[#DCE1E8] bg-white px-2 py-0.5 font-medium hover:border-[#0F5E4D]"
                                >
                                  + Row
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextHeaders = [...(q.tableHeaders || []), 'Col'];
                                    const nextRows = (q.tableRows || []).map((r) => [...r, '']);
                                    updateQuestion(q.id, {
                                      ...q,
                                      tableHeaders: nextHeaders,
                                      tableRows: nextRows,
                                    });
                                  }}
                                  className="rounded border border-[#DCE1E8] bg-white px-2 py-0.5 font-medium hover:border-[#0F5E4D]"
                                >
                                  + Col
                                </button>
                              </div>
                              <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-[#475569]">
                                <input
                                  type="checkbox"
                                  checked={Boolean(q.tableCompact)}
                                  onChange={(e) =>
                                    updateQuestion(q.id, { ...q, tableCompact: e.target.checked })
                                  }
                                  className="accent-[#0F5E4D]"
                                />
                                Compact center
                              </label>
                            </div>

                            <div className="overflow-x-auto pb-1">
                              <div className="space-y-1">
                                {q.tableHeaders && q.tableHeaders.length > 0 && (
                                  <div className="flex items-center gap-1">
                                    {q.tableHeaders.map((h, hIdx) => (
                                      <input
                                        key={hIdx}
                                        type="text"
                                        dir="auto"
                                        value={h}
                                        onChange={(e) => {
                                          const next = [...(q.tableHeaders || [])];
                                          next[hIdx] = e.target.value;
                                          updateQuestion(q.id, { ...q, tableHeaders: next });
                                        }}
                                        placeholder={`Header ${hIdx + 1}`}
                                        className="min-w-[84px] flex-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-semibold sm:min-w-[60px]"
                                      />
                                    ))}
                                    <span className="w-5 shrink-0" />
                                  </div>
                                )}

                                {(q.tableRows || []).map((row, rIdx) => (
                                  <div key={rIdx} className="flex items-center gap-1">
                                    {row.map((cell, cIdx) => (
                                      <input
                                        key={cIdx}
                                        type="text"
                                        dir="auto"
                                        value={cell}
                                        onChange={(e) => {
                                          const nextRows = (q.tableRows || []).map((r) => [...r]);
                                          nextRows[rIdx][cIdx] = e.target.value;
                                          updateQuestion(q.id, { ...q, tableRows: nextRows });
                                        }}
                                        placeholder={`R${rIdx + 1}C${cIdx + 1}`}
                                        className="min-w-[84px] flex-1 rounded border border-[#DCE1E8] bg-white px-2 py-1 text-[11px] sm:min-w-[60px]"
                                      />
                                    ))}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const nextRows = (q.tableRows || []).filter(
                                          (_, i) => i !== rIdx
                                        );
                                        updateQuestion(q.id, { ...q, tableRows: nextRows });
                                      }}
                                      aria-label="Remove row"
                                      className="w-5 shrink-0 text-[#94A3B8] hover:text-[#B91C1C]"
                                    >
                                      ×
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Drawing / Coloring SVG Shape Picker */}
                        {q.kind === 'drawing' && (
                          <div className="space-y-1.5 rounded-lg border border-[#EEF1F5] bg-[#F8FAFC] p-2.5 text-xs">
                            {(q.drawings || []).map((d, dIdx) => (
                              <div key={d.id} className="flex items-center gap-1.5">
                                <span className="w-6 text-center font-semibold text-[#475569]">
                                  {formatSubItemLabel(dIdx, subStyle)}
                                </span>
                                <select
                                  value={d.shape}
                                  onChange={(e) => {
                                    const next = [...(q.drawings || [])];
                                    const shape = e.target.value as DrawingShapeId;
                                    next[dIdx] = { ...d, shape };
                                    updateQuestion(q.id, { ...q, drawings: next });
                                  }}
                                  className="rounded border border-[#DCE1E8] bg-white px-2 py-1"
                                >
                                  {DRAWING_SHAPE_OPTIONS.map((opt) => (
                                    <option key={opt.id} value={opt.id}>
                                      {activePaper.settings.paperLang === 'bn'
                                        ? opt.labelBn
                                        : opt.labelEn}
                                    </option>
                                  ))}
                                </select>
                                <input
                                  type="text"
                                  value={d.caption}
                                  onChange={(e) => {
                                    const next = [...(q.drawings || [])];
                                    next[dIdx] = { ...d, caption: e.target.value };
                                    updateQuestion(q.id, { ...q, drawings: next });
                                  }}
                                  placeholder="Caption (e.g. চিত্রঃ ফুল)"
                                  className="min-w-0 flex-1 rounded border border-[#DCE1E8] bg-white px-2 py-1"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateQuestion(q.id, {
                                      ...q,
                                      drawings: (q.drawings || []).filter((it) => it.id !== d.id),
                                    })
                                  }
                                  aria-label="Remove shape"
                                  className="rounded p-1 text-[#94A3B8] hover:text-[#B91C1C]"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            ))}
                            <button
                              type="button"
                              onClick={() =>
                                updateQuestion(q.id, {
                                  ...q,
                                  drawings: [
                                    ...(q.drawings || []),
                                    {
                                      id: createId('dr'),
                                      shape: 'mango',
                                      caption:
                                        activePaper.settings.paperLang === 'bn'
                                          ? 'চিত্রঃ আম'
                                          : 'Mango',
                                    },
                                  ],
                                })
                              }
                              className="inline-flex items-center gap-1 pt-0.5 text-[11.5px] font-medium text-[#0F5E4D] hover:underline"
                            >
                              <Plus className="h-3 w-3" /> Add shape
                            </button>
                          </div>
                        )}

                        {/* CQ Editor */}
                        {q.kind === 'cq' && q.parts && (() => {
                          const cqLabels = getCQPartLabels(q.lang ?? activePaper.settings.paperLang);
                          const applyCqPreset = (weights: number[]) => {
                            const existing = q.parts ?? [];
                            const nextParts = weights.map((m, idx) => ({
                              id: existing[idx]?.id ?? createId('p'),
                              label: existing[idx]?.label || cqLabels[idx] || String(idx + 1),
                              text: existing[idx]?.text ?? '',
                              marks: m,
                            }));
                            updateQuestion(q.id, {
                              ...q,
                              parts: nextParts,
                              marks: nextParts.reduce((sum, item) => sum + item.marks, 0),
                            });
                          };
                          return (
                            <div className="space-y-1.5">
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                <span className="text-[#64748B]">Presets:</span>
                                {[
                                  { label: '1+2+3+4', weights: [1, 2, 3, 4] },
                                  { label: 'Math 2+4+4', weights: [2, 4, 4] },
                                  { label: 'Quran 1+4+5', weights: [1, 4, 5] },
                                ].map((preset) => (
                                  <button
                                    key={preset.label}
                                    type="button"
                                    onClick={() => applyCqPreset(preset.weights)}
                                    className="rounded border border-[#DCE1E8] bg-white px-2 py-0.5 font-medium text-[#17202A] hover:border-[#0F5E4D]"
                                  >
                                    {preset.label}
                                  </button>
                                ))}
                              </div>
                              {q.parts.map((part, pIdx) => (
                                <div key={part.id || `${q.id}-part-${pIdx}`} className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    value={part.label}
                                    onChange={(e) => {
                                      const nextParts = [...(q.parts ?? [])];
                                      nextParts[pIdx] = { ...part, label: e.target.value };
                                      updateQuestion(q.id, { ...q, parts: nextParts });
                                    }}
                                    className="w-8 rounded border border-[#DCE1E8] px-1 py-1 text-center text-xs font-semibold"
                                  />
                                  <input
                                    type="text"
                                    dir={(q.lang ?? activePaper.settings.paperLang) === 'ar' ? 'rtl' : 'ltr'}
                                    value={part.text}
                                    onChange={(e) => {
                                      const nextParts = [...(q.parts ?? [])];
                                      nextParts[pIdx] = { ...part, text: e.target.value };
                                      updateQuestion(q.id, { ...q, parts: nextParts });
                                    }}
                                    placeholder="Sub-question prompt..."
                                    className="min-w-0 flex-1 rounded border border-[#DCE1E8] px-2 py-1 text-xs"
                                  />
                                  <input
                                    type="number"
                                    min={1}
                                    value={part.marks}
                                    onChange={(e) => {
                                      const nextParts = [...(q.parts ?? [])];
                                      nextParts[pIdx] = {
                                        ...part,
                                        marks: Math.max(1, Number(e.target.value) || 1),
                                      };
                                      updateQuestion(q.id, {
                                        ...q,
                                        parts: nextParts,
                                        marks: nextParts.reduce((s, item) => s + item.marks, 0),
                                      });
                                    }}
                                    className="w-12 rounded border border-[#DCE1E8] px-1 py-1 text-center font-mono text-xs tabular-nums"
                                  />
                                  {(q.parts?.length ?? 0) > 1 && (
                                    <button
                                      type="button"
                                      aria-label="Remove part"
                                      onClick={() => {
                                        const nextParts = (q.parts ?? []).filter((_, i) => i !== pIdx);
                                        updateQuestion(q.id, {
                                          ...q,
                                          parts: nextParts,
                                          marks: nextParts.reduce((s, item) => s + item.marks, 0),
                                        });
                                      }}
                                      className="rounded p-1 text-[#94A3B8] hover:text-[#B91C1C]"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  )}
                                </div>
                              ))}
                              <button
                                type="button"
                                onClick={() => {
                                  const nextParts = [
                                    ...(q.parts ?? []),
                                    {
                                      id: createId('p'),
                                      label: cqLabels[(q.parts ?? []).length] ?? String((q.parts ?? []).length + 1),
                                      text: '',
                                      marks: 2,
                                    },
                                  ];
                                  updateQuestion(q.id, {
                                    ...q,
                                    parts: nextParts,
                                    marks: nextParts.reduce((s, item) => s + item.marks, 0),
                                  });
                                }}
                                className="inline-flex items-center gap-1 pt-0.5 text-[11px] font-medium text-[#0F5E4D] hover:underline"
                              >
                                <Plus className="h-3 w-3" /> Add part
                              </button>
                            </div>
                          );
                        })()}

                        {/* Short / Fill Editor */}
                        {(q.kind === 'short' || q.kind === 'fill') && (
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <input
                              type="text"
                              value={q.answerText ?? ''}
                              onChange={(e) =>
                                updateQuestion(q.id, { ...q, answerText: e.target.value })
                              }
                              placeholder="Answer / hint (optional, teacher copy)"
                              className="min-w-[180px] flex-1 rounded border border-[#EEF1F5] px-2 py-1 text-xs"
                            />
                            {q.kind === 'short' && (
                              <label className="flex items-center gap-1 text-[#64748B]">
                                Lines:
                                <input
                                  type="number"
                                  min={0}
                                  max={5}
                                  value={q.lines ?? 0}
                                  onChange={(e) =>
                                    updateQuestion(q.id, {
                                      ...q,
                                      lines: Math.max(0, Math.min(5, Number(e.target.value) || 0)),
                                    })
                                  }
                                  className="w-12 rounded border border-[#DCE1E8] px-1 py-0.5 text-center font-mono"
                                />
                              </label>
                            )}
                          </div>
                        )}

                        {/* Legacy Writing Boxes Editor */}
                        {q.kind === 'writing' && (
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <input
                              type="text"
                              value={q.traceText ?? ''}
                              onChange={(e) =>
                                updateQuestion(q.id, { ...q, traceText: e.target.value })
                              }
                              placeholder="Letters separated by space"
                              className="min-w-[160px] flex-1 rounded border border-[#DCE1E8] px-2 py-1 text-xs"
                            />
                            <label className="flex items-center gap-1 text-[#64748B]">
                              Cols
                              <input
                                type="number"
                                min={2}
                                max={8}
                                value={q.boxCount ?? 6}
                                onChange={(e) =>
                                  updateQuestion(q.id, {
                                    ...q,
                                    boxCount: Math.max(2, Math.min(8, Number(e.target.value) || 6)),
                                  })
                                }
                                className="w-12 rounded border border-[#DCE1E8] px-1 py-0.5 text-center font-mono"
                              />
                            </label>
                            <label className="flex items-center gap-1 text-[#64748B]">
                              Rows
                              <input
                                type="number"
                                min={1}
                                max={4}
                                value={q.boxRows ?? 2}
                                onChange={(e) =>
                                  updateQuestion(q.id, {
                                    ...q,
                                    boxRows: Math.max(1, Math.min(4, Number(e.target.value) || 2)),
                                  })
                                }
                                className="w-12 rounded border border-[#DCE1E8] px-1 py-0.5 text-center font-mono"
                              />
                            </label>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* RIGHT: Live Printable Preview (always mounted for printing) */}
        <section
          className={`print-show ${
            paneMode === 'edit'
              ? 'hidden'
              : paneMode === 'split'
              ? 'hidden lg:block lg:col-span-7'
              : 'mx-auto w-full max-w-5xl'
          }`}
        >
          <div className="no-print mb-1.5 text-[11px] text-[#64748B]">
            {uiLang === 'bn'
              ? 'যেকোনো লাইনে ক্লিক করে ঘরে যান · ডাবল ক্লিকে এখানেই এডিট করুন'
              : uiLang === 'ar'
              ? 'اضغط على أي سطر للانتقال إلى حقله · أو انقر مرتين للتعديل هنا'
              : 'Click any line to jump to its field · Double-click to edit right here'}
          </div>
          <div className="print-sticky-wrap lg:sticky lg:top-20">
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
                showInlineAnswers={showInlineAnswers}
                includeAnswerKeyPage={activePaper.settings.showAnswerKeyPage}
                compactScale={false}
                interactive
                selectedTarget={selectedTarget}
                onSelectTarget={focusOriginField}
                onInlineUpdatePaper={(next) => onUpdatePaper(next, true)}
                onInlineMoveQuestion={handleInlineMoveQuestion}
                onInlineReorderQuestion={handleInlineReorderQuestion}
                onInlineDeleteQuestion={deleteQuestion}
                onInlineAddQuestion={(kind) => addQuestion(kind)}
                onInlineInsertQuestionAt={(idx, kind) => addQuestion(kind, idx)}
                onPageCountChange={setPreviewPageCount}
                onOpenSetupWizard={onOpenSetupWizard}
              />
            </ZoomablePaperFrame>
          </div>
        </section>
      </div>

      {/* Focused Mobile Bottom Sheet Question Editor */}
      <MobileQuestionSheet
        open={Boolean(mobileSheetQId)}
        uiLang={uiLang}
        paperLang={activePaper.settings.paperLang}
        question={activePaper.questions.find((item) => item.id === mobileSheetQId) ?? null}
        questionNumber={
          Math.max(
            1,
            activePaper.questions
              .filter((item) => item.kind !== 'section' && item.kind !== 'passage')
              .findIndex((item) => item.id === mobileSheetQId) + 1
          )
        }
        onClose={() => setMobileSheetQId(null)}
        onChange={(nextQ) => updateQuestion(nextQ.id, nextQ)}
        onDuplicate={duplicateQuestion}
        onDelete={deleteQuestion}
        onMove={
          activePaper.settings.columns === 2
            ? (id) => setMoveSheetQId(id)
            : undefined
        }
        onOpenAI={onOpenAI}
      />

      <MoveQuestionSheet
        paper={activePaper}
        question={activePaper.questions.find((item) => item.id === moveSheetQId) ?? null}
        uiLang={uiLang}
        onClose={() => setMoveSheetQId(null)}
        onApplyPaper={(next) => onUpdatePaper(next, true)}
        onMoved={flash}
      />

      {/* Mobile Slide-Up Drawers for Add / Paper / Export */}
      {mobileDrawer && (
        <div
          className="no-print fixed inset-0 z-50 flex items-end justify-center bg-black/55 lg:hidden"
          role="dialog"
          aria-modal="true"
        >
          <button
            type="button"
            aria-label="Close"
            onClick={() => setMobileDrawer(null)}
            className="absolute inset-0 cursor-default"
          />
          <div className="relative z-10 w-full rounded-t-3xl bg-white px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2.5 shadow-2xl">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#CBD5E1]" aria-hidden="true" />
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#17202A]">
                {mobileDrawer === 'add'
                  ? uiLang === 'bn' ? 'প্রশ্ন যোগ করুন' : uiLang === 'ar' ? 'إضافة سؤال' : 'Add question'
                  : mobileDrawer === 'paper'
                  ? uiLang === 'bn' ? 'কাগজের মাপ ও সেটিংস' : uiLang === 'ar' ? 'إعدادات الورقة' : 'Paper layout'
                  : uiLang === 'bn' ? 'এক্সপোর্ট ও প্রিন্ট' : uiLang === 'ar' ? 'تصدير وطباعة' : 'Export & print'}
              </h3>
              <button
                type="button"
                onClick={() => setMobileDrawer(null)}
                aria-label="Close"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[#64748B]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {mobileDrawer === 'add' && (
              <div className="grid grid-cols-2 gap-2">
                {(['mcq', 'short', 'fill', 'cq', 'section', 'group'] as QuestionKind[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      addQuestion(k);
                      setMobileDrawer(null);
                      setPaneMode('edit');
                    }}
                    className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-[#DCE1E8] bg-[#FAFBFD] px-3 text-xs font-semibold text-[#17202A] active:bg-[#F0FDF9]"
                  >
                    <Plus className="h-4 w-4 text-[#0F5E4D]" />
                    {getKindLabel(k, uiLang)}
                  </button>
                ))}
              </div>
            )}

            {mobileDrawer === 'paper' && (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="space-y-1">
                    <span className="font-medium text-[#475569]">Size</span>
                    <select
                      value={activePaper.settings.size}
                      onChange={(e) => updateSettings({ size: e.target.value as PaperSize })}
                      className="min-h-[44px] w-full rounded-xl border border-[#DCE1E8] bg-white px-3 text-sm"
                    >
                      {(Object.keys(PAPER_SIZES_MM) as PaperSize[]).map((sz) => (
                        <option key={sz} value={sz}>
                          {PAPER_SIZES_MM[sz].label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="font-medium text-[#475569]">Margins</span>
                    <select
                      value={
                        activePaper.settings.marginMm <= 10
                          ? '9'
                          : activePaper.settings.marginMm >= 18
                          ? '20'
                          : '14'
                      }
                      onChange={(e) => updateSettings({ marginMm: Number(e.target.value) })}
                      className="min-h-[44px] w-full rounded-xl border border-[#DCE1E8] bg-white px-3 text-sm"
                    >
                      <option value="9">Narrow (9mm)</option>
                      <option value="14">Normal (14mm)</option>
                      <option value="20">Wide (20mm)</option>
                    </select>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="space-y-1">
                    <span className="font-medium text-[#475569]">
                      {uiLang === 'bn'
                        ? `লাইনের দূরত্ব (${(activePaper.settings.lineSpacing ?? 1.72).toFixed(2)})`
                        : uiLang === 'ar'
                        ? `تباعد الأسطر (${(activePaper.settings.lineSpacing ?? 1.72).toFixed(2)})`
                        : `Line spacing (${(activePaper.settings.lineSpacing ?? 1.72).toFixed(2)})`}
                    </span>
                    <input
                      type="range"
                      min={1.2}
                      max={2.6}
                      step={0.05}
                      value={activePaper.settings.lineSpacing ?? 1.72}
                      onChange={(e) => updateSettings({ lineSpacing: Number(e.target.value) })}
                      className="mt-2 w-full accent-[#0F5E4D]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-medium text-[#475569]">
                      {uiLang === 'bn'
                        ? `প্রশ্নের ফাঁকা (${activePaper.settings.questionGapPx ?? 16}px)`
                        : uiLang === 'ar'
                        ? `فراغ الأسئلة (${activePaper.settings.questionGapPx ?? 16}px)`
                        : `Question gap (${activePaper.settings.questionGapPx ?? 16}px)`}
                    </span>
                    <input
                      type="range"
                      min={4}
                      max={48}
                      step={2}
                      value={activePaper.settings.questionGapPx ?? 16}
                      onChange={(e) => updateSettings({ questionGapPx: Number(e.target.value) })}
                      className="mt-2 w-full accent-[#0F5E4D]"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const nextOrient: PaperOrientation =
                        (activePaper.settings.orientation ?? 'portrait') === 'portrait'
                          ? 'landscape'
                          : 'portrait';
                      updateSettings({ orientation: nextOrient });
                    }}
                    className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-[#DCE1E8] bg-[#FAFBFD] font-semibold text-[#17202A]"
                  >
                    <RotateCw className="h-4 w-4 text-[#0F5E4D]" />
                    {(activePaper.settings.orientation ?? 'portrait') === 'landscape' ? 'Landscape' : 'Portrait'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateSettings({
                        columns: activePaper.settings.columns === 2 ? 1 : 2,
                        columnScope: 'questions',
                      })
                    }
                    className="flex min-h-[46px] items-center justify-center rounded-xl border border-[#DCE1E8] bg-[#FAFBFD] font-semibold text-[#17202A]"
                  >
                    {activePaper.settings.columns === 2 ? '2 Columns' : '1 Column'}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawer(null);
                    setShowPaperSettings(true);
                  }}
                  className="min-h-[44px] w-full rounded-xl border border-[#DCE1E8] text-xs font-medium text-[#475569]"
                >
                  {s.paperSettings}
                </button>
              </div>
            )}

            {mobileDrawer === 'export' && (
              <div className="space-y-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawer(null);
                    window.print();
                  }}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F5E4D] font-semibold text-white"
                >
                  <Printer className="h-4 w-4" />
                  {s.printPdf}
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileDrawer(null);
                      void handleExportDocx();
                    }}
                    className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-[#DCE1E8] font-medium text-[#17202A]"
                  >
                    <FileText className="h-4 w-4" />
                    {s.exportWord}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileDrawer(null);
                      exportPaperByMode(activePaper, 'answer-key');
                    }}
                    className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-[#DCE1E8] font-medium text-[#0F5E4D]"
                  >
                    <ListChecks className="h-4 w-4" />
                    {uiLang === 'bn' ? 'উত্তরপত্র' : uiLang === 'ar' ? 'مفتاح الحل' : 'Answer Key'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileDrawer(null);
                      exportPaperByMode(activePaper, 'blueprint');
                    }}
                    className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-[#DCE1E8] font-medium text-[#334155]"
                  >
                    {uiLang === 'bn' ? 'ব্লুপ্রিন্ট' : uiLang === 'ar' ? 'المخطط' : 'Blueprint'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileDrawer(null);
                      exportPaperToHtml(activePaper, schoolProfile.logoDataUrl);
                    }}
                    className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-[#DCE1E8] font-medium text-[#334155]"
                  >
                    <FileCode2 className="h-4 w-4" />
                    HTML
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Calm 4-Action Mobile Bottom Bar (<= 15% sticky height, >= 44px touch targets) */}
      <nav
        aria-label="Mobile quick actions"
        className="no-print fixed inset-x-0 bottom-0 z-40 grid h-[60px] grid-cols-4 items-center border-t border-[#DCE1E8] bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-2px_10px_rgba(15,23,42,0.06)] lg:hidden"
      >
        <button
          type="button"
          onClick={() => setMobileDrawer('add')}
          className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[#17202A] active:text-[#0F5E4D]"
        >
          <Plus className="h-5 w-5" />
          <span className="text-[10.5px] font-medium">
            {uiLang === 'bn' ? 'যোগ' : uiLang === 'ar' ? 'إضافة' : 'Add'}
          </span>
        </button>
        <button
          type="button"
          onClick={onOpenAI}
          className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[#0F5E4D] active:opacity-80"
        >
          <Sparkles className="h-5 w-5" />
          <span className="text-[10.5px] font-semibold">AI</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileDrawer('paper')}
          className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[#17202A] active:text-[#0F5E4D]"
        >
          <SlidersHorizontal className="h-5 w-5" />
          <span className="text-[10.5px] font-medium">
            {uiLang === 'bn' ? 'কাগজ' : uiLang === 'ar' ? 'الورقة' : 'Paper'}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileDrawer('export')}
          className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[#17202A] active:text-[#0F5E4D]"
        >
          <Download className="h-5 w-5" />
          <span className="text-[10.5px] font-medium">
            {uiLang === 'bn' ? 'এক্সপোর্ট' : uiLang === 'ar' ? 'تصدير' : 'Export'}
          </span>
        </button>
      </nav>
      {/* Compact floating Up / Down jump buttons to avoid endless scrolling */}
      <div
        aria-label={uiLang === 'bn' ? 'উপরে বা নিচে যান' : uiLang === 'ar' ? 'الانتقال للأعلى أو الأسفل' : 'Jump top or bottom'}
        className="no-print fixed bottom-[72px] end-3 z-30 hidden flex-col overflow-hidden rounded-full border border-[#DCE1E8] bg-white shadow-md sm:flex lg:bottom-6 lg:end-5"
      >
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          title={uiLang === 'bn' ? 'একেবারে উপরে যান' : uiLang === 'ar' ? 'الانتقال إلى الأعلى' : 'Go to top'}
          aria-label={uiLang === 'bn' ? 'উপরে যান' : uiLang === 'ar' ? 'للأعلى' : 'Go to top'}
          className="inline-flex h-9 w-9 items-center justify-center border-b border-[#EEF1F5] text-[#334155] transition-colors hover:bg-[#F0FDF9] hover:text-[#0F5E4D] active:bg-[#E1F7F1]"
        >
          <ArrowUp className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() =>
            window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' })
          }
          title={uiLang === 'bn' ? 'একেবারে নিচে যান' : uiLang === 'ar' ? 'الانتقال إلى الأسفل' : 'Go to bottom'}
          aria-label={uiLang === 'bn' ? 'নিচে যান' : uiLang === 'ar' ? 'للأسفل' : 'Go to bottom'}
          className="inline-flex h-9 w-9 items-center justify-center text-[#334155] transition-colors hover:bg-[#F0FDF9] hover:text-[#0F5E4D] active:bg-[#E1F7F1]"
        >
          <ArrowDown className="h-4 w-4" />
        </button>
      </div>
      <QuickCommandMenu
        open={commandMenuOpen}
        onClose={() => setCommandMenuOpen(false)}
        uiLang={uiLang}
        commands={buildEditorCommands({
          addQuestion: (kind) => addQuestion(kind),
          setColumns: (cols) => updateSettings({ columns: cols }),
          setSpacing: (lineSpacing, questionGapPx) =>
            updateSettings({ lineSpacing, questionGapPx }),
          onUndo: canUndo ? onUndo : undefined,
          onRedo: canRedo ? onRedo : undefined,
          onPrint: () => window.print(),
          onExportJson: () => exportPaperToJson(activePaper),
        })}
      />
    </div>
  );
}
