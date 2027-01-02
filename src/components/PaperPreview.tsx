import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  Bold,
  Check,
  Columns2,
  Copy,
  FilePlus2,
  GripVertical,
  Italic,
  ListChecks,
  Minus,
  Pencil,
  Plus,
  Trash2,
  Underline,
  X,
} from 'lucide-react';
import {
  PAPER_SIZES_MM,
  PreviewHeaderField,
  PreviewTarget,
  QuestionKind,
  QuestionPaper,
  SchoolProfile,
  TextAlignOption,
} from '../types';
import {
  createId,
  formatMarksBadge,
  formatOptionLabel,
  formatQuestionNumber,
  formatSubItemLabel,
  getKindLabel,
  resolveMcqCols,
  toLocalDigits,
} from '../utils/numbering';
import { calculatePaperTotalMarks, calculateQuestionMarks } from '../utils/storage';
import {
  executePaperCommand,
  getColumnFractions,
  resolvePaperLayout,
} from '../domain/paperLayout';
import {
  PaginatedPlacement,
  PaginatedSheet,
  paginateIndependentLayout,
  paginatePaperItems,
} from '../utils/paginatePaper';
import DrawingShape from './DrawingShape';
import MathText from './MathText';
import MoveQuestionSheet from './MoveQuestionSheet';

const MM_TO_PX = 96 / 25.4;
const COL_GAP_MM = 7;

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
  onInlineReorderQuestion?: (fromId: string, toId: string, position: 'before' | 'after') => void;
  onInlineDeleteQuestion?: (questionId: string) => void;
  onInlineAddQuestion?: (kind: QuestionKind) => void;
  onInlineInsertQuestionAt?: (index: number, kind: QuestionKind) => void;
  onInlineDuplicateQuestion?: (questionId: string) => void;
  onPageCountChange?: (pages: number) => void;
  onOpenSetupWizard?: () => void;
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

/** Prevent duplicate prefixes like "Class: Class 5" or "Subject: Subject English" */
function formatMetaLabel(label: string, value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const alreadyPrefixed = new RegExp(`^(?:${escaped}|class|grade|subject|শ্রেণি|শ্রেণী|বিষয়|বিষয়|الصف|المادة)\\s*[:：ঃ-]?\\s*`, 'i');
  if (alreadyPrefixed.test(trimmed)) {
    const rest = trimmed.replace(alreadyPrefixed, '').trim();
    return rest ? `${label}: ${rest}` : trimmed;
  }
  return `${label}: ${trimmed}`;
}

