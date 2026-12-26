import { ChangeEvent, useRef, useState } from 'react';
import { Camera, Sparkles, Wand2, X } from 'lucide-react';
import { AISettings, PaperPattern, PaperQuestion, QuestionPaper, UILang } from '../types';
import { extractTextFromChapterPhoto, generateQuestionsJSON } from '../ai/client';
import { getProviderInfo } from '../ai/providers';
import { STRINGS } from '../i18n/strings';

interface AIPanelProps {
  open: boolean;
  uiLang: UILang;
  aiSettings: AISettings;
  activePaper: QuestionPaper;
  activePattern?: PaperPattern;
  onClose: () => void;
  onOpenSettings: () => void;
  onInsertQuestions: (questions: PaperQuestion[], replace: boolean, warnings: string[]) => void;
}

export default function AIPanel({
  open,
  uiLang,
  aiSettings,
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
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const provider = getProviderInfo(aiSettings.provider);
  const hasKey = Boolean(aiSettings.apiKey.trim());

  const handleQuickGenerate = async () => {
    setError(null);
    setBusy(true);
    try {
      const result = await generateQuestionsJSON(
        aiSettings,
        quickPrompt,
        activePaper.settings.paperLang
      );
      onInsertQuestions(result.questions, replaceExisting, result.warnings);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleFillPattern = async () => {
    setError(null);
    setBusy(true);
    try {
      const specText = activePattern
        ? activePattern.sections
            .map((sec) => `${sec.title}: ${sec.count} ${sec.kind} questions, ${sec.marksEach} marks each`)
            .join('\n')
        : `Class: ${activePaper.className}, Subject: ${activePaper.subject}, Total marks: ${activePaper.fullMarks}`;

      const prompt = `Generate a complete exam paper for:\nClass: ${activePaper.className}\nSubject: ${activePaper.subject}\nStructure:\n${specText}`;
      const result = await generateQuestionsJSON(
        aiSettings,
        prompt,
        activePaper.settings.paperLang
      );
      onInsertQuestions(result.questions, true, result.warnings);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Pattern fill failed.');
    } finally {
      setBusy(false);
    }
  };

  const handlePhotoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please upload an image file.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setPhotoDataUrl(String(reader.result ?? ''));
      setExtractedText('');
      setError(null);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleReadPhoto = async () => {
    if (!photoDataUrl) return;
    setError(null);
    setBusy(true);
    try {
      const text = await extractTextFromChapterPhoto(
        aiSettings,
        photoDataUrl,
        activePaper.settings.paperLang
      );
      setExtractedText(text);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read text from photo.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateFromExtracted = async () => {
    if (!extractedText.trim()) return;
    setError(null);
    setBusy(true);
    try {
      const prompt = `Based ONLY on this textbook text, create ${photoQuestionCount} mixed questions (MCQ with 4 options, fill-in, and short answer):\n\n${extractedText}`;
      const result = await generateQuestionsJSON(
        aiSettings,
        prompt,
        activePaper.settings.paperLang
      );
      onInsertQuestions(result.questions, replaceExisting, result.warnings);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={s.aiAssistant}
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-[#DCE1E8] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#E2E6EC] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#0F5E4D]" />
            <h2 className="font-display text-lg font-semibold text-[#17202A]">{s.aiAssistant}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-[#5B6575] hover:bg-[#F1F4F9]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-1 border-b border-[#EEF1F5] bg-[#F8FAFC] px-4 py-2">
          <button
            type="button"
            onClick={() => setTab('quick')}
            className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium ${
              tab === 'quick' ? 'bg-white text-[#17202A] shadow-xs' : 'text-[#5B6575]'
            }`}
          >
            Quick prompt
          </button>
          <button
            type="button"
            onClick={() => setTab('pattern')}
            className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium ${
              tab === 'pattern' ? 'bg-white text-[#17202A] shadow-xs' : 'text-[#5B6575]'
            }`}
          >
            Fill pattern
          </button>
          <button
            type="button"
            onClick={() => setTab('photo')}
            className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium ${
              tab === 'photo' ? 'bg-white text-[#17202A] shadow-xs' : 'text-[#5B6575]'
            }`}
          >
            Chapter photo (OCR)
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-sm">
          {!hasKey && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#D97706]/35 bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#92400E]">
              <span>Add your own API key ({provider.name}) to run AI directly from your browser.</span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSettings();
                }}
                className="font-semibold underline"
              >
                Open Settings
              </button>
            </div>
          )}

          <p className="text-xs text-[#64748B]">
            Provider: <strong className="text-[#17202A]">{provider.name}</strong> · Model:{' '}
            <code className="font-mono text-[11px]">{aiSettings.model || provider.defaultModel}</code>
          </p>

          {tab === 'quick' && (
            <div className="space-y-3">
              <textarea
                rows={4}
                value={quickPrompt}
                onChange={(e) => setQuickPrompt(e.target.value)}
                placeholder="৬ষ্ঠ শ্রেণি গণিত ভগ্নাংশ ৫টি MCQ..."
                className="w-full rounded-lg border border-[#DCE1E8] px-3.5 py-2.5 text-sm focus:border-[#0F5E4D] focus:outline-none"
              />
              <label className="flex cursor-pointer items-center gap-2 text-xs text-[#475569]">
                <input
                  type="checkbox"
                  checked={replaceExisting}
                  onChange={(e) => setReplaceExisting(e.target.checked)}
                  className="accent-[#0F5E4D]"
                />
                Replace existing questions (unchecked appends below)
              </label>
              <button
                type="button"
                disabled={busy || !hasKey || !quickPrompt.trim()}
                onClick={handleQuickGenerate}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F5E4D] px-4 py-2 text-xs font-medium text-white hover:bg-[#0B473A] disabled:opacity-50"
              >
                <Wand2 className="h-3.5 w-3.5" />
                {busy ? 'Generating & checking JSON...' : 'Generate questions'}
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
                disabled={busy || !hasKey}
                onClick={handleFillPattern}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F5E4D] px-4 py-2 text-xs font-medium text-white hover:bg-[#0B473A] disabled:opacity-50"
              >
                <Wand2 className="h-3.5 w-3.5" />
                {busy ? 'Filling pattern...' : 'Fill full pattern'}
              </button>
            </div>
          )}

          {tab === 'photo' && (
            <div className="space-y-3">
              <p className="rounded-lg bg-[#F8FAFC] px-3 py-2 text-xs text-[#475569]">
                Step 1: Upload a textbook photo to extract text (never stored on our server). Step 2: Review/edit the extracted text, then generate questions.
              </p>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoUpload}
                className="hidden"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE1E8] bg-white px-3.5 py-2 text-xs font-medium text-[#17202A] hover:bg-[#F7F8FA]"
                >
                  <Camera className="h-3.5 w-3.5" />
                  {photoDataUrl ? 'Change photo' : 'Choose / take photo'}
                </button>
                {photoDataUrl && (
                  <button
                    type="button"
                    disabled={busy || !hasKey}
                    onClick={handleReadPhoto}
                    className="rounded-lg bg-[#0F5E4D] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0B473A] disabled:opacity-50"
                  >
                    {busy ? 'Reading text...' : 'Read text from photo'}
                  </button>
                )}
              </div>

              {photoDataUrl && (
                <img
                  src={photoDataUrl}
                  alt="Uploaded chapter page"
                  className="max-h-40 rounded-lg border border-[#E2E6EC] object-contain"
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
                      Questions:{' '}
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={photoQuestionCount}
                        onChange={(e) =>
                          setPhotoQuestionCount(Math.max(1, Math.min(20, Number(e.target.value) || 5)))
                        }
                        className="w-16 rounded border border-[#DCE1E8] px-2 py-1 font-mono text-xs"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={busy || !hasKey}
                      onClick={handleGenerateFromExtracted}
                      className="rounded-lg bg-[#0F5E4D] px-4 py-2 text-xs font-medium text-white hover:bg-[#0B473A] disabled:opacity-50"
                    >
                      {busy ? 'Generating...' : 'Create questions from text'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-[#DC2626]/30 bg-[#FEF2F2] px-3 py-2.5 text-xs text-[#991B1B]">
              {error}
            </div>
          )}

          <p className="text-[11px] text-[#64748B]">{s.aiCheckBanner}</p>
        </div>
      </div>
    </div>
  );
}
