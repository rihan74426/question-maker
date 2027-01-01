import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Download, MessageSquare, Moon, Settings, Sun } from 'lucide-react';
import {
  AISettings,
  ActiveRoute,
  BankQuestion,
  PaperPattern,
  PaperQuestion,
  QuestionPaper,
  SchoolProfile,
  ThemeMode,
  UILang,
  WordFontSettings,
} from './types';
import { STRINGS } from './i18n/strings';
import {
  BUILTIN_PATTERNS,
  applyLanguageDefaults,
  buildQuestionsFromPattern,
  createSamplePaper,
  isKindergartenClass,
} from './data/patterns';
import { parseTeacherIntent } from './ai/intent';
import { createId } from './utils/numbering';
import {
  WorkspaceMode,
  downloadBlob,
  exportAllBackupJson,
  loadAISettings,
  loadActivePaperId,
  loadBank,
  loadCustomPatterns,
  loadPapers,
  loadSchoolProfile,
  loadTheme,
  loadUILang,
  loadWordFonts,
  loadWorkspaceMode,
  safeFilename,
  saveAISettings,
  saveActivePaperId,
  saveBankResult,
  saveCustomPatternsResult,
  savePapersResult,
  saveSchoolProfile,
  saveTheme,
  saveTourDone,
  saveUILang,
  saveWordFonts,
  saveWorkspaceMode,
} from './utils/storage';
import {
  SaveStatus,
  hydrateDocStore,
  persistDocStoreKey,
} from './utils/idb';
import {
  loadUserDefaults,
  recordContextDefaults,
  resolveDefaultsForContext,
  saveUserDefaults,
} from './domain/defaults';
import { BuiltInAIStatus, fetchBuiltInAIStatus } from './ai/client';
import { migratePaper } from './domain/paperMigration';
import { createBlueprintFromPaper } from './domain/examBlueprint';
import {
  AITransaction,
  AITransactionConflict,
  PAPER_SCHEMA_VERSION,
  applyAITransaction,
  bumpPaperRevision,
  cloneQuestionDeep,
  getPaperRevision,
  insertQuestionAt,
  shufflePaperMcqOptions,
} from './domain/paperEngine';
import LandingPage from './components/LandingPage';
import GuidedWorkspace from './components/GuidedWorkspace';
import PaperEditorWorkspace from './components/PaperEditorWorkspace';
import SettingsModal from './components/SettingsModal';
import NotificationBadge from './components/NotificationBadge';
import { useAdminSession } from './support/AdminSessionContext';
import FeedbackModal from './components/FeedbackModal';
import AIPanel from './components/AIPanel';
import PatternsModal from './components/PatternsModal';
import BankModal from './components/BankModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAControls';
import { ContractQuestionType } from './ai/contract';
import TourOverlay from './components/TourOverlay';
import LegalPage from './components/LegalPage';
import FundamentalsWizard, { FundamentalsResult } from './components/FundamentalsWizard';
import FloatingTextToolbar from './components/FloatingTextToolbar';

