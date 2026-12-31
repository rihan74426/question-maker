import { ChangeEvent, useRef, useState } from 'react';
import { Camera, ImagePlus, Sparkles, Wand2, X } from 'lucide-react';
import { AISettings, PaperPattern, PaperQuestion, QuestionPaper, UILang } from '../types';
import {
  AIProgressEvent,
  BuiltInAIStatus,
  FriendlyAIError,
  extractTextViaVision,
  generateQuestionsJSON,
} from '../ai/client';
import AIProgressBanner, { AIProgressState } from './AIProgressBanner';
import { getProviderInfo } from '../ai/providers';
import { validateAndDownscaleOCRImage } from '../utils/image';
import { buildAIContext, classifyAIError } from '../ai/context';
import { AITransaction, beginAITransaction } from '../domain/paperEngine';
import { STRINGS } from '../i18n/strings';

interface AIPanelProps {
  open: boolean;
  uiLang: UILang;
  aiSettings: AISettings;
  builtInAi?: BuiltInAIStatus;
  activePaper: QuestionPaper;
  activePattern?: PaperPattern;
  onClose: () => void;
  onOpenSettings: () => void;
  onInsertQuestions: (
    questions: PaperQuestion[],
    replace: boolean,
    warnings: string[],
    tx?: AITransaction
  ) => void;
}