/** Render a crisp bordered Word Box / Preposition count box (matching Class 5-8 exam sheets) */
function renderWordBankBox(words: string[]) {
  const clean = words.map((w) => w.trim()).filter(Boolean);
  if (clean.length === 0) return null;
  const cols = clean.length <= 5 ? clean.length : clean.length <= 10 ? 5 : 6;
  return (
    <div
      className="mt-1.5 grid border-t border-s border-[#1E293B] bg-white text-center text-[0.88em] font-medium text-[#0F172A]"
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
    >
      {clean.map((word, idx) => (
        <div
          key={`${word}-${idx}`}
          className="border-e border-b border-[#1E293B] px-1.5 py-0.5 leading-snug"
        >
          {word}
        </div>
      ))}
    </div>
  );
}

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
  onInlineReorderQuestion,
  onInlineDeleteQuestion,
  onInlineAddQuestion,
  onInlineInsertQuestionAt,
  onInlineDuplicateQuestion,
  onPageCountChange,
  onOpenSetupWizard,
}: PaperPreviewProps) {
  const { settings } = paper;
  const lang = settings.paperLang;
  const isRtl = lang === 'ar';
  const lineHeightVal =
    typeof settings.lineSpacing === 'number' && Number.isFinite(settings.lineSpacing)
      ? Math.max(1.2, Math.min(2.6, settings.lineSpacing))
      : 1.72;
  const questionGapVal =
    typeof settings.questionGapPx === 'number' && Number.isFinite(settings.questionGapPx)
      ? Math.max(4, Math.min(48, settings.questionGapPx))
      : 16;
  const mcqRowGapPx = Math.max(4, Math.round(questionGapVal * 0.45));
  const cqPartGapPx = Math.max(3, Math.round(questionGapVal * 0.35));

  const [editingTarget, setEditingTarget] = useState<PreviewTarget | null>(null);
  const [draftValue, setDraftValue] = useState('');
  const [moveSheetQuestionId, setMoveSheetQuestionId] = useState<string | null>(null);
  const [oversizeCount, setOversizeCount] = useState(0);
  const inlineInputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: string; pos: 'before' | 'after' } | null>(null);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [insertSlotIndex, setInsertSlotIndex] = useState<number | null>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [measuredPages, setMeasuredPages] = useState<PaginatedSheet[] | null>(null);
  const lastStablePagesRef = useRef<PaginatedSheet[] | null>(null);

  useEffect(() => {
    if (editingTarget) {
      window.requestAnimationFrame(() => {
        inlineInputRef.current?.focus();
        inlineInputRef.current?.select();
      });
    }
  }, [editingTarget]);

  // Clear stale inline edit and drag state if the active paper changes underneath
  useEffect(() => {
    setEditingTarget(null);
    setDragId(null);
    setDropTarget(null);
    setAddMenuOpen(false);
    setInsertSlotIndex(null);
    lastStablePagesRef.current = null;
  }, [paper.id]);

  const canEdit = Boolean(interactive && onInlineUpdatePaper);
  const canDrag = Boolean(interactive && (onInlineReorderQuestion || onInlineUpdatePaper));

  const performReorder = (fromId: string, toId: string, pos: 'before' | 'after') => {
    if (!fromId || !toId || fromId === toId) return;
    const region = paper.layout?.regions?.[0];
    if (
      onInlineUpdatePaper &&
      region &&
      region.mode === 'independent' &&
      region.columns.length >= 2
    ) {
      const destCol = region.columns.find((c) => c.questionIds.includes(toId));
      if (destCol) {
        const res = executePaperCommand(paper, {
          type: 'question.move',
          questionIds: [fromId],
          regionId: region.id,
          columnId: destCol.id,
          ...(pos === 'before' ? { beforeId: toId } : { afterId: toId }),
        });
        if (res.ok && res.changed) {
          onInlineUpdatePaper(res.paper);
          return;
        }
      }
    }
    if (onInlineReorderQuestion) {
      onInlineReorderQuestion(fromId, toId, pos);
      return;
    }
    if (!onInlineUpdatePaper) return;
    const fromIdx = paper.questions.findIndex((item) => item.id === fromId);
    const toIdx = paper.questions.findIndex((item) => item.id === toId);
    if (fromIdx === -1 || toIdx === -1) return;
    const next = [...paper.questions];
    const [moved] = next.splice(fromIdx, 1);
    const adjustedTo = fromIdx < toIdx ? toIdx - 1 : toIdx;
    const insertIdx = pos === 'after' ? adjustedTo + 1 : adjustedTo;
    next.splice(Math.max(0, Math.min(next.length, insertIdx)), 0, moved);
    onInlineUpdatePaper({
      ...paper,
      updatedAt: new Date().toISOString(),
      questions: next,
    });
  };

  const getDragProps = (itemId: string, itemEditing: boolean) => {
    if (!canDrag || itemEditing) return {};
    return {
      draggable: true,
      onDragStart: (e: React.DragEvent<HTMLElement>) => {
        e.stopPropagation();
        setDragId(itemId);
        setDropTarget(null);
        e.dataTransfer.effectAllowed = 'move';
        try {
          e.dataTransfer.setData('text/plain', itemId);
        } catch {
          // Ignore browsers that block setData during synthetic tests
        }
      },
      onDragOver: (e: React.DragEvent<HTMLElement>) => {
        if (!dragId || dragId === itemId) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'move';
        const rect = e.currentTarget.getBoundingClientRect();
        const pos: 'before' | 'after' =
          e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
        if (dropTarget?.id !== itemId || dropTarget?.pos !== pos) {
          setDropTarget({ id: itemId, pos });
        }
      },
      onDrop: (e: React.DragEvent<HTMLElement>) => {
        if (!dragId) return;
        e.preventDefault();
        e.stopPropagation();
        const rect = e.currentTarget.getBoundingClientRect();
        const pos: 'before' | 'after' =
          e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
        const sourceId = dragId;
        setDragId(null);
        setDropTarget(null);
        if (sourceId !== itemId) {
          performReorder(sourceId, itemId, pos);
        }
      },
      onDragEnd: () => {
        setDragId(null);
        setDropTarget(null);
      },
    };
  };

  const getDragClasses = (itemId: string) => {
    const classes: string[] = [];
    if (dragId === itemId) classes.push('preview-dragging');
    if (dropTarget?.id === itemId) {
      classes.push(dropTarget.pos === 'before' ? 'preview-drop-before' : 'preview-drop-after');
    }
    return classes.join(' ');
  };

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

  const toggleQuestionTextFormat = (questionId: string, marker: '**' | '*' | '__') => {
    if (!onInlineUpdatePaper) return;
    onInlineUpdatePaper({
      ...paper,
      updatedAt: new Date().toISOString(),
      questions: paper.questions.map((q) => {
        if (q.id !== questionId || !q.text.trim()) return q;
        const trimmed = q.text.trim();
        const isWrapped =
          trimmed.startsWith(marker) &&
          trimmed.endsWith(marker) &&
          trimmed.length > marker.length * 2;
        const nextText = isWrapped
          ? trimmed.slice(marker.length, trimmed.length - marker.length)
          : `${marker}${trimmed}${marker}`;
        return { ...q, text: nextText };
      }),
    });
  };

  const cycleQuestionBreak = (questionId: string) => {
    if (!onInlineUpdatePaper) return;
    onInlineUpdatePaper({
      ...paper,
      updatedAt: new Date().toISOString(),
      questions: paper.questions.map((q) => {
        if (q.id !== questionId) return q;
        const cur = q.breakBefore || 'none';
        const next: 'none' | 'column' | 'page' =
          settings.columns === 2
            ? cur === 'none'
              ? 'column'
              : cur === 'column'
              ? 'page'
              : 'none'
            : cur === 'none'
            ? 'page'
            : 'none';
        return { ...q, breakBefore: next };
      }),
    });
  };

  const alignClassFor = (align?: TextAlignOption): string =>
    align === 'center'
      ? 'text-center'
      : align === 'end'
      ? 'text-end'
      : align === 'justify'
      ? 'text-justify'
      : 'text-start';

  const setQuestionAlign = (questionId: string, align: TextAlignOption) => {
    if (!onInlineUpdatePaper) return;
    onInlineUpdatePaper({
      ...paper,
      updatedAt: new Date().toISOString(),
      questions: paper.questions.map((q) => (q.id === questionId ? { ...q, align } : q)),
    });
  };

  const setQuestionLineAlign = (questionId: string, lineKey: string, align: TextAlignOption) => {
    if (!onInlineUpdatePaper) return;
    onInlineUpdatePaper({
      ...paper,
      updatedAt: new Date().toISOString(),
      questions: paper.questions.map((q) =>
        q.id === questionId
          ? { ...q, lineAligns: { ...(q.lineAligns ?? {}), [lineKey]: align } }
          : q
      ),
    });
  };

  const setHeaderAlign = (field: PreviewHeaderField, align: TextAlignOption) => {
    if (!onInlineUpdatePaper) return;
    onInlineUpdatePaper({
      ...paper,
      updatedAt: new Date().toISOString(),
      headerAligns: { ...(paper.headerAligns ?? {}), [field]: align },
    });
  };

  const renderAlignButtons = (
    current: TextAlignOption | undefined,
    onSelect: (next: TextAlignOption) => void
  ) => {
    const cur: TextAlignOption = current ?? 'start';
    const opts: Array<{ id: TextAlignOption; label: string; icon: React.ReactNode }> = [
      { id: 'start', label: lang === 'bn' ? 'বামে' : lang === 'ar' ? 'بداية' : 'Align left', icon: <AlignLeft className="h-3 w-3" /> },
      { id: 'center', label: lang === 'bn' ? 'মাঝে' : lang === 'ar' ? 'توسيط' : 'Align center', icon: <AlignCenter className="h-3 w-3" /> },
      { id: 'end', label: lang === 'bn' ? 'ডানে' : lang === 'ar' ? 'نهاية' : 'Align right', icon: <AlignRight className="h-3 w-3" /> },
      { id: 'justify', label: lang === 'bn' ? 'সমান্তরাল' : lang === 'ar' ? 'ضبط' : 'Justify', icon: <AlignJustify className="h-3 w-3" /> },
    ];
    return opts.map((opt) => (
      <button
        key={opt.id}
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(opt.id);
        }}
        title={opt.label}
        aria-label={opt.label}
        className={`rounded p-0.5 transition-colors ${
          cur === opt.id
            ? 'bg-[#0F5E4D] text-white'
            : 'text-[#334155] hover:bg-[#F1F5F9]'
        }`}
      >
        {opt.icon}
      </button>
    ));
  };

  const renderLineAlignBar = (
    current: TextAlignOption | undefined,
    onSelect: (next: TextAlignOption) => void
  ) => (
    <div
      className="no-print paper-line-align-bar"
      onClick={(e) => e.stopPropagation()}
      role="toolbar"
      aria-label={tAlign}
    >
      {renderAlignButtons(current, onSelect)}
    </div>
  );

  const duplicateQuestionInline = (questionId: string) => {
    if (onInlineDuplicateQuestion) {
      onInlineDuplicateQuestion(questionId);
      return;
    }
    if (!onInlineUpdatePaper) return;
    const idx = paper.questions.findIndex((item) => item.id === questionId);
    if (idx === -1) return;
    const orig = paper.questions[idx];
    const cloned = {
      ...orig,
      id: createId('q'),
      parts: orig.parts?.map((p) => ({ ...p, id: createId('p') })),
      subItems: orig.subItems?.map((si) => ({ ...si, id: createId('si') })),
      drawings: orig.drawings?.map((d) => ({ ...d, id: createId('drw') })),
    };
    const next = [...paper.questions];
    next.splice(idx + 1, 0, cloned);
    onInlineUpdatePaper({
      ...paper,
      updatedAt: new Date().toISOString(),
      questions: next,
    });
  };

  const insertQuestionInlineAt = (index: number, kind: QuestionKind) => {
    if (onInlineInsertQuestionAt) {
      onInlineInsertQuestionAt(index, kind);
    } else if (onInlineAddQuestion) {
      onInlineAddQuestion(kind);
    }
    setInsertSlotIndex(null);
    setAddMenuOpen(false);
  };

  const tEdit = lang === 'bn' ? 'এডিট' : lang === 'ar' ? 'تعديل' : 'Edit';
  const tSave = lang === 'bn' ? 'সেভ' : lang === 'ar' ? 'حفظ' : 'Save';
  const tCancel = lang === 'bn' ? 'বাতিল' : lang === 'ar' ? 'إلغاء' : 'Cancel';
  const tClickHint =
    lang === 'bn'
      ? 'ক্লিক করে ফোকাস · ডাবল ক্লিকে এখানেই এডিট'
      : lang === 'ar'
      ? 'انقر للتركيز · انقر مرتين للتعديل هنا'
      : 'Click to focus · Double-click to edit here';
  const tColBreak = lang === 'bn' ? 'নতুন কলাম' : lang === 'ar' ? 'عمود جديد' : 'Column break';
  const tPageBreak = lang === 'bn' ? 'নতুন পৃষ্ঠা' : lang === 'ar' ? 'صفحة جديدة' : 'Page break';
  const tDuplicate = lang === 'bn' ? 'কপি' : lang === 'ar' ? 'تكرار' : 'Duplicate';
  const tAlign = lang === 'bn' ? 'অ্যালাইন' : lang === 'ar' ? 'محاذاة' : 'Align';
  const tAddHere = lang === 'bn' ? 'এখানে প্রশ্ন যোগ করুন' : lang === 'ar' ? 'أضف سؤالاً هنا' : 'Add question here';

  const headerInteractiveProps = (field: PreviewHeaderField, rawValue: string) => {
    if (!interactive) return {};
    const target: PreviewTarget = { kind: 'header', field };
    const selected = sameTarget(selectedTarget, target);
    return {
      className: `preview-editable ${selected ? 'preview-selected' : ''} relative inline-block`,
      title: tClickHint,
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
            aria-label={tSave}
            className="rounded bg-[#0F5E4D] p-1 text-white hover:bg-[#0B473A]"
          >
            <Check className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={cancelInlineEdit}
            aria-label={tCancel}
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
            aria-label={tEdit}
            title={tEdit}
            className="no-print preview-quick-bar absolute -top-6 start-0 z-20 inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 font-sans text-[10px] font-semibold leading-none"
          >
            <Pencil className="h-2.5 w-2.5" />
            {tEdit}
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
          <div className={`w-full text-center ${settings.showLogo && schoolProfile.logoDataUrl ? 'px-16' : 'px-2'}`}>
            {paper.schoolName.trim() && (
              <div className={`preview-line-host ${alignClassFor(paper.headerAligns?.schoolName ?? 'center')}`}>
                {canEdit && renderLineAlignBar(paper.headerAligns?.schoolName ?? 'center', (a) => setHeaderAlign('schoolName', a))}
                <h1 className="text-[1.45em] font-bold leading-snug text-[#0F172A]">
                  {renderHeaderField('schoolName', paper.schoolName, paper.schoolName)}
                </h1>
              </div>
            )}
            {paper.schoolNameAlt?.trim() && (
              <div className={`preview-line-host ${alignClassFor(paper.headerAligns?.schoolNameAlt ?? 'center')}`}>
                {canEdit && renderLineAlignBar(paper.headerAligns?.schoolNameAlt ?? 'center', (a) => setHeaderAlign('schoolNameAlt', a))}
                <p
                  dir="auto"
                  className="mt-0.5 text-[1.08em] font-semibold leading-snug text-[#0F172A]"
                >
                  {renderHeaderField('schoolNameAlt', paper.schoolNameAlt, paper.schoolNameAlt, 'auto')}
                </p>
              </div>
            )}
            {paper.schoolAddress.trim() && (
              <div className={`preview-line-host ${alignClassFor(paper.headerAligns?.schoolAddress ?? 'center')}`}>
                {canEdit && renderLineAlignBar(paper.headerAligns?.schoolAddress ?? 'center', (a) => setHeaderAlign('schoolAddress', a))}
                <p className="text-[0.82em] text-[#334155]">
                  {renderHeaderField('schoolAddress', paper.schoolAddress, paper.schoolAddress)}
                </p>
              </div>
            )}
            {paper.examTitle.trim() && (
              <div className={`preview-line-host ${alignClassFor(paper.headerAligns?.examTitle ?? 'center')}`}>
                {canEdit && renderLineAlignBar(paper.headerAligns?.examTitle ?? 'center', (a) => setHeaderAlign('examTitle', a))}
                <p className="mt-0.5 text-[0.98em] font-semibold text-[#0F172A]">
                  {renderHeaderField('examTitle', paper.examTitle, paper.examTitle)}
                </p>
              </div>
            )}
            {paper.className.trim() && (
              <div className={`preview-line-host ${alignClassFor(paper.headerAligns?.className ?? 'center')}`}>
                {canEdit && renderLineAlignBar(paper.headerAligns?.className ?? 'center', (a) => setHeaderAlign('className', a))}
                <p className="text-[0.92em] text-[#111827]">
                  {renderHeaderField(
                    'className',
                    paper.className,
                    <>{formatMetaLabel(labels.cls, paper.className)}</>
                  )}
                </p>
              </div>
            )}
            {paper.subject.trim() && (
              <div className={`preview-line-host ${alignClassFor(paper.headerAligns?.subject ?? 'center')}`}>
                {canEdit && renderLineAlignBar(paper.headerAligns?.subject ?? 'center', (a) => setHeaderAlign('subject', a))}
                <p className="text-[0.92em] text-[#111827]">
                  {renderHeaderField(
                    'subject',
                    paper.subject,
                    <>{formatMetaLabel(labels.subject, paper.subject)}</>
                  )}
                </p>
              </div>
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
          <div className={`preview-line-host mt-2 ${alignClassFor(paper.headerAligns?.instructions ?? 'start')}`}>
            {canEdit && renderLineAlignBar(paper.headerAligns?.instructions ?? 'start', (a) => setHeaderAlign('instructions', a))}
            <p className="text-[0.84em] italic text-[#334155]">
              {renderHeaderField('instructions', paper.instructions, paper.instructions)}
            </p>
          </div>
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
          <div className={settings.headerTemplate === 'minimal' ? 'min-w-0 flex-1 w-full text-start' : 'min-w-0 flex-1 w-full text-center'}>
            {paper.schoolName.trim() && (
              <div className={`preview-line-host ${alignClassFor(paper.headerAligns?.schoolName ?? (settings.headerTemplate === 'minimal' ? 'start' : 'center'))}`}>
                {canEdit && renderLineAlignBar(paper.headerAligns?.schoolName ?? (settings.headerTemplate === 'minimal' ? 'start' : 'center'), (a) => setHeaderAlign('schoolName', a))}
                <h1 className="text-[1.4em] font-bold leading-tight text-[#0F172A]">
                  {renderHeaderField('schoolName', paper.schoolName, paper.schoolName)}
                </h1>
              </div>
            )}
            {paper.schoolNameAlt?.trim() && (
              <div className={`preview-line-host ${alignClassFor(paper.headerAligns?.schoolNameAlt ?? (settings.headerTemplate === 'minimal' ? 'start' : 'center'))}`}>
                {canEdit && renderLineAlignBar(paper.headerAligns?.schoolNameAlt ?? (settings.headerTemplate === 'minimal' ? 'start' : 'center'), (a) => setHeaderAlign('schoolNameAlt', a))}
                <p dir="auto" className="mt-0.5 text-[1em] font-semibold text-[#1E293B]">
                  {renderHeaderField('schoolNameAlt', paper.schoolNameAlt, paper.schoolNameAlt, 'auto')}
                </p>
              </div>
            )}
            {paper.schoolAddress.trim() && (
              <div className={`preview-line-host ${alignClassFor(paper.headerAligns?.schoolAddress ?? (settings.headerTemplate === 'minimal' ? 'start' : 'center'))}`}>
                {canEdit && renderLineAlignBar(paper.headerAligns?.schoolAddress ?? (settings.headerTemplate === 'minimal' ? 'start' : 'center'), (a) => setHeaderAlign('schoolAddress', a))}
                <p className="mt-0.5 text-[0.86em] text-[#334155]">
                  {renderHeaderField('schoolAddress', paper.schoolAddress, paper.schoolAddress)}
                </p>
              </div>
            )}
            {paper.examTitle.trim() && (
              <div className={`preview-line-host ${alignClassFor(paper.headerAligns?.examTitle ?? (settings.headerTemplate === 'minimal' ? 'start' : 'center'))}`}>
                {canEdit && renderLineAlignBar(paper.headerAligns?.examTitle ?? (settings.headerTemplate === 'minimal' ? 'start' : 'center'), (a) => setHeaderAlign('examTitle', a))}
                <p className="mt-1 text-[1.05em] font-semibold text-[#0F172A]">
                  {renderHeaderField('examTitle', paper.examTitle, paper.examTitle)}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Exam Meta Bar */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-[#94A3B8] pt-2 text-[0.9em] font-medium text-[#111827]">
          {paper.className &&
            renderHeaderField(
              'className',
              paper.className,
              <span>{formatMetaLabel(labels.cls, paper.className)}</span>
            )}
          {paper.subject &&
            renderHeaderField(
              'subject',
              paper.subject,
              <span>{formatMetaLabel(labels.subject, paper.subject)}</span>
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
          <div className={`preview-line-host mt-2 ${alignClassFor(paper.headerAligns?.instructions ?? 'start')}`}>
            {canEdit && renderLineAlignBar(paper.headerAligns?.instructions ?? 'start', (a) => setHeaderAlign('instructions', a))}
            <p className="text-[0.85em] italic text-[#334155]">
              {renderHeaderField('instructions', paper.instructions, paper.instructions)}
            </p>
          </div>
        )}
      </div>
    );

  // Precompute sequential question numbers once so discrete pages/columns keep exact numbering
  const questionNumberMap = useMemo(() => {
    const map = new Map<string, number>();
    let qCounter = 0;
    for (const q of paper.questions) {
      if (q.kind === 'section') {
        if (settings.restartNumbering) qCounter = 0;
        continue;
      }
      if (q.kind === 'passage') continue;
      qCounter += 1;
      map.set(q.id, qCounter);
    }
    return map;
  }, [paper.questions, settings.restartNumbering]);

  const questionIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    paper.questions.forEach((q, idx) => map.set(q.id, idx));
    return map;
  }, [paper.questions]);

  const renderBreakBadge = (breakBefore?: 'none' | 'column' | 'page', isInteractive?: boolean) => {
    if (!isInteractive || !breakBefore || breakBefore === 'none') return null;
    return (
      <div className="no-print paper-break-indicator mb-1 flex items-center gap-1.5 font-sans text-[9.5px] font-semibold uppercase tracking-wide text-[#0F5E4D]">
        <span className="flex-1 border-t border-dashed border-[#0F5E4D]/45" />
        <span className="rounded bg-[#F0FDF9] px-1.5 py-0.5 border border-[#0F5E4D]/30">
          {breakBefore === 'page' ? tPageBreak : tColBreak}
        </span>
        <span className="flex-1 border-t border-dashed border-[#0F5E4D]/45" />
      </div>
    );
  };

  // Render a single question/section/passage block (or split slice of a tall group)
  const renderQuestionItem = (
    qId: string,
    measureOnly = false,
    placement?: PaginatedPlacement
  ) => {
    const q = paper.questions.find((item) => item.id === qId);
    if (!q) return null;
    const isInteractive = interactive && !measureOnly;
    const isCanEdit = canEdit && !measureOnly;
    const isCanDrag = canDrag && !measureOnly;
    const qIdx = questionIndexMap.get(q.id) ?? -1;
    const alignClass = alignClassFor(q.align);
    const isContinuation = Boolean(placement?.isContinuation);
    const sliceKey = placement?.subRange ? `${q.id}:${placement.subRange.start}-${placement.subRange.end}` : q.id;

    if (q.kind === 'section') {
      const secAlign: TextAlignOption = q.align ?? 'center';
      const secAlignClass = alignClassFor(secAlign);
      const secTarget: PreviewTarget = { kind: 'section', questionId: q.id };
      const isSecSelected = isInteractive && sameTarget(selectedTarget, secTarget);
      const isSecEditing = !measureOnly && sameTarget(editingTarget, secTarget);
      return (
        <div
          key={q.id}
          {...(isInteractive ? getDragProps(q.id, isSecEditing) : {})}
          onClick={
            isInteractive
              ? (e) => {
                  e.stopPropagation();
                  onSelectTarget?.(secTarget);
                }
              : undefined
          }
          onDoubleClick={
            isCanEdit
              ? (e) => {
                  e.stopPropagation();
                  startInlineEdit(secTarget, q.text);
                }
              : undefined
          }
          className={`paper-section-head preview-line-host relative pb-1.5 pt-4 border-b border-[#475569] mb-3 first:pt-0 ${secAlignClass} ${
            interactive ? 'preview-editable preview-hover-host' : ''
          } ${isSecSelected ? 'preview-selected' : ''} ${isInteractive ? getDragClasses(q.id) : ''}`}
        >
          {isCanEdit && !isSecEditing && renderLineAlignBar(secAlign, (a) => setQuestionAlign(q.id, a))}
          {renderBreakBadge(q.breakBefore, isCanEdit)}
          {isCanDrag && !isSecEditing && (
            <span
              className="no-print preview-drag-handle absolute -start-4 top-3 inline-flex items-center justify-center rounded p-0.5 text-[#64748B] hover:text-[#0F5E4D]"
              title={
                lang === 'bn'
                  ? 'টেনে সরান'
                  : lang === 'ar'
                  ? 'اسحب لإعادة الترتيب'
                  : 'Drag to reorder'
              }
              aria-hidden="true"
            >
              <GripVertical className="h-3.5 w-3.5" />
            </span>
          )}
          {isCanEdit && !isSecEditing && (
            <div
              className="no-print preview-quick-bar preview-hover-bar absolute -top-6 end-0 z-40 inline-flex items-center gap-0.5 rounded-md px-1 py-0.5 font-sans text-[10px] font-medium"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => startInlineEdit(secTarget, q.text)}
                className="inline-flex items-center gap-1 rounded px-1 py-0.5 hover:bg-[#F1F5F9]"
              >
                <Pencil className="h-2.5 w-2.5" />
                {tEdit}
              </button>
              <div className="inline-flex items-center border-x border-[#CBD5E1] px-0.5">
                {renderAlignButtons(secAlign, (a) => setQuestionAlign(q.id, a))}
              </div>
              <button
                type="button"
                onClick={() => cycleQuestionBreak(q.id)}
                title={q.breakBefore === 'column' ? tColBreak : q.breakBefore === 'page' ? tPageBreak : (settings.columns === 2 ? tColBreak : tPageBreak)}
                aria-label={settings.columns === 2 ? tColBreak : tPageBreak}
                className={`rounded p-0.5 ${
                  q.breakBefore && q.breakBefore !== 'none'
                    ? 'bg-[#0F5E4D] text-white'
                    : 'hover:bg-[#F1F5F9]'
                }`}
              >
                {q.breakBefore === 'page' ? (
                  <FilePlus2 className="h-2.5 w-2.5" />
                ) : (
                  <Columns2 className="h-2.5 w-2.5" />
                )}
              </button>
              {onInlineMoveQuestion && (
                <>
                  <button
                    type="button"
                    disabled={qIdx <= 0}
                    onClick={() => onInlineMoveQuestion(q.id, -1)}
                    aria-label={lang === 'bn' ? 'উপরে নিন' : lang === 'ar' ? 'تحريك لأعلى' : 'Move up'}
                    className="rounded p-0.5 hover:bg-[#F1F5F9] disabled:opacity-30"
                  >
                    <ArrowUp className="h-2.5 w-2.5" />
                  </button>
                  <button
                    type="button"
                    disabled={qIdx < 0 || qIdx >= paper.questions.length - 1}
                    onClick={() => onInlineMoveQuestion(q.id, 1)}
                    aria-label={lang === 'bn' ? 'নিচে নিন' : lang === 'ar' ? 'تحريك لأسفل' : 'Move down'}
                    className="rounded p-0.5 hover:bg-[#F1F5F9] disabled:opacity-30"
                  >
                    <ArrowDown className="h-2.5 w-2.5" />
                  </button>
                </>
              )}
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
            <div
              className={`w-full ${
                secAlign === 'center'
                  ? 'flex flex-col items-center gap-0.5 text-center'
                  : secAlign === 'end'
                  ? 'flex flex-col items-end gap-0.5 text-end'
                  : secAlign === 'justify'
                  ? 'flex flex-col items-stretch gap-0.5 text-justify'
                  : 'flex flex-wrap items-baseline justify-between gap-2 text-start'
              }`}
            >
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
                <h2 className="text-[1.06em] font-bold text-[#0F172A]">{q.text}</h2>
              )}
              {q.subtitle && !isSecEditing && (
                <span className="text-[0.85em] italic text-[#334155]">{q.subtitle}</span>
              )}
            </div>
          </div>
        );
      }

      if (q.kind === 'passage') {
        const passageTarget: PreviewTarget = { kind: 'question', questionId: q.id };
        const isPassageSelected = isInteractive && sameTarget(selectedTarget, passageTarget);
        return (
          <div
            key={q.id}
            {...(isInteractive ? getDragProps(q.id, false) : {})}
            onClick={
              isInteractive
                ? (e) => {
                    e.stopPropagation();
                    onSelectTarget?.(passageTarget);
                  }
                : undefined
            }
            style={{ lineHeight: lineHeightVal, paddingBottom: `${questionGapVal}px` }}
            className={`paper-q-item relative text-[1em] ${alignClass} ${
              interactive ? 'preview-editable preview-hover-host px-1 py-0.5' : ''
            } ${isPassageSelected ? 'preview-selected' : ''} ${isInteractive ? getDragClasses(q.id) : ''}`}
          >
            {renderBreakBadge(q.breakBefore, isCanEdit)}
            {isCanDrag && (
              <span
                className="no-print preview-drag-handle absolute -start-4 top-1 inline-flex items-center justify-center rounded p-0.5 text-[#64748B] hover:text-[#0F5E4D]"
                title={
                  lang === 'bn'
                    ? 'টেনে সরান'
                    : lang === 'ar'
                    ? 'اسحب لإعادة الترتيب'
                    : 'Drag to reorder'
                }
                aria-hidden="true"
              >
                <GripVertical className="h-3.5 w-3.5" />
              </span>
            )}
            {isCanEdit && (
              <div
                className="no-print preview-quick-bar preview-hover-bar absolute -top-6 end-0 z-30 inline-flex items-center gap-0.5 rounded-md px-1 py-0.5 font-sans text-[10px] font-medium"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => cycleQuestionBreak(q.id)}
                  title={q.breakBefore === 'page' ? tPageBreak : tColBreak}
                  className={`rounded p-0.5 ${
                    q.breakBefore && q.breakBefore !== 'none'
                      ? 'bg-[#0F5E4D] text-white'
                      : 'hover:bg-[#F1F5F9]'
                  }`}
                >
                  {q.breakBefore === 'page' ? (
                    <FilePlus2 className="h-2.5 w-2.5" />
                  ) : (
                    <Columns2 className="h-2.5 w-2.5" />
                  )}
                </button>
                {onInlineDeleteQuestion && (
                  <button
                    type="button"
                    onClick={() => onInlineDeleteQuestion(q.id)}
                    aria-label="Delete passage"
                    className="rounded p-0.5 text-[#B91C1C] hover:bg-[#FEF2F2]"
                  >
                    <Trash2 className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>
            )}
            {q.passageTitle?.trim() && (
              <div className={`preview-line-host mb-1 ${alignClassFor(q.lineAligns?.passageTitle ?? 'center')}`}>
                {isCanEdit && renderLineAlignBar(q.lineAligns?.passageTitle ?? 'center', (a) => setQuestionLineAlign(q.id, 'passageTitle', a))}
                <h3 className="text-[1.02em] font-bold text-[#0F172A]">
                  {q.passageTitle}
                </h3>
              </div>
            )}
            {q.text.trim() && (
              <div className={`preview-line-host mb-1 ${alignClassFor(q.lineAligns?.passagePrompt ?? q.align ?? 'start')}`}>
                {isCanEdit && renderLineAlignBar(q.lineAligns?.passagePrompt ?? q.align ?? 'start', (a) => setQuestionLineAlign(q.id, 'passagePrompt', a))}
                <p className="text-[0.96em] font-semibold text-[#0F172A]">
                  <MathText text={q.text} />
                </p>
              </div>
            )}
            {q.passageBody?.trim() && (
              <div className={`preview-line-host whitespace-pre-line rounded-[2px] border border-[#CBD5E1] px-3 py-2 text-[0.93em] leading-relaxed text-[#111827] ${alignClassFor(q.lineAligns?.passageBody ?? q.align ?? 'start')}`}>
                {isCanEdit && renderLineAlignBar(q.lineAligns?.passageBody ?? q.align ?? 'start', (a) => setQuestionLineAlign(q.id, 'passageBody', a))}
                <MathText text={q.passageBody} />
              </div>
            )}
          </div>
        );
      }

      const qCounter = questionNumberMap.get(q.id) ?? 1;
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
      const isQSelected = isInteractive && sameTarget(selectedTarget, qTarget);
      const isQEditing = !measureOnly && sameTarget(editingTarget, qTarget);

      return (
        <div
          key={sliceKey}
          dir={qIsRtl ? 'rtl' : 'ltr'}
          {...(isInteractive ? getDragProps(q.id, isQEditing) : {})}
          onClick={
            isInteractive
              ? (e) => {
                  e.stopPropagation();
                  onSelectTarget?.(qTarget);
                }
              : undefined
          }
          onDoubleClick={
            isCanEdit
              ? (e) => {
                  e.stopPropagation();
                  startInlineEdit(qTarget, q.text);
                }
              : undefined
          }
          style={{ lineHeight: lineHeightVal, paddingBottom: `${questionGapVal}px` }}
          className={`paper-q-item relative text-[1em] ${alignClass} ${qFontClass} ${
            interactive ? 'preview-editable preview-hover-host px-1 py-0.5' : ''
          } ${isQSelected ? 'preview-selected' : ''} ${isInteractive ? getDragClasses(q.id) : ''}`}
        >
          {renderBreakBadge(q.breakBefore, isCanEdit)}
          {isCanDrag && !isQEditing && (
            <span
              className="no-print preview-drag-handle absolute -start-4 top-1 inline-flex items-center justify-center rounded p-0.5 text-[#64748B] hover:text-[#0F5E4D]"
              title={
                lang === 'bn'
                  ? 'টেনে সরান'
                  : lang === 'ar'
                  ? 'اسحب لإعادة الترتيب'
                  : 'Drag to reorder'
              }
              aria-hidden="true"
            >
              <GripVertical className="h-3.5 w-3.5" />
            </span>
          )}
          {/* Word-style floating mini toolbar on hover or selection */}
          {isCanEdit && !isQEditing && (
            <div
              className="no-print preview-quick-bar preview-hover-bar absolute -top-7 end-0 z-30 inline-flex items-center gap-0.5 rounded-md px-1 py-0.5 font-sans text-[10.5px] font-medium"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => startInlineEdit(qTarget, q.text)}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-[#F1F5F9]"
                title={tEdit}
              >
                <Pencil className="h-2.5 w-2.5" />
                {tEdit}
              </button>
              <div className="mx-0.5 inline-flex items-center border-x border-[#CBD5E1] px-0.5">
                <button
                  type="button"
                  onClick={() => toggleQuestionTextFormat(q.id, '**')}
                  title={lang === 'bn' ? 'মোটা (Bold)' : lang === 'ar' ? 'عريض' : 'Bold'}
                  aria-label="Bold"
                  className="rounded p-0.5 hover:bg-[#F1F5F9]"
                >
                  <Bold className="h-2.5 w-2.5" />
                </button>
                <button
                  type="button"
                  onClick={() => toggleQuestionTextFormat(q.id, '*')}
                  title={lang === 'bn' ? 'বাঁকা (Italic)' : lang === 'ar' ? 'مائل' : 'Italic'}
                  aria-label="Italic"
                  className="rounded p-0.5 hover:bg-[#F1F5F9]"
                >
                  <Italic className="h-2.5 w-2.5" />
                </button>
                <button
                  type="button"
                  onClick={() => toggleQuestionTextFormat(q.id, '__')}
                  title={lang === 'bn' ? 'নিচে দাগ' : lang === 'ar' ? 'تسطير' : 'Underline'}
                  aria-label="Underline"
                  className="rounded p-0.5 hover:bg-[#F1F5F9]"
                >
                  <Underline className="h-2.5 w-2.5" />
                </button>
              </div>
              <div className="me-0.5 inline-flex items-center border-e border-[#CBD5E1] pe-0.5">
                {renderAlignButtons(q.align, (a) => setQuestionAlign(q.id, a))}
              </div>
              {q.kind !== 'cq' && (
                <div className="me-0.5 inline-flex items-center border-e border-[#CBD5E1] pe-0.5">
                  <button
                    type="button"
                    onClick={() => adjustQuestionMarks(q.id, -1)}
                    aria-label={lang === 'bn' ? 'নম্বর কমান' : lang === 'ar' ? 'إنقاص الدرجة' : 'Decrease marks'}
                    className="rounded p-0.5 hover:bg-[#F1F5F9]"
                  >
                    <Minus className="h-2.5 w-2.5" />
                  </button>
                  <span className="px-1 font-mono text-[10px] tabular-nums">{qMarks}</span>
                  <button
                    type="button"
                    onClick={() => adjustQuestionMarks(q.id, 1)}
                    aria-label={lang === 'bn' ? 'নম্বর বাড়ান' : lang === 'ar' ? 'زيادة الدرجة' : 'Increase marks'}
                    className="rounded p-0.5 hover:bg-[#F1F5F9]"
                  >
                    <Plus className="h-2.5 w-2.5" />
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() => cycleQuestionBreak(q.id)}
                title={
                  q.breakBefore === 'column'
                    ? `${tColBreak} ✓`
                    : q.breakBefore === 'page'
                    ? `${tPageBreak} ✓`
                    : settings.columns === 2
                    ? tColBreak
                    : tPageBreak
                }
                aria-label={settings.columns === 2 ? tColBreak : tPageBreak}
                className={`rounded p-0.5 ${
                  q.breakBefore && q.breakBefore !== 'none'
                    ? 'bg-[#0F5E4D] text-white'
                    : 'hover:bg-[#F1F5F9]'
                }`}
              >
                {q.breakBefore === 'page' ? (
                  <FilePlus2 className="h-2.5 w-2.5" />
                ) : (
                  <Columns2 className="h-2.5 w-2.5" />
                )}
              </button>
              {settings.columns === 2 && (
                <button
                  type="button"
                  onClick={() => setMoveSheetQuestionId(q.id)}
                  title={
                    lang === 'bn'
                      ? 'অন্য কলামে নিন'
                      : lang === 'ar'
                      ? 'نقل إلى عمود'
                      : 'Move to column'
                  }
                  aria-label={
                    lang === 'bn'
                      ? 'অন্য কলামে নিন'
                      : lang === 'ar'
                      ? 'نقل إلى عمود'
                      : 'Move to column'
                  }
                  className="rounded p-0.5 hover:bg-[#F0FDF9] hover:text-[#0F5E4D]"
                >
                  <ArrowRightLeft className="h-2.5 w-2.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => duplicateQuestionInline(q.id)}
                title={tDuplicate}
                aria-label={tDuplicate}
                className="rounded p-0.5 hover:bg-[#F1F5F9]"
              >
                <Copy className="h-2.5 w-2.5" />
              </button>
              {onInlineMoveQuestion && (
                <>
                  <button
                    type="button"
                    disabled={qIdx <= 0}
                    onClick={() => onInlineMoveQuestion(q.id, -1)}
                    aria-label={lang === 'bn' ? 'উপরে নিন' : lang === 'ar' ? 'تحريك لأعلى' : 'Move up'}
                    className="rounded p-0.5 hover:bg-[#F1F5F9] disabled:opacity-30"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    disabled={qIdx < 0 || qIdx >= paper.questions.length - 1}
                    onClick={() => onInlineMoveQuestion(q.id, 1)}
                    aria-label={lang === 'bn' ? 'নিচে নিন' : lang === 'ar' ? 'تحريك لأسفل' : 'Move down'}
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
                  aria-label={lang === 'bn' ? 'মুছে ফেলুন' : lang === 'ar' ? 'حذف' : 'Delete question'}
                  className="rounded p-0.5 text-[#B91C1C] hover:bg-[#FEF2F2]"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          )}

          {/* MCQ optional stem above the question number */}
          {q.kind === 'mcq' && q.stem?.trim() && (
            <div className="mb-2 rounded-[2px] border border-[#CBD5E1] bg-[#FAFAFA] px-2.5 py-1.5 text-[0.93em] leading-[1.68] text-[#111827]">
              <MathText text={q.stem} />
            </div>
          )}

          {/* Main prompt + right-aligned marks */}
          <div className={`preview-line-host flex items-start justify-between gap-2 ${alignClass}`}>
            {isCanEdit && !isQEditing && renderLineAlignBar(q.align ?? 'start', (a) => setQuestionAlign(q.id, a))}
            <div className="min-w-0 flex-1 break-words">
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

          {/* Optional bordered Word Box / Preposition Count Box */}
          {Array.isArray(q.wordBank) && q.wordBank.length > 0 && renderWordBankBox(q.wordBank)}

          {/* MCQ Multi-statement i), ii), iii) */}
          {q.kind === 'mcq' && q.statements && q.statements.length > 0 && (
            <div className="mt-1.5 ps-5 text-[0.93em] text-[#111827]">
              <div className="space-y-1">
                {q.statements.map((st, sIdx) => (
                  <div key={sIdx}>
                    <span className="me-1.5 font-medium">{ROMAN_LOWER[sIdx] ?? sIdx + 1})</span>
                    <MathText text={st} />
                  </div>
                ))}
              </div>
              {q.statementPrompt?.trim() && (
                <div className="mt-1 font-medium">{q.statementPrompt}</div>
              )}
            </div>
          )}

          {/* MCQ Options */}
          {q.kind === 'mcq' && q.options && q.options.length > 0 && (
            <div
              style={{ rowGap: `${mcqRowGapPx}px`, marginTop: `${mcqRowGapPx}px` }}
              className={`grid gap-x-5 ps-5 text-[0.94em] ${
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

          {/* Group / Sub-item List (supports Word-like column/page splitting + per-line hover alignment) */}
          {q.kind === 'group' && (() => {
            const allSubs = q.subItems ?? [];
            const startIdx = placement?.subRange?.start ?? 0;
            const endIdx = placement?.subRange?.end ?? allSubs.length;
            const visibleSubs = allSubs.slice(startIdx, endIdx);
            return (
              <div className="mt-2 ps-5">
                {isContinuation && (
                  <div className="mb-1 text-[0.78em] italic text-[#64748B]">
                    {lang === 'bn'
                      ? `(${numLabel} নং প্রশ্নের বাকি অংশ)`
                      : lang === 'ar'
                      ? `(تكملة السؤال ${numLabel})`
                      : `(cont. ${numLabel})`}
                  </div>
                )}
                {!isContinuation && q.wordList?.trim() && (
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
                {visibleSubs.length > 0 && (
                  <div
                    className={`grid gap-x-5 gap-y-1.5 text-[0.94em] ${
                      q.subCols === 3
                        ? 'grid-cols-3'
                        : q.subCols === 2
                        ? 'grid-cols-2'
                        : 'grid-cols-1'
                    }`}
                  >
                    {visibleSubs.map((item, localIdx) => {
                      const absIdx = startIdx + localIdx;
                      const lineKey = `sub:${item.id}`;
                      const subAlign = q.lineAligns?.[lineKey] ?? q.align ?? 'start';
                      return (
                        <div
                          key={item.id}
                          data-measure-sub-id={measureOnly ? `${q.id}:${absIdx}` : undefined}
                          className={`preview-line-host flex items-start justify-between gap-2 ${alignClassFor(subAlign)}`}
                        >
                          {isCanEdit && renderLineAlignBar(subAlign, (a) => setQuestionLineAlign(q.id, lineKey, a))}
                          <div className="min-w-0 flex-1">
                            <span className="me-1.5 font-semibold">
                              {formatSubItemLabel(absIdx, subStyle)}
                            </span>
                            <MathText text={item.text} />
                          </div>
                          {item.marks && item.marks > 0 ? (
                            <span className="shrink-0 font-mono text-[0.84em] text-[#334155] tabular-nums">
                              {formatMarksBadge(item.marks, lang, useBrackets, useLocal)}
                            </span>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* CQ Sub-parts */}
          {q.kind === 'cq' && q.parts && q.parts.length > 0 && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                rowGap: `${cqPartGapPx}px`,
                marginTop: `${Math.max(5, Math.round(questionGapVal * 0.4))}px`,
              }}
              className="ps-5 text-[0.95em]"
            >
              {q.parts.map((part, pIdx) => {
                const partTarget: PreviewTarget = {
                  kind: 'cqPart',
                  questionId: q.id,
                  partId: part.id,
                };
                const isPartSelected = interactive && sameTarget(selectedTarget, partTarget);
                const isPartEditing = sameTarget(editingTarget, partTarget);
                return (
                  <div
                    key={part.id || `${q.id}-part-${pIdx}`}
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
                    className={`preview-line-host relative flex items-start justify-between gap-2 ${alignClassFor(
                      q.lineAligns?.[`part:${part.id}`] ?? q.align ?? 'start'
                    )} ${interactive ? 'preview-editable px-1' : ''} ${isPartSelected ? 'preview-selected' : ''}`}
                  >
                    {isCanEdit && !isPartEditing &&
                      renderLineAlignBar(q.lineAligns?.[`part:${part.id}`] ?? q.align ?? 'start', (a) =>
                        setQuestionLineAlign(q.id, `part:${part.id}`, a)
                      )}
                    <div className="min-w-0 flex-1 break-words">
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
  };

  const addKinds: QuestionKind[] = [
    'section',
    'mcq',
    'cq',
    'short',
    'fill',
    'group',
    'passage',
    'table',
    'grid',
    'drawing',
  ];

  // Real physical page dimensions in px for deterministic pagination
  const twoUp = Boolean(settings.twoUpLandscape);
  const activeRegion = paper.layout?.regions?.[0];
  const isIndependent2Col =
    activeRegion?.mode === 'independent' && activeRegion.columns.length === 2;
  const activeGapMm = activeRegion ? activeRegion.gapMm : COL_GAP_MM;
  const colFractions =
    activeRegion?.columns.length === 2 ? getColumnFractions(activeRegion.columns) : [0.5, 0.5];
  const col0WeightPct = `${(colFractions[0] * 100).toFixed(2)}%`;
  const innerWidthMm = Math.max(80, sizeMeta.width - settings.marginMm * 2);
  const innerHeightMm = Math.max(100, sizeMeta.height - settings.marginMm * 2);
  const innerWidthPx = innerWidthMm * MM_TO_PX;
  const colGapPx = activeGapMm * MM_TO_PX;
  const footerReservePx = 38;
  const pageContentHeightPx = Math.max(120, innerHeightMm * MM_TO_PX - footerReservePx);
  const measureHeaderWidthPx =
    settings.columns === 2 && settings.columnScope === 'page'
      ? Math.max(80, (innerWidthPx - colGapPx) * colFractions[0])
      : innerWidthPx;
  const measureCol0WidthPx =
    settings.columns === 2
      ? Math.max(80, (innerWidthPx - colGapPx) * colFractions[0])
      : innerWidthPx;
  const measureCol1WidthPx =
    settings.columns === 2
      ? Math.max(80, (innerWidthPx - colGapPx) * colFractions[1])
      : innerWidthPx;
  const measureColWidthPx =
    settings.columns === 2
      ? Math.max(80, (innerWidthPx - colGapPx) * Math.min(colFractions[0], colFractions[1]))
      : innerWidthPx;

  const shouldPaginate = !twoUp && !compactScale && paper.questions.length > 0;

  const runPaginationMeasure = useCallback(() => {
    if (!shouldPaginate || editingTarget) return;
    const sandbox = measureRef.current;
    if (!sandbox) return;
    const headerEl = sandbox.querySelector<HTMLElement>('[data-measure-header="true"]');
    const headerH = headerEl ? Math.ceil(headerEl.getBoundingClientRect().height) : 0;
    const items = paper.questions.map((q) => {
      const el = sandbox.querySelector<HTMLElement>(`[data-measure-id="${q.id}"]`);
      const h = el ? Math.ceil(el.getBoundingClientRect().height) : 44;
      let groupHeadHeightPx: number | undefined;
      let subItemHeightsPx: number[] | undefined;
      if (q.kind === 'group' && q.subItems && q.subItems.length >= 2 && (q.subCols ?? 1) === 1 && el) {
        const subEls = Array.from(
          el.querySelectorAll<HTMLElement>(`[data-measure-sub-id^="${q.id}:"]`)
        );
        if (subEls.length === q.subItems.length) {
          const measuredSubs = subEls.map((subEl) => Math.ceil(subEl.getBoundingClientRect().height + 4));
          const sumSubs = measuredSubs.reduce((a, b) => a + b, 0);
          subItemHeightsPx = measuredSubs;
          groupHeadHeightPx = Math.max(24, h - sumSubs);
        }
      }
      return {
        id: q.id,
        isSection: q.kind === 'section',
        heightPx: h,
        breakBefore: q.breakBefore,
        groupHeadHeightPx,
        subItemHeightsPx,
      };
    });
    let nextPages: PaginatedSheet[];
    if (isIndependent2Col && activeRegion) {
      const itemMap = new Map(items.map((it) => [it.id, it]));
      const lanes = activeRegion.columns.map((col) => ({
        columnId: col.id,
        items: col.questionIds
          .map((id) => itemMap.get(id))
          .filter((it): it is (typeof items)[number] => Boolean(it)),
      }));
      const result = paginateIndependentLayout({
        lanes,
        headerHeightPx: headerH,
        pageContentHeightPx,
        columnScope: settings.columnScope,
        tolerancePx: 0,
      });
      nextPages = result.pages;
      setOversizeCount(result.diagnostics.length);
    } else {
      nextPages = paginatePaperItems({
        items,
        columns: settings.columns,
        columnScope: settings.columnScope,
        headerHeightPx: headerH,
        pageContentHeightPx,
        tolerancePx: 0,
      });
      setOversizeCount(0);
    }
    lastStablePagesRef.current = nextPages;
    setMeasuredPages((prev) => {
      if (
        prev &&
        prev.length === nextPages.length &&
        prev.every((p, pi) => {
          const np = nextPages[pi];
          if (p.hasHeader !== np.hasHeader || p.cols.length !== np.cols.length) return false;
          const pPlace =
            p.colPlacements ?? p.cols.map((c) => c.map((id): { id: string; subRange?: { start: number; end: number }; isContinuation?: boolean } => ({ id })));
          const npPlace =
            np.colPlacements ?? np.cols.map((c) => c.map((id): { id: string; subRange?: { start: number; end: number }; isContinuation?: boolean } => ({ id })));
          return pPlace.every(
            (col, ci) =>
              col.length === npPlace[ci].length &&
              col.every(
                (item, ii) =>
                  item.id === npPlace[ci][ii].id &&
                  item.subRange?.start === npPlace[ci][ii].subRange?.start &&
                  item.subRange?.end === npPlace[ci][ii].subRange?.end &&
                  Boolean(item.isContinuation) === Boolean(npPlace[ci][ii].isContinuation)
              )
          );
        })
      ) {
        return prev;
      }
      return nextPages;
    });
  }, [
    shouldPaginate,
    editingTarget,
    paper.questions,
    isIndependent2Col,
    activeRegion,
    settings.columns,
    settings.columnScope,
    pageContentHeightPx,
  ]);

  useLayoutEffect(() => {
    runPaginationMeasure();
  }, [
    runPaginationMeasure,
    paper,
    settings.fontSizePt,
    settings.lineSpacing,
    settings.questionGapPx,
    settings.marginMm,
    settings.size,
    settings.orientation,
    settings.columns,
    settings.columnScope,
    settings.headerTemplate,
    activeGapMm,
    col0WeightPct,
    schoolProfile.logoDataUrl,
    showInlineAnswers,
  ]);

  useEffect(() => {
    if (!shouldPaginate) return;
    const onFontsReady = () => runPaginationMeasure();
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(onFontsReady).catch(() => {});
    }
    const sandbox = measureRef.current;
    if (!sandbox || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => runPaginationMeasure());
    ro.observe(sandbox);
    return () => ro.disconnect();
  }, [shouldPaginate, runPaginationMeasure]);

  const fallbackSinglePage: PaginatedSheet[] = useMemo(
    () => [
      {
        pageIndex: 0,
        hasHeader: true,
        cols:
          settings.columns === 2
            ? [paper.questions.map((q) => q.id), []]
            : [paper.questions.map((q) => q.id)],
      },
    ],
    [paper.questions, settings.columns]
  );

  const activePages: PaginatedSheet[] = shouldPaginate
    ? editingTarget && lastStablePagesRef.current
      ? lastStablePagesRef.current
      : measuredPages ?? fallbackSinglePage
    : fallbackSinglePage;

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
    const hasAns =
      typeof q.answerIndex === 'number' &&
      q.answerIndex >= 0 &&
      q.answerIndex < (q.options?.length ?? 0);
    return [
      {
        num: formatQuestionNumber(akIndex - 1, settings.numberingStyle, useLocal),
        label: hasAns ? formatOptionLabel(q.answerIndex!, q.lang || lang) : '—',
        text: hasAns ? (q.options?.[q.answerIndex!] ?? '') : '',
      },
    ];
  });

  const hasAnswerKeySheet = Boolean(
    includeAnswerKeyPage && (mcqKeyEntries.length > 0 || kindStats.length > 0)
  );
  const totalSheetCount = activePages.length + (hasAnswerKeySheet ? 1 : 0);

  useEffect(() => {
    onPageCountChange?.(totalSheetCount);
  }, [totalSheetCount, onPageCountChange]);

  const renderInsertSlot = (insertIndex: number, prominent = false) => {
    if (!canEdit || !(onInlineInsertQuestionAt || onInlineAddQuestion)) return null;
    const isOpen = insertSlotIndex === insertIndex;
    return (
      <div
        data-open={isOpen ? 'true' : 'false'}
        onClick={(e) => e.stopPropagation()}
        className={`no-print relative z-20 ${
          prominent ? 'my-2 opacity-100' : 'paper-insert-slot h-0'
        }`}
      >
        <div className={`flex w-full items-center gap-1.5 ${prominent ? '' : 'absolute -top-2 inset-x-0'}`}>
          <span className="flex-1 border-t border-dashed border-[#0F5E4D]/35" />
          <button
            type="button"
            onClick={() => setInsertSlotIndex(isOpen ? null : insertIndex)}
            className="inline-flex items-center gap-1 rounded-full border border-[#0F5E4D]/40 bg-[#F0FDF9] px-2 py-0.5 font-sans text-[10px] font-semibold text-[#0F5E4D] hover:bg-[#0F5E4D] hover:text-white"
          >
            <Plus className="h-2.5 w-2.5" />
            {tAddHere}
          </button>
          <span className="flex-1 border-t border-dashed border-[#0F5E4D]/35" />
        </div>
        {isOpen && (
          <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-lg border border-[#DCE1E8] bg-white p-1.5 font-sans shadow-lg sm:grid-cols-3">
            {addKinds.map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => insertQuestionInlineAt(insertIndex, kind)}
                className="flex items-center gap-1 rounded border border-[#E2E8F0] bg-[#FAFBFD] px-2 py-1 text-[10.5px] font-medium text-[#1E293B] hover:border-[#0F5E4D] hover:bg-[#F0FDF9] hover:text-[#0F5E4D]"
              >
                <Plus className="h-2.5 w-2.5 shrink-0" />
                <span className="truncate">{getKindLabel(kind, lang)}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  const handleEmptyColDrop = (
    e: React.DragEvent,
    colIds: string[],
    colIndex?: number
  ) => {
    if (!dragId || !canDrag) return;
    e.preventDefault();
    e.stopPropagation();
    const sourceId = dragId;
    setDragId(null);
    setDropTarget(null);
    if (
      colIndex !== undefined &&
      onInlineUpdatePaper &&
      isIndependent2Col &&
      activeRegion
    ) {
      const targetCol = activeRegion.columns[colIndex];
      if (targetCol) {
        const res = executePaperCommand(paper, {
          type: 'question.move',
          questionIds: [sourceId],
          regionId: activeRegion.id,
          columnId: targetCol.id,
        });
        if (res.ok && res.changed) {
          onInlineUpdatePaper(res.paper);
          return;
        }
      }
    }
    if (colIds.length > 0) {
      const lastId = colIds[colIds.length - 1];
      if (lastId !== sourceId) performReorder(sourceId, lastId, 'after');
    } else {
      // Empty column in continuous mode: move to the end of the paper
      const lastQ = paper.questions[paper.questions.length - 1];
      if (lastQ && lastQ.id !== sourceId) performReorder(sourceId, lastQ.id, 'after');
    }
  };

  const renderEmptyState = () => (
    <div className="no-print mx-auto my-8 max-w-md rounded-xl border-2 border-dashed border-[#CBD5E1] bg-[#F8FAFC]/80 px-5 py-8 text-center font-sans">
      <p className="text-sm font-semibold text-[#1E293B]">
        {lang === 'bn'
          ? 'প্রশ্নপত্রটি এখনো খালি আছে'
          : lang === 'ar'
          ? 'ورقة الأسئلة فارغة حاليًا'
          : 'Your question paper is blank'}
      </p>
      <p className="mt-1 text-xs text-[#64748B]">
        {lang === 'bn'
          ? 'এখান থেকেই একটি প্রশ্ন যোগ করুন বা মূল তথ্য সেটআপ করুন।'
          : lang === 'ar'
          ? 'أضف أول سؤال مباشرة من هنا أو اضبط أساسيات الورقة.'
          : 'Add your first question right here or run the quick fundamentals setup.'}
      </p>

      {(onInlineAddQuestion || onOpenSetupWizard) && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {onInlineAddQuestion && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setAddMenuOpen((prev) => !prev);
              }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0F5E4D] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0B473A]"
            >
              <Plus className="h-4 w-4" />
              {lang === 'bn' ? 'প্রশ্ন যোগ করুন' : lang === 'ar' ? 'إضافة سؤال' : 'Add question'}
            </button>
          )}
          {onOpenSetupWizard && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenSetupWizard();
              }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-medium text-[#334155] transition-colors hover:border-[#0F5E4D] hover:text-[#0F5E4D]"
            >
              <ListChecks className="h-3.5 w-3.5" />
              {lang === 'bn'
                ? 'মূল তথ্য সেটআপ'
                : lang === 'ar'
                ? 'إعداد الأساسيات'
                : 'Setup fundamentals'}
            </button>
          )}
        </div>
      )}

      {addMenuOpen && onInlineAddQuestion && (
        <div
          className="mt-4 grid grid-cols-2 gap-1.5 rounded-lg border border-[#DCE1E8] bg-white p-2 text-start shadow-sm sm:grid-cols-3"
          onClick={(e) => e.stopPropagation()}
        >
          {addKinds.map((kind) => (
            <button
              key={kind}
              type="button"
              onClick={() => insertQuestionInlineAt(paper.questions.length, kind)}
              className="flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-[#FAFBFD] px-2.5 py-2 text-[11.5px] font-medium text-[#1E293B] transition-colors hover:border-[#0F5E4D] hover:bg-[#F0FDF9] hover:text-[#0F5E4D]"
            >
              <Plus className="h-3 w-3 shrink-0" />
              <span className="truncate">{getKindLabel(kind, lang)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );

  const colRuleClass = settings.columnRule === false ? '' : 'paper-cols-rule';
  const showColDivider = settings.columns === 2 && settings.columnRule !== false;

  const renderTwoUpContent = () => (
    <>
      {headerNode}
      <div className={settings.columns === 2 && paper.questions.length > 0 ? `paper-cols-2 ${colRuleClass}` : ''}>
        {paper.questions.length === 0
          ? renderEmptyState()
          : paper.questions.map((q) => renderQuestionItem(q.id, false))}
      </div>
    </>
  );

  const pageRule = twoUp
    ? `@media print { @page { size: A4 landscape; margin: 0; } }`
    : `@media print { @page { size: ${sizeMeta.width}mm ${sizeMeta.height}mm; margin: 0; } }`;

  const applyColumnSplitPct = (pct: number) => {
    if (!onInlineUpdatePaper) return;
    const clamped = Math.max(30, Math.min(70, Math.round(pct)));
    const reg = resolvePaperLayout(paper).regions[0];
    if (!reg || reg.columns.length !== 2) return;
    const res = executePaperCommand(paper, {
      type: 'column.resize',
      regionId: reg.id,
      weights: [clamped / 50, (100 - clamped) / 50],
    });
    if (res.ok && res.changed) {
      onInlineUpdatePaper(res.paper);
    }
  };

  const startColumnResizeDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canEdit || !onInlineUpdatePaper) return;
    const gridEl = e.currentTarget.parentElement;
    if (!gridEl) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = gridEl.getBoundingClientRect();
    const handleMove = (ev: PointerEvent) => {
      const ratio = isRtl
        ? (rect.right - ev.clientX) / Math.max(1, rect.width)
        : (ev.clientX - rect.left) / Math.max(1, rect.width);
      applyColumnSplitPct(ratio * 100);
    };
    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const renderColumnDivider = () => {
    if (!showColDivider && !canEdit) return null;
    const currentPct = Math.round(colFractions[0] * 100);
    return (
      <div
        aria-hidden={!canEdit}
        role={canEdit ? 'separator' : undefined}
        aria-orientation={canEdit ? 'vertical' : undefined}
        aria-label={canEdit ? 'Resize columns' : undefined}
        aria-valuenow={canEdit ? currentPct : undefined}
        aria-valuemin={canEdit ? 30 : undefined}
        aria-valuemax={canEdit ? 70 : undefined}
        tabIndex={canEdit ? 0 : undefined}
        onPointerDown={canEdit ? startColumnResizeDrag : undefined}
        onKeyDown={
          canEdit
            ? (e) => {
                if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  applyColumnSplitPct(currentPct + (isRtl ? 2 : -2));
                } else if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  applyColumnSplitPct(currentPct + (isRtl ? -2 : 2));
                }
              }
            : undefined
        }
        className={`group absolute inset-y-0 z-10 flex w-3 -translate-x-1/2 items-center justify-center ${
          canEdit ? 'cursor-col-resize select-none focus:outline-none' : 'pointer-events-none'
        }`}
        style={{ left: col0WeightPct }}
        title={canEdit ? 'Drag to resize columns (or use Left/Right arrows)' : undefined}
      >
        {showColDivider && (
          <div className="h-full border-l border-[#CBD5E1] transition-colors group-hover:border-[#0F5E4D] group-focus:border-[#0F5E4D]" />
        )}
        {canEdit && (
          <span className="no-print pointer-events-none absolute h-8 w-1 rounded-full bg-[#0F5E4D]/0 transition-colors group-hover:bg-[#0F5E4D]/60 group-focus:bg-[#0F5E4D]" />
        )}
      </div>
    );
  };

  return (
    <div className="print-only-container relative w-full">
      <style>{`${pageRule}\n.paper-cols-2:not(.paper-cols-rule) { column-rule: none !important; }\n@media print { .paper-cols-2 { column-fill: auto !important; } }`}</style>

      {oversizeCount > 0 && interactive && (
        <div
          role="status"
          className="no-print mx-auto mb-2 flex max-w-md items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 shadow-sm"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
          <span>
            {oversizeCount === 1
              ? '1 block is taller than a single page and may clip in print.'
              : `${oversizeCount} blocks are taller than a single page and may clip in print.`}
          </span>
        </div>
      )}

      {/* Offscreen UNSCALED measurement portal in document.body so ZoomablePaperFrame transform:scale() and hidden mobile panes never corrupt column/page breaks */}
      {shouldPaginate && typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={measureRef}
            aria-hidden="true"
            dir={isRtl ? 'rtl' : 'ltr'}
            className={`no-print pointer-events-none ${fontClass}`}
            style={{
              position: 'fixed',
              top: 0,
              left: '-99999px',
              visibility: 'hidden',
              fontSize: `${settings.fontSizePt}pt`,
              lineHeight: lineHeightVal,
              width: `${innerWidthPx}px`,
              zIndex: -1,
            }}
          >
            <div data-measure-header="true" style={{ width: `${measureHeaderWidthPx}px`, display: 'flow-root' }}>
              {headerNode}
            </div>
            {isIndependent2Col && activeRegion ? (
              <>
                <div data-measure-col="0" style={{ width: `${measureCol0WidthPx}px` }}>
                  {paper.questions
                    .filter((q) => activeRegion.columns[0].questionIds.includes(q.id))
                    .map((q) => (
                      <div key={q.id} data-measure-id={q.id} style={{ display: 'flow-root' }}>
                        {renderQuestionItem(q.id, true)}
                      </div>
                    ))}
                </div>
                <div data-measure-col="1" style={{ width: `${measureCol1WidthPx}px` }}>
                  {paper.questions
                    .filter((q) => activeRegion.columns[1].questionIds.includes(q.id))
                    .map((q) => (
                      <div key={q.id} data-measure-id={q.id} style={{ display: 'flow-root' }}>
                        {renderQuestionItem(q.id, true)}
                      </div>
                    ))}
                </div>
              </>
            ) : (
              <div style={{ width: `${measureColWidthPx}px` }}>
                {paper.questions.map((q) => (
                  <div key={q.id} data-measure-id={q.id} style={{ display: 'flow-root' }}>
                    {renderQuestionItem(q.id, true)}
                  </div>
                ))}
              </div>
            )}
          </div>,
          document.body
        )}

      {twoUp ? (
        <div
          dir={isRtl ? 'rtl' : 'ltr'}
          onClick={interactive ? () => onSelectTarget?.(null) : undefined}
          className={`paper-sheet paper-sheet-paginated mx-auto box-border flex flex-col ${fontClass}`}
          style={{
            width: compactScale ? '100%' : '297mm',
            maxWidth: compactScale ? '100%' : 'none',
            minHeight: compactScale ? undefined : '210mm',
            padding: compactScale ? '14px' : '6mm',
            fontSize: `${Math.max(8.5, settings.fontSizePt - 1)}pt`,
            lineHeight: lineHeightVal,
            ['--sheet-w' as string]: '297mm',
            ['--sheet-h' as string]: '210mm',
          }}
        >
          <div className="grid flex-1 grid-cols-2 divide-x divide-dashed divide-[#64748B]">
            <div className="pe-4">{renderTwoUpContent()}</div>
            <div className="ps-4">{renderTwoUpContent()}</div>
          </div>
          <div
            dir="ltr"
            className="paper-sheet-footer mt-auto flex items-end justify-end pt-2 text-[8.5pt] italic text-[#475569]"
          >
            Prepared by thy teacher
          </div>
        </div>
      ) : compactScale ? (
        <div
          dir={isRtl ? 'rtl' : 'ltr'}
          onClick={interactive ? () => onSelectTarget?.(null) : undefined}
          className={`paper-sheet mx-auto p-3.5 sm:p-5 ${fontClass}`}
          style={{
            width: '100%',
            fontSize: `${settings.fontSizePt}pt`,
            lineHeight: lineHeightVal,
          }}
        >
          {headerNode}
          {paper.questions.length === 0 ? (
            renderEmptyState()
          ) : settings.columns === 2 ? (() => {
            const half = Math.ceil(paper.questions.length / 2);
            return (
              <div
                className="relative grid grid-cols-2"
                style={{ columnGap: `${COL_GAP_MM}mm` }}
              >
                {showColDivider && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 border-l border-[#CBD5E1]"
                  />
                )}
                <div className="min-w-0">
                  {paper.questions.slice(0, half).map((q) => renderQuestionItem(q.id, false))}
                </div>
                <div className="min-w-0">
                  {paper.questions.slice(half).map((q) => renderQuestionItem(q.id, false))}
                </div>
              </div>
            );
          })() : (
            paper.questions.map((q) => renderQuestionItem(q.id, false))
          )}
        </div>
      ) : (
        <div className="paper-page-stack">
          {activePages.map((sheet, sheetIdx) => {
            const isLastSheet = sheetIdx === activePages.length - 1;
            const col0Ids = sheet.cols[0] ?? [];
            const col1Ids = sheet.cols[1] ?? [];
            const col0Placements: PaginatedPlacement[] =
              sheet.colPlacements?.[0] ?? col0Ids.map((id) => ({ id }));
            const col1Placements: PaginatedPlacement[] =
              sheet.colPlacements?.[1] ?? col1Ids.map((id) => ({ id }));
            const pageLabel =
              lang === 'bn'
                ? `পৃষ্ঠা ${toLocalDigits(sheetIdx + 1, 'bn', true)} / ${toLocalDigits(totalSheetCount, 'bn', true)}`
                : lang === 'ar'
                ? `صفحة ${sheetIdx + 1} / ${totalSheetCount}`
                : `Page ${sheetIdx + 1} / ${totalSheetCount}`;

            return (
              <div
                key={sheet.pageIndex}
                dir={isRtl ? 'rtl' : 'ltr'}
                onClick={interactive ? () => onSelectTarget?.(null) : undefined}
                className={`paper-sheet paper-sheet-paginated relative mx-auto box-border flex flex-col ${fontClass}`}
                style={{
                  width: `${sizeMeta.width}mm`,
                  minHeight: `${sizeMeta.height}mm`,
                  padding: `${settings.marginMm}mm`,
                  fontSize: `${settings.fontSizePt}pt`,
                  lineHeight: lineHeightVal,
                  ['--sheet-w' as string]: `${sizeMeta.width}mm`,
                  ['--sheet-h' as string]: `${sizeMeta.height}mm`,
                }}
              >
                {/* Faint screen-only margin guide frame on every page */}
                <div
                  aria-hidden="true"
                  className="no-print preview-margin-guide pointer-events-none absolute z-10"
                  style={{
                    top: `${settings.marginMm}mm`,
                    left: `${settings.marginMm}mm`,
                    right: `${settings.marginMm}mm`,
                    bottom: `${settings.marginMm}mm`,
                  }}
                />

                {paper.questions.length === 0 ? (
                  <>
                    {headerNode}
                    {renderEmptyState()}
                  </>
                ) : settings.columns === 2 && settings.columnScope === 'questions' ? (
                  <>
                    {sheet.hasHeader && headerNode}
                    <div
                      className="relative grid min-h-0 flex-1"
                      style={{
                        gridTemplateColumns: `${colFractions[0]}fr ${colFractions[1]}fr`,
                        columnGap: `${activeGapMm}mm`,
                      }}
                    >
                      {renderColumnDivider()}
                      <div
                        className="min-w-0"
                        onDragOver={canDrag ? (e) => e.preventDefault() : undefined}
                        onDrop={canDrag ? (e) => handleEmptyColDrop(e, col0Ids, 0) : undefined}
                      >
                        {col0Placements.map((placement, pIdx) => {
                          const qIdx = questionIndexMap.get(placement.id) ?? 0;
                          return (
                            <div key={`${placement.id}-${placement.subRange?.start ?? 'full'}-${pIdx}`}>
                              {renderQuestionItem(placement.id, false, placement)}
                              {!placement.subRange && renderInsertSlot(qIdx + 1, false)}
                            </div>
                          );
                        })}
                        {isLastSheet && col1Ids.length === 0 && renderInsertSlot(paper.questions.length, true)}
                      </div>
                      <div
                        className="min-w-0"
                        onDragOver={canDrag ? (e) => e.preventDefault() : undefined}
                        onDrop={canDrag ? (e) => handleEmptyColDrop(e, col1Ids, 1) : undefined}
                      >
                        {col1Placements.map((placement, pIdx) => {
                          const qIdx = questionIndexMap.get(placement.id) ?? 0;
                          return (
                            <div key={`${placement.id}-${placement.subRange?.start ?? 'full'}-${pIdx}`}>
                              {renderQuestionItem(placement.id, false, placement)}
                              {!placement.subRange && renderInsertSlot(qIdx + 1, false)}
                            </div>
                          );
                        })}
                        {isLastSheet && renderInsertSlot(paper.questions.length, true)}
                      </div>
                    </div>
                  </>
                ) : settings.columns === 2 && settings.columnScope === 'page' ? (
                  <div
                    className="relative grid min-h-0 flex-1"
                    style={{
                      gridTemplateColumns: `${colFractions[0]}fr ${colFractions[1]}fr`,
                      columnGap: `${activeGapMm}mm`,
                    }}
                  >
                    {renderColumnDivider()}
                    <div
                      className="min-w-0"
                      onDragOver={canDrag ? (e) => e.preventDefault() : undefined}
                      onDrop={canDrag ? (e) => handleEmptyColDrop(e, col0Ids, 0) : undefined}
                    >
                      {sheet.hasHeader && headerNode}
                      {col0Placements.map((placement, pIdx) => {
                        const qIdx = questionIndexMap.get(placement.id) ?? 0;
                        return (
                          <div key={`${placement.id}-${placement.subRange?.start ?? 'full'}-${pIdx}`}>
                            {renderQuestionItem(placement.id, false, placement)}
                            {!placement.subRange && renderInsertSlot(qIdx + 1, false)}
                          </div>
                        );
                      })}
                      {isLastSheet && col1Ids.length === 0 && renderInsertSlot(paper.questions.length, true)}
                    </div>
                    <div
                      className="min-w-0"
                      onDragOver={canDrag ? (e) => e.preventDefault() : undefined}
                      onDrop={canDrag ? (e) => handleEmptyColDrop(e, col1Ids, 1) : undefined}
                    >
                      {col1Placements.map((placement, pIdx) => {
                        const qIdx = questionIndexMap.get(placement.id) ?? 0;
                        return (
                          <div key={`${placement.id}-${placement.subRange?.start ?? 'full'}-${pIdx}`}>
                            {renderQuestionItem(placement.id, false, placement)}
                            {!placement.subRange && renderInsertSlot(qIdx + 1, false)}
                          </div>
                        );
                      })}
                      {isLastSheet && renderInsertSlot(paper.questions.length, true)}
                    </div>
                  </div>
                ) : (
                  <div
                    className="min-h-0 flex-1"
                    onDragOver={canDrag ? (e) => e.preventDefault() : undefined}
                    onDrop={canDrag ? (e) => handleEmptyColDrop(e, col0Ids) : undefined}
                  >
                    {sheet.hasHeader && headerNode}
                    {col0Placements.map((placement, pIdx) => {
                      const qIdx = questionIndexMap.get(placement.id) ?? 0;
                      return (
                        <div key={`${placement.id}-${placement.subRange?.start ?? 'full'}-${pIdx}`}>
                          {renderQuestionItem(placement.id, false, placement)}
                          {!placement.subRange && renderInsertSlot(qIdx + 1, false)}
                        </div>
                      );
                    })}
                    {isLastSheet && renderInsertSlot(paper.questions.length, true)}
                  </div>
                )}

                {/* Bottom-right printed attribution; subtle screen-only page badge on multi-page */}
                <div
                  dir="ltr"
                  className="paper-sheet-footer mt-auto flex items-end justify-between pt-2 text-[8.5pt] text-[#475569]"
                >
                  <span className="no-print paper-page-footer-badge font-mono text-[8pt] text-[#64748B] tabular-nums">
                    {totalSheetCount > 1 ? pageLabel : ''}
                  </span>
                  <span className="ms-auto italic tracking-[0.01em] text-[#475569]">
                    Prepared by thy teacher
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Optional Teacher Answer Key + Marks Distribution Page */}
      {hasAnswerKeySheet && (
        <div
          dir={isRtl ? 'rtl' : 'ltr'}
          className={`paper-sheet paper-sheet-paginated paper-sheet-answer-key print-page-break mx-auto mt-5 box-border flex flex-col ${fontClass}`}
          style={{
            width: compactScale ? '100%' : `${sizeMeta.width}mm`,
            maxWidth: compactScale ? '100%' : 'none',
            minHeight: compactScale ? undefined : `${sizeMeta.height}mm`,
            padding: compactScale ? '20px' : `${settings.marginMm}mm`,
            fontSize: `${settings.fontSizePt}pt`,
            lineHeight: lineHeightVal,
            ['--sheet-w' as string]: `${sizeMeta.width}mm`,
            ['--sheet-h' as string]: `${sizeMeta.height}mm`,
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
          <div
            dir="ltr"
            className="paper-sheet-footer mt-auto flex items-end justify-end pt-3 text-[8.5pt] italic text-[#475569]"
          >
            Prepared by thy teacher
          </div>
        </div>
      )}
      {canEdit && onInlineUpdatePaper && (
        <MoveQuestionSheet
          paper={paper}
          question={paper.questions.find((q) => q.id === moveSheetQuestionId) ?? null}
          uiLang={lang}
          onClose={() => setMoveSheetQuestionId(null)}
          onApplyPaper={onInlineUpdatePaper}
        />
      )}
    </div>
  );
}
