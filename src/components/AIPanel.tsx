import { ChangeEvent, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  LayoutGrid,
  Sparkles,
  Trash2,
  Wand2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  AISettings,
  PaperPattern,
  PaperQuestion,
  PaperSettings,
  QuestionPaper,
  UILang,
} from '../types';
import {
  AIProgressEvent,
  AIReviewIssue,
  BuiltInAIStatus,
  FriendlyAIError,
  buildAIReviewIssues,
  extractTextViaVision,
  generatePaperFromPhotos,
  generateQuestionsJSON,
} from '../ai/client';
import {
  ExamFormatPreset,
  deleteCustomExamPreset,
  getAllExamPresets,
  getExamPresetById,
  loadLastTeacherPrefs,
  saveCustomExamPreset,
  saveLastTeacherPrefs,
} from '../ai/examPresets';
import AIProgressBanner, { AIProgressState } from './AIProgressBanner';
import { getProviderInfo } from '../ai/providers';
import { validateAndDownscaleOCRImage } from '../utils/image';
import { buildAIContext, classifyAIError } from '../ai/context';
import { AITransaction, beginAITransaction } from '../domain/paperEngine';
import { STRINGS } from '../i18n/strings';
import { useOnlineStatus } from '../utils/useOnlineStatus';
import {
  MAX_DRAFT_TOTAL_BYTES,
  clearPhotoDraft,
  getTotalPhotoBytes,
  loadPhotoDraft,
  savePhotoDraft,
} from '../utils/photoDraftStore';

const MAX_MULTI_PHOTOS = 6;

interface UploadedPhoto {
  id: string;
  dataUrl: string;
  name: string;
}

interface AIPanelProps {
  open: boolean;
  initialTab?: 'quick' | 'pattern' | 'photo';
  uiLang: UILang;
  aiSettings: AISettings;
  builtInAi?: BuiltInAIStatus;
  activePaper: QuestionPaper;
  activePattern?: PaperPattern;
  onClose: () => void;
  onOpenSettings: () => void;
  onApplySettings?: (patch: Partial<PaperSettings>) => void;
  onInsertQuestions: (
    questions: PaperQuestion[],
    replace: boolean,
    warnings: string[],
    tx?: AITransaction
  ) => void;
}