export default function AIPanel({
  open,
  uiLang,
  aiSettings,
  builtInAi,
  activePaper,
  activePattern,
  onClose,
  onOpenSettings,
  onInsertQuestions,
}: AIPanelProps) {
  const s = STRINGS[uiLang];
  const [tab, setTab] = useState<'quick' | 'pattern' | 'photo'>('quick');
  const [quickPrompt, setQuickPrompt] = useState(
    activePaper.settings.paperLang === 'bn'
      ? '৬ষ্ঠ শ্রেণি গণিত ভগ্নাংশ অধ্যায় থেকে ৫টি MCQ এবং ২টি সংক্ষিপ্ত প্রশ্ন তৈরি করো।'
      : activePaper.settings.paperLang === 'ar'
      ? 'أنشئ ٥ أسئلة اختيار من متعدد وسؤالين قصيرين في قواعد اللغة العربية.'
      : 'Create 5 MCQs and 2 short questions for Class 6 Science on Photosynthesis.'
  );
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [extractedText, setExtractedText] = useState('');
  const [photoQuestionCount, setPhotoQuestionCount] = useState(5);
  const [busy, setBusy] = useState(false);
  const [aiProgress, setAiProgress] = useState<AIProgressState | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorNeedsKey, setErrorNeedsKey] = useState(false);
  const galleryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const provider = getProviderInfo(aiSettings.provider);
  const useCustomKey = Boolean(aiSettings.apiKey.trim());
  const builtInReady = Boolean(builtInAi?.builtInAiConfigured);
  const paperPurpose = activePaper.settings.paperPurpose ?? 'question-paper';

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

  const handleQuickGenerate = async () => {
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
      const contextPrefix = `[Context: Class="${ctx.className || 'General'}", Subject="${ctx.subject || 'General'}", Scope="paper", ReqId="${ctx.requestId}"]\n`;
      const result = await generateQuestionsJSON(
        aiSettings,
        `${contextPrefix}${ctx.prompt}`,
        activePaper.settings.paperLang,
        paperPurpose,
        useCustomKey,
        reqOpts
      );
      onInsertQuestions(result.questions, replaceExisting, result.warnings, tx);
      onClose();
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
      const result = await generateQuestionsJSON(
        aiSettings,
        `[ReqId="${ctx.requestId}", BaseRev=${ctx.baseRevision}]\n${ctx.prompt}`,
        activePaper.settings.paperLang,
        paperPurpose,
        useCustomKey,
        reqOpts
      );
      onInsertQuestions(result.questions, true, result.warnings, tx);
      onClose();
    } catch (err) {
      captureError(err, 'Pattern fill failed.');
    } finally {
      clearProgress();
    }
  };

  const handlePhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setErrorNeedsKey(false);
    setExtractedText('');
    try {
      const processed = await validateAndDownscaleOCRImage(file);
      setPhotoDataUrl(processed.dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Please select a JPEG, PNG, or WebP image file.');
    }
  };

  const handleReadPhoto = async () => {
    if (!photoDataUrl) return;
    setError(null);
    setErrorNeedsKey(false);
    setBusy(true);
    const reqOpts = startProgress('connecting', uiLang === 'bn' ? 'ছবির লেখা পড়া হচ্ছে…' : 'Reading photo text…');
    try {
      const { text } = await extractTextViaVision(
        photoDataUrl,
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

  const handleUseExtractedAsPrompt = () => {
    if (!extractedText.trim()) return;
    setQuickPrompt(extractedText.trim());
    setTab('quick');
  };

  const handleGenerateFromExtracted = async () => {
    if (!extractedText.trim()) return;
    const tx = beginAITransaction(activePaper, 'ocr');
    setError(null);
    setErrorNeedsKey(false);
    setBusy(true);
    const reqOpts = startProgress('connecting');
    try {
      const prompt = `Based ONLY on this textbook text, create ${photoQuestionCount} mixed questions (MCQ with 4 options, fill-in, and short answer):\n\n${extractedText}`;
      const result = await generateQuestionsJSON(
        aiSettings,
        prompt,
        activePaper.settings.paperLang,
        paperPurpose,
        useCustomKey,
        reqOpts
      );
      onInsertQuestions(result.questions, replaceExisting, result.warnings, tx);
      onClose();
    } catch (err) {
      captureError(err, 'Generation failed.');
    } finally {
      clearProgress();
    }
  };

  const handleRecreateFromPhoto = async () => {
    if (!extractedText.trim()) return;
    const tx = beginAITransaction(activePaper, 'ocr');
    setError(null);
    setErrorNeedsKey(false);
    setBusy(true);
    const reqOpts = startProgress('connecting');
    try {
      const prompt = `Recreate the photographed exam sheet below as structured editable questions. Preserve the original wording, section headings, question order, options, sub-parts, and marks faithfully. Do NOT invent new questions that are not in the OCR text:\n\n${extractedText}`;
      const result = await generateQuestionsJSON(
        aiSettings,
        prompt,
        activePaper.settings.paperLang,
        paperPurpose,
        useCustomKey,
        reqOpts
      );
      onInsertQuestions(result.questions, replaceExisting, result.warnings, tx);
      onClose();
    } catch (err) {
      captureError(err, 'Could not recreate paper from photo text.');
    } finally {
      clearProgress();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/50 p-2.5 backdrop-blur-[1px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={s.aiAssistant}
    >
      <div className="flex max-h-[94dvh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-[#DCE1E8] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#E2E6EC] px-4 py-3 sm:px-5 sm:py-3.5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#0F5E4D]" />
            <h2 className="font-display text-base font-semibold text-[#17202A] sm:text-lg">
              {s.aiAssistant}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#5B6575] hover:bg-[#F1F4F9]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto border-b border-[#EEF1F5] bg-[#F8FAFC] px-3 py-2 sm:px-4">
          <button
            type="button"
            onClick={() => setTab('quick')}
            className={`min-h-[34px] whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium ${
              tab === 'quick' ? 'bg-white text-[#17202A] shadow-xs' : 'text-[#5B6575]'
            }`}
          >
            {uiLang === 'bn' ? 'দ্রুত নির্দেশনা' : uiLang === 'ar' ? 'طلب سريع' : 'Quick prompt'}
          </button>
          <button
            type="button"
            onClick={() => setTab('pattern')}
            className={`min-h-[34px] whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium ${
              tab === 'pattern' ? 'bg-white text-[#17202A] shadow-xs' : 'text-[#5B6575]'
            }`}
          >
            {uiLang === 'bn' ? 'প্যাটার্ন পূরণ' : uiLang === 'ar' ? 'ملء النموذج' : 'Fill pattern'}
          </button>
          <button
            type="button"
            onClick={() => setTab('photo')}
            className={`min-h-[34px] whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium ${
              tab === 'photo' ? 'bg-white text-[#17202A] shadow-xs' : 'text-[#5B6575]'
            }`}
          >
            {uiLang === 'bn' ? 'বইয়ের ছবি (OCR)' : uiLang === 'ar' ? 'صورة الكتاب' : 'Book photo (OCR)'}
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 text-sm sm:p-5">
          {!useCustomKey ? (
            <div className="rounded-lg border border-[#0F5E4D]/30 bg-[#F0FDF9] px-3.5 py-2 text-xs text-[#0F5E4D]">
              <strong>
                {uiLang === 'bn' ? 'ফ্রি বিল্ট-ইন হেল্পার' : 'Built-in free helper'}
              </strong>{' '}
              — {uiLang === 'bn' ? 'কোনো API Key লাগবে না।' : 'no API key needed.'}
              {builtInReady && builtInAi?.builtInAiModel ? (
                <>
                  {' '}
                  <code className="font-mono text-[11px]">{builtInAi.builtInAiModel}</code>
                </>
              ) : null}
            </div>
          ) : (
            <p className="text-xs text-[#64748B]">
              Provider: <strong className="text-[#17202A]">{provider.name}</strong> · Model:{' '}
              <code className="font-mono text-[11px]">{aiSettings.model || provider.defaultModel}</code>
            </p>
          )}

          {tab === 'quick' && (
            <div className="space-y-3">
              <textarea
                rows={4}
                value={quickPrompt}
                onChange={(e) => setQuickPrompt(e.target.value)}
                placeholder="৬ষ্ঠ শ্রেণি গণিত ভগ্নাংশ ৫টি MCQ..."
                className="w-full rounded-lg border border-[#DCE1E8] px-3.5 py-2.5 text-sm focus:border-[#0F5E4D] focus:outline-none"
              />
              <label className="flex min-h-[34px] cursor-pointer items-center gap-2 text-xs text-[#475569]">
                <input
                  type="checkbox"
                  checked={replaceExisting}
                  onChange={(e) => setReplaceExisting(e.target.checked)}
                  className="h-4 w-4 accent-[#0F5E4D]"
                />
                {uiLang === 'bn'
                  ? 'আগের প্রশ্ন বদলে দাও (আনচেক করলে নিচে যোগ হবে)'
                  : 'Replace existing questions (unchecked appends below)'}
              </label>
              <button
                type="button"
                disabled={busy || !quickPrompt.trim()}
                onClick={handleQuickGenerate}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#0F5E4D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B473A] disabled:opacity-50 sm:w-auto"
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
            <div className="space-y-3">
              <div className="rounded-lg border border-[#E2E6EC] bg-[#F8FAFC] p-3 text-xs text-[#334155]">
                <p className="font-semibold text-[#17202A]">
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
              <p className="text-xs text-[#64748B]">
                This will generate validated JSON questions matching the sections above and replace the current paper questions.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={handleFillPattern}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#0F5E4D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B473A] disabled:opacity-50 sm:w-auto"
              >
                <Wand2 className="h-3.5 w-3.5" />
                {busy ? 'Filling pattern...' : 'Fill full pattern'}
              </button>
            </div>
          )}

          {tab === 'photo' && (
            <div className="space-y-3">
              <p className="rounded-lg bg-[#F8FAFC] px-3 py-2 text-xs text-[#475569]">
                {uiLang === 'bn'
                  ? 'ধাপ ১: গ্যালারি থেকে ছবি বাছুন অথবা ক্যামেরায় ছবি তুলুন। ধাপ ২: পড়া লেখা যাচাই করে প্রশ্ন তৈরি করুন।'
                  : 'Step 1: Choose an image from your gallery/files or take a photo. Step 2: Review/edit the extracted text, then create questions.'}
              </p>
              <input
                ref={galleryRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/*"
                onChange={handlePhotoUpload}
                className="hidden"
              />
              <input
                ref={cameraRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                onChange={handlePhotoUpload}
                className="hidden"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => galleryRef.current?.click()}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#DCE1E8] bg-white px-3.5 text-xs font-medium text-[#17202A] hover:border-[#0F5E4D] sm:flex-none"
                >
                  <ImagePlus className="h-3.5 w-3.5 text-[#0F5E4D]" />
                  {uiLang === 'bn' ? 'গ্যালারি / ফাইল' : uiLang === 'ar' ? 'اختيار صورة' : 'Choose Image'}
                </button>
                <button
                  type="button"
                  onClick={() => cameraRef.current?.click()}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#DCE1E8] bg-white px-3.5 text-xs font-medium text-[#17202A] hover:border-[#0F5E4D] sm:flex-none"
                >
                  <Camera className="h-3.5 w-3.5 text-[#0F5E4D]" />
                  {uiLang === 'bn' ? 'ক্যামেরায় তুলুন' : uiLang === 'ar' ? 'التقاط صورة' : 'Take Photo'}
                </button>
                {photoDataUrl && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleReadPhoto}
                    className="min-h-[42px] w-full rounded-lg bg-[#0F5E4D] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0B473A] disabled:opacity-50 sm:w-auto"
                  >
                    {busy ? 'Reading text...' : uiLang === 'bn' ? 'ছবির লেখা পড়ো' : 'Read text from photo'}
                  </button>
                )}
              </div>

              {photoDataUrl && (
                <img
                  src={photoDataUrl}
                  alt="Uploaded chapter page"
                  className="max-h-44 rounded-lg border border-[#E2E6EC] object-contain"
                />
              )}

              {extractedText && (
                <div className="space-y-2 border-t border-[#EEF1F5] pt-3">
                  <label className="block text-xs font-medium text-[#475569]">
                    Extracted text (edit before generating)
                  </label>
                  <textarea
                    rows={5}
                    value={extractedText}
                    onChange={(e) => setExtractedText(e.target.value)}
                    className="w-full rounded-lg border border-[#DCE1E8] px-3 py-2 text-xs leading-relaxed focus:border-[#0F5E4D] focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="text-xs text-[#475569]">
                      {uiLang === 'bn' ? 'নতুন প্রশ্ন সংখ্যা:' : uiLang === 'ar' ? 'عدد الأسئلة:' : 'Questions:'}{' '}
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={photoQuestionCount}
                        onChange={(e) =>
                          setPhotoQuestionCount(Math.max(1, Math.min(20, Number(e.target.value) || 5)))
                        }
                        className="min-h-[36px] w-16 rounded border border-[#DCE1E8] px-2 py-1 font-mono text-xs"
                      />
                    </label>
                    <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[#475569]">
                      <input
                        type="checkbox"
                        checked={replaceExisting}
                        onChange={(e) => setReplaceExisting(e.target.checked)}
                        className="h-3.5 w-3.5 accent-[#0F5E4D]"
                      />
                      {uiLang === 'bn' ? 'আগের প্রশ্ন বদলাও' : uiLang === 'ar' ? 'استبدال الحالية' : 'Replace existing'}
                    </label>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <button
                      type="button"
                      disabled={busy || !extractedText.trim()}
                      onClick={handleUseExtractedAsPrompt}
                      className="min-h-[40px] rounded-lg border border-[#DCE1E8] bg-white px-3 py-2 text-xs font-medium text-[#17202A] hover:border-[#0F5E4D] hover:text-[#0F5E4D] disabled:opacity-50"
                    >
                      {uiLang === 'bn' ? '১. টেক্সট ব্যবহার করো' : uiLang === 'ar' ? '١. استخراج النص' : '1. Extract text'}
                    </button>
                    <button
                      type="button"
                      disabled={busy || !extractedText.trim()}
                      onClick={handleGenerateFromExtracted}
                      className="min-h-[40px] rounded-lg bg-[#0F5E4D] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0B473A] disabled:opacity-50"
                    >
                      {busy
                        ? uiLang === 'bn' ? 'তৈরি হচ্ছে...' : 'Working...'
                        : uiLang === 'bn' ? '২. নতুন প্রশ্ন তৈরি' : uiLang === 'ar' ? '٢. أسئلة من النص' : '2. Ground questions'}
                    </button>
                    <button
                      type="button"
                      disabled={busy || !extractedText.trim()}
                      onClick={handleRecreateFromPhoto}
                      className="min-h-[40px] rounded-lg border border-[#0F5E4D]/40 bg-[#F0FDF9] px-3 py-2 text-xs font-semibold text-[#0F5E4D] hover:bg-[#CCFBF1] disabled:opacity-50"
                    >
                      {uiLang === 'bn' ? '৩. হুবহু পেপার রূপান্তর' : uiLang === 'ar' ? '٣. إعادة إنشاء الورقة' : '3. Recreate paper'}
                    </button>
                  </div>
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
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#DC2626]/30 bg-[#FEF2F2] px-3 py-2.5 text-xs text-[#991B1B]">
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

          <p className="text-[11px] text-[#64748B]">{s.aiCheckBanner}</p>
        </div>
      </div>
    </div>
  );
}