export default function App() {
  const [route, setRoute] = useState<ActiveRoute>('landing');
  const [uiLang, setUILang] = useState<UILang>(() => loadUILang());
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [papers, setPapers] = useState<QuestionPaper[]>(() => loadPapers());
  const [activePaperId, setActivePaperId] = useState<string>(() => loadActivePaperId(loadPapers()));
  const [schoolProfile, setSchoolProfile] = useState<SchoolProfile>(() => loadSchoolProfile());
  const [wordFonts, setWordFonts] = useState<WordFontSettings>(() => loadWordFonts());
  const [aiSettings, setAISettings] = useState<AISettings>(() => loadAISettings());
  const [customPatterns, setCustomPatterns] = useState<PaperPattern[]>(() => loadCustomPatterns());
  const [bank, setBank] = useState<BankQuestion[]>(() => loadBank());

  // Undo / Redo stacks for active paper edits (coalesce typing within 1.2s)
  const [past, setPast] = useState<QuestionPaper[]>([]);
  const [future, setFuture] = useState<QuestionPaper[]>([]);
  const lastUndoAtRef = useRef(0);
  const lastUndoPaperIdRef = useRef('');

  // Modals
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [aiOpen, setAIOpen] = useState(false);
  const [aiInitialTab, setAIInitialTab] = useState<'quick' | 'pattern' | 'photo'>('quick');
  const [patternsOpen, setPatternsOpen] = useState(false);
  const [bankOpen, setBankOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [understoodSummary, setUnderstoodSummary] = useState<string | null>(null);
  const [navScrolled, setNavScrolled] = useState(false);
  const [fundamentalsSeed, setFundamentalsSeed] = useState<{
    nonce: number;
    selectedTypes: ContractQuestionType[];
    counts: Record<ContractQuestionType, number>;
    marksPerQ: Record<ContractQuestionType, number>;
    topic?: string;
    goToAI?: boolean;
  } | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>({
    state: 'idle',
    backend: 'localStorage',
  });
  const hydratedRef = useRef(false);
  const saveSeqRef = useRef(0);
  const papersRef = useRef<QuestionPaper[]>(papers);
  papersRef.current = papers;
  const [aiWarnings, setAIWarnings] = useState<string[]>([]);
  const [aiConflict, setAIConflict] = useState<AITransactionConflict | null>(null);
  const [settingsTab, setSettingsTab] = useState<'ai' | 'school' | 'fonts' | 'lang' | 'admin'>('school');
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>(() => loadWorkspaceMode());
  const [builtInAi, setBuiltInAi] = useState<BuiltInAIStatus>({
    builtInAiConfigured: false,
    builtInAiModel: 'openrouter/free',
  });
  const { token: adminToken, summary: adminSummary } = useAdminSession();

  const s = STRINGS[uiLang];
  const allPatterns = useMemo(
    () => [...BUILTIN_PATTERNS, ...customPatterns],
    [customPatterns]
  );

  const activePaper = useMemo(
    () => papers.find((p) => p.id === activePaperId) ?? papers[0],
    [papers, activePaperId]
  );

  const activePattern = useMemo(
    () => allPatterns.find((p) => p.id === activePaper?.patternId),
    [allPatterns, activePaper?.patternId]
  );

  // One-time IndexedDB hydration + safe migration from legacy localStorage
  useEffect(() => {
    let active = true;
    hydrateDocStore({
      papers,
      bank,
      customPatterns,
    }).then((result) => {
      if (!active) return;
      if (result.papers && result.papers.length > 0) {
        setPapers(result.papers);
        setActivePaperId((prev) =>
          prev && result.papers!.some((p) => p.id === prev) ? prev : result.papers![0].id
        );
      }
      if (result.bank) setBank(result.bank);
      if (result.customPatterns) setCustomPatterns(result.customPatterns);
      hydratedRef.current = true;
      if (result.error) {
        setSaveStatus({
          state: 'error',
          backend: result.backend,
          error: result.error,
        });
      } else {
        setSaveStatus({
          state: 'saved',
          lastSavedAt: Date.now(),
          backend: result.backend,
        });
      }
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const persistKey = (
    key: 'papers' | 'bank' | 'customPatterns',
    value: unknown,
    fallback: (v: unknown) => { ok: boolean; error?: string }
  ) => {
    const seq = ++saveSeqRef.current;
    setSaveStatus((prev) => ({ ...prev, state: 'saving', error: undefined }));
    persistDocStoreKey(key, value, fallback).then((res) => {
      if (seq !== saveSeqRef.current && res.ok) return;
      if (res.ok) {
        setSaveStatus({
          state: 'saved',
          lastSavedAt: Date.now(),
          backend: res.backend,
        });
      } else {
        setSaveStatus({
          state: 'error',
          backend: res.backend,
          error: res.error || 'Could not save to browser storage.',
        });
      }
    });
  };

  useEffect(() => {
    if (!hydratedRef.current) return;
    persistKey('papers', papers, (v) => savePapersResult(v as QuestionPaper[]));
  }, [papers]);
  useEffect(() => {
    if (activePaperId) saveActivePaperId(activePaperId);
  }, [activePaperId]);
  useEffect(() => saveSchoolProfile(schoolProfile), [schoolProfile]);
  useEffect(() => saveWordFonts(wordFonts), [wordFonts]);
  useEffect(() => saveAISettings(aiSettings), [aiSettings]);
  useEffect(() => {
    document.documentElement.lang = uiLang;
    document.documentElement.dir = uiLang === 'ar' ? 'rtl' : 'ltr';
  }, [uiLang]);
  useEffect(() => {
    saveTheme(theme);
    if (theme === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'dark' ? '#181012' : '#0F5E4D');
    }
  }, [theme]);
  useEffect(() => {
    if (!hydratedRef.current) return;
    persistKey('customPatterns', customPatterns, (v) => saveCustomPatternsResult(v as PaperPattern[]));
  }, [customPatterns]);
  useEffect(() => {
    if (!hydratedRef.current) return;
    persistKey('bank', bank, (v) => saveBankResult(v as BankQuestion[]));
  }, [bank]);
  useEffect(() => saveWorkspaceMode(workspaceMode), [workspaceMode]);

  const handleRetrySave = () => {
    setSaveStatus((prev) => ({ ...prev, state: 'saving', error: undefined }));
    Promise.all([
      persistDocStoreKey('papers', papers, savePapersResult),
      persistDocStoreKey('bank', bank, saveBankResult),
      persistDocStoreKey('customPatterns', customPatterns, saveCustomPatternsResult),
    ]).then((results) => {
      const failed = results.find((r) => !r.ok);
      if (failed) {
        setSaveStatus({
          state: 'error',
          backend: failed.backend,
          error: failed.error || 'Could not save to browser storage.',
        });
      } else {
        setSaveStatus({
          state: 'saved',
          lastSavedAt: Date.now(),
          backend: results[0].backend,
        });
      }
    });
  };

  const handleExportFullBackup = () => {
    const json = exportAllBackupJson({
      papers,
      bank,
      customPatterns,
      schoolProfile,
    });
    downloadBlob(
      new Blob([json], { type: 'application/json;charset=utf-8' }),
      safeFilename(`question-maker-backup-${new Date().toISOString().slice(0, 10)}`, 'json')
    );
  };
  useEffect(() => {
    let active = true;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const check = (attempt: number) => {
      fetchBuiltInAIStatus().then((status) => {
        if (!active) return;
        setBuiltInAi(status);
        if (!status.builtInAiConfigured && attempt < 2) {
          retryTimer = setTimeout(() => check(attempt + 1), 1500);
        }
      });
    };
    check(0);
    return () => {
      active = false;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, []);
  useEffect(() => {
    const checkAdminRoute = () => {
      const path = window.location.pathname.toLowerCase();
      const hash = window.location.hash.toLowerCase();
      if (path === '/admin' || path === '/admin/' || hash === '#admin') {
        setSettingsTab('admin');
        setSettingsOpen(true);
      }
    };
    checkAdminRoute();
    window.addEventListener('hashchange', checkAdminRoute);
    return () => window.removeEventListener('hashchange', checkAdminRoute);
  }, []);
  useEffect(() => {
    const onScroll = () => setNavScrolled(window.scrollY > 14);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => {
    if (route !== 'app') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        if (past.length > 0) {
          e.preventDefault();
          handleUndo();
        }
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        if (future.length > 0) {
          e.preventDefault();
          handleRedo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleChangeUILang = (lang: UILang) => {
    setUILang(lang);
    saveUILang(lang);
  };

  const openEditor = () => {
    setRoute('app');
  };

  const activeMigration = useMemo(
    () => (activePaper ? migratePaper(activePaper) : null),
    [activePaper]
  );
  const isFutureVersionPaper =
    activeMigration !== null &&
    !activeMigration.ok &&
    activeMigration.code === 'future_version';

  const openSettingsWithTab = (tab: 'ai' | 'school' | 'fonts' | 'lang' | 'admin' = 'school') => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  };

  const handleUpdatePaper = (next: QuestionPaper, pushUndo = true) => {
    if (isFutureVersionPaper && next.id === activePaper?.id) {
      return;
    }
    const versioned = bumpPaperRevision(next);
    if (pushUndo && activePaper) {
      const now = Date.now();
      const sameStructure =
        activePaper.id === lastUndoPaperIdRef.current &&
        activePaper.questions.length === versioned.questions.length &&
        activePaper.questions.every((q, i) => q.id === versioned.questions[i]?.id && q.kind === versioned.questions[i]?.kind);
      const shouldCoalesce = sameStructure && now - lastUndoAtRef.current < 1200;
      if (!shouldCoalesce) {
        setPast((prev) => [...prev.slice(-59), activePaper]);
        setFuture([]);
      }
      lastUndoAtRef.current = now;
      lastUndoPaperIdRef.current = versioned.id;
    }
    setPapers((prev) => prev.map((p) => (p.id === versioned.id ? versioned : p)));
    if (activePaper && activePaper.settings !== versioned.settings) {
      const currentDefaults = loadUserDefaults();
      if (currentDefaults.remember) {
        saveUserDefaults(
          recordContextDefaults(
            currentDefaults,
            versioned.className,
            versioned.subject,
            versioned.settings
          )
        );
      }
    }
  };

  const handleUndo = () => {
    if (past.length === 0 || !activePaper) return;
    const previous = past[past.length - 1];
    lastUndoAtRef.current = 0;
    setPast((prev) => prev.slice(0, -1));
    setFuture((prev) => [activePaper, ...prev]);
    setPapers((prev) => prev.map((p) => (p.id === previous.id ? previous : p)));
  };

  const handleRedo = () => {
    if (future.length === 0 || !activePaper) return;
    const next = future[0];
    lastUndoAtRef.current = 0;
    setFuture((prev) => prev.slice(1));
    setPast((prev) => [...prev.slice(-59), activePaper]);
    setPapers((prev) => prev.map((p) => (p.id === next.id ? next : p)));
  };

  const handleApplyPattern = (pattern: PaperPattern) => {
    const isKg =
      pattern.paperPurpose === 'write-on-sheet' || isKindergartenClass(pattern.classRange);
    const derivedExamStyle = isKg
      ? 'kindergarten'
      : pattern.group === 'coaching'
      ? pattern.id.includes('mcq')
        ? 'coaching-mcq'
        : 'coaching-cq'
      : pattern.group === 'board'
      ? 'nctb-board'
      : 'institution';

    const newPaper: QuestionPaper = {
      id: createId('paper'),
      title: `${pattern.classRange} — ${pattern.subject}`,
      schoolName: schoolProfile.schoolName,
      schoolNameAlt: schoolProfile.schoolNameAlt,
      schoolAddress: schoolProfile.schoolAddress,
      examTitle: schoolProfile.examTitle,
      className: pattern.classRange,
      subject: pattern.subject,
      paperCode: pattern.paperLang === 'bn' ? 'ক-সেট' : pattern.paperLang === 'ar' ? 'نموذج أ' : 'Set A',
      duration: pattern.duration,
      fullMarks: pattern.totalMarks,
      dateText: new Date().toLocaleDateString(pattern.paperLang === 'bn' ? 'bn-BD' : 'en-GB'),
      instructions: schoolProfile.defaultInstructions,
      patternId: pattern.id,
      updatedAt: new Date().toISOString(),
      settings: {
        size: 'A4',
        marginMm: 14,
        fontSizePt: 11,
        headerTemplate: pattern.headerTemplate,
        columns: pattern.columns,
        columnScope: 'questions',
        showStudentBox: isKg,
        showMarksBox: isKg,
        showRollBox: isKg,
        showDateBox: isKg,
        showLogo: true,
        showAnswerKeyPage: false,
        useLocalDigits: pattern.paperLang === 'ar' ? false : undefined,
        marksBrackets: false,
        paperLang: pattern.paperLang,
        numberingStyle: pattern.numberingStyle,
        paperPurpose: isKg ? 'write-on-sheet' : 'question-paper',
        examStyle: derivedExamStyle,
        ...resolveDefaultsForContext(loadUserDefaults(), pattern.classRange, pattern.subject),
      },
      questions: buildQuestionsFromPattern(pattern),
      schemaVersion: PAPER_SCHEMA_VERSION,
      revisionId: 1,
    };
    newPaper.blueprint = createBlueprintFromPaper(newPaper, {
      fullMarks: pattern.totalMarks,
      duration: pattern.duration,
      examStyle: derivedExamStyle,
      paperPurpose: isKg ? 'write-on-sheet' : 'question-paper',
      paperLang: pattern.paperLang,
    });
    setPapers((prev) => [newPaper, ...prev]);
    setActivePaperId(newPaper.id);
    setPast([]);
    setFuture([]);
    setAIWarnings([]);
    setAIConflict(null);
    setRoute('app');
  };

  const handleCreateNewPaper = () => {
    const fresh = createSamplePaper();
    fresh.id = createId('paper');
    fresh.title = uiLang === 'bn' ? 'নতুন প্রশ্নপত্র' : 'New Question Paper';
    fresh.schoolName = schoolProfile.schoolName;
    fresh.schoolNameAlt = schoolProfile.schoolNameAlt;
    fresh.schoolAddress = schoolProfile.schoolAddress;
    fresh.examTitle = schoolProfile.examTitle;
    fresh.instructions = schoolProfile.defaultInstructions;
    fresh.questions = [];
    fresh.fullMarks = 50;
    setPapers((prev) => [fresh, ...prev]);
    setActivePaperId(fresh.id);
    setPast([]);
    setFuture([]);
    setAIWarnings([]);
    setWizardOpen(true);
  };

  const handleQuickStartFromHero = (mode: 'wizard' | 'blank', query: string) => {
    const parsed = parseTeacherIntent(query, uiLang);
    let fresh = createSamplePaper();
    fresh.id = createId('paper');
    const clean = query.trim();

    if (parsed.paperLang) {
      fresh = applyLanguageDefaults(fresh, parsed.paperLang);
    }

    fresh.title = clean || (uiLang === 'bn' ? 'নতুন প্রশ্নপত্র' : uiLang === 'ar' ? 'ورقة اختبار جديدة' : 'New Question Paper');
    fresh.schoolName = schoolProfile.schoolName || fresh.schoolName;
    fresh.schoolNameAlt = schoolProfile.schoolNameAlt || fresh.schoolNameAlt;
    fresh.schoolAddress = schoolProfile.schoolAddress || fresh.schoolAddress;
    fresh.examTitle = schoolProfile.examTitle || fresh.examTitle;
    fresh.instructions = schoolProfile.defaultInstructions || fresh.instructions;

    if (parsed.className) fresh.className = parsed.className;
    if (parsed.subject) fresh.subject = parsed.subject;
    else if (clean && !parsed.matchedAnything) fresh.subject = clean.slice(0, 64);
    if (parsed.fullMarks) fresh.fullMarks = parsed.fullMarks;
    else fresh.fullMarks = 50;
    if (parsed.duration) fresh.duration = parsed.duration;

    if (parsed.paperPurpose) {
      const isSheet = parsed.paperPurpose === 'write-on-sheet';
      fresh.settings = {
        ...fresh.settings,
        paperPurpose: parsed.paperPurpose,
        examStyle: parsed.examStyle ?? (isSheet ? 'kindergarten' : 'institution'),
        showStudentBox: isSheet,
        showRollBox: isSheet,
        showMarksBox: isSheet,
        showDateBox: isSheet,
      };
    } else if (parsed.examStyle) {
      fresh.settings = { ...fresh.settings, examStyle: parsed.examStyle };
    }

    fresh.questions = [];
    fresh.schemaVersion = PAPER_SCHEMA_VERSION;
    fresh.revisionId = 1;
    fresh.blueprint = createBlueprintFromPaper(fresh, {
      counts: parsed.counts,
      topic: parsed.topic,
      fullMarks: fresh.fullMarks,
      duration: fresh.duration,
      examStyle: fresh.settings.examStyle,
      paperPurpose: fresh.settings.paperPurpose,
      paperLang: fresh.settings.paperLang,
    });
    setPapers((prev) => [fresh, ...prev]);
    setActivePaperId(fresh.id);
    setPast([]);
    setFuture([]);
    setAIWarnings([]);
    setAIConflict(null);

    if (parsed.suggestedTypes.length > 0 || parsed.topic) {
      const mergedCounts: Record<ContractQuestionType, number> = {
        mcq: parsed.counts?.mcq ?? 10,
        short: parsed.counts?.short ?? 5,
        fill: parsed.counts?.fill ?? 5,
        cq: parsed.counts?.cq ?? 2,
      };
      setFundamentalsSeed({
        nonce: Date.now(),
        selectedTypes: parsed.suggestedTypes.length > 0 ? parsed.suggestedTypes : ['mcq', 'short'],
        counts: mergedCounts,
        marksPerQ: { mcq: 1, short: 2, fill: 1, cq: 10 },
        topic: parsed.topic,
        goToAI: false,
      });
    }

    if (parsed.matchedAnything) {
      const typesSummary = parsed.suggestedTypes.length > 0
        ? parsed.suggestedTypes
            .map((tp) => {
              const cnt = parsed.counts?.[tp];
              return cnt ? `${cnt} ${tp.toUpperCase()}` : tp.toUpperCase();
            })
            .join(' + ')
        : undefined;
      const summaryParts = [
        parsed.className,
        parsed.subject,
        parsed.topic,
        parsed.fullMarks ? `${parsed.fullMarks} marks` : undefined,
        parsed.duration,
        typesSummary,
      ].filter(Boolean);
      setUnderstoodSummary(summaryParts.join(' · '));
    } else {
      setUnderstoodSummary(null);
    }

    setRoute('app');
    setWizardOpen(mode === 'wizard');
  };

  const handleResumePaper = (paperId: string) => {
    setActivePaperId(paperId);
    setPast([]);
    setFuture([]);
    setAIWarnings([]);
    setRoute('app');
  };

  const handleCompleteFundamentals = (res: FundamentalsResult) => {
    const withBlueprint: QuestionPaper = {
      ...res.paper,
      blueprint: createBlueprintFromPaper(res.paper, {
        counts: res.counts,
        marksPerType: res.marksPerQ,
        fullMarks: res.paper.fullMarks,
        duration: res.paper.duration,
      }),
    };
    handleUpdatePaper(withBlueprint, true);
    setFundamentalsSeed({
      nonce: Date.now(),
      selectedTypes: res.selectedTypes,
      counts: res.counts,
      marksPerQ: res.marksPerQ,
      goToAI: res.goToAI,
    });
    setWizardOpen(false);
  };

  const handleDuplicateAsSetB = () => {
    if (!activePaper) return;
    const isBn = activePaper.settings.paperLang === 'bn';
    const nextCode = isBn ? 'খ-সেট' : activePaper.settings.paperLang === 'ar' ? 'نموذج ب' : 'Set B';
    const clonedBase: QuestionPaper = {
      ...activePaper,
      id: createId('paper'),
      title: `${activePaper.title} (${nextCode})`,
      paperCode: nextCode,
      schemaVersion: PAPER_SCHEMA_VERSION,
      revisionId: 0,
      questions: activePaper.questions.map(cloneQuestionDeep),
    };
    const copy = shufflePaperMcqOptions(clonedBase);
    setPapers((prev) => [copy, ...prev]);
    setActivePaperId(copy.id);
  };

  const handleDeletePaper = (id: string) => {
    if (papers.length <= 1) return;
    const next = papers.filter((p) => p.id !== id);
    setPapers(next);
    if (activePaperId === id) {
      setActivePaperId(next[0].id);
    }
  };

  const handleSaveQuestionToBank = (q: PaperQuestion) => {
    if (!activePaper) return;
    const answerSummary =
      q.kind === 'mcq' && typeof q.answerIndex === 'number' && q.options?.[q.answerIndex]
        ? q.options[q.answerIndex]
        : q.answerText?.trim().slice(0, 120) || undefined;
    const item: BankQuestion = {
      id: createId('bq'),
      savedAt: new Date().toISOString(),
      paperLang: activePaper.settings.paperLang,
      topic: q.topic || activePaper.subject || '',
      className: activePaper.className || undefined,
      subject: activePaper.subject || undefined,
      chapter: q.topic || undefined,
      difficulty: q.difficulty,
      answerSummary,
      verified: false,
      usageCount: 0,
      question: cloneQuestionDeep(q),
    };
    setBank((prev) => [item, ...prev]);
  };

  const handleInsertAIQuestions = (
    questions: PaperQuestion[],
    replace: boolean,
    warnings: string[],
    tx?: AITransaction
  ) => {
    const targetId = tx?.paperId ?? activePaper?.id;
    if (!targetId) return;
    const latest = papersRef.current.find((p) => p.id === targetId);
    if (!latest) return;

    const effectiveTx: AITransaction = tx ?? {
      id: createId('aitx'),
      paperId: latest.id,
      baseRevisionId: getPaperRevision(latest),
      operation: 'generate',
      startedAt: new Date().toISOString(),
    };

    const result = applyAITransaction(latest, effectiveTx, questions, { replace });
    if (result.conflict) {
      setAIConflict({
        tx: effectiveTx,
        incomingQuestions: questions,
        replace,
        warnings,
        latestRevisionId: getPaperRevision(latest),
        reason: result.reason ?? 'revision_conflict',
      });
      return;
    }

    if (latest.id === activePaper?.id) {
      setPast((prev) => [...prev.slice(-59), latest]);
      setFuture([]);
    }
    setPapers((prev) => prev.map((p) => (p.id === result.paper.id ? result.paper : p)));
    setAIConflict(null);
    setAIWarnings(warnings);
  };

  const handleResolveAIConflict = (action: 'append' | 'replace' | 'dismiss') => {
    if (!aiConflict) return;
    if (action === 'dismiss') {
      setAIConflict(null);
      return;
    }
    const latest = papersRef.current.find((p) => p.id === aiConflict.tx.paperId);
    if (!latest) {
      setAIConflict(null);
      return;
    }
    const result = applyAITransaction(latest, aiConflict.tx, aiConflict.incomingQuestions, {
      replace: action === 'replace',
      forceReplace: action === 'replace',
    });
    if (result.applied) {
      if (latest.id === activePaper?.id) {
        setPast((prev) => [...prev.slice(-59), latest]);
        setFuture([]);
      }
      setPapers((prev) => prev.map((p) => (p.id === result.paper.id ? result.paper : p)));
      setAIWarnings(aiConflict.warnings);
    }
    setAIConflict(null);
  };

  return (
    <div dir={uiLang === 'ar' ? 'rtl' : 'ltr'} className="print-shell min-h-screen bg-[#F4F5F7] text-[#17202A]">
      {/* Strict 3-Zone Living Top Bar */}
      <header className={`no-print qpm-navbar ${navScrolled ? 'is-scrolled' : ''}`}>
        <div className="qpm-navbar-sweep" aria-hidden="true" />
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-2 px-3 sm:gap-6 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => setRoute('landing')}
            className="qpm-brand-btn inline-flex items-center gap-2 whitespace-nowrap min-w-0 font-display text-sm sm:shrink-0 sm:text-lg font-semibold tracking-tight text-[#17202A]"
          >
            <span className="qpm-brand-mark" aria-hidden="true">
              <span className="qpm-brand-core" />
            </span>
            <span className="truncate">{s.brand}</span>
          </button>

          <nav aria-label="Primary navigation" className="hidden items-center gap-7 md:flex">
            <button
              type="button"
              onClick={() => setRoute('landing')}
              data-active={route === 'landing'}
              className={`qpm-nav-link whitespace-nowrap shrink-0 text-sm font-medium ${
                route === 'landing' ? 'text-[#0F5E4D]' : 'text-[#5B6575] hover:text-[#17202A]'
              }`}
            >
              {s.navHome}
            </button>
            <button
              type="button"
              onClick={openEditor}
              data-active={route === 'app'}
              className={`qpm-nav-link whitespace-nowrap shrink-0 text-sm font-medium ${
                route === 'app' ? 'text-[#0F5E4D]' : 'text-[#5B6575] hover:text-[#17202A]'
              }`}
            >
              {s.navEditor}
            </button>
            <button
              type="button"
              onClick={() => setFeedbackOpen(true)}
              data-active={feedbackOpen}
              className="qpm-nav-link inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 text-sm font-medium text-[#5B6575] hover:text-[#17202A]"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              {s.feedbackBtn}
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              data-active={settingsOpen}
              className="qpm-nav-link inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 text-sm font-medium text-[#5B6575] hover:text-[#17202A]"
            >
              <Settings className="h-3.5 w-3.5" />
              {s.settingsBtn}
              {adminToken && adminSummary && adminSummary.unread > 0 && (
                <NotificationBadge
                  count={adminSummary.unread}
                  tone="unread"
                  label={`${adminSummary.unread} unread support tickets`}
                />
              )}
            </button>
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <div
              role="group"
              aria-label={uiLang === 'bn' ? 'ভাষা পরিবর্তন' : uiLang === 'ar' ? 'تغيير اللغة' : 'Interface language'}
              className="inline-flex items-center rounded-xs border border-[#DCE1E8] bg-[#F8FAFC] p-0.5 text-[11px] font-medium"
            >
              {(
                [
                  { id: 'bn', label: 'বাং' },
                  { id: 'en', label: 'EN' },
                  { id: 'ar', label: 'ع' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleChangeUILang(opt.id)}
                  aria-pressed={uiLang === opt.id}
                  className={`rounded-xs px-1.5 py-1 transition-colors ${
                    uiLang === opt.id
                      ? 'bg-[#0F5E4D] font-semibold text-white'
                      : 'text-[#475569] hover:text-[#17202A]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <PWAInstallButton uiLang={uiLang} />
            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              aria-label={
                theme === 'dark'
                  ? uiLang === 'bn' ? 'হালকা মোডে যান' : uiLang === 'ar' ? 'الوضع الفاتح' : 'Switch to light mode'
                  : uiLang === 'bn' ? 'ডার্ক মোডে যান' : uiLang === 'ar' ? 'الوضع الداكن' : 'Switch to soothing dark mode'
              }
              title={
                theme === 'dark'
                  ? uiLang === 'bn' ? 'হালকা মোড' : uiLang === 'ar' ? 'الوضع الفاتح' : 'Light mode'
                  : uiLang === 'bn' ? 'আরামদায়ক ডার্ক' : uiLang === 'ar' ? 'الوضع الداكن الدافئ' : 'Soothing dark mode'
              }
              className="qpm-nav-icon-btn inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xs text-[#475569] hover:text-[#0F5E4D]"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {route !== 'app' ? (
              <button
                type="button"
                onClick={openEditor}
                className="qpm-chamfer-btn hidden sm:inline-block whitespace-nowrap shrink-0 px-4 py-2 text-xs font-semibold"
              >
                {s.openEditor}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="qpm-nav-icon-btn whitespace-nowrap shrink-0 rounded-xs px-3.5 py-2 text-xs font-medium text-[#17202A] md:hidden"
              >
                <Settings className="h-4 w-4" aria-label={s.settingsBtn} />
              </button>
            )}
          </div>
        </div>
      </header>

      <main>
        {route === 'landing' && (
          <LandingPage
            uiLang={uiLang}
            patterns={allPatterns}
            recentPapers={papers.slice(0, 4)}
            onOpenEditor={openEditor}
            onStartFromPattern={handleApplyPattern}
            onQuickStart={handleQuickStartFromHero}
            onResumePaper={handleResumePaper}
            onOpenLegal={(page) => setRoute(page)}
            onOpenFeedback={() => setFeedbackOpen(true)}
          />
        )}

        {route === 'app' && activePaper && isFutureVersionPaper && (
          <div
            role="alert"
            className="no-print mx-auto mt-3 flex max-w-6xl flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-900"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
              <span>
                {uiLang === 'bn'
                  ? 'এই প্রশ্নপত্রটি নতুন সংস্করণে তৈরি। ডেটা সুরক্ষার জন্য এটি শুধু পড়ার মোডে খোলা হয়েছে।'
                  : uiLang === 'ar'
                  ? 'هذه الورقة تستخدم إصداراً أحدث. فُتحت في وضع القراءة فقط لحماية بياناتك.'
                  : activeMigration && !activeMigration.ok
                  ? activeMigration.message
                  : 'This paper uses a newer schema version and is opened read-only to avoid data loss.'}
              </span>
            </div>
            <button
              type="button"
              onClick={handleExportFullBackup}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-white px-2.5 py-1 font-medium text-amber-900 hover:bg-amber-100"
            >
              <Download className="h-3.5 w-3.5" />
              {uiLang === 'bn' ? 'ব্যাকআপ ডাউনলোড' : uiLang === 'ar' ? 'تصدير نسخة' : 'Export backup'}
            </button>
          </div>
        )}

        {route === 'app' && activePaper && workspaceMode === 'guided' && (
          <GuidedWorkspace
            uiLang={uiLang}
            papers={papers}
            activePaper={activePaper}
            patterns={allPatterns}
            schoolProfile={schoolProfile}
            wordFonts={wordFonts}
            aiSettings={aiSettings}
            builtInAi={builtInAi}
            canUndo={past.length > 0}
            canRedo={future.length > 0}
            aiWarnings={aiWarnings}
            onDismissAIWarnings={() => setAIWarnings([])}
            onSwitchToFull={() => setWorkspaceMode('full')}
            onUpdatePaper={handleUpdatePaper}
            onSelectPaper={(id) => {
              setActivePaperId(id);
              setPast([]);
              setFuture([]);
            }}
            onCreateNewPaper={handleCreateNewPaper}
            onApplyPattern={handleApplyPattern}
            onDuplicateAsSetB={handleDuplicateAsSetB}
            onImportPaper={(p) => {
              const safePaper = {
                ...p,
                id: papers.some((existing) => existing.id === p.id) || !p.id ? createId('paper') : p.id,
                updatedAt: new Date().toISOString(),
              };
              setPapers((prev) => [safePaper, ...prev]);
              setActivePaperId(safePaper.id);
              setPast([]);
              setFuture([]);
            }}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onOpenPatterns={() => setPatternsOpen(true)}
            onOpenBank={() => setBankOpen(true)}
            onOpenAI={(tab) => {
              setAIInitialTab(tab ?? 'quick');
              setAIOpen(true);
            }}
            onOpenSettings={openSettingsWithTab}
            onInsertAIQuestions={handleInsertAIQuestions}
            aiConflict={aiConflict}
            onResolveAIConflict={handleResolveAIConflict}
            onOpenSetupWizard={() => setWizardOpen(true)}
            fundamentalsSeed={fundamentalsSeed}
            bankQuestionTexts={bank.slice(0, 30).map((b) => b.question.text)}
            saveStatus={saveStatus}
            onRetrySave={handleRetrySave}
            onExportBackup={handleExportFullBackup}
          />
        )}

        {route === 'app' && activePaper && workspaceMode === 'full' && (
          <PaperEditorWorkspace
            uiLang={uiLang}
            papers={papers}
            activePaper={activePaper}
            schoolProfile={schoolProfile}
            wordFonts={wordFonts}
            aiSettings={aiSettings}
            builtInAi={builtInAi}
            canUndo={past.length > 0}
            canRedo={future.length > 0}
            aiWarnings={aiWarnings}
            onDismissAIWarnings={() => setAIWarnings([])}
            onUpdatePaper={handleUpdatePaper}
            onSelectPaper={(id) => {
              setActivePaperId(id);
              setPast([]);
              setFuture([]);
            }}
            onCreateNewPaper={handleCreateNewPaper}
            onDuplicateAsSetB={handleDuplicateAsSetB}
            onDeletePaper={handleDeletePaper}
            onImportPaper={(p) => {
              const safePaper = {
                ...p,
                id: papers.some((existing) => existing.id === p.id) || !p.id ? createId('paper') : p.id,
                updatedAt: new Date().toISOString(),
              };
              setPapers((prev) => [safePaper, ...prev]);
              setActivePaperId(safePaper.id);
              setPast([]);
              setFuture([]);
            }}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onOpenPatterns={() => setPatternsOpen(true)}
            onOpenBank={() => setBankOpen(true)}
            onOpenAI={() => {
              setAIInitialTab('quick');
              setAIOpen(true);
            }}
            onOpenAISettings={() => openSettingsWithTab('ai')}
            onInsertAIQuestions={handleInsertAIQuestions}
            aiConflict={aiConflict}
            onResolveAIConflict={handleResolveAIConflict}
            onOpenTour={() => setTourOpen(true)}
            onSaveQuestionToBank={handleSaveQuestionToBank}
            onSwitchToGuided={() => setWorkspaceMode('guided')}
            onOpenSetupWizard={() => setWizardOpen(true)}
            saveStatus={saveStatus}
            onRetrySave={handleRetrySave}
            onExportBackup={handleExportFullBackup}
          />
        )}

        {(route === 'privacy' || route === 'terms') && (
          <LegalPage page={route} uiLang={uiLang} onBack={() => setRoute('landing')} />
        )}
      </main>

      {/* Modals */}
      <SettingsModal
        open={settingsOpen}
        initialTab={settingsTab}
        uiLang={uiLang}
        theme={theme}
        aiSettings={aiSettings}
        schoolProfile={schoolProfile}
        wordFonts={wordFonts}
        builtInAiConfigured={builtInAi.builtInAiConfigured}
        builtInAiModel={builtInAi.builtInAiModel}
        builtInFallbackCount={builtInAi.builtInFallbackCount}
        onModelsUpdated={() => {
          fetchBuiltInAIStatus().then(setBuiltInAi);
        }}
        onClose={() => setSettingsOpen(false)}
        onChangeUILang={handleChangeUILang}
        onChangeTheme={setTheme}
        onSaveAISettings={setAISettings}
        onSaveSchoolProfile={setSchoolProfile}
        onSaveWordFonts={setWordFonts}
        onApplySchoolToPaper={(profile) => {
          if (!activePaper) return;
          handleUpdatePaper({
            ...activePaper,
            schoolName: profile.schoolName,
            schoolNameAlt: profile.schoolNameAlt,
            schoolAddress: profile.schoolAddress,
            examTitle: profile.examTitle,
            duration: profile.defaultDuration,
            instructions: profile.defaultInstructions,
          });
          setSettingsOpen(false);
        }}
      />

      <FeedbackModal
        open={feedbackOpen}
        uiLang={uiLang}
        activePaper={activePaper ?? null}
        onClose={() => setFeedbackOpen(false)}
      />

      {activePaper && (
        <AIPanel
          open={aiOpen}
          initialTab={aiInitialTab}
          uiLang={uiLang}
          aiSettings={aiSettings}
          builtInAi={builtInAi}
          activePaper={activePaper}
          activePattern={activePattern}
          onClose={() => setAIOpen(false)}
          onOpenSettings={() => setSettingsOpen(true)}
          onApplySettings={(patch) =>
            handleUpdatePaper({
              ...activePaper,
              settings: { ...activePaper.settings, ...patch },
            })
          }
          onInsertQuestions={handleInsertAIQuestions}
        />
      )}

      {activePaper && (
        <PatternsModal
          open={patternsOpen}
          uiLang={uiLang}
          patterns={allPatterns}
          activePaper={activePaper}
          onClose={() => setPatternsOpen(false)}
          onApplyPattern={handleApplyPattern}
          onSaveCustomPattern={(pat) => setCustomPatterns((prev) => [pat, ...prev])}
          onDeleteCustomPattern={(id) =>
            setCustomPatterns((prev) => prev.filter((p) => p.id !== id))
          }
          onReportPatternCorrection={() => setFeedbackOpen(true)}
        />
      )}

      <BankModal
        open={bankOpen}
        uiLang={uiLang}
        items={bank}
        activePaper={activePaper}
        onClose={() => setBankOpen(false)}
        onInsertQuestions={(questions) => {
          if (!activePaper || questions.length === 0) return;
          let working = activePaper;
          for (const q of questions) {
            working = insertQuestionAt(working, q);
          }
          handleUpdatePaper(working);
        }}
        onInsertQuestion={(q, itemId) => {
          if (!activePaper) return;
          handleUpdatePaper(insertQuestionAt(activePaper, cloneQuestionDeep(q)));
          if (itemId) {
            const now = new Date().toISOString();
            setBank((prev) =>
              prev.map((item) =>
                item.id === itemId
                  ? { ...item, lastUsedAt: now, usageCount: (item.usageCount ?? 0) + 1 }
                  : item
              )
            );
          }
        }}
        onDeleteItem={(id) => setBank((prev) => prev.filter((item) => item.id !== id))}
        onToggleVerified={(id) =>
          setBank((prev) =>
            prev.map((item) => (item.id === id ? { ...item, verified: !item.verified } : item))
          )
        }
      />

      <TourOverlay
        open={tourOpen}
        uiLang={uiLang}
        onFinish={() => {
          saveTourDone();
          setTourOpen(false);
        }}
      />

      {activePaper && (
        <FundamentalsWizard
          open={wizardOpen}
          uiLang={uiLang}
          paper={activePaper}
          initialTypes={fundamentalsSeed?.selectedTypes}
          initialCounts={fundamentalsSeed?.counts}
          initialMarksPerQ={fundamentalsSeed?.marksPerQ}
          understoodSummary={understoodSummary}
          onSkipAll={() => {
            setWizardOpen(false);
            setUnderstoodSummary(null);
          }}
          onComplete={(res) => {
            setUnderstoodSummary(null);
            handleCompleteFundamentals(res);
          }}
        />
      )}
      {route === 'app' && <FloatingTextToolbar uiLang={uiLang} />}
      <OfflineIndicator uiLang={uiLang} />
    </div>
  );
}