export default function AIPanel({
  open,
  initialTab,
  uiLang,
  aiSettings,
  activePaper,
  activePattern,
  onClose,
  onOpenSettings,
  onApplySettings,
  onInsertQuestions,
}: AIPanelProps) {
  const s = STRINGS[uiLang];
  const isOnline = useOnlineStatus();
  const [tab, setTab] = useState<'quick' | 'pattern' | 'photo'>(initialTab ?? 'quick');
  const [presets, setPresets] = useState<ExamFormatPreset[]>(() => getAllExamPresets());
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(() => loadLastTeacherPrefs().presetId ?? null);
  const [applyPresetLayout, setApplyPresetLayout] = useState(true);
  const [savingPreset, setSavingPreset] = useState(false);
  const [customPresetName, setCustomPresetName] = useState('');
  const [quickPrompt, setQuickPrompt] = useState(
    activePaper.settings.paperLang === 'bn'
      ? '৬ষ্ঠ শ্রেণি গণিত ভগ্নাংশ অধ্যায় থেকে ৫টি MCQ এবং ২টি সংক্ষিপ্ত প্রশ্ন তৈরি করো।'
      : activePaper.settings.paperLang === 'ar'
      ? 'أنشئ ٥ أسئلة اختيار من متعدد وسؤالين قصيرين في قواعد اللغة العربية.'
      : 'Create 5 MCQs and 2 short questions for Class 6 Science on Photosynthesis.'
  );
  const [replaceExisting, setReplaceExisting] = useState(false);

  // Multi-photo state (with temporary IndexedDB recovery)
  const [photos, setPhotos] = useState<UploadedPhoto[]>([]);
  const [draftRestored, setDraftRestored] = useState(false);
  const [confirmClearPhotos, setConfirmClearPhotos] = useState(false);
  const [photoMode, setPhotoMode] = useState<'generate' | 'recreate' | 'adapt'>('generate');
  const [photoQuestionCount, setPhotoQuestionCount] = useState(10);
  const [photoCustomPrompt, setPhotoCustomPrompt] = useState('');
  const [extractedText, setExtractedText] = useState('');

  // Exception-only AI Review sheet before inserting flagged results
  const [pendingReview, setPendingReview] = useState<{
    questions: PaperQuestion[];
    replace: boolean;
    warnings: string[];
    issues: AIReviewIssue[];
    tx?: AITransaction;
  } | null>(null);

  const [busy, setBusy] = useState(false);
  const [aiProgress, setAiProgress] = useState<AIProgressState | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const draftLoadedRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [errorNeedsKey, setErrorNeedsKey] = useState(false);
  const galleryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open && initialTab) setTab(initialTab);
  }, [open, initialTab]);

  useEffect(() => {
    if (!open || draftLoadedRef.current) return;
    draftLoadedRef.current = true;
    void loadPhotoDraft().then((saved) => {
      if (saved.length > 0) {
        setPhotos(saved.map((p) => ({ id: p.id, dataUrl: p.dataUrl, name: p.name })));
        setDraftRestored(true);
      }
    });
  }, [open]);

  useEffect(() => {
    if (!draftLoadedRef.current) return;
    void savePhotoDraft(photos.map((p) => ({ ...p, addedAt: Date.now() })));
  }, [photos]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        if (pendingReview) {
          setPendingReview(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, pendingReview, onClose]);

  if (!open) return null;

  const provider = getProviderInfo(aiSettings.provider);
  const useCustomKey = Boolean(aiSettings.apiKey.trim());
  const paperPurpose = activePaper.settings.paperPurpose ?? 'question-paper';
  const activePreset = getExamPresetById(selectedPresetId);

  const captureError = (err: unknown, fallback: string) => {
    if (err instanceof Error && err.name === 'AbortError') {
      setError(null);
      return;
    }
    const needsKey =
      err instanceof FriendlyAIError &&
      (err.code === 'ai_not_configured' || err.code === 'daily_quota_reached');
    if (err instanceof FriendlyAIError) {
      setErrorNeedsKey(needsKey);
      setError(err.message || fallback);
      return;
    }
    const classified = classifyAIError(err);
    setErrorNeedsKey(classified.code === 'no_key');
    setError(classified.userMessage || fallback);
  };

  const startProgress = (stage: AIProgressEvent['stage'], detail?: string) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const startedAt = Date.now();
    setAiProgress({ stage, detail, startedAt });
    const onProgress = (evt: AIProgressEvent) => {
      setAiProgress((prev) => ({
        stage: evt.stage,
        model: evt.model ?? prev?.model,
        attempt: evt.attempt ?? prev?.attempt,
        total: evt.total ?? prev?.total,
        detail: evt.detail,
        startedAt: prev?.startedAt ?? startedAt,
      }));
    };
    return { signal: ctrl.signal, onProgress };
  };

  const clearProgress = () => {
    setBusy(false);
    setAiProgress(null);
    abortRef.current = null;
  };

  const handleSelectPreset = (presetId: string) => {
    if (selectedPresetId === presetId) {
      setSelectedPresetId(null);
      saveLastTeacherPrefs({ presetId: '' });
      return;
    }
    const preset = getExamPresetById(presetId);
    if (!preset) return;
    setSelectedPresetId(presetId);
    saveLastTeacherPrefs({ presetId });
    if (tab === 'quick') {
      const lang = activePaper.settings.paperLang;
      setQuickPrompt(preset.samplePrompt[lang] ?? preset.samplePrompt.en);
    }
  };

  const handleSaveCustomPreset = () => {
    const cleanName = customPresetName.trim();
    if (!cleanName) return;
    const directive = (
      tab === 'photo' && photoCustomPrompt.trim()
        ? photoCustomPrompt.trim()
        : activePreset?.aiDirective || quickPrompt.trim()
    ).slice(0, 1200);
    const created: ExamFormatPreset = {
      id: `custom_${Date.now()}`,
      category: 'custom',
      isCustom: true,
      title: { bn: cleanName, en: cleanName, ar: cleanName },
      subtitle: {
        bn: 'আমার সংরক্ষিত ফরম্যাট',
        en: 'My saved format',
        ar: 'نموذجي المحفوظ',
      },
      defaultLang: activePaper.settings.paperLang,
      samplePrompt: {
        bn: quickPrompt,
        en: quickPrompt,
        ar: quickPrompt,
      },
      aiDirective: directive,
      recommendedSettings: {
        size: activePaper.settings.size,
        orientation: activePaper.settings.orientation,
        columns: activePaper.settings.columns,
        columnRule: activePaper.settings.columnRule,
        twoUpLandscape: activePaper.settings.twoUpLandscape,
        marginMm: activePaper.settings.marginMm,
        fontSizePt: activePaper.settings.fontSizePt,
        lineSpacing: activePaper.settings.lineSpacing,
        questionGapPx: activePaper.settings.questionGapPx,
      },
    };
    const next = saveCustomExamPreset(created);
    setPresets([...next, ...getAllExamPresets().filter((p) => !p.isCustom)]);
    setSelectedPresetId(created.id);
    setCustomPresetName('');
    setSavingPreset(false);
  };

  const handleDeleteCustomPreset = (id: string) => {
    deleteCustomExamPreset(id);
    setPresets(getAllExamPresets());
    if (selectedPresetId === id) setSelectedPresetId(null);
  };

  const maybeApplyPresetLayout = () => {
    if (applyPresetLayout && activePreset && onApplySettings) {
      onApplySettings(activePreset.recommendedSettings);
    }
  };

  const finalizeOrReview = (
    questions: PaperQuestion[],
    replace: boolean,
    warnings: string[],
    tx?: AITransaction
  ) => {
    const issues = buildAIReviewIssues(questions, warnings, activePaper.fullMarks);
    if (issues.length > 0) {
      setPendingReview({ questions, replace, warnings, issues, tx });
      return;
    }
    maybeApplyPresetLayout();
    onInsertQuestions(questions, replace, warnings, tx);
    onClose();
  };

  const handleConfirmPendingInsert = () => {
    if (!pendingReview) return;
    maybeApplyPresetLayout();
    onInsertQuestions(
      pendingReview.questions,
      pendingReview.replace,
      pendingReview.warnings,
      pendingReview.tx
    );
    setPendingReview(null);
    onClose();
  };

  const handleQuickGenerate = async () => {
    if (!isOnline) return;
    const tx = beginAITransaction(activePaper, 'prompt');
    setError(null);
    setErrorNeedsKey(false);
    setBusy(true);
    const reqOpts = startProgress('connecting');
    try {
      const ctx = buildAIContext(activePaper, {
        scope: 'paper',
        prompt: quickPrompt,
      });
      const presetBlock = activePreset
        ? `\n[Exam Format Preset: ${activePreset.title.en}]\nPreset Rules: ${activePreset.aiDirective}\n`
        : '';
      const contextPrefix = `[Context: Class="${ctx.className || 'General'}", Subject="${ctx.subject || 'General'}", Scope="paper", ReqId="${ctx.requestId}"]${presetBlock}\n`;
      const result = await generateQuestionsJSON(
        aiSettings,
        `${contextPrefix}${ctx.prompt}`,
        activePaper.settings.paperLang,
        paperPurpose,
        useCustomKey,
        reqOpts
      );
      finalizeOrReview(result.questions, replaceExisting, result.warnings, tx);
    } catch (err) {
      captureError(err, 'Generation failed.');
    } finally {
      clearProgress();
    }
  };

  const handleFillPattern = async () => {
    const tx = beginAITransaction(activePaper, 'pattern');
    setError(null);
    setErrorNeedsKey(false);
    setBusy(true);
    const reqOpts = startProgress('connecting');
    try {
      const specText = activePattern
        ? activePattern.sections
            .map((sec) => `${sec.title}: ${sec.count} ${sec.kind} questions, ${sec.marksEach} marks each`)
            .join('\n')
        : `Class: ${activePaper.className}, Subject: ${activePaper.subject}, Total marks: ${activePaper.fullMarks}`;

      const basePrompt = `Generate a complete exam paper for:\nClass: ${activePaper.className}\nSubject: ${activePaper.subject}\nStructure:\n${specText}`;
      const ctx = buildAIContext(activePaper, {
        scope: 'paper',
        prompt: basePrompt,
      });
      const presetBlock = activePreset ? `\nPreset Rules: ${activePreset.aiDirective}\n` : '';
      const result = await generateQuestionsJSON(
        aiSettings,
        `[ReqId="${ctx.requestId}", BaseRev=${ctx.baseRevision}]${presetBlock}\n${ctx.prompt}`,
        activePaper.settings.paperLang,
        paperPurpose,
        useCustomKey,
        reqOpts
      );
      finalizeOrReview(result.questions, true, result.warnings, tx);
    } catch (err) {
      captureError(err, 'Pattern fill failed.');
    } finally {
      clearProgress();
    }
  };

  const handleAddPhotos = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (fileList.length === 0) return;

    const remaining = MAX_MULTI_PHOTOS - photos.length;
    if (remaining <= 0) {
      setError(
        uiLang === 'bn'
          ? `একবারে সর্বোচ্চ ${MAX_MULTI_PHOTOS}টি ছবি যোগ করা যাবে।`
          : `You can add up to ${MAX_MULTI_PHOTOS} photos at a time.`
      );
      return;
    }

    setError(null);
    setErrorNeedsKey(false);
    const picked = fileList.slice(0, remaining);
    const added: UploadedPhoto[] = [];
    for (const file of picked) {
      try {
        const processed = await validateAndDownscaleOCRImage(file);
        added.push({
          id: `ph_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          dataUrl: processed.dataUrl,
          name: file.name || `Page ${photos.length + added.length + 1}`,
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Please select JPEG, PNG, or WebP images.');
      }
    }
    if (added.length > 0) {
      setPhotos((prev) => {
        const next = [...prev, ...added].slice(0, MAX_MULTI_PHOTOS);
        if (getTotalPhotoBytes(next) > MAX_DRAFT_TOTAL_BYTES) {
          setError(
            uiLang === 'bn'
              ? 'ছবিগুলোর মোট আকার বেশি হয়ে গেছে (১৪ MB সীমা)। কিছু ছবি বাদ দিন।'
              : 'Total photo size exceeds 14 MB limit. Remove a photo to keep draft recovery active.'
          );
        }
        return next;
      });
      setDraftRestored(false);
      setExtractedText('');
    }
  };

  const movePhoto = (idx: number, delta: -1 | 1) => {
    setPhotos((prev) => {
      const target = idx + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const removePhoto = (id: string) => {
    setPhotos((prev) => prev.filter((p) => p.id !== id));
    setExtractedText('');
  };

  const handleAnalyzePhotos = async () => {
    if (photos.length === 0) return;
    const tx = beginAITransaction(activePaper, 'ocr');
    setError(null);
    setErrorNeedsKey(false);
    setBusy(true);
    const reqOpts = startProgress(
      'connecting',
      uiLang === 'bn'
        ? `${photos.length}টি ছবি বিশ্লেষণ করে প্রশ্ন তৈরি হচ্ছে…`
        : `Analyzing ${photos.length} photo(s) and building questions…`
    );
    try {
      const result = await generatePaperFromPhotos(
        photos.map((p) => p.dataUrl),
        {
          language: activePaper.settings.paperLang,
          mode: photoMode,
          questionCount: photoQuestionCount,
          className: activePaper.className,
          subject: activePaper.subject,
          presetDirective: activePreset?.aiDirective,
          customPrompt: photoCustomPrompt.trim() || undefined,
          paperPurpose,
        },
        reqOpts
      );
      finalizeOrReview(result.questions, replaceExisting, result.warnings, tx);
    } catch (err) {
      captureError(err, 'Could not analyze the uploaded photos.');
    } finally {
      clearProgress();
    }
  };

  const handleReadFirstPhotoText = async () => {
    const first = photos[0];
    if (!first) return;
    setError(null);
    setErrorNeedsKey(false);
    setBusy(true);
    const reqOpts = startProgress(
      'connecting',
      uiLang === 'bn' ? 'প্রথম ছবির লেখা পড়া হচ্ছে…' : 'Reading text from Page 1…'
    );
    try {
      const { text } = await extractTextViaVision(
        first.dataUrl,
        activePaper.settings.paperLang,
        aiSettings,
        useCustomKey,
        reqOpts
      );
      setExtractedText(text);
    } catch (err) {
      captureError(err, 'Could not read text from photo.');
    } finally {
      clearProgress();
    }
  };

  const handleGenerateFromExtracted = async () => {
    if (!extractedText.trim()) return;
    const tx = beginAITransaction(activePaper, 'ocr');
    setError(null);
    setErrorNeedsKey(false);
    setBusy(true);
    const reqOpts = startProgress('connecting');
    try {
      const presetNote = activePreset ? `\nPreset Rules: ${activePreset.aiDirective}` : '';
      const prompt = `Based ONLY on this textbook text, create ${photoQuestionCount} mixed questions (MCQ with 4 options, fill-in with wordBank if helpful, and short answer):${presetNote}\n\n${extractedText}`;
      const result = await generateQuestionsJSON(
        aiSettings,
        prompt,
        activePaper.settings.paperLang,
        paperPurpose,
        useCustomKey,
        reqOpts
      );
      finalizeOrReview(result.questions, replaceExisting, result.warnings, tx);
    } catch (err) {
      captureError(err, 'Generation failed.');
    } finally {
      clearProgress();
    }
  };

  const renderPresetPicker = () => (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--rd-text-muted)]">
          <LayoutGrid className="h-3.5 w-3.5 text-[var(--rd-accent)]" />
          {uiLang === 'bn'
            ? 'পরীক্ষার ফরম্যাট বাছুন (ঐচ্ছিক)'
            : uiLang === 'ar'
            ? 'اختر نموذج الامتحان (اختياري)'
            : 'Exam format preset (optional)'}
        </span>
        {activePreset && onApplySettings && (
          <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--rd-text-soft)]">
            <input
              type="checkbox"
              checked={applyPresetLayout}
              onChange={(e) => setApplyPresetLayout(e.target.checked)}
              className="h-3.5 w-3.5 accent-[var(--rd-accent)]"
            />
            {uiLang === 'bn' ? 'পেজ লেআউটও প্রয়োগ করো' : 'Also apply page layout'}
          </label>
        )}
      </div>
      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {presets.map((preset) => {
          const isSelected = selectedPresetId === preset.id;
          return (
            <div key={preset.id} className="relative flex">
              <button
                type="button"
                onClick={() => handleSelectPreset(preset.id)}
                className={`w-full rounded-lg border px-2.5 py-2 text-start transition-colors ${
                  preset.isCustom ? 'pe-8' : ''
                } ${
                  isSelected
                    ? 'border-[var(--rd-accent)] bg-[var(--rd-accent-soft)] text-[var(--rd-text)]'
                    : 'border-[var(--rd-border)] bg-[var(--rd-surface-alt)] text-[var(--rd-text-soft)] hover:border-[var(--rd-accent)] hover:text-[var(--rd-text)]'
                }`}
              >
                <div className="text-xs font-semibold leading-snug">
                  {preset.title[uiLang] ?? preset.title.en}
                </div>
                <div className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-[var(--rd-text-muted)]">
                  {preset.subtitle[uiLang] ?? preset.subtitle.en}
                </div>
              </button>
              {preset.isCustom && (
                <button
                  type="button"
                  onClick={() => handleDeleteCustomPreset(preset.id)}
                  aria-label="Delete saved format"
                  className="absolute end-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded text-[var(--rd-text-muted)] hover:bg-[#DC2626]/10 hover:text-[#DC2626]"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        })}
      </div>
      <div className="pt-0.5">
        {!savingPreset ? (
          <button
            type="button"
            onClick={() => setSavingPreset(true)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--rd-text-muted)] hover:text-[var(--rd-accent)]"
          >
            <BookmarkPlus className="h-3.5 w-3.5" />
            {uiLang === 'bn' ? 'বর্তমান সেটিংস নিজের ফরম্যাট হিসেবে রাখুন' : 'Save my version'}
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              type="text"
              value={customPresetName}
              onChange={(e) => setCustomPresetName(e.target.value)}
              placeholder={uiLang === 'bn' ? 'ফরম্যাটের নাম...' : 'Format name...'}
              className="min-h-[34px] flex-1 rounded-md border border-[var(--rd-border)] bg-[var(--rd-surface-alt)] px-2.5 text-xs text-[var(--rd-text)] focus:border-[var(--rd-accent)] focus:outline-none"
            />
            <button
              type="button"
              disabled={!customPresetName.trim()}
              onClick={handleSaveCustomPreset}
              className="min-h-[34px] rounded-md bg-[var(--rd-accent)] px-3 text-xs font-semibold text-white disabled:opacity-50"
            >
              {uiLang === 'bn' ? 'সংরক্ষণ' : 'Save'}
            </button>
            <button
              type="button"
              onClick={() => {
                setSavingPreset(false);
                setCustomPresetName('');
              }}
              className="min-h-[34px] rounded-md px-2 text-xs text-[var(--rd-text-muted)] hover:text-[var(--rd-text)]"
            >
              {uiLang === 'bn' ? 'বাতিল' : 'Cancel'}
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={s.aiAssistant}
    >
      <div className="flex max-h-[calc(100dvh-28px)] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[var(--rd-border)] bg-[var(--rd-surface)] text-[var(--rd-text)] shadow-2xl sm:max-h-[92dvh]">
        <div className="flex items-center justify-between border-b border-[var(--rd-border)] px-4 py-3 sm:px-5 sm:py-3.5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--rd-accent)]" />
            <h2 className="font-display text-base font-semibold text-[var(--rd-text)] sm:text-lg">
              {s.aiAssistant}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--rd-text-muted)] hover:bg-[var(--rd-surface-hover)] hover:text-[var(--rd-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto border-b border-[var(--rd-border)] bg-[var(--rd-surface-alt)] px-3 py-2 sm:px-4">
          <button
            type="button"
            onClick={() => setTab('quick')}
            className={`min-h-[34px] whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === 'quick'
                ? 'bg-[var(--rd-surface)] text-[var(--rd-text)] shadow-xs ring-1 ring-[var(--rd-border)]'
                : 'text-[var(--rd-text-muted)] hover:text-[var(--rd-text)]'
            }`}
          >
            {uiLang === 'bn' ? 'দ্রুত নির্দেশনা' : uiLang === 'ar' ? 'طلب سريع' : 'Quick prompt'}
          </button>
          <button
            type="button"
            onClick={() => setTab('pattern')}
            className={`min-h-[34px] whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === 'pattern'
                ? 'bg-[var(--rd-surface)] text-[var(--rd-text)] shadow-xs ring-1 ring-[var(--rd-border)]'
                : 'text-[var(--rd-text-muted)] hover:text-[var(--rd-text)]'
            }`}
          >
            {uiLang === 'bn' ? 'প্যাটার্ন পূরণ' : uiLang === 'ar' ? 'ملء النموذج' : 'Fill pattern'}
          </button>
          <button
            type="button"
            onClick={() => setTab('photo')}
            className={`min-h-[34px] whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === 'photo'
                ? 'bg-[var(--rd-surface)] text-[var(--rd-text)] shadow-xs ring-1 ring-[var(--rd-border)]'
                : 'text-[var(--rd-text-muted)] hover:text-[var(--rd-text)]'
            }`}
          >
            {uiLang === 'bn'
              ? `বইয়ের ছবি (${photos.length}/${MAX_MULTI_PHOTOS})`
              : uiLang === 'ar'
              ? `صور الكتاب (${photos.length}/${MAX_MULTI_PHOTOS})`
              : `Book photos (${photos.length}/${MAX_MULTI_PHOTOS})`}
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 text-sm sm:p-5">
          {!isOnline && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-[var(--rd-text)]">
              <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <span>
                {uiLang === 'bn'
                  ? 'ইন্টারনেট সংযোগ নেই। হাতে প্রশ্ন তৈরি ও এডিট চালু আছে; সংযোগ ফিরলে AI ও ছবি বিশ্লেষণ আবার চালু হবে।'
                  : uiLang === 'ar'
                  ? 'لا يوجد اتصال بالإنترنت. التحرير اليدوي يعمل؛ سيعود الذكاء الاصطناعي عند عودة الاتصال.'
                  : 'You are offline. Manual editing still works; AI and photo analysis are paused until internet returns.'}
              </span>
            </div>
          )}

          {pendingReview && (
            <div className="space-y-3 rounded-xl border border-amber-500/45 bg-amber-500/10 p-3.5 text-xs">
              <div className="flex items-center gap-2 font-semibold text-[var(--rd-text)]">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                {uiLang === 'bn'
                  ? `যোগ করার আগে যাচাই করুন (${pendingReview.issues.length}টি বিষয়)`
                  : `Review before inserting (${pendingReview.issues.length} item${pendingReview.issues.length === 1 ? '' : 's'})`}
              </div>
              <ul className="space-y-1 text-[var(--rd-text-soft)]">
                {pendingReview.issues.map((issue) => (
                  <li key={issue.id} className="flex items-start gap-1.5">
                    <span className={issue.severity === 'warn' ? 'text-amber-500' : 'text-[var(--rd-accent)]'}>•</span>
                    <span>{issue.message}</span>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleConfirmPendingInsert}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[var(--rd-accent)] px-3.5 py-1.5 font-semibold text-white"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {uiLang === 'bn' ? 'প্রশ্নপত্রে যোগ করুন ও ঠিক করুন' : 'Insert & review on paper'}
                </button>
                <button
                  type="button"
                  onClick={() => setPendingReview(null)}
                  className="min-h-[38px] rounded-lg border border-[var(--rd-border)] bg-[var(--rd-surface)] px-3 py-1.5 font-medium text-[var(--rd-text-soft)]"
                >
                  {uiLang === 'bn' ? 'বাতিল করে আবার চেষ্টা করুন' : 'Go back'}
                </button>
              </div>
            </div>
          )}

          {!useCustomKey ? (
            <div className="rounded-lg border border-[var(--rd-accent)]/35 bg-[var(--rd-accent-soft)] px-3.5 py-2 text-xs text-[var(--rd-text)]">
              <strong className="text-[var(--rd-accent)]">
                {uiLang === 'bn' ? 'ফ্রি বিল্ট-ইন হেল্পার' : 'Built-in free helper'}
              </strong>{' '}
              — {uiLang === 'bn' ? 'কোনো API Key লাগবে না।' : 'no API key needed.'}
            </div>
          ) : (
            <p className="text-xs text-[var(--rd-text-muted)]">
              Provider: <strong className="text-[var(--rd-text)]">{provider.name}</strong> · Model:{' '}
              <code className="font-mono text-[11px]">{aiSettings.model || provider.defaultModel}</code>
            </p>
          )}

          {tab === 'quick' && (
            <div className="space-y-3.5">
              {renderPresetPicker()}
              <textarea
                rows={4}
                value={quickPrompt}
                onChange={(e) => setQuickPrompt(e.target.value)}
                placeholder="৬ষ্ঠ শ্রেণি গণিত ভগ্নাংশ ৫টি MCQ..."
                className="w-full rounded-lg border border-[var(--rd-border)] bg-[var(--rd-surface-alt)] px-3.5 py-2.5 text-sm text-[var(--rd-text)] focus:border-[var(--rd-accent)] focus:outline-none"
              />
              <label className="flex min-h-[34px] cursor-pointer items-center gap-2 text-xs text-[var(--rd-text-soft)]">
                <input
                  type="checkbox"
                  checked={replaceExisting}
                  onChange={(e) => setReplaceExisting(e.target.checked)}
                  className="h-4 w-4 accent-[var(--rd-accent)]"
                />
                {uiLang === 'bn'
                  ? 'আগের প্রশ্ন বদলে দাও (আনচেক করলে নিচে যোগ হবে)'
                  : 'Replace existing questions (unchecked appends below)'}
              </label>
              <button
                type="button"
                disabled={busy || !isOnline || !quickPrompt.trim()}
                onClick={handleQuickGenerate}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--rd-accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 sm:w-auto"
              >
                <Wand2 className="h-3.5 w-3.5" />
                {busy
                  ? uiLang === 'bn'
                    ? 'তৈরি হচ্ছে...'
                    : 'Generating & checking JSON...'
                  : uiLang === 'bn'
                  ? 'প্রশ্ন তৈরি করো'
                  : 'Generate questions'}
              </button>
            </div>
          )}

          {tab === 'pattern' && (
            <div className="space-y-3.5">
              {renderPresetPicker()}
              <div className="rounded-lg border border-[var(--rd-border)] bg-[var(--rd-surface-alt)] p-3 text-xs text-[var(--rd-text-soft)]">
                <p className="font-semibold text-[var(--rd-text)]">
                  {activePattern ? activePattern.name : 'Current Paper Info'}
                </p>
                {activePattern ? (
                  <ul className="mt-1.5 space-y-1">
                    {activePattern.sections.map((sec, idx) => (
                      <li key={idx}>
                        · {sec.title} ({sec.count} × {sec.marksEach})
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1">
                    {activePaper.className} · {activePaper.subject} · {activePaper.fullMarks} marks
                  </p>
                )}
              </div>
              <p className="text-xs text-[var(--rd-text-muted)]">
                {uiLang === 'bn'
                  ? 'উপরের কাঠামো অনুযায়ী যাচাইকৃত প্রশ্ন তৈরি করে বর্তমান প্রশ্নপত্রের প্রশ্নগুলো বদলে দেবে।'
                  : 'This will generate validated questions matching the sections above and replace the current paper questions.'}
              </p>
              <button
                type="button"
                disabled={busy || !isOnline}
                onClick={handleFillPattern}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--rd-accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 sm:w-auto"
              >
                <Wand2 className="h-3.5 w-3.5" />
                {busy
                  ? uiLang === 'bn'
                    ? 'তৈরি হচ্ছে...'
                    : 'Filling pattern...'
                  : uiLang === 'bn'
                  ? 'সম্পূর্ণ প্যাটার্ন পূরণ করো'
                  : 'Fill full pattern'}
              </button>
            </div>
          )}

          {tab === 'photo' && (
            <div className="space-y-3.5">
              <p className="rounded-lg border border-[var(--rd-border)] bg-[var(--rd-surface-alt)] px-3 py-2 text-xs text-[var(--rd-text-soft)]">
                {uiLang === 'bn'
                  ? `বইয়ের পাতা বা পুরনো প্রশ্নপত্রের একসাথে ${MAX_MULTI_PHOTOS}টি পর্যন্ত ছবি যোগ করুন। AI সব ছবি একসাথে পড়ে সরাসরি এডিটযোগ্য প্রশ্ন তৈরি করবে।`
                  : `Add up to ${MAX_MULTI_PHOTOS} textbook or exam-sheet photos. AI reads all pages together and inserts editable questions directly onto your paper.`}
              </p>

              <input
                ref={galleryRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/*"
                multiple
                onChange={handleAddPhotos}
                className="hidden"
              />
              <input
                ref={cameraRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                onChange={handleAddPhotos}
                className="hidden"
              />

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={photos.length >= MAX_MULTI_PHOTOS}
                  onClick={() => galleryRef.current?.click()}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--rd-border)] bg-[var(--rd-surface-alt)] px-3.5 text-xs font-semibold text-[var(--rd-text)] hover:border-[var(--rd-accent)] disabled:opacity-50 sm:flex-none"
                >
                  <ImagePlus className="h-4 w-4 text-[var(--rd-accent)]" />
                  {photos.length > 0
                    ? uiLang === 'bn'
                      ? 'আরও ছবি যোগ করুন'
                      : 'Add more photos'
                    : uiLang === 'bn'
                    ? 'গ্যালারি থেকে ছবি বাছুন'
                    : 'Choose photos'}
                </button>
                <button
                  type="button"
                  disabled={photos.length >= MAX_MULTI_PHOTOS}
                  onClick={() => cameraRef.current?.click()}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--rd-border)] bg-[var(--rd-surface-alt)] px-3.5 text-xs font-semibold text-[var(--rd-text)] hover:border-[var(--rd-accent)] disabled:opacity-50 sm:flex-none"
                >
                  <Camera className="h-4 w-4 text-[var(--rd-accent)]" />
                  {uiLang === 'bn' ? 'ক্যামেরায় তুলুন' : 'Snap photo'}
                </button>
                {photos.length > 0 && !confirmClearPhotos && (
                  <button
                    type="button"
                    onClick={() => setConfirmClearPhotos(true)}
                    className="min-h-[36px] rounded-lg px-2.5 text-xs text-[var(--rd-text-muted)] hover:bg-[var(--rd-surface-hover)] hover:text-[var(--rd-text)]"
                  >
                    {uiLang === 'bn' ? 'সব মুছুন' : 'Clear all'}
                  </button>
                )}
                {confirmClearPhotos && (
                  <div className="flex items-center gap-1.5 rounded-lg border border-[#DC2626]/35 bg-[#DC2626]/10 px-2.5 py-1 text-[11px]">
                    <span className="font-medium text-[#DC2626]">
                      {uiLang === 'bn' ? 'সব ছবি বাদ দেবেন?' : 'Discard photos?'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setPhotos([]);
                        setExtractedText('');
                        setDraftRestored(false);
                        setConfirmClearPhotos(false);
                        void clearPhotoDraft();
                      }}
                      className="font-semibold text-[#DC2626] underline"
                    >
                      {uiLang === 'bn' ? 'হ্যাঁ' : 'Yes'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearPhotos(false)}
                      className="font-medium text-[var(--rd-text-soft)]"
                    >
                      {uiLang === 'bn' ? 'না' : 'No'}
                    </button>
                  </div>
                )}
              </div>

              {draftRestored && photos.length > 0 && (
                <div className="rounded-lg border border-[var(--rd-accent)]/35 bg-[var(--rd-accent-soft)] px-3 py-1.5 text-[11px] text-[var(--rd-text)]">
                  {uiLang === 'bn'
                    ? `আগের ${photos.length}টি ছবি স্বয়ংক্রিয়ভাবে পুনরুদ্ধার করা হয়েছে।`
                    : `Restored ${photos.length} photo(s) from your previous session.`}
                </div>
              )}

              {photos.length > 0 && (
                <div className="text-[11px] text-[var(--rd-text-muted)]">
                  {`${photos.length}/${MAX_MULTI_PHOTOS} · ${(getTotalPhotoBytes(photos) / (1024 * 1024)).toFixed(1)} MB / 14 MB`}
                </div>
              )}

              {photos.length > 0 && (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {photos.map((photo, idx) => (
                    <div
                      key={photo.id}
                      className="overflow-hidden rounded-lg border border-[var(--rd-border)] bg-[var(--rd-surface-alt)]"
                    >
                      <div className="relative h-28 bg-black/5">
                        <img
                          src={photo.dataUrl}
                          alt={`Page ${idx + 1}`}
                          className="h-full w-full object-contain"
                        />
                        <span className="absolute start-1.5 top-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          {uiLang === 'bn' ? `পৃষ্ঠা ${idx + 1}` : `Page ${idx + 1}`}
                        </span>
                      </div>
                      <div className="flex items-center justify-between border-t border-[var(--rd-border)] px-1.5 py-1">
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => movePhoto(idx, -1)}
                            title="Move left"
                            className="flex h-7 w-7 items-center justify-center rounded text-[var(--rd-text-muted)] hover:bg-[var(--rd-surface-hover)] disabled:opacity-30"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === photos.length - 1}
                            onClick={() => movePhoto(idx, 1)}
                            title="Move right"
                            className="flex h-7 w-7 items-center justify-center rounded text-[var(--rd-text-muted)] hover:bg-[var(--rd-surface-hover)] disabled:opacity-30"
                          >
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => removePhoto(photo.id)}
                          title="Remove photo"
                          className="flex h-7 w-7 items-center justify-center rounded text-[#DC2626] hover:bg-[#DC2626]/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {renderPresetPicker()}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => setPhotoMode('generate')}
                  className={`rounded-lg border px-3 py-2 text-start text-xs transition-colors ${
                    photoMode === 'generate'
                      ? 'border-[var(--rd-accent)] bg-[var(--rd-accent-soft)] text-[var(--rd-text)]'
                      : 'border-[var(--rd-border)] bg-[var(--rd-surface-alt)] text-[var(--rd-text-soft)]'
                  }`}
                >
                  <div className="font-semibold">
                    {uiLang === 'bn' ? 'নতুন তৈরি' : 'Create'}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--rd-text-muted)]">
                    {uiLang === 'bn'
                      ? 'বইয়ের ছবি থেকে নতুন প্রশ্ন'
                      : 'Fresh questions from pages'}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setPhotoMode('recreate')}
                  className={`rounded-lg border px-3 py-2 text-start text-xs transition-colors ${
                    photoMode === 'recreate'
                      ? 'border-[var(--rd-accent)] bg-[var(--rd-accent-soft)] text-[var(--rd-text)]'
                      : 'border-[var(--rd-border)] bg-[var(--rd-surface-alt)] text-[var(--rd-text-soft)]'
                  }`}
                >
                  <div className="font-semibold">
                    {uiLang === 'bn' ? 'হুবহু কপি' : 'Recreate'}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--rd-text-muted)]">
                    {uiLang === 'bn'
                      ? 'ছাপানো প্রশ্ন এডিটযোগ্য করা'
                      : 'Digitize exam faithfully'}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setPhotoMode('adapt')}
                  className={`rounded-lg border px-3 py-2 text-start text-xs transition-colors ${
                    photoMode === 'adapt'
                      ? 'border-[var(--rd-accent)] bg-[var(--rd-accent-soft)] text-[var(--rd-text)]'
                      : 'border-[var(--rd-border)] bg-[var(--rd-surface-alt)] text-[var(--rd-text-soft)]'
                  }`}
                >
                  <div className="font-semibold">
                    {uiLang === 'bn' ? 'সমান্তরাল সেট' : 'Adapt'}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--rd-text-muted)]">
                    {uiLang === 'bn'
                      ? 'একই মান, নতুন ভাষা ও সংখ্যা'
                      : 'Same level, new wording/values'}
                  </div>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {photoMode === 'generate' && (
                  <label className="flex items-center gap-2 text-xs text-[var(--rd-text-soft)]">
                    {uiLang === 'bn' ? 'প্রশ্ন সংখ্যা:' : 'Questions:'}
                    <input
                      type="number"
                      min={1}
                      max={40}
                      value={photoQuestionCount}
                      onChange={(e) =>
                        setPhotoQuestionCount(Math.max(1, Math.min(40, Number(e.target.value) || 10)))
                      }
                      className="min-h-[34px] w-16 rounded border border-[var(--rd-border)] bg-[var(--rd-surface-alt)] px-2 py-1 font-mono text-xs text-[var(--rd-text)]"
                    />
                  </label>
                )}
                <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--rd-text-soft)]">
                  <input
                    type="checkbox"
                    checked={replaceExisting}
                    onChange={(e) => setReplaceExisting(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[var(--rd-accent)]"
                  />
                  {uiLang === 'bn' ? 'আগের প্রশ্ন বদলাও' : 'Replace existing'}
                </label>
              </div>

              <textarea
                rows={2}
                value={photoCustomPrompt}
                onChange={(e) => setPhotoCustomPrompt(e.target.value)}
                placeholder={
                  uiLang === 'bn'
                    ? 'অতিরিক্ত নির্দেশনা (ঐচ্ছিক) — যেমন: ৫টি MCQ, ১টি ওয়ার্ড বক্সসহ শূন্যস্থান ও ২টি সংক্ষিপ্ত প্রশ্ন'
                    : 'Extra instruction (optional) — e.g. 5 MCQs, 1 fill-in with Word Box, and 2 short questions'
                }
                className="w-full rounded-lg border border-[var(--rd-border)] bg-[var(--rd-surface-alt)] px-3 py-2 text-xs text-[var(--rd-text)] focus:border-[var(--rd-accent)] focus:outline-none"
              />

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy || !isOnline || photos.length === 0}
                  onClick={handleAnalyzePhotos}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--rd-accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 sm:flex-none"
                >
                  <Sparkles className="h-4 w-4" />
                  {busy
                    ? uiLang === 'bn'
                      ? 'বিশ্লেষণ হচ্ছে...'
                      : 'Analyzing photos...'
                    : uiLang === 'bn'
                    ? `বিশ্লেষণ করে প্রশ্ন তৈরি (${photos.length}টি ছবি)`
                    : `Analyze & Build Paper (${photos.length})`}
                </button>
                {photos.length > 0 && (
                  <button
                    type="button"
                    disabled={busy || !isOnline}
                    onClick={handleReadFirstPhotoText}
                    className="min-h-[38px] rounded-lg border border-[var(--rd-border)] bg-[var(--rd-surface-alt)] px-3 py-1.5 text-[11px] font-medium text-[var(--rd-text-soft)] hover:border-[var(--rd-accent)] hover:text-[var(--rd-text)] disabled:opacity-50"
                  >
                    {uiLang === 'bn' ? 'শুধু লেখা পড়ো (পৃষ্ঠা ১)' : 'Read text only (Page 1)'}
                  </button>
                )}
              </div>

              {extractedText && (
                <div className="space-y-2 border-t border-[var(--rd-border)] pt-3">
                  <label className="block text-xs font-medium text-[var(--rd-text-soft)]">
                    {uiLang === 'bn'
                      ? 'পড়া লেখা (প্রয়োজনে ঠিক করে নিন)'
                      : 'Extracted text (edit before generating)'}
                  </label>
                  <textarea
                    rows={5}
                    value={extractedText}
                    onChange={(e) => setExtractedText(e.target.value)}
                    className="w-full rounded-lg border border-[var(--rd-border)] bg-[var(--rd-surface-alt)] px-3 py-2 text-xs leading-relaxed text-[var(--rd-text)] focus:border-[var(--rd-accent)] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={busy || !isOnline || !extractedText.trim()}
                    onClick={handleGenerateFromExtracted}
                    className="min-h-[38px] rounded-lg bg-[var(--rd-accent)] px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                  >
                    {uiLang === 'bn' ? 'এই লেখা থেকে প্রশ্ন তৈরি করো' : 'Generate from edited text'}
                  </button>
                </div>
              )}
            </div>
          )}

          {busy && aiProgress && (
            <AIProgressBanner
              uiLang={uiLang}
              progress={aiProgress}
              onCancel={() => abortRef.current?.abort()}
            />
          )}

          {error && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#DC2626]/35 bg-[#DC2626]/10 px-3 py-2.5 text-xs text-[#DC2626]">
              <span>{error}</span>
              {errorNeedsKey && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                  className="font-semibold underline"
                >
                  Open AI Settings
                </button>
              )}
            </div>
          )}

          <p className="text-[11px] text-[var(--rd-text-muted)]">{s.aiCheckBanner}</p>
        </div>
      </div>
    </div>
  );
}
