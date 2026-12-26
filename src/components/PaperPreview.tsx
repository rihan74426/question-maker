import { PAPER_SIZES_MM, QuestionPaper, SchoolProfile } from '../types';
import {
  formatOptionLabel,
  formatQuestionNumber,
  toLocalDigits,
} from '../utils/numbering';
import { calculatePaperTotalMarks, calculateQuestionMarks } from '../utils/storage';
import MathText from './MathText';

interface PaperPreviewProps {
  paper: QuestionPaper;
  schoolProfile: SchoolProfile;
  showInlineAnswers?: boolean;
  includeAnswerKeyPage?: boolean;
  compactScale?: boolean;
}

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
  const sizeMeta = PAPER_SIZES_MM[settings.size];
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

  // Render header block according to template
  const headerNode = (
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
          {labels.marks}: {toLocalDigits(fullMarks, lang)}
        </span>
      </div>

      {/* Student Info Boxes */}
      {(settings.showStudentBox ||
        settings.showRollBox ||
        settings.showMarksBox ||
        settings.showDateBox) && (
        <div className="mt-2.5 grid grid-cols-12 gap-2 text-[0.85em]">
          {settings.showStudentBox && (
            <div className="col-span-5 rounded-[2px] border border-[#64748B] px-2 py-1">
              <span className="font-semibold">{labels.name}:</span>
            </div>
          )}
          {settings.showRollBox && (
            <div className="col-span-2 rounded-[2px] border border-[#64748B] px-2 py-1">
              <span className="font-semibold">{labels.roll}:</span>
            </div>
          )}
          {settings.showDateBox && (
            <div className="col-span-3 rounded-[2px] border border-[#64748B] px-2 py-1">
              <span className="font-semibold">{labels.date}:</span>{' '}
              <span className="text-[#475569]">{paper.dateText}</span>
            </div>
          )}
          {settings.showMarksBox && (
            <div className="col-span-2 rounded-[2px] border border-[#64748B] px-2 py-1">
              <span className="font-semibold">{labels.obtained}:</span>
            </div>
          )}
        </div>
      )}

      {paper.instructions.trim() && (
        <p className="mt-2 text-[0.85em] italic text-[#334155]">{paper.instructions}</p>
      )}
    </div>
  );

  // Build questions list with numbering reset ignored for sections
  let qCounter = 0;
  const questionNodes = paper.questions.map((q) => {
    if (q.kind === 'section') {
      return (
        <div
          key={q.id}
          className="paper-section-head mb-2 mt-4 border-b border-[#64748B] pb-0.5 first:mt-0"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-[1.06em] font-bold text-[#0F172A]">{q.text}</h2>
            {q.subtitle && (
              <span className="text-[0.84em] italic text-[#334155]">{q.subtitle}</span>
            )}
          </div>
        </div>
      );
    }

    qCounter += 1;
    const numLabel = formatQuestionNumber(qCounter - 1, settings.numberingStyle);
    const qMarks = calculateQuestionMarks(q);

    return (
      <div key={q.id} className="paper-q-item mb-3 text-[1em] leading-relaxed">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <span className="me-1.5 font-bold">{numLabel}</span>
            <MathText text={q.text} />
          </div>
          {qMarks > 0 && q.kind !== 'cq' && (
            <span className="shrink-0 font-mono text-[0.85em] font-semibold text-[#1E293B] tabular-nums">
              [{toLocalDigits(qMarks, lang)}]
            </span>
          )}
        </div>

        {/* MCQ Options */}
        {q.kind === 'mcq' && q.options && q.options.length > 0 && (
          <div
            className={`mt-1.5 grid gap-x-4 gap-y-1 ps-5 text-[0.94em] ${
              q.mcqCols === 4
                ? 'grid-cols-4'
                : q.mcqCols === 1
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
                  <span className="me-1 font-semibold">{formatOptionLabel(idx, lang)}</span>
                  <MathText text={opt} />
                  {isCorrect && <span className="ms-1 text-[0.82em]">✓</span>}
                </div>
              );
            })}
          </div>
        )}

        {/* CQ Sub-parts */}
        {q.kind === 'cq' && q.parts && q.parts.length > 0 && (
          <div className="mt-1.5 space-y-1 ps-5 text-[0.95em]">
            {q.parts.map((part) => (
              <div key={part.id} className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <span className="me-1.5 font-semibold">({part.label})</span>
                  <MathText text={part.text || '...'} />
                </div>
                <span className="shrink-0 font-mono text-[0.84em] font-semibold text-[#1E293B] tabular-nums">
                  [{toLocalDigits(part.marks, lang)}]
                </span>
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

        {/* Writing / Tracing boxes (Play–Class 1) */}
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
                        className="flex h-11 items-center justify-center rounded-[2px] border border-[#64748B] text-[1.25em] tracking-wider text-[#94A3B8]"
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

  // Stats for answer key & marks table
  const kindStats = ['mcq', 'cq', 'short', 'fill', 'writing']
    .map((k) => {
      const items = paper.questions.filter((q) => q.kind === k);
      const sum = items.reduce((s, q) => s + calculateQuestionMarks(q), 0);
      return { kind: k, count: items.length, sum };
    })
    .filter((row) => row.count > 0);

  let akIndex = 0;
  const mcqKeyEntries = paper.questions.flatMap((q) => {
    if (q.kind === 'section') return [];
    akIndex += 1;
    if (q.kind !== 'mcq') return [];
    return [
      {
        num: formatQuestionNumber(akIndex - 1, settings.numberingStyle),
        label: formatOptionLabel(q.answerIndex ?? 0, lang),
        text: q.options?.[q.answerIndex ?? 0] ?? '',
      },
    ];
  });

  return (
    <div className="print-only-container w-full">
      <style>{`@media print { @page { size: ${sizeMeta.width}mm ${sizeMeta.height}mm; margin: ${settings.marginMm}mm; } }`}</style>

      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        className={`paper-sheet mx-auto ${fontClass} ${wholePageTwoCols ? 'paper-cols-2' : ''}`}
        style={{
          width: compactScale ? '100%' : `${sizeMeta.width}mm`,
          maxWidth: '100%',
          minHeight: compactScale ? 'auto' : `${sizeMeta.height}mm`,
          padding: compactScale ? '20px' : `${settings.marginMm}mm`,
          fontSize: `${settings.fontSizePt}pt`,
        }}
      >
        {headerNode}

        <div className={questionsOnlyTwoCols ? 'paper-cols-2' : ''}>
          {paper.questions.length === 0 ? (
            <p className="py-12 text-center text-sm text-[#64748B]">
              {lang === 'bn'
                ? 'এখনো কোনো প্রশ্ন যোগ করা হয়নি।'
                : lang === 'ar'
                ? 'لم تتم إضافة أي أسئلة بعد.'
                : 'No questions added yet.'}
            </p>
          ) : (
            questionNodes
          )}
        </div>
      </div>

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
                      <td className="py-1.5 uppercase">{row.kind}</td>
                      <td className="py-1.5 text-end font-mono tabular-nums">
                        {toLocalDigits(row.count, lang)}
                      </td>
                      <td className="py-1.5 text-end font-mono tabular-nums">
                        {toLocalDigits(row.sum, lang)}
                      </td>
                    </tr>
                  ))}
                  <tr className="border-t-2 border-[#1E293B] font-bold">
                    <td className="py-1.5">{labels.sum}</td>
                    <td className="py-1.5 text-end font-mono tabular-nums">
                      {toLocalDigits(
                        kindStats.reduce((s, r) => s + r.count, 0),
                        lang
                      )}
                    </td>
                    <td className="py-1.5 text-end font-mono tabular-nums">
                      {toLocalDigits(totalMarks, lang)}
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
