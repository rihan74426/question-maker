import { ChangeEvent, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  BookOpen,
  Copy,
  Download,
  FileCode2,
  FileJson,
  FileText,
  GripVertical,
  HelpCircle,
  Plus,
  Printer,
  Redo2,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import {
  HeaderTemplate,
  NumberingStyle,
  PAPER_SIZES_MM,
  PaperLang,
  PaperQuestion,
  PaperSize,
  QuestionKind,
  QuestionPaper,
  SchoolProfile,
  UILang,
  WordFontSettings,
} from '../types';
import { STRINGS } from '../i18n/strings';
import { createId, getCQPartLabels, getKindLabel, toLocalDigits } from '../utils/numbering';
import { calculatePaperTotalMarks } from '../utils/storage';
import { exportPaperToDocx } from '../export/docx';
import { exportPaperToHtml, exportPaperToJson, parsePaperJson } from '../export/html';
import PaperPreview from './PaperPreview';

const MATH_SYMBOLS = [
  { label: 'a/b', insert: '$\\frac{a}{b}$' },
  { label: '√x', insert: '$\\sqrt{x}$' },
  { label: 'x²', insert: '$x^{2}$' },
  { label: 'x₁', insert: '$x_{1}$' },
  { label: 'π', insert: '$\\pi$' },
  { label: '±', insert: '$\\pm$' },
  { label: '×', insert: '$\\times$' },
  { label: '÷', insert: '$\\div$' },
  { label: '≤', insert: '$\\leq$' },
  { label: '≥', insert: '$\\geq$' },
  { label: '≠', insert: '$\\neq$' },
  { label: '°', insert: '$^\\circ$' },
  { label: '∠', insert: '$\\angle$' },
  { label: '△', insert: '$\\triangle$' },
  { label: '∑', insert: '$\\sum$' },
];

const ARABIC_HARAKAT = ['َ', 'ِ', 'ُ', 'ْ', 'ّ', 'ً', 'ٍ', 'ٌ', 'ٰ', 'ـ'];

interface PaperEditorWorkspaceProps {
  uiLang: UILang;
  papers: QuestionPaper[];
  activePaper: QuestionPaper;
  schoolProfile: SchoolProfile;
  wordFonts: WordFontSettings;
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
  onOpenTour: () => void;
  onSaveQuestionToBank: (q: PaperQuestion) => void;
}

export default function PaperEditorWorkspace({
  uiLang,
  papers,
  activePaper,
  schoolProfile,
  wordFonts,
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
  onOpenTour,
  onSaveQuestionToBank,
}: PaperEditorWorkspaceProps) {
  const s = STRINGS[uiLang];
  const [paneMode, setPaneMode] = useState<'split' | 'edit' | 'preview'>('split');
  const [showPaperSettings, setShowPaperSettings] = useState(false);
  const [showInlineAnswers, setShowInlineAnswers] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [exportingDocx, setExportingDocx] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [focusedQId, setFocusedQId] = useState<string | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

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

  const addQuestion = (kind: QuestionKind) => {
    const lang = activePaper.settings.paperLang;
    const cqLabels = getCQPartLabels(lang);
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
        mcqCols: 2,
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
      q = { id: createId('q'), kind: 'short', text: '', marks: 2, lines: 2, answerText: '' };
    }

    onUpdatePaper({
      ...activePaper,
      updatedAt: new Date().toISOString(),
      questions: [...activePaper.questions, q],
    });
    setFocusedQId(q.id);
  };

  const updateQuestion = (id: string, next: PaperQuestion) => {
    onUpdatePaper({
      ...activePaper,
      updatedAt: new Date().toISOString(),
      questions: activePaper.questions.map((item) => (item.id === id ? next : item)),
    });
  };

  const deleteQuestion = (id: string) => {
    onUpdatePaper({
      ...activePaper,
      updatedAt: new Date().toISOString(),
      questions: activePaper.questions.filter((item) => item.id !== id),
    });
  };

  const duplicateQuestion = (id: string) => {
    const idx = activePaper.questions.findIndex((q) => q.id === id);
    if (idx === -1) return;
    const orig = activePaper.questions[idx];
    const copy: PaperQuestion = {
      ...orig,
      id: createId(orig.kind === 'section' ? 'sec' : 'q'),
      options: orig.options ? [...orig.options] : undefined,
      parts: orig.parts ? orig.parts.map((p) => ({ ...p, id: createId('p') })) : undefined,
    };
    const next = [...activePaper.questions];
    next.splice(idx + 1, 0, copy);
    onUpdatePaper({ ...activePaper, updatedAt: new Date().toISOString(), questions: next });
  };

  const moveQuestion = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= activePaper.questions.length || fromIdx === toIdx) return;
    const next = [...activePaper.questions];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    onUpdatePaper({ ...activePaper, updatedAt: new Date().toISOString(), questions: next });
  };

  const handleShuffleMcqOptions = () => {
    const nextQuestions = activePaper.questions.map((q) => {
      if (q.kind !== 'mcq' || !q.options || q.options.length < 2) return q;
      const correctText = q.options[q.answerIndex ?? 0];
      const tagged = q.options.map((text, idx) => ({ text, isAns: idx === (q.answerIndex ?? 0) }));
      for (let i = tagged.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [tagged[i], tagged[j]] = [tagged[j], tagged[i]];
      }
      const nextAnsIdx = tagged.findIndex((t) => t.isAns);
      return {
        ...q,
        options: tagged.map((t) => t.text),
        answerIndex: nextAnsIdx >= 0 ? nextAnsIdx : q.options.indexOf(correctText),
      };
    });
    onUpdatePaper({
      ...activePaper,
      updatedAt: new Date().toISOString(),
      questions: nextQuestions,
    });
    flash('MCQ options shuffled (answer keys updated).');
  };

  const insertTokenIntoFocused = (token: string) => {
    const targetId = focusedQId ?? activePaper.questions[activePaper.questions.length - 1]?.id;
    if (!targetId) return;
    const target = activePaper.questions.find((q) => q.id === targetId);
    if (!target) return;
    updateQuestion(target.id, {
      ...target,
      text: `${target.text}${target.text && !target.text.endsWith(' ') ? ' ' : ''}${token}`,
    });
  };

  const handleExportDocx = async () => {
    setExportingDocx(true);
    try {
      await exportPaperToDocx(activePaper, wordFonts);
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

  return (
    <div className="mx-auto max-w-[1440px] px-3 py-4 sm:px-5 lg:px-6">
      {/* Workspace Action Bar */}
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DCE1E8] bg-white px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Paper Switcher */}
          <select
            aria-label={s.papers}
            value={activePaper.id}
            onChange={(e) => onSelectPaper(e.target.value)}
            className="max-w-[200px] rounded-lg border border-[#DCE1E8] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-medium text-[#17202A] focus:border-[#0F5E4D] focus:outline-none"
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
            className="rounded-lg border border-[#DCE1E8] px-2.5 py-1.5 text-xs font-medium text-[#334155] hover:bg-[#F8FAFC]"
          >
            + {uiLang === 'bn' ? 'নতুন' : 'New'}
          </button>

          <button
            type="button"
            onClick={onOpenPatterns}
            className="inline-flex items-center gap-1 rounded-lg border border-[#DCE1E8] px-2.5 py-1.5 text-xs font-medium text-[#334155] hover:bg-[#F8FAFC]"
          >
            <BookOpen className="h-3.5 w-3.5" />
            {s.navPatterns}
          </button>

          <button
            type="button"
            onClick={onOpenBank}
            className="rounded-lg border border-[#DCE1E8] px-2.5 py-1.5 text-xs font-medium text-[#334155] hover:bg-[#F8FAFC]"
          >
            {s.navBank}
          </button>

          <button
            type="button"
            onClick={onOpenAI}
            className="inline-flex items-center gap-1 rounded-lg border border-[#0F5E4D]/35 bg-[#F0FDF9] px-2.5 py-1.5 text-xs font-medium text-[#0F5E4D] hover:bg-[#E1F7F1]"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {s.aiAssistant}
          </button>

          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title={s.undo}
            aria-label={s.undo}
            className="rounded-lg p-1.5 text-[#475569] hover:bg-[#F1F4F9] disabled:opacity-35"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title={s.redo}
            aria-label={s.redo}
            className="rounded-lg p-1.5 text-[#475569] hover:bg-[#F1F4F9] disabled:opacity-35"
          >
            <Redo2 className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Pane mode switcher */}
          <div className="hidden items-center gap-0.5 rounded-lg bg-[#EEF1F5] p-0.5 lg:flex">
            {(['edit', 'split', 'preview'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setPaneMode(m)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  paneMode === m ? 'bg-white text-[#17202A] shadow-xs' : 'text-[#5B6575]'
                }`}
              >
                {m === 'edit' ? s.edit : m === 'split' ? s.split : s.preview}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowPaperSettings((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
              showPaperSettings
                ? 'border-[#0F5E4D] bg-[#F0FDF9] text-[#0F5E4D]'
                : 'border-[#DCE1E8] text-[#334155] hover:bg-[#F8FAFC]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {s.paperSettings}
          </button>

          <button
            type="button"
            onClick={handleExportDocx}
            disabled={exportingDocx}
            className="inline-flex items-center gap-1 rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#17202A] hover:bg-[#F8FAFC] disabled:opacity-50"
          >
            <FileText className="h-3.5 w-3.5" />
            {exportingDocx ? '...' : s.exportWord}
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1 rounded-lg bg-[#0F5E4D] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0B473A]"
          >
            <Printer className="h-3.5 w-3.5" />
            {s.printPdf}
          </button>

          <button
            type="button"
            onClick={onOpenTour}
            title={s.tourBtn}
            aria-label={s.tourBtn}
            className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#F1F4F9]"
          >
            <HelpCircle className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Marks Summary & AI Warning Strip */}
      <div className="no-print mb-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
            <span>
              {s.totalMarks}:{' '}
              <strong className="font-mono text-[#17202A]">
                {toLocalDigits(totalMarks, activePaper.settings.paperLang)}
              </strong>{' '}
              / {toLocalDigits(activePaper.fullMarks, activePaper.settings.paperLang)}
            </span>
            {hasMarksMismatch && (
              <span className="font-medium text-[#B45309]">· {s.marksMismatch}</span>
            )}
            <span className="text-[#94A3B8]">·</span>
            <button
              type="button"
              onClick={handleShuffleMcqOptions}
              className="inline-flex items-center gap-1 font-medium text-[#0F5E4D] hover:underline"
            >
              <Shuffle className="h-3 w-3" />
              {s.shuffleMcq}
            </button>
            <button
              type="button"
              onClick={onDuplicateAsSetB}
              className="inline-flex items-center gap-1 font-medium text-[#0F5E4D] hover:underline"
            >
              <Copy className="h-3 w-3" />
              {s.makeSetB}
            </button>
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={showInlineAnswers}
                onChange={(e) => setShowInlineAnswers(e.target.checked)}
                className="accent-[#0F5E4D]"
              />
              {s.answerKey}
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => exportPaperToHtml(activePaper)}
              className="inline-flex items-center gap-1 text-[#475569] hover:text-[#17202A]"
            >
              <FileCode2 className="h-3.5 w-3.5" />
              {s.exportHtml}
            </button>
            <button
              type="button"
              onClick={() => exportPaperToJson(activePaper)}
              className="inline-flex items-center gap-1 text-[#475569] hover:text-[#17202A]"
            >
              <FileJson className="h-3.5 w-3.5" />
              {s.exportJson}
            </button>
            <input
              ref={importRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportJsonFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => importRef.current?.click()}
              className="inline-flex items-center gap-1 text-[#475569] hover:text-[#17202A]"
            >
              <Upload className="h-3.5 w-3.5" />
              {s.importJson}
            </button>
            <button
              type="button"
              onClick={() => setShowIosGuide((v) => !v)}
              className="text-[#0F5E4D] hover:underline"
            >
              iPhone PDF tip
            </button>
          </div>
        </div>

        {notice && (
          <div className="rounded-lg border border-[#0F5E4D]/25 bg-[#F0FDF9] px-3 py-1.5 text-xs font-medium text-[#0F5E4D]">
            {notice}
          </div>
        )}

        {showIosGuide && (
          <div className="rounded-lg border border-[#DCE1E8] bg-white px-4 py-2.5 text-xs text-[#475569]">
            <strong>iPhone / Safari PDF tip:</strong> Tap <em>PDF / Print</em> → pinch out (zoom with two fingers) on the preview thumbnail → tap the Share icon → <em>Save to Files</em>.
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
              <span className="font-medium text-[#475569]">Paper Language</span>
              <select
                value={activePaper.settings.paperLang}
                onChange={(e) => {
                  const pl = e.target.value as PaperLang;
                  updateSettings({
                    paperLang: pl,
                    numberingStyle: pl === 'bn' ? 'bn' : pl === 'ar' ? 'ar' : 'en',
                  });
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
                Font ({activePaper.settings.fontSizePt}pt) · Margin ({activePaper.settings.marginMm}mm)
              </span>
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="range"
                  min={9}
                  max={14}
                  step={0.5}
                  value={activePaper.settings.fontSizePt}
                  onChange={(e) => updateSettings({ fontSizePt: Number(e.target.value) })}
                  className="w-full accent-[#0F5E4D]"
                />
                <input
                  type="range"
                  min={8}
                  max={25}
                  step={1}
                  value={activePaper.settings.marginMm}
                  onChange={(e) => updateSettings({ marginMm: Number(e.target.value) })}
                  className="w-full accent-[#0F5E4D]"
                />
              </div>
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
                checked={activePaper.settings.showAnswerKeyPage}
                onChange={(e) => updateSettings({ showAnswerKeyPage: e.target.checked })}
                className="accent-[#0F5E4D]"
              />
              Teacher answer key page
            </label>
            {papers.length > 1 && (
              <button
                type="button"
                onClick={() => onDeletePaper(activePaper.id)}
                className="ms-auto inline-flex items-center gap-1 font-medium text-[#B91C1C] hover:underline"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete current paper
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Split Grid */}
      <div
        className={`grid grid-cols-1 gap-5 ${
          paneMode === 'split' ? 'lg:grid-cols-12' : 'lg:grid-cols-1'
        }`}
      >
        {/* LEFT: Paper Metadata + Question Composer */}
        {paneMode !== 'preview' && (
          <section
            className={`no-print space-y-4 ${paneMode === 'split' ? 'lg:col-span-5' : 'mx-auto w-full max-w-3xl'}`}
          >
            {/* Header Info Card */}
            <div className="rounded-xl border border-[#DCE1E8] bg-white p-4">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <input
                  type="text"
                  value={activePaper.schoolName}
                  onChange={(e) =>
                    onUpdatePaper({ ...activePaper, schoolName: e.target.value })
                  }
                  placeholder="School / Madrasa Name"
                  className="rounded-lg border border-[#DCE1E8] px-3 py-1.5 text-sm font-medium focus:border-[#0F5E4D] focus:outline-none sm:col-span-2"
                />
                <input
                  type="text"
                  value={activePaper.schoolAddress}
                  onChange={(e) =>
                    onUpdatePaper({ ...activePaper, schoolAddress: e.target.value })
                  }
                  placeholder="Address"
                  className="rounded-lg border border-[#DCE1E8] px-3 py-1.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
                />
                <input
                  type="text"
                  value={activePaper.examTitle}
                  onChange={(e) =>
                    onUpdatePaper({ ...activePaper, examTitle: e.target.value })
                  }
                  placeholder="Exam Title"
                  className="rounded-lg border border-[#DCE1E8] px-3 py-1.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
                />
                <input
                  type="text"
                  value={activePaper.className}
                  onChange={(e) =>
                    onUpdatePaper({ ...activePaper, className: e.target.value })
                  }
                  placeholder="Class"
                  className="rounded-lg border border-[#DCE1E8] px-3 py-1.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
                />
                <input
                  type="text"
                  value={activePaper.subject}
                  onChange={(e) =>
                    onUpdatePaper({ ...activePaper, subject: e.target.value })
                  }
                  placeholder="Subject"
                  className="rounded-lg border border-[#DCE1E8] px-3 py-1.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
                />
                <input
                  type="text"
                  value={activePaper.duration}
                  onChange={(e) =>
                    onUpdatePaper({ ...activePaper, duration: e.target.value })
                  }
                  placeholder="Time / Duration"
                  className="rounded-lg border border-[#DCE1E8] px-3 py-1.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
                />
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    value={activePaper.fullMarks}
                    onChange={(e) =>
                      onUpdatePaper({
                        ...activePaper,
                        fullMarks: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    placeholder="Full Marks"
                    className="w-full rounded-lg border border-[#DCE1E8] px-3 py-1.5 font-mono text-xs focus:border-[#0F5E4D] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={activePaper.paperCode}
                    onChange={(e) =>
                      onUpdatePaper({ ...activePaper, paperCode: e.target.value })
                    }
                    placeholder="Set"
                    className="w-24 rounded-lg border border-[#DCE1E8] px-2.5 py-1.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
                  />
                </div>
                <input
                  type="text"
                  value={activePaper.instructions}
                  onChange={(e) =>
                    onUpdatePaper({ ...activePaper, instructions: e.target.value })
                  }
                  placeholder="Instructions..."
                  className="rounded-lg border border-[#DCE1E8] px-3 py-1.5 text-xs focus:border-[#0F5E4D] focus:outline-none sm:col-span-2"
                />
              </div>
            </div>

            {/* Math Symbol Bar & Arabic Harakat Bar */}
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
              {activePaper.settings.paperLang === 'ar' && (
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

            {/* Add Question Toolbar */}
            <div className="flex flex-wrap items-center gap-1.5">
              {(['section', 'mcq', 'cq', 'short', 'fill', 'writing'] as QuestionKind[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => addQuestion(k)}
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#17202A] transition-colors hover:border-[#0F5E4D] hover:text-[#0F5E4D]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {getKindLabel(k, uiLang)}
                </button>
              ))}
            </div>

            {/* Editable Question Cards (with Drag-and-Drop) */}
            <div className="space-y-3">
              {activePaper.questions.map((q, idx) => (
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
                  className={`rounded-xl border bg-white p-3.5 transition-colors ${
                    focusedQId === q.id ? 'border-[#0F5E4D]' : 'border-[#DCE1E8]'
                  }`}
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-[#475569]">
                      <GripVertical className="h-4 w-4 cursor-grab text-[#94A3B8]" />
                      <span>{getKindLabel(q.kind, uiLang)}</span>
                      {q.source === 'ai' && (
                        <span className="text-[11px] font-medium text-[#B45309]">· AI</span>
                      )}
                    </div>
                    <div className="flex items-center gap-0.5">
                      {q.kind !== 'section' && q.kind !== 'cq' && (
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
                          className="me-1 w-14 rounded border border-[#DCE1E8] px-1.5 py-0.5 text-center font-mono text-xs"
                        />
                      )}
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
                            flash('Saved to question bank.');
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

                  <textarea
                    rows={q.kind === 'section' ? 1 : 2}
                    dir={activePaper.settings.paperLang === 'ar' ? 'rtl' : 'ltr'}
                    value={q.text}
                    onChange={(e) => updateQuestion(q.id, { ...q, text: e.target.value })}
                    placeholder={
                      q.kind === 'section'
                        ? 'Section title...'
                        : 'Write question text (use $LaTeX$ for equations)...'
                    }
                    className="w-full resize-y rounded-lg border border-[#DCE1E8] px-2.5 py-1.5 text-sm focus:border-[#0F5E4D] focus:outline-none"
                  />

                  {q.kind === 'section' && (
                    <input
                      type="text"
                      value={q.subtitle ?? ''}
                      onChange={(e) => updateQuestion(q.id, { ...q, subtitle: e.target.value })}
                      placeholder="Subtitle / marks note (optional)"
                      className="mt-1.5 w-full rounded-lg border border-[#EEF1F5] px-2.5 py-1 text-xs focus:border-[#0F5E4D] focus:outline-none"
                    />
                  )}

                  {q.kind === 'mcq' && q.options && (
                    <div className="mt-2 space-y-1.5">
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {q.options.map((opt, optIdx) => (
                          <div key={optIdx} className="flex items-center gap-1.5">
                            <input
                              type="radio"
                              name={`ans-${q.id}`}
                              checked={(q.answerIndex ?? 0) === optIdx}
                              onChange={() => updateQuestion(q.id, { ...q, answerIndex: optIdx })}
                              title="Mark correct answer"
                              className="accent-[#0F5E4D]"
                            />
                            <input
                              type="text"
                              dir={activePaper.settings.paperLang === 'ar' ? 'rtl' : 'ltr'}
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
                      <div className="flex items-center justify-end gap-2 text-[11px] text-[#64748B]">
                        <span>Grid:</span>
                        {([1, 2, 4] as const).map((cols) => (
                          <button
                            key={cols}
                            type="button"
                            onClick={() => updateQuestion(q.id, { ...q, mcqCols: cols })}
                            className={`rounded px-1.5 py-0.5 ${
                              (q.mcqCols ?? 2) === cols
                                ? 'bg-[#E6F2EF] font-semibold text-[#0F5E4D]'
                                : 'hover:bg-[#F1F4F9]'
                            }`}
                          >
                            {cols} col
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {q.kind === 'cq' && q.parts && (
                    <div className="mt-2 space-y-1.5">
                      {q.parts.map((part, pIdx) => (
                        <div key={part.id} className="flex items-center gap-1.5">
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
                            dir={activePaper.settings.paperLang === 'ar' ? 'rtl' : 'ltr'}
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
                            className="w-12 rounded border border-[#DCE1E8] px-1 py-1 text-center font-mono text-xs"
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  {(q.kind === 'short' || q.kind === 'fill') && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                      <input
                        type="text"
                        value={q.answerText ?? ''}
                        onChange={(e) => updateQuestion(q.id, { ...q, answerText: e.target.value })}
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
                            value={q.lines ?? 2}
                            onChange={(e) =>
                              updateQuestion(q.id, {
                                ...q,
                                lines: Math.max(0, Math.min(5, Number(e.target.value) || 0)),
                              })
                            }
                            className="w-12 rounded border border-[#DCE1E8] px-1.5 py-0.5 font-mono text-xs"
                          />
                        </label>
                      )}
                    </div>
                  )}

                  {q.kind === 'writing' && (
                    <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                      <label className="col-span-3 space-y-0.5 sm:col-span-1">
                        <span className="text-[11px] text-[#64748B]">Trace text (space-separated)</span>
                        <input
                          type="text"
                          value={q.traceText ?? ''}
                          onChange={(e) => updateQuestion(q.id, { ...q, traceText: e.target.value })}
                          className="w-full rounded border border-[#DCE1E8] px-2 py-1 text-xs"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[11px] text-[#64748B]">Boxes / row</span>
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
                          className="w-full rounded border border-[#DCE1E8] px-2 py-1 font-mono text-xs"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[11px] text-[#64748B]">Rows</span>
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
                          className="w-full rounded border border-[#DCE1E8] px-2 py-1 font-mono text-xs"
                        />
                      </label>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* RIGHT: Live Printable A4/A5/B5/Legal Paper Preview */}
        {paneMode !== 'edit' && (
          <section
            className={`overflow-x-auto pb-8 ${paneMode === 'split' ? 'lg:col-span-7' : 'w-full'}`}
          >
            <PaperPreview
              paper={activePaper}
              schoolProfile={schoolProfile}
              showInlineAnswers={showInlineAnswers}
              includeAnswerKeyPage={activePaper.settings.showAnswerKeyPage}
              compactScale={paneMode === 'split'}
            />
            <div className="no-print mt-4 flex justify-center">
              <button
                type="button"
                onClick={handleExportDocx}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE1E8] bg-white px-4 py-2 text-xs font-medium text-[#17202A] hover:bg-[#F8FAFC]"
              >
                <Download className="h-3.5 w-3.5" />
                {s.exportWord}
              </button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
