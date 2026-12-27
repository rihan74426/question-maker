import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Minus, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  PAPER_SIZES_MM,
  PreviewHeaderField,
  PreviewTarget,
  QuestionPaper,
  SchoolProfile,
} from '../types';
import {
  formatMarksBadge,
  formatOptionLabel,
  formatQuestionNumber,
  formatSubItemLabel,
  getKindLabel,
  resolveMcqCols,
  toLocalDigits,
} from '../utils/numbering';
import { calculatePaperTotalMarks, calculateQuestionMarks } from '../utils/storage';
import DrawingShape from './DrawingShape';
import MathText from './MathText';

interface PaperPreviewProps {
  paper: QuestionPaper;
  schoolProfile: SchoolProfile;
  showInlineAnswers?: boolean;
  includeAnswerKeyPage?: boolean;
  compactScale?: boolean;
  interactive?: boolean;
  selectedTarget?: PreviewTarget | null;
  onSelectTarget?: (target: PreviewTarget | null) => void;
  onInlineUpdatePaper?: (next: QuestionPaper) => void;
  onInlineMoveQuestion?: (questionId: string, dir: -1 | 1) => void;
  onInlineDeleteQuestion?: (questionId: string) => void;
}

function sameTarget(a: PreviewTarget | null | undefined, b: PreviewTarget | null | undefined): boolean {
  if (!a || !b || a.kind !== b.kind) return false;
  if (a.kind === 'header' && b.kind === 'header') return a.field === b.field;
  if (a.kind === 'section' && b.kind === 'section') return a.questionId === b.questionId;
  if (a.kind === 'question' && b.kind === 'question') return a.questionId === b.questionId;
  if (a.kind === 'option' && b.kind === 'option') {
    return a.questionId === b.questionId && a.optionIndex === b.optionIndex;
  }
  if (a.kind === 'cqPart' && b.kind === 'cqPart') {
    return a.questionId === b.questionId && a.partId === b.partId;
  }
  return false;
}

const ROMAN_LOWER = ['i', 'ii', 'iii', 'iv', 'v', 'vi'];

