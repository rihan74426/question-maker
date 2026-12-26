import { PAPER_SIZES_MM, QuestionPaper, SchoolProfile } from '../types';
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
}

const ROMAN_LOWER = ['i', 'ii', 'iii', 'iv', 'v', 'vi'];

export default function PaperPreview({
  paper,
  schoolProfile,
  showInlineAnswers = false,
  includeAnswerKeyPage = false,
  compactScale = false,
}: PaperPreviewProps) {
  const { settings } = paper;
  const lang = settings.paperLang;
  const isRtl = lang === 'ar';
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
                {paper.schoolName}
              </h1>
            )}
            {paper.schoolNameAlt?.trim() && (
              <p
                dir="auto"
                className="mt-0.5 text-[1.08em] font-semibold leading-snug text-[#0F172A]"
              >
                {paper.schoolNameAlt}
              </p>
            )}
            {paper.schoolAddress.trim() && (
              <p className="text-[0.82em] text-[#334155]">{paper.schoolAddress}</p>
            )}
            {paper.examTitle.trim() && (
              <p className="mt-0.5 text-[0.98em] font-semibold text-[#0F172A]">
                {paper.examTitle}
              </p>
            )}
            {paper.className.trim() && (
              <p className="text-[0.92em] text-[#111827]">
                {labels.cls}: {paper.className}
              </p>
            )}
            {paper.subject.trim() && (
              <p className="text-[0.92em] text-[#111827]">
                {labels.subject}: {paper.subject}
              </p>
            )}
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[0.92em] font-medium text-[#111827]">
          <div className="flex flex-wrap items-center gap-3">
            {paper.duration && (
              <span>
                {labels.time}: {paper.duration}
              </span>
            )}
            {paper.paperCode && (
              <span>
                {labels.set}: {paper.paperCode}
              </span>
            )}
          </div>
          <span>
            {labels.marks}: {toLocalDigits(fullMarks, lang, useLocal)}
          </span>
        </div>

        {studentBoxes}

        {paper.instructions.trim() && (
          <p className="mt-2 text-[0.84em] italic text-[#334155]">{paper.instructions}</p>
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
                {paper.schoolName}
              </h1>
            )}
            {paper.schoolNameAlt?.trim() && (
              <p dir="auto" className="mt-0.5 text-[1em] font-semibold text-[#1E293B]">
                {paper.schoolNameAlt}
              </p>
            )}
            {paper.schoolAddress.trim() && (
              <p className="mt-0.5 text-[0.86em] text-[#334155]">{paper.schoolAddress}</p>
            )}
            {paper.examTitle.trim() && (
              <p className="mt-1 text-[1.05em] font-semibold text-[#0F172A]">{paper.examTitle}</p>
            )}
          </div>
        </div>

        {/* Exam Meta Bar */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-[#94A3B8] pt-2 text-[0.9em] font-medium text-[#111827]">
          {paper.className && (
            <span>
              {labels.cls}: {paper.className}
            </span>
          )}
          {paper.subject && (
            <span>
              {labels.subject}: {paper.subject}
            </span>
          )}
          {paper.paperCode && (
            <span>
              {labels.set}: {paper.paperCode}
            </span>
          )}
          {paper.duration && (
            <span>
              {labels.time}: {paper.duration}
            </span>
          )}
          <span>
            {labels.marks}: {toLocalDigits(fullMarks, lang, useLocal)}
          </span>
        </div>

        {studentBoxes}

        {paper.instructions.trim() && (
          <p className="mt-2 text-[0.85em] italic text-[#334155]">{paper.instructions}</p>
        )}
      </div>
    );

  // Build questions list with optional numbering restart per section & per-question language
  const buildQuestionNodes = () => {
    let qCounter = 0;
    return paper.questions.map((q) => {
      if (q.kind === 'section') {
        if (settings.restartNumbering) qCounter = 0;
        return (
          <div
            key={q.id}
            className="paper-section-head mb-2 mt-4 border-b border-[#475569] pb-0.5 first:mt-0"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-[1.05em] font-bold text-[#0F172A]">{q.text}</h2>
              {q.subtitle && (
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

      return (
        <div
          key={q.id}
          dir={qIsRtl ? 'rtl' : 'ltr'}
          className={`paper-q-item mb-3 text-[1em] leading-relaxed ${qFontClass}`}
        >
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
              <MathText text={q.text} isRtlContext={qIsRtl} />
              {q.choiceNote?.trim() && (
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
                return (
                  <div
                    key={idx}
                    className={isCorrect ? 'font-semibold text-[#0F5E4D]' : 'text-[#111827]'}
                  >
                    <span className="me-1 font-semibold">{formatOptionLabel(idx, qLang)}</span>
                    <MathText text={opt} isRtlContext={qIsRtl} />
                    {isCorrect && <span className="ms-1 text-[0.82em]">✓</span>}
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
              {q.parts.map((part) => (
                <div key={part.id} className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <span className="me-1.5 font-semibold">({part.label})</span>
                    <MathText text={part.text || '...'} isRtlContext={qIsRtl} />
                  </div>
                  <span dir="ltr" className="shrink-0 font-mono text-[0.86em] font-semibold text-[#1E293B] tabular-nums [unicode-bidi:isolate]">
                    {formatMarksBadge(part.marks, lang, useBrackets, useLocal)}
                  </span>
                </div>
              ))}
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

          {/* Short answer lines */}
          {q.kind === 'short' && q.lines && q.lines > 0 && (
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
