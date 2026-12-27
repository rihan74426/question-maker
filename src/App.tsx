import { useEffect, useMemo, useState } from 'react';
import { MessageSquare, Moon, Settings, Sun } from 'lucide-react';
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
  buildQuestionsFromPattern,
  createSamplePaper,
  isKindergartenClass,
} from './data/patterns';
import { createId } from './utils/numbering';
import {
  WorkspaceMode,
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
  saveAISettings,
  saveActivePaperId,
  saveBank,
  saveCustomPatterns,
  savePapers,
  saveSchoolProfile,
  saveTheme,
  saveTourDone,
  saveUILang,
  saveWordFonts,
  saveWorkspaceMode,
} from './utils/storage';
import { BuiltInAIStatus, fetchBuiltInAIStatus } from './ai/client';
import LandingPage from './components/LandingPage';
import GuidedWorkspace from './components/GuidedWorkspace';
import PaperEditorWorkspace from './components/PaperEditorWorkspace';
import SettingsModal from './components/SettingsModal';
import FeedbackModal from './components/FeedbackModal';
import AIPanel from './components/AIPanel';
import PatternsModal from './components/PatternsModal';
import BankModal from './components/BankModal';
import { ContractQuestionType } from './ai/contract';
import TourOverlay from './components/TourOverlay';
import LegalPage from './components/LegalPage';
import FundamentalsWizard, { FundamentalsResult } from './components/FundamentalsWizard';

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

  // Undo / Redo stacks for active paper edits
  const [past, setPast] = useState<QuestionPaper[]>([]);
  const [future, setFuture] = useState<QuestionPaper[]>([]);

  // Modals
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [aiOpen, setAIOpen] = useState(false);
  const [patternsOpen, setPatternsOpen] = useState(false);
  const [bankOpen, setBankOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [fundamentalsSeed, setFundamentalsSeed] = useState<{
    nonce: number;
    selectedTypes: ContractQuestionType[];
    counts: Record<ContractQuestionType, number>;
    marksPerQ: Record<ContractQuestionType, number>;
    goToAI?: boolean;
  } | null>(null);
  const [aiWarnings, setAIWarnings] = useState<string[]>([]);
  const [settingsTab, setSettingsTab] = useState<'ai' | 'school' | 'fonts' | 'lang'>('ai');
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>(() => loadWorkspaceMode());
  const [builtInAi, setBuiltInAi] = useState<BuiltInAIStatus>({
    builtInAiConfigured: false,
    builtInAiModel: 'openrouter/free',
  });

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

  useEffect(() => savePapers(papers), [papers]);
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
  useEffect(() => saveCustomPatterns(customPatterns), [customPatterns]);
  useEffect(() => saveBank(bank), [bank]);
  useEffect(() => saveWorkspaceMode(workspaceMode), [workspaceMode]);
  useEffect(() => {
    let active = true;
    fetchBuiltInAIStatus().then((status) => {
      if (active) setBuiltInAi(status);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleChangeUILang = (lang: UILang) => {
    setUILang(lang);
    saveUILang(lang);
  };

  const openEditor = () => {
    setRoute('app');
  };

  const openSettingsWithTab = (tab: 'ai' | 'school' | 'fonts' | 'lang' = 'ai') => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  };

  const handleUpdatePaper = (next: QuestionPaper, pushUndo = true) => {
    if (pushUndo && activePaper) {
      setPast((prev) => [...prev.slice(-24), activePaper]);
      setFuture([]);
    }
    setPapers((prev) => prev.map((p) => (p.id === next.id ? next : p)));
  };

  const handleUndo = () => {
    if (past.length === 0 || !activePaper) return;
    const previous = past[past.length - 1];
    setPast((prev) => prev.slice(0, -1));
    setFuture((prev) => [activePaper, ...prev]);
    setPapers((prev) => prev.map((p) => (p.id === previous.id ? previous : p)));
  };

  const handleRedo = () => {
    if (future.length === 0 || !activePaper) return;
    const next = future[0];
    setFuture((prev) => prev.slice(1));
    setPast((prev) => [...prev, activePaper]);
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
      },
      questions: buildQuestionsFromPattern(pattern),
    };
    setPapers((prev) => [newPaper, ...prev]);
    setActivePaperId(newPaper.id);
    setPast([]);
    setFuture([]);
    setAIWarnings([]);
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
    const fresh = createSamplePaper();
    fresh.id = createId('paper');
    const clean = query.trim();
    fresh.title = clean || (uiLang === 'bn' ? 'নতুন প্রশ্নপত্র' : uiLang === 'ar' ? 'ورقة اختبار جديدة' : 'New Question Paper');
    if (clean) {
      fresh.subject = clean.slice(0, 64);
    }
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
    setRoute('app');
    setWizardOpen(mode === 'wizard');
  };

  const handleCompleteFundamentals = (res: FundamentalsResult) => {
    handleUpdatePaper(res.paper, true);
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
    const copy: QuestionPaper = {
      ...activePaper,
      id: createId('paper'),
      title: `${activePaper.title} (${nextCode})`,
      paperCode: nextCode,
      updatedAt: new Date().toISOString(),
      questions: activePaper.questions.map((q) => {
        const cloned: PaperQuestion = {
          ...q,
          id: createId(q.kind === 'section' ? 'sec' : 'q'),
          options: q.options ? [...q.options] : undefined,
          statements: q.statements ? [...q.statements] : undefined,
          parts: q.parts ? q.parts.map((p) => ({ ...p, id: createId('p') })) : undefined,
          subItems: q.subItems ? q.subItems.map((si) => ({ ...si, id: createId('si') })) : undefined,
          gridCells: q.gridCells ? [...q.gridCells] : undefined,
          tableHeaders: q.tableHeaders ? [...q.tableHeaders] : undefined,
          tableRows: q.tableRows ? q.tableRows.map((r) => [...r]) : undefined,
          drawings: q.drawings ? q.drawings.map((d) => ({ ...d, id: createId('dr') })) : undefined,
        };
        if (cloned.kind !== 'mcq' || !cloned.options) return cloned;
        const tagged = cloned.options.map((text, idx) => ({
          text,
          isAns: idx === (cloned.answerIndex ?? 0),
        }));
        for (let i = tagged.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [tagged[i], tagged[j]] = [tagged[j], tagged[i]];
        }
        return {
          ...cloned,
          options: tagged.map((t) => t.text),
          answerIndex: tagged.findIndex((t) => t.isAns),
        };
      }),
    };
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
    const item: BankQuestion = {
      id: createId('bq'),
      savedAt: new Date().toISOString(),
      paperLang: activePaper.settings.paperLang,
      topic: q.topic || activePaper.subject || '',
      question: {
        ...q,
        id: createId('q'),
        options: q.options ? [...q.options] : undefined,
        statements: q.statements ? [...q.statements] : undefined,
        parts: q.parts ? q.parts.map((p) => ({ ...p, id: createId('p') })) : undefined,
        subItems: q.subItems ? q.subItems.map((si) => ({ ...si, id: createId('si') })) : undefined,
        gridCells: q.gridCells ? [...q.gridCells] : undefined,
        tableHeaders: q.tableHeaders ? [...q.tableHeaders] : undefined,
        tableRows: q.tableRows ? q.tableRows.map((r) => [...r]) : undefined,
        drawings: q.drawings ? q.drawings.map((d) => ({ ...d, id: createId('dr') })) : undefined,
      },
    };
    setBank((prev) => [item, ...prev]);
  };

  const handleInsertAIQuestions = (
    questions: PaperQuestion[],
    replace: boolean,
    warnings: string[]
  ) => {
    if (!activePaper) return;
    handleUpdatePaper({
      ...activePaper,
      aiGenerated: true,
      updatedAt: new Date().toISOString(),
      questions: replace ? questions : [...activePaper.questions, ...questions],
    });
    setAIWarnings(warnings);
  };

  return (
    <div dir={uiLang === 'ar' ? 'rtl' : 'ltr'} className="min-h-screen bg-[#F4F5F7] text-[#17202A]">
      {/* Strict 3-Zone Top Bar */}
      <header className="no-print sticky top-0 z-30 border-b border-[#E2E6EC] bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => setRoute('landing')}
            className="whitespace-nowrap shrink-0 font-display text-lg font-semibold tracking-tight text-[#17202A]"
          >
            {s.brand}
          </button>

          <nav aria-label="Primary navigation" className="hidden items-center gap-6 md:flex">
            <button
              type="button"
              onClick={() => setRoute('landing')}
              className={`whitespace-nowrap shrink-0 text-sm font-medium transition-colors ${
                route === 'landing' ? 'text-[#0F5E4D]' : 'text-[#5B6575] hover:text-[#17202A]'
              }`}
            >
              {s.navHome}
            </button>
            <button
              type="button"
              onClick={openEditor}
              className={`whitespace-nowrap shrink-0 text-sm font-medium transition-colors ${
                route === 'app' ? 'text-[#0F5E4D]' : 'text-[#5B6575] hover:text-[#17202A]'
              }`}
            >
              {s.navEditor}
            </button>
            <button
              type="button"
              onClick={() => setFeedbackOpen(true)}
              className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 text-sm font-medium text-[#5B6575] transition-colors hover:text-[#17202A]"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              {s.feedbackBtn}
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 text-sm font-medium text-[#5B6575] transition-colors hover:text-[#17202A]"
            >
              <Settings className="h-3.5 w-3.5" />
              {s.settingsBtn}
            </button>
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to soothing dark mode'}
              title={theme === 'dark' ? 'Light mode' : 'Soothing dark mode'}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#DCE1E8] bg-white text-[#475569] transition-colors hover:border-[#0F5E4D] hover:text-[#0F5E4D]"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {route !== 'app' ? (
              <button
                type="button"
                onClick={openEditor}
                className="whitespace-nowrap shrink-0 rounded-lg bg-[#0F5E4D] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#0B473A]"
              >
                {s.openEditor}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="whitespace-nowrap shrink-0 rounded-lg border border-[#DCE1E8] bg-white px-3.5 py-2 text-xs font-medium text-[#17202A] hover:bg-[#F8FAFC] md:hidden"
              >
                {s.settingsBtn}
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
            onOpenEditor={openEditor}
            onStartFromPattern={handleApplyPattern}
            onQuickStart={handleQuickStartFromHero}
            onOpenLegal={(page) => setRoute(page)}
            onOpenFeedback={() => setFeedbackOpen(true)}
          />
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
              setPapers((prev) => [p, ...prev]);
              setActivePaperId(p.id);
            }}
            onUndo={handleUndo}
            onOpenPatterns={() => setPatternsOpen(true)}
            onOpenBank={() => setBankOpen(true)}
            onOpenSettings={openSettingsWithTab}
            onInsertAIQuestions={handleInsertAIQuestions}
            onOpenSetupWizard={() => setWizardOpen(true)}
            fundamentalsSeed={fundamentalsSeed}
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
              setPapers((prev) => [p, ...prev]);
              setActivePaperId(p.id);
            }}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onOpenPatterns={() => setPatternsOpen(true)}
            onOpenBank={() => setBankOpen(true)}
            onOpenAI={() => setAIOpen(true)}
            onOpenAISettings={() => openSettingsWithTab('ai')}
            onInsertAIQuestions={handleInsertAIQuestions}
            onOpenTour={() => setTourOpen(true)}
            onSaveQuestionToBank={handleSaveQuestionToBank}
            onSwitchToGuided={() => setWorkspaceMode('guided')}
            onOpenSetupWizard={() => setWizardOpen(true)}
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
          uiLang={uiLang}
          aiSettings={aiSettings}
          activePaper={activePaper}
          activePattern={activePattern}
          onClose={() => setAIOpen(false)}
          onOpenSettings={() => setSettingsOpen(true)}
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
        onClose={() => setBankOpen(false)}
        onInsertQuestion={(q) => {
          if (!activePaper) return;
          handleUpdatePaper({
            ...activePaper,
            updatedAt: new Date().toISOString(),
            questions: [
              ...activePaper.questions,
              {
                ...q,
                id: createId('q'),
                options: q.options ? [...q.options] : undefined,
                statements: q.statements ? [...q.statements] : undefined,
                parts: q.parts ? q.parts.map((p) => ({ ...p, id: createId('p') })) : undefined,
                subItems: q.subItems ? q.subItems.map((si) => ({ ...si, id: createId('si') })) : undefined,
                gridCells: q.gridCells ? [...q.gridCells] : undefined,
                tableHeaders: q.tableHeaders ? [...q.tableHeaders] : undefined,
                tableRows: q.tableRows ? q.tableRows.map((r) => [...r]) : undefined,
                drawings: q.drawings ? q.drawings.map((d) => ({ ...d, id: createId('dr') })) : undefined,
              },
            ],
          });
        }}
        onDeleteItem={(id) => setBank((prev) => prev.filter((item) => item.id !== id))}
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
          onSkipAll={() => setWizardOpen(false)}
          onComplete={handleCompleteFundamentals}
        />
      )}
    </div>
  );
}