export default function PaperPreview({
  paper,
  schoolProfile,
  showInlineAnswers = false,
  includeAnswerKeyPage = false,
  compactScale = false,
  interactive = false,
  selectedTarget = null,
  onSelectTarget,
  onInlineUpdatePaper,
  onInlineMoveQuestion,
  onInlineDeleteQuestion,
}: PaperPreviewProps) {
  const { settings } = paper;
  const lang = settings.paperLang;
  const isRtl = lang === 'ar';

  const [editingTarget, setEditingTarget] = useState<PreviewTarget | null>(null);
  const [draftValue, setDraftValue] = useState('');
  const inlineInputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (editingTarget) {
      window.requestAnimationFrame(() => {
        inlineInputRef.current?.focus();
        inlineInputRef.current?.select();
      });
    }
  }, [editingTarget]);

  // Clear stale inline edit if the active paper changes underneath
  useEffect(() => {
    setEditingTarget(null);
  }, [paper.id]);

  const canEdit = Boolean(interactive && onInlineUpdatePaper);

  const startInlineEdit = (target: PreviewTarget, initial: string) => {
    if (!canEdit) return;
    onSelectTarget?.(target);
    setEditingTarget(target);
    setDraftValue(initial);
  };

  const cancelInlineEdit = () => {
    setEditingTarget(null);
    setDraftValue('');
  };

  const commitInlineEdit = () => {
    if (!editingTarget || !onInlineUpdatePaper) {
      cancelInlineEdit();
      return;
    }
    const updatedAt = new Date().toISOString();
    if (editingTarget.kind === 'header') {
      const f = editingTarget.field;
      if (f === 'fullMarks') {
        const parsed = Math.max(0, Math.min(1000, Number(draftValue) || 0));
        onInlineUpdatePaper({ ...paper, updatedAt, fullMarks: parsed });
      } else {
        onInlineUpdatePaper({ ...paper, updatedAt, [f]: draftValue });
      }
    } else if (editingTarget.kind === 'section' || editingTarget.kind === 'question') {
      onInlineUpdatePaper({
        ...paper,
        updatedAt,
        questions: paper.questions.map((q) =>
          q.id === editingTarget.questionId ? { ...q, text: draftValue } : q
        ),
      });
    } else if (editingTarget.kind === 'option') {
      onInlineUpdatePaper({
        ...paper,
        updatedAt,
        questions: paper.questions.map((q) => {
          if (q.id !== editingTarget.questionId) return q;
          const nextOpts = [...(q.options ?? [])];
          nextOpts[editingTarget.optionIndex] = draftValue;
          return { ...q, options: nextOpts };
        }),
      });
    } else if (editingTarget.kind === 'cqPart') {
      onInlineUpdatePaper({
        ...paper,
        updatedAt,
        questions: paper.questions.map((q) => {
          if (q.id !== editingTarget.questionId || !q.parts) return q;
          return {
            ...q,
            parts: q.parts.map((p) =>
              p.id === editingTarget.partId ? { ...p, text: draftValue } : p
            ),
          };
        }),
      });
    }
    cancelInlineEdit();
  };

  const adjustQuestionMarks = (questionId: string, delta: number) => {
    if (!onInlineUpdatePaper) return;
    onInlineUpdatePaper({
      ...paper,
      updatedAt: new Date().toISOString(),
      questions: paper.questions.map((q) =>
        q.id === questionId ? { ...q, marks: Math.max(0, (Number(q.marks) || 0) + delta) } : q
      ),
    });
  };

  const setMcqCorrectOption = (questionId: string, optIdx: number) => {
    if (!onInlineUpdatePaper) return;
    onInlineUpdatePaper({
      ...paper,
      updatedAt: new Date().toISOString(),
      questions: paper.questions.map((q) =>
        q.id === questionId ? { ...q, answerIndex: optIdx } : q
      ),
    });
  };

  const headerInteractiveProps = (field: PreviewHeaderField, rawValue: string) => {
    if (!interactive) return {};
    const target: PreviewTarget = { kind: 'header', field };
    const selected = sameTarget(selectedTarget, target);
    return {
      className: `preview-editable ${selected ? 'preview-selected' : ''} relative inline-block`,
      title: lang === 'bn' ? 'ক্লিক করে ফোকাস · ডাবল ক্লিকে এখানেই এডিট' : 'Click to focus · Double-click to edit here',
      onClick: (e: React.MouseEvent) => {
        e.stopPropagation();
        onSelectTarget?.(target);
      },
      onDoubleClick: (e: React.MouseEvent) => {
        e.stopPropagation();
        startInlineEdit(target, rawValue);
      },
    };
  };

  const renderHeaderField = (
    field: PreviewHeaderField,
    rawValue: string,
    displayNode: React.ReactNode,
    inputDir?: 'ltr' | 'rtl' | 'auto',
    inputType: 'text' | 'number' = 'text'
  ) => {
    const target: PreviewTarget = { kind: 'header', field };
    const isEditing = sameTarget(editingTarget, target);
    const isSelected = interactive && sameTarget(selectedTarget, target);

    if (isEditing) {
      return (
        <span
          className="no-print inline-flex max-w-full flex-wrap items-center gap-1 rounded bg-white px-1 py-0.5 ring-2 ring-[#0F5E4D]"
          onClick={(e) => e.stopPropagation()}
        >
          <input
            ref={inlineInputRef as React.RefObject<HTMLInputElement>}
            type={inputType}
            dir={inputDir ?? (isRtl ? 'rtl' : 'ltr')}
            value={draftValue}
            onChange={(e) => setDraftValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitInlineEdit();
              } else if (e.key === 'Escape') {
                cancelInlineEdit();
              }
            }}
            className="min-w-[110px] max-w-full rounded border border-[#94A3B8] bg-white px-1.5 py-0.5 text-[0.95em] font-medium text-[#0F172A] focus:border-[#0F5E4D] focus:outline-none"
          />
          <button
            type="button"
            onClick={commitInlineEdit}
            aria-label="Save"
            className="rounded bg-[#0F5E4D] p-1 text-white hover:bg-[#0B473A]"
          >
            <Check className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={cancelInlineEdit}
            aria-label="Cancel"
            className="rounded border border-[#CBD5E1] bg-white p-1 text-[#475569] hover:bg-[#F8FAFC]"
          >
            <X className="h-3 w-3" />
          </button>
        </span>
      );
    }

    if (!interactive) return displayNode;

    return (
      <span {...headerInteractiveProps(field, rawValue)}>
        {displayNode}
        {isSelected && canEdit && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              startInlineEdit(target, rawValue);
            }}
            aria-label="Edit here"
            title="Edit right here"
            className="no-print preview-quick-bar absolute -top-6 start-0 z-20 inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 font-sans text-[10px] font-semibold leading-none"
          >
            <Pencil className="h-2.5 w-2.5" />
            {lang === 'bn' ? 'এডিট' : lang === 'ar' ? 'تعديل' : 'Edit'}
          </button>
        )}
      </span>
    );
  };
  const useBrackets = Boolean(settings.marksBrackets);
  // §4.4: Arabic papers default to Western digits unless the teacher explicitly enables "local digits" in Advanced
  const useLocal =
    settings.useLocalDigits !== undefined ? settings.useLocalDigits : lang !== 'ar';
  const isLandscape = settings.orientation === 'landscape';
  const rawSize = PAPER_SIZES_MM[settings.size];
  const sizeMeta = isLandscape
    ? { ...rawSize, width: rawSize.height, height: rawSize.width }
    : rawSize;
  const totalMarks = calculatePaperTotalMarks(paper);
  const fullMarks = paper.fullMarks || totalMarks;

  const fontClass =
    lang === 'bn' ? 'paper-font-bn' : lang === 'ar' ? 'paper-font-ar' : 'paper-font-en';

  const labels =
    lang === 'bn'
      ? {
          cls: 'শ্রেণি',
          subject: 'বিষয়',
          set: 'সেট',
          time: 'সময়',
          marks: 'পূর্ণমান',
          name: 'নাম',
          roll: 'রোল',
          obtained: 'প্রাপ্ত নম্বর',
          date: 'তারিখ',
          answerKey: 'উত্তরমালা (শিক্ষক কপি)',
          marksTable: 'নম্বর বণ্টন সারণি',
          type: 'প্রশ্নের ধরন',
          count: 'সংখ্যা',
          sum: 'মোট নম্বর',
        }
      : lang === 'ar'
      ? {
          cls: 'الصف',
          subject: 'المادة',
          set: 'النموذج',
          time: 'الوقت',
          marks: 'الدرجة الكاملة',
          name: 'الاسم',
          roll: 'الرقم',
          obtained: 'الدرجة',
          date: 'التاريخ',
          answerKey: 'نموذج الإجابة (نسخة المعلم)',
          marksTable: 'جدول توزيع الدرجات',
          type: 'النوع',
          count: 'العدد',
          sum: 'المجموع',
        }
      : {
          cls: 'Class',
          subject: 'Subject',
          set: 'Set',
          time: 'Time',
          marks: 'Full Marks',
          name: 'Name',
          roll: 'Roll',
          obtained: 'Marks',
          date: 'Date',
          answerKey: 'Answer Key (Teacher Copy)',
          marksTable: 'Marks Distribution',
          type: 'Type',
          count: 'Count',
          sum: 'Total',
        };

  const wholePageTwoCols = settings.columns === 2 && settings.columnScope === 'page';
  const questionsOnlyTwoCols = settings.columns === 2 && settings.columnScope === 'questions';

  const studentBoxes =
    (settings.showStudentBox ||
      settings.showRollBox ||
      settings.showMarksBox ||
      settings.showDateBox) && (
      <div className="mt-2.5 grid grid-cols-12 border border-[#1E293B] text-[0.86em]">
        {settings.showStudentBox && (
          <div className="col-span-5 border-e border-[#1E293B] px-2 py-1 last:border-e-0">
            <span className="font-semibold">{labels.name}:</span>
          </div>
        )}
        {settings.showRollBox && (
          <div className="col-span-2 border-e border-[#1E293B] px-2 py-1 last:border-e-0">
            <span className="font-semibold">{labels.roll}:</span>
          </div>
        )}
        {settings.showDateBox && (
          <div className="col-span-2 border-e border-[#1E293B] px-2 py-1 last:border-e-0">
            <span className="font-semibold">{labels.date}:</span>{' '}
            <span className="text-[#475569]">{paper.dateText}</span>
          </div>
        )}
        {settings.showMarksBox && (
          <div className="col-span-3 px-2 py-1">
            <span className="font-semibold">{labels.obtained}:</span>
          </div>
        )}
      </div>
    );

  // Header block according to selected template
  const headerNode =
    settings.headerTemplate === 'madrasa' ? (
      <div className="mb-3.5 pb-1.5">
        <div className="relative flex items-center justify-center">
          {settings.showLogo && schoolProfile.logoDataUrl && (
            <img
              src={schoolProfile.logoDataUrl}
              alt={paper.schoolName || 'Logo'}
              className="absolute start-0 top-0 h-16 w-16 rounded-full border border-[#1E293B]/30 object-contain p-0.5"
            />
          )}
          <div className="px-16 text-center">
            {paper.schoolName.trim() && (
              <h1 className="text-[1.45em] font-bold leading-snug text-[#0F172A]">
                {renderHeaderField('schoolName', paper.schoolName, paper.schoolName)}
              </h1>
            )}
            {paper.schoolNameAlt?.trim() && (
              <p
                dir="auto"
                className="mt-0.5 text-[1.08em] font-semibold leading-snug text-[#0F172A]"
              >
                {renderHeaderField('schoolNameAlt', paper.schoolNameAlt, paper.schoolNameAlt, 'auto')}
              </p>
            )}
            {paper.schoolAddress.trim() && (
              <p className="text-[0.82em] text-[#334155]">
                {renderHeaderField('schoolAddress', paper.schoolAddress, paper.schoolAddress)}
              </p>
            )}
            {paper.examTitle.trim() && (
              <p className="mt-0.5 text-[0.98em] font-semibold text-[#0F172A]">
                {renderHeaderField('examTitle', paper.examTitle, paper.examTitle)}
              </p>
            )}
            {paper.className.trim() && (
              <p className="text-[0.92em] text-[#111827]">
                {renderHeaderField(
                  'className',
                  paper.className,
                  <>
                    {labels.cls}: {paper.className}
                  </>
                )}
              </p>
            )}
            {paper.subject.trim() && (
              <p className="text-[0.92em] text-[#111827]">
                {renderHeaderField(
                  'subject',
                  paper.subject,
                  <>
                    {labels.subject}: {paper.subject}
                  </>
                )}
              </p>
            )}
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[0.92em] font-medium text-[#111827]">
          <div className="flex flex-wrap items-center gap-3">
            {paper.duration &&
              renderHeaderField(
                'duration',
                paper.duration,
                <span>
                  {labels.time}: {paper.duration}
                </span>
              )}
            {paper.paperCode &&
              renderHeaderField(
                'paperCode',
                paper.paperCode,
                <span>
                  {labels.set}: {paper.paperCode}
                </span>
              )}
          </div>
          {renderHeaderField(
            'fullMarks',
            String(fullMarks),
            <span>
              {labels.marks}: {toLocalDigits(fullMarks, lang, useLocal)}
            </span>,
            'ltr',
            'number'
          )}
        </div>

        {studentBoxes}

        {paper.instructions.trim() && (
          <p className="mt-2 text-[0.84em] italic text-[#334155]">
            {renderHeaderField('instructions', paper.instructions, paper.instructions)}
          </p>
        )}
      </div>
    ) : (
      <div
        className={`mb-4 ${
          settings.headerTemplate === 'boxed'
            ? 'border-2 border-[#1E293B] p-3.5'
            : settings.headerTemplate === 'minimal'
            ? 'border-b border-[#334155] pb-3'
            : 'border-b-2 border-double border-[#1E293B] pb-3'
        }`}
      >
        <div className="flex items-center justify-center gap-3">
          {settings.showLogo && schoolProfile.logoDataUrl && (
            <img
              src={schoolProfile.logoDataUrl}
              alt={paper.schoolName || 'School logo'}
              className="h-12 w-12 shrink-0 object-contain"
            />
          )}
          <div className={settings.headerTemplate === 'minimal' ? 'flex-1 text-start' : 'text-center'}>
            {paper.schoolName.trim() && (
              <h1 className="text-[1.4em] font-bold leading-tight text-[#0F172A]">
                {renderHeaderField('schoolName', paper.schoolName, paper.schoolName)}
              </h1>
            )}
            {paper.schoolNameAlt?.trim() && (
              <p dir="auto" className="mt-0.5 text-[1em] font-semibold text-[#1E293B]">
                {renderHeaderField('schoolNameAlt', paper.schoolNameAlt, paper.schoolNameAlt, 'auto')}
              </p>
            )}
            {paper.schoolAddress.trim() && (
              <p className="mt-0.5 text-[0.86em] text-[#334155]">
                {renderHeaderField('schoolAddress', paper.schoolAddress, paper.schoolAddress)}
              </p>
            )}
            {paper.examTitle.trim() && (
              <p className="mt-1 text-[1.05em] font-semibold text-[#0F172A]">
                {renderHeaderField('examTitle', paper.examTitle, paper.examTitle)}
              </p>
            )}
          </div>
        </div>

        {/* Exam Meta Bar */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-[#94A3B8] pt-2 text-[0.9em] font-medium text-[#111827]">
          {paper.className &&
            renderHeaderField(
              'className',
              paper.className,
              <span>
                {labels.cls}: {paper.className}
              </span>
            )}
          {paper.subject &&
            renderHeaderField(
              'subject',
              paper.subject,
              <span>
                {labels.subject}: {paper.subject}
              </span>
            )}
          {paper.paperCode &&
            renderHeaderField(
              'paperCode',
              paper.paperCode,
              <span>
                {labels.set}: {paper.paperCode}
              </span>
            )}
          {paper.duration &&
            renderHeaderField(
              'duration',
              paper.duration,
              <span>
                {labels.time}: {paper.duration}
              </span>
            )}
          {renderHeaderField(
            'fullMarks',
            String(fullMarks),
            <span>
              {labels.marks}: {toLocalDigits(fullMarks, lang, useLocal)}
            </span>,
            'ltr',
            'number'
          )}
        </div>

        {studentBoxes}

        {paper.instructions.trim() && (
          <p className="mt-2 text-[0.85em] italic text-[#334155]">
            {renderHeaderField('instructions', paper.instructions, paper.instructions)}
          </p>
        )}
      </div>
    );

  // Build questions list with optional numbering restart per section & per-question language
  const buildQuestionNodes = () => {
    let qCounter = 0;
    return paper.questions.map((q) => {
      if (q.kind === 'section') {
        if (settings.restartNumbering) qCounter = 0;
        const secTarget: PreviewTarget = { kind: 'section', questionId: q.id };
        const isSecSelected = interactive && sameTarget(selectedTarget, secTarget);
        const isSecEditing = sameTarget(editingTarget, secTarget);
        return (
          <div
            key={q.id}
            onClick={
              interactive
                ? (e) => {
                    e.stopPropagation();
                    onSelectTarget?.(secTarget);
                  }
                : undefined
            }
            onDoubleClick={
              canEdit
                ? (e) => {
                    e.stopPropagation();
                    startInlineEdit(secTarget, q.text);
                  }
                : undefined
            }
            className={`paper-section-head relative mb-2 mt-4 border-b border-[#475569] pb-0.5 first:mt-0 ${
              interactive ? 'preview-editable' : ''
            } ${isSecSelected ? 'preview-selected' : ''}`}
          >
            {isSecSelected && canEdit && !isSecEditing && (
              <div
                className="no-print preview-quick-bar absolute -top-6 end-0 z-20 inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-sans text-[10px] font-medium"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => startInlineEdit(secTarget, q.text)}
                  className="inline-flex items-center gap-1 hover:text-[#0F5E4D]"
                >
                  <Pencil className="h-2.5 w-2.5" />
                  {lang === 'bn' ? 'এডিট' : lang === 'ar' ? 'تعديل' : 'Edit'}
                </button>
                {onInlineDeleteQuestion && (
                  <button
                    type="button"
                    onClick={() => onInlineDeleteQuestion(q.id)}
                    aria-label="Delete section"
                    className="rounded p-0.5 text-[#B91C1C] hover:bg-[#FEF2F2]"
                  >
                    <Trash2 className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              {isSecEditing ? (
                <div className="no-print flex w-full items-center gap-1" onClick={(e) => e.stopPropagation()}>
                  <input
                    ref={inlineInputRef as React.RefObject<HTMLInputElement>}
                    type="text"
                    dir={isRtl ? 'rtl' : 'ltr'}
                    value={draftValue}
                    onChange={(e) => setDraftValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commitInlineEdit();
                      } else if (e.key === 'Escape') {
                        cancelInlineEdit();
                      }
                    }}
                    className="flex-1 rounded border border-[#0F5E4D] bg-white px-1.5 py-0.5 text-[1em] font-bold text-[#0F172A] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={commitInlineEdit}
                    aria-label="Save"
                    className="rounded bg-[#0F5E4D] p-1 text-white"
                  >
                    <Check className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={cancelInlineEdit}
                    aria-label="Cancel"
                    className="rounded border border-[#CBD5E1] bg-white p-1 text-[#475569]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ) : (
                <h2 className="text-[1.05em] font-bold text-[#0F172A]">{q.text}</h2>
              )}
              {q.subtitle && !isSecEditing && (
                <span className="text-[0.85em] italic text-[#334155]">{q.subtitle}</span>
              )}
            </div>
          </div>
        );
      }

      if (q.kind === 'passage') {
        return (
          <div key={q.id} className="paper-q-item my-3">
            {q.passageTitle?.trim() && (
              <h3 className="mb-1 text-center text-[1.02em] font-bold text-[#0F172A]">
                {q.passageTitle}
              </h3>
            )}
            {q.text.trim() && (
              <p className="mb-1 text-[0.96em] font-semibold text-[#0F172A]">
                <MathText text={q.text} />
              </p>
            )}
            {q.passageBody?.trim() && (
              <div className="whitespace-pre-line rounded-[2px] border border-[#CBD5E1] px-3 py-2 text-[0.93em] leading-relaxed text-[#111827]">
                <MathText text={q.passageBody} />
              </div>
            )}
          </div>
        );
      }

      qCounter += 1;
      const qLang = q.lang || lang;
      const qIsRtl = qLang === 'ar';
      const qFontClass = q.lang === 'ar' ? 'paper-font-ar' : q.lang === 'en' ? 'paper-font-en' : '';
      const numLabel = formatQuestionNumber(qCounter - 1, settings.numberingStyle, useLocal);
      const qMarks = calculateQuestionMarks(q);
      const markBadge = formatMarksBadge(qMarks, lang, useBrackets, useLocal);
      const subStyle =
        q.subStyle ?? (qLang === 'bn' ? 'bn-paren' : qLang === 'ar' ? 'ar-alpha' : 'en-paren');
      const mcqGridCols = resolveMcqCols(
        q.options,
        q.mcqCols,
        settings.mcqColsDefault,
        settings.columns
      );

      const qTarget: PreviewTarget = { kind: 'question', questionId: q.id };
      const isQSelected = interactive && sameTarget(selectedTarget, qTarget);
      const isQEditing = sameTarget(editingTarget, qTarget);
      const qIdx = paper.questions.findIndex((item) => item.id === q.id);

      return (
        <div
          key={q.id}
          dir={qIsRtl ? 'rtl' : 'ltr'}
          onClick={
            interactive
              ? (e) => {
                  e.stopPropagation();
                  onSelectTarget?.(qTarget);
                }
              : undefined
          }
          onDoubleClick={
            canEdit
              ? (e) => {
                  e.stopPropagation();
                  startInlineEdit(qTarget, q.text);
                }
              : undefined
          }
          className={`paper-q-item relative mb-3 text-[1em] leading-relaxed ${qFontClass} ${
            interactive ? 'preview-editable px-1 py-0.5' : ''
          } ${isQSelected ? 'preview-selected' : ''}`}
        >
          {/* Floating screen-only quick action bar on selected question */}
          {isQSelected && canEdit && !isQEditing && (
            <div
              className="no-print preview-quick-bar absolute -top-7 end-0 z-20 inline-flex items-center gap-0.5 rounded-md px-1 py-0.5 font-sans text-[10.5px] font-medium"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => startInlineEdit(qTarget, q.text)}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-[#F1F5F9]"
                title="Edit wording right on the paper"
              >
                <Pencil className="h-2.5 w-2.5" />
                {lang === 'bn' ? 'এডিট' : lang === 'ar' ? 'تعديل' : 'Edit'}
              </button>
              {q.kind !== 'cq' && (
                <div className="mx-0.5 inline-flex items-center border-x border-[#CBD5E1] px-0.5">
                  <button
                    type="button"
                    onClick={() => adjustQuestionMarks(q.id, -1)}
                    aria-label="Decrease marks"
                    className="rounded p-0.5 hover:bg-[#F1F5F9]"
                  >
                    <Minus className="h-2.5 w-2.5" />
                  </button>
                  <span className="px-1 font-mono text-[10px] tabular-nums">{qMarks}</span>
                  <button
                    type="button"
                    onClick={() => adjustQuestionMarks(q.id, 1)}
                    aria-label="Increase marks"
                    className="rounded p-0.5 hover:bg-[#F1F5F9]"
                  >
                    <Plus className="h-2.5 w-2.5" />
                  </button>
                </div>
              )}
              {onInlineMoveQuestion && (
                <>
                  <button
                    type="button"
                    disabled={qIdx <= 0}
                    onClick={() => onInlineMoveQuestion(q.id, -1)}
                    aria-label="Move up"
                    className="rounded p-0.5 hover:bg-[#F1F5F9] disabled:opacity-30"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    disabled={qIdx < 0 || qIdx >= paper.questions.length - 1}
                    onClick={() => onInlineMoveQuestion(q.id, 1)}
                    aria-label="Move down"
                    className="rounded p-0.5 hover:bg-[#F1F5F9] disabled:opacity-30"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                </>
              )}
              {onInlineDeleteQuestion && (
                <button
                  type="button"
                  onClick={() => onInlineDeleteQuestion(q.id)}
                  aria-label="Delete question"
                  className="rounded p-0.5 text-[#B91C1C] hover:bg-[#FEF2F2]"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          )}

          {/* MCQ optional stem above the question number */}
          {q.kind === 'mcq' && q.stem?.trim() && (
            <div className="mb-1.5 rounded-[2px] border border-[#CBD5E1] bg-[#FAFAFA] px-2.5 py-1.5 text-[0.93em] text-[#111827]">
              <MathText text={q.stem} />
            </div>
          )}

          {/* Main prompt + right-aligned marks */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              {numLabel && <span className="me-1.5 font-bold">{numLabel}</span>}
              {isQEditing ? (
                <div
                  className="no-print mt-1 space-y-1.5 rounded border border-[#0F5E4D] bg-white p-1.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <textarea
                    ref={inlineInputRef as React.RefObject<HTMLTextAreaElement>}
                    rows={q.kind === 'cq' ? 3 : 2}
                    dir={qIsRtl ? 'rtl' : 'ltr'}
                    value={draftValue}
                    onChange={(e) => setDraftValue(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                        e.preventDefault();
                        commitInlineEdit();
                      } else if (e.key === 'Escape') {
                        cancelInlineEdit();
                      }
                    }}
                    className="w-full resize-y rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[0.96em] text-[#0F172A] focus:border-[#0F5E4D] focus:outline-none"
                  />
                  <div className="flex items-center justify-end gap-1.5 font-sans text-[11px]">
                    <button
                      type="button"
                      onClick={cancelInlineEdit}
                      className="rounded border border-[#CBD5E1] bg-white px-2 py-0.5 text-[#475569] hover:bg-[#F8FAFC]"
                    >
                      {lang === 'bn' ? 'বাতিল' : lang === 'ar' ? 'إلغاء' : 'Cancel'}
                    </button>
                    <button
                      type="button"
                      onClick={commitInlineEdit}
                      className="inline-flex items-center gap-1 rounded bg-[#0F5E4D] px-2 py-0.5 font-semibold text-white hover:bg-[#0B473A]"
                    >
                      <Check className="h-3 w-3" />
                      {lang === 'bn' ? 'সেভ' : lang === 'ar' ? 'حفظ' : 'Save'}
                    </button>
                  </div>
                </div>
              ) : (
                <MathText text={q.text} isRtlContext={qIsRtl} />
              )}
              {q.choiceNote?.trim() && !isQEditing && (
                <span className="ms-1.5 text-[0.92em] font-medium text-[#334155]">
                  {q.choiceNote}
                </span>
              )}
            </div>
            {qMarks > 0 && q.kind !== 'cq' && (
              <span dir="ltr" className="shrink-0 font-mono text-[0.9em] font-semibold text-[#111827] tabular-nums [unicode-bidi:isolate]">
                {markBadge}
              </span>
            )}
          </div>

          {/* MCQ Multi-statement i), ii), iii) */}
          {q.kind === 'mcq' && q.statements && q.statements.length > 0 && (
            <div className="mt-1 ps-5 text-[0.93em] text-[#111827]">
              <div className="space-y-0.5">
                {q.statements.map((st, sIdx) => (
                  <div key={sIdx}>
                    <span className="me-1.5 font-medium">{ROMAN_LOWER[sIdx] ?? sIdx + 1})</span>
                    <MathText text={st} />
                  </div>
                ))}
              </div>
              {q.statementPrompt?.trim() && (
                <div className="mt-0.5 font-medium">{q.statementPrompt}</div>
              )}
            </div>
          )}

          {/* MCQ Options */}
          {q.kind === 'mcq' && q.options && q.options.length > 0 && (
            <div
              className={`mt-1 grid gap-x-4 gap-y-0.5 ps-5 text-[0.94em] ${
                mcqGridCols === 4
                  ? 'grid-cols-4'
                  : mcqGridCols === 1
                  ? 'grid-cols-1'
                  : 'grid-cols-2'
              }`}
            >
              {q.options.map((opt, idx) => {
                const isCorrect = showInlineAnswers && q.answerIndex === idx;
                const optTarget: PreviewTarget = { kind: 'option', questionId: q.id, optionIndex: idx };
                const isOptSelected = interactive && sameTarget(selectedTarget, optTarget);
                const isOptEditing = sameTarget(editingTarget, optTarget);
                const isAns = q.answerIndex === idx;
                return (
                  <div
                    key={idx}
                    onClick={
                      interactive
                        ? (e) => {
                            e.stopPropagation();
                            onSelectTarget?.(optTarget);
                          }
                        : undefined
                    }
                    onDoubleClick={
                      canEdit
                        ? (e) => {
                            e.stopPropagation();
                            startInlineEdit(optTarget, opt);
                          }
                        : undefined
                    }
                    className={`relative ${
                      isCorrect ? 'font-semibold text-[#0F5E4D]' : 'text-[#111827]'
                    } ${interactive ? 'preview-editable px-1' : ''} ${
                      isOptSelected ? 'preview-selected' : ''
                    }`}
                  >
                    {isOptEditing ? (
                      <div
                        className="no-print flex flex-wrap items-center gap-1 rounded border border-[#0F5E4D] bg-white p-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          ref={inlineInputRef as React.RefObject<HTMLInputElement>}
                          type="text"
                          dir={qIsRtl ? 'rtl' : 'ltr'}
                          value={draftValue}
                          onChange={(e) => setDraftValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              commitInlineEdit();
                            } else if (e.key === 'Escape') {
                              cancelInlineEdit();
                            }
                          }}
                          className="min-w-[80px] flex-1 rounded border border-[#CBD5E1] bg-white px-1.5 py-0.5 text-[0.92em] text-[#0F172A] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setMcqCorrectOption(q.id, idx)}
                          title="Mark as right answer"
                          className={`rounded px-1.5 py-0.5 font-sans text-[10px] font-semibold ${
                            isAns
                              ? 'bg-[#0F5E4D] text-white'
                              : 'border border-[#CBD5E1] bg-white text-[#475569]'
                          }`}
                        >
                          ✓
                        </button>
                        <button
                          type="button"
                          onClick={commitInlineEdit}
                          aria-label="Save option"
                          className="rounded bg-[#0F5E4D] p-1 text-white"
                        >
                          <Check className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={cancelInlineEdit}
                          aria-label="Cancel"
                          className="rounded border border-[#CBD5E1] bg-white p-1 text-[#475569]"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <span className="me-1 font-semibold">{formatOptionLabel(idx, qLang)}</span>
                        <MathText text={opt} isRtlContext={qIsRtl} />
                        {isCorrect && <span className="ms-1 text-[0.82em]">✓</span>}
                        {isOptSelected && canEdit && (
                          <span
                            className="no-print preview-quick-bar absolute -top-6 start-0 z-20 inline-flex items-center gap-1 rounded px-1 py-0.5 font-sans text-[10px] font-medium"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => startInlineEdit(optTarget, opt)}
                              className="inline-flex items-center gap-0.5 rounded px-1 hover:bg-[#F1F5F9]"
                            >
                              <Pencil className="h-2.5 w-2.5" />
                              {lang === 'bn' ? 'এডিট' : lang === 'ar' ? 'تعديل' : 'Edit'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setMcqCorrectOption(q.id, idx)}
                              className={`rounded px-1 font-semibold ${
                                isAns ? 'bg-[#0F5E4D] text-white' : 'hover:bg-[#F1F5F9]'
                              }`}
                            >
                              ✓
                            </button>
                          </span>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Group / Sub-item List (Word Meanings, Fill-in lists, Short Qs, Poems, Translations) */}
          {q.kind === 'group' && (
            <div className="mt-1.5 ps-5">
              {q.wordList?.trim() && (
                <div
                  className={
                    q.wordListBoxed
                      ? 'mb-2 rounded-[2px] border border-[#1E293B] px-3 py-1.5 text-center text-[0.94em] leading-relaxed text-[#111827]'
                      : 'mb-1.5 text-[0.94em] leading-relaxed text-[#111827]'
                  }
                >
                  {q.wordList}
                </div>
              )}
              {q.subItems && q.subItems.length > 0 && (
                <div
                  className={`grid gap-x-5 gap-y-1 text-[0.94em] ${
                    q.subCols === 3
                      ? 'grid-cols-3'
                      : q.subCols === 2
                      ? 'grid-cols-2'
                      : 'grid-cols-1'
                  }`}
                >
                  {q.subItems.map((item, idx) => (
                    <div key={item.id} className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <span className="me-1.5 font-semibold">
                          {formatSubItemLabel(idx, subStyle)}
                        </span>
                        <MathText text={item.text} />
                      </div>
                      {item.marks && item.marks > 0 ? (
                        <span className="shrink-0 font-mono text-[0.84em] text-[#334155] tabular-nums">
                          {formatMarksBadge(item.marks, lang, useBrackets, useLocal)}
                        </span>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* CQ Sub-parts */}
          {q.kind === 'cq' && q.parts && q.parts.length > 0 && (
            <div className="mt-1.5 space-y-1 ps-5 text-[0.95em]">
              {q.parts.map((part) => {
                const partTarget: PreviewTarget = {
                  kind: 'cqPart',
                  questionId: q.id,
                  partId: part.id,
                };
                const isPartSelected = interactive && sameTarget(selectedTarget, partTarget);
                const isPartEditing = sameTarget(editingTarget, partTarget);
                return (
                  <div
                    key={part.id}
                    onClick={
                      interactive
                        ? (e) => {
                            e.stopPropagation();
                            onSelectTarget?.(partTarget);
                          }
                        : undefined
                    }
                    onDoubleClick={
                      canEdit
                        ? (e) => {
                            e.stopPropagation();
                            startInlineEdit(partTarget, part.text);
                          }
                        : undefined
                    }
                    className={`relative flex items-start justify-between gap-3 ${
                      interactive ? 'preview-editable px-1' : ''
                    } ${isPartSelected ? 'preview-selected' : ''}`}
                  >
                    <div className="min-w-0 flex-1">
                      <span className="me-1.5 font-semibold">({part.label})</span>
                      {isPartEditing ? (
                        <span
                          className="no-print inline-flex w-[calc(100%-2.5rem)] items-center gap-1 rounded border border-[#0F5E4D] bg-white p-0.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            ref={inlineInputRef as React.RefObject<HTMLInputElement>}
                            type="text"
                            dir={qIsRtl ? 'rtl' : 'ltr'}
                            value={draftValue}
                            onChange={(e) => setDraftValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                commitInlineEdit();
                              } else if (e.key === 'Escape') {
                                cancelInlineEdit();
                              }
                            }}
                            className="flex-1 rounded border border-[#CBD5E1] bg-white px-1.5 py-0.5 text-[0.94em] text-[#0F172A] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={commitInlineEdit}
                            aria-label="Save part"
                            className="rounded bg-[#0F5E4D] p-1 text-white"
                          >
                            <Check className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={cancelInlineEdit}
                            aria-label="Cancel"
                            className="rounded border border-[#CBD5E1] bg-white p-1 text-[#475569]"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ) : (
                        <MathText text={part.text || '...'} isRtlContext={qIsRtl} />
                      )}
                    </div>
                    <span dir="ltr" className="shrink-0 font-mono text-[0.86em] font-semibold text-[#1E293B] tabular-nums [unicode-bidi:isolate]">
                      {formatMarksBadge(part.marks, lang, useBrackets, useLocal)}
                    </span>
                    {isPartSelected && canEdit && !isPartEditing && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          startInlineEdit(partTarget, part.text);
                        }}
                        className="no-print preview-quick-bar absolute -top-6 end-0 z-20 inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-sans text-[10px] font-medium"
                      >
                        <Pencil className="h-2.5 w-2.5" />
                        {lang === 'bn' ? 'এডিট' : lang === 'ar' ? 'تعديل' : 'Edit'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Smart Box Grid (Play / Nursery / Class 1–2) */}
          {q.kind === 'grid' && (() => {
            const mode = q.gridMode || 'empty';
            const cols = Math.max(1, Math.min(10, q.gridCols || 5));
            const rows = Math.max(1, Math.min(6, q.gridRows || 1));
            const totalCells = cols * rows;
            const cells = q.gridCells || [];
            const effectiveCount =
              mode === 'fill' || mode === 'label-eq'
                ? Math.max(totalCells, cells.length)
                : totalCells;

            return (
              <div className="mt-2 ps-5">
                {mode === 'arrange' && q.gridArrangeText?.trim() && (
                  <div
                    dir="auto"
                    className="mb-1.5 text-center text-[1.15em] font-semibold tracking-wider text-[#0F172A]"
                  >
                    {q.gridArrangeText}
                  </div>
                )}
                <div
                  className="grid border-s border-t border-[#111827]"
                  style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
                >
                  {Array.from({ length: effectiveCount }).map((_, cIdx) => {
                    const content =
                      mode === 'empty' || mode === 'arrange' ? '' : cells[cIdx] ?? '';
                    return (
                      <div
                        key={cIdx}
                        dir="auto"
                        className={`flex min-h-[3.1rem] items-center border-b border-e border-[#111827] px-2 py-2 text-[1.1em] font-medium text-[#0F172A] ${
                          mode === 'label-eq' ? 'justify-start' : 'justify-center'
                        }`}
                      >
                        {content}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* Bordered Table (Matching / Info Table / Frequency Table) */}
          {q.kind === 'table' && (
            <div className="mt-2 ps-5">
              <table className="w-full border-collapse border border-[#1E293B] text-[0.92em]">
                {q.tableHeaders && q.tableHeaders.some((h) => h.trim()) && (
                  <thead>
                    <tr className="bg-[#F8FAFC]">
                      {q.tableHeaders.map((h, hIdx) => (
                        <th
                          key={hIdx}
                          className="border border-[#1E293B] px-2 py-1 text-center font-semibold text-[#0F172A]"
                        >
                          <MathText text={h} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                )}
                <tbody>
                  {(q.tableRows || []).map((row, rIdx) => (
                    <tr key={rIdx}>
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className={`border border-[#1E293B] ${
                            q.tableCompact ? 'px-1.5 py-0.5 text-center' : 'px-2 py-1.5'
                          }`}
                        >
                          <MathText text={cell} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Drawing / Coloring SVG Shapes */}
          {q.kind === 'drawing' && q.drawings && q.drawings.length > 0 && (
            <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-5 ps-5">
              {q.drawings.map((item, idx) => (
                <div key={item.id} className="break-inside-avoid">
                  <div className="flex items-start gap-2">
                    <span className="text-[0.92em] font-semibold">
                      {formatSubItemLabel(idx, subStyle)}
                    </span>
                    <div className="flex-1 text-center">
                      <DrawingShape shape={item.shape} className="mx-auto h-32 w-full max-w-[190px]" />
                      {item.caption && (
                        <p className="mt-1 text-[0.92em] font-medium text-[#111827]">
                          {item.caption}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Short answer lines (Write-on Worksheet / Kindergarten only) */}
          {settings.paperPurpose === 'write-on-sheet' && q.kind === 'short' && q.lines && q.lines > 0 && (
            <div className="mt-2 space-y-4 ps-5 pt-1">
              {Array.from({ length: Math.min(q.lines, 5) }).map((_, i) => (
                <div key={i} className="border-b border-[#94A3B8]" />
              ))}
            </div>
          )}

          {/* Legacy Writing / Tracing boxes */}
          {q.kind === 'writing' && (
            <div className="mt-2 ps-5">
              {Array.from({ length: Math.max(1, Math.min(4, q.boxRows || 2)) }).map((_, rIdx) => {
                const cols = Math.max(2, Math.min(8, q.boxCount || 6));
                const traceChars = (q.traceText || '').trim().split(/\s+/).filter(Boolean);
                return (
                  <div
                    key={rIdx}
                    className="mb-1.5 grid gap-1.5"
                    style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
                  >
                    {Array.from({ length: cols }).map((__, cIdx) => {
                      const ch = rIdx === 0 ? traceChars[cIdx] ?? '' : '';
                      return (
                        <div
                          key={cIdx}
                          className="flex h-11 items-center justify-center rounded-[2px] border border-[#1E293B] text-[1.25em] tracking-wider text-[#94A3B8]"
                        >
                          <span className="border-b border-dashed border-[#CBD5E1] px-1">{ch}</span>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}

          {showInlineAnswers && q.answerText && (q.kind === 'short' || q.kind === 'fill') && (
            <p className="mt-1 ps-5 text-[0.84em] font-medium text-[#0F5E4D]">
              ✓ <MathText text={q.answerText} />
            </p>
          )}
        </div>
      );
    });
  };

  const colRuleClass = settings.columnRule === false ? '' : 'paper-cols-rule';
  const renderSheetContent = () => (
    <>
      {headerNode}
      <div className={questionsOnlyTwoCols ? `paper-cols-2 ${colRuleClass}` : ''}>
        {paper.questions.length === 0 ? (
          <p className="py-12 text-center text-sm text-[#64748B]">
            {lang === 'bn'
              ? 'এখনো কোনো প্রশ্ন যোগ করা হয়নি।'
              : lang === 'ar'
              ? 'لم تتم إضافة أي أسئلة بعد.'
              : 'No questions added yet.'}
          </p>
        ) : (
          buildQuestionNodes()
        )}
      </div>
    </>
  );

  // Stats for answer key & marks table
  const kindStats = [
    'mcq',
    'group',
    'cq',
    'grid',
    'table',
    'drawing',
    'short',
    'fill',
    'writing',
  ]
    .map((k) => {
      const items = paper.questions.filter((q) => q.kind === k);
      const sum = items.reduce((s, q) => s + calculateQuestionMarks(q), 0);
      return { kind: k, count: items.length, sum };
    })
    .filter((row) => row.count > 0);

  let akIndex = 0;
  const mcqKeyEntries = paper.questions.flatMap((q) => {
    if (q.kind === 'section') {
      if (settings.restartNumbering) akIndex = 0;
      return [];
    }
    if (q.kind === 'passage') return [];
    akIndex += 1;
    if (q.kind !== 'mcq') return [];
    return [
      {
        num: formatQuestionNumber(akIndex - 1, settings.numberingStyle, useLocal),
        label: formatOptionLabel(q.answerIndex ?? 0, q.lang || lang),
        text: q.options?.[q.answerIndex ?? 0] ?? '',
      },
    ];
  });

  const twoUp = Boolean(settings.twoUpLandscape);
  const pageRule = twoUp
    ? `@media print { @page { size: A4 landscape; margin: 6mm; } }`
    : `@media print { @page { size: ${sizeMeta.width}mm ${sizeMeta.height}mm; margin: ${settings.marginMm}mm; } }`;

  return (
    <div className="print-only-container w-full">
      <style>{`${pageRule}\n.paper-cols-2:not(.paper-cols-rule) { column-rule: none !important; }`}</style>

      {twoUp ? (
        <div
          dir={isRtl ? 'rtl' : 'ltr'}
          onClick={interactive ? () => onSelectTarget?.(null) : undefined}
          className={`paper-sheet mx-auto ${fontClass}`}
          style={{
            width: compactScale ? '100%' : '285mm',
            maxWidth: '100%',
            padding: compactScale ? '14px' : '6mm',
            fontSize: `${Math.max(8.5, settings.fontSizePt - 1)}pt`,
          }}
        >
          <div className="grid grid-cols-2 divide-x divide-dashed divide-[#64748B]">
            <div className="pe-4">{renderSheetContent()}</div>
            <div className="ps-4">{renderSheetContent()}</div>
          </div>
        </div>
      ) : (
        <div
          dir={isRtl ? 'rtl' : 'ltr'}
          onClick={interactive ? () => onSelectTarget?.(null) : undefined}
          className={`paper-sheet mx-auto ${fontClass} ${
            wholePageTwoCols ? `paper-cols-2 ${colRuleClass}` : ''
          }`}
          style={{
            width: compactScale ? '100%' : `${sizeMeta.width}mm`,
            maxWidth: '100%',
            minHeight: compactScale ? 'auto' : `${sizeMeta.height}mm`,
            padding: compactScale ? '20px' : `${settings.marginMm}mm`,
            fontSize: `${settings.fontSizePt}pt`,
          }}
        >
          {renderSheetContent()}
        </div>
      )}

      {/* Optional Teacher Answer Key + Marks Distribution Page */}
      {includeAnswerKeyPage && (mcqKeyEntries.length > 0 || kindStats.length > 0) && (
        <div
          dir={isRtl ? 'rtl' : 'ltr'}
          className={`paper-sheet print-page-break mx-auto mt-6 ${fontClass}`}
          style={{
            width: compactScale ? '100%' : `${sizeMeta.width}mm`,
            maxWidth: '100%',
            padding: compactScale ? '20px' : `${settings.marginMm}mm`,
            fontSize: `${settings.fontSizePt}pt`,
          }}
        >
          <h2 className="border-b-2 border-[#1E293B] pb-2 text-center text-[1.25em] font-bold">
            {labels.answerKey}
          </h2>
          <p className="mt-1 text-center text-[0.88em] text-[#475569]">
            {paper.examTitle} · {paper.className} · {paper.subject}
          </p>

          {mcqKeyEntries.length > 0 && (
            <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-2 text-[0.92em] sm:grid-cols-3">
              {mcqKeyEntries.map((entry, idx) => (
                <div key={idx} className="border-b border-[#E2E8F0] pb-1">
                  <span className="font-bold">{entry.num}</span>{' '}
                  <span className="font-semibold text-[#0F5E4D]">{entry.label}</span>{' '}
                  <MathText text={entry.text} />
                </div>
              ))}
            </div>
          )}

          {kindStats.length > 0 && (
            <div className="mt-6">
              <h3 className="mb-2 text-[0.95em] font-bold">{labels.marksTable}</h3>
              <table className="w-full border-collapse text-[0.9em]">
                <thead>
                  <tr className="border-y border-[#334155] text-start">
                    <th className="py-1.5 text-start font-semibold">{labels.type}</th>
                    <th className="py-1.5 text-end font-semibold">{labels.count}</th>
                    <th className="py-1.5 text-end font-semibold">{labels.sum}</th>
                  </tr>
                </thead>
                <tbody>
                  {kindStats.map((row) => (
                    <tr key={row.kind} className="border-b border-[#E2E8F0]">
                      <td className="py-1.5">
                        {getKindLabel(row.kind as Parameters<typeof getKindLabel>[0], lang)}
                      </td>
                      <td dir="ltr" className="py-1.5 text-end font-mono tabular-nums">
                        {toLocalDigits(row.count, lang, useLocal)}
                      </td>
                      <td dir="ltr" className="py-1.5 text-end font-mono tabular-nums">
                        {toLocalDigits(row.sum, lang, useLocal)}
                      </td>
                    </tr>
                  ))}
                  <tr className="border-t-2 border-[#1E293B] font-bold">
                    <td className="py-1.5">{labels.sum}</td>
                    <td dir="ltr" className="py-1.5 text-end font-mono tabular-nums">
                      {toLocalDigits(
                        kindStats.reduce((s, r) => s + r.count, 0),
                        lang,
                        useLocal
                      )}
                    </td>
                    <td dir="ltr" className="py-1.5 text-end font-mono tabular-nums">
                      {toLocalDigits(totalMarks, lang, useLocal)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
