import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { PaperPattern, QuestionKind, QuestionPaper, UILang } from '../types';
import { createId } from '../utils/numbering';
import { calculatePaperTotalMarks, calculateQuestionMarks } from '../utils/storage';

interface PatternsModalProps {
  open: boolean;
  uiLang: UILang;
  patterns: PaperPattern[];
  activePaper: QuestionPaper;
  onClose: () => void;
  onApplyPattern: (pattern: PaperPattern) => void;
  onSaveCustomPattern: (pattern: PaperPattern) => void;
  onDeleteCustomPattern: (id: string) => void;
  onReportPatternCorrection: () => void;
}

export default function PatternsModal({
  open,
  uiLang,
  patterns,
  activePaper,
  onClose,
  onApplyPattern,
  onSaveCustomPattern,
  onDeleteCustomPattern,
  onReportPatternCorrection,
}: PatternsModalProps) {
  const [group, setGroup] = useState<'all' | 'school' | 'board' | 'generic' | 'custom'>('all');
  const [customName, setCustomName] = useState('');

  if (!open) return null;

  const filtered = patterns.filter((p) => (group === 'all' ? true : p.group === group));

  const handleSaveCurrentAsPattern = () => {
    const title = customName.trim() || `${activePaper.className} ${activePaper.subject}`.trim() || 'Our School Pattern';
    const nonSections = activePaper.questions.filter((q) => q.kind !== 'section');
    const grouped = new Map<string, { kind: Exclude<QuestionKind, 'section'>; count: number; marksSum: number }>();

    for (const q of nonSections) {
      const k = q.kind as Exclude<QuestionKind, 'section'>;
      const cur = grouped.get(k) ?? { kind: k, count: 0, marksSum: 0 };
      cur.count += 1;
      cur.marksSum += calculateQuestionMarks(q);
      grouped.set(k, cur);
    }

    const sections = Array.from(grouped.values()).map((g) => ({
      title: g.kind.toUpperCase(),
      kind: g.kind,
      count: g.count,
      marksEach: Math.max(1, Math.round(g.marksSum / Math.max(1, g.count))),
    }));

    const newPat: PaperPattern = {
      id: createId('cpat'),
      group: 'custom',
      name: title,
      nameEn: title,
      classRange: activePaper.className || 'Custom',
      subject: activePaper.subject || 'Any',
      paperLang: activePaper.settings.paperLang,
      numberingStyle: activePaper.settings.numberingStyle,
      totalMarks: calculatePaperTotalMarks(activePaper),
      duration: activePaper.duration || '2 Hours',
      columns: activePaper.settings.columns,
      headerTemplate: activePaper.settings.headerTemplate,
      source: 'Custom school pattern',
      lastChecked: new Date().toISOString().slice(0, 10),
      sections: sections.length > 0 ? sections : [{ title: 'Questions', kind: 'short', count: 5, marksEach: 2 }],
    };

    onSaveCustomPattern(newPat);
    setCustomName('');
    setGroup('custom');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Patterns"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[#DCE1E8] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#E2E6EC] px-5 py-3.5">
          <h2 className="font-display text-lg font-semibold text-[#17202A]">
            {uiLang === 'bn' ? 'প্রশ্নপত্র প্যাটার্ন' : uiLang === 'ar' ? 'نماذج الاختبار' : 'Question Patterns'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-[#5B6575] hover:bg-[#F1F4F9]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Save Current Paper as Custom Pattern */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[#EEF1F5] bg-[#F8FAFC] px-5 py-3">
          <input
            type="text"
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
            placeholder="Save current structure as 'Our School' pattern..."
            className="min-w-[220px] flex-1 rounded-lg border border-[#DCE1E8] bg-white px-3 py-1.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
          />
          <button
            type="button"
            onClick={handleSaveCurrentAsPattern}
            className="inline-flex items-center gap-1 rounded-lg bg-[#0F5E4D] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0B473A]"
          >
            <Plus className="h-3.5 w-3.5" />
            Save pattern
          </button>
        </div>

        {/* Group Filter */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF1F5] px-5 py-2.5">
          <div className="flex flex-wrap gap-1">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'school', label: 'School / Madrasa' },
                { id: 'board', label: 'Board Frames' },
                { id: 'generic', label: 'Generic' },
                { id: 'custom', label: 'Custom' },
              ] as const
            ).map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setGroup(g.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  group === g.id
                    ? 'bg-[#E6F2EF] text-[#0F5E4D]'
                    : 'text-[#5B6575] hover:bg-[#F1F4F9]'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onReportPatternCorrection();
            }}
            className="text-xs font-medium text-[#0F5E4D] hover:underline"
          >
            Send pattern correction
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {filtered.length === 0 ? (
            <p className="py-10 text-center text-sm text-[#64748B]">
              No patterns in this category yet.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {filtered.map((pat) => (
                <div
                  key={pat.id}
                  className="flex flex-col justify-between rounded-xl border border-[#E2E6EC] bg-white p-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[11px] text-[#64748B]">
                        {pat.classRange} · {pat.subject}
                      </span>
                      {pat.group === 'custom' && (
                        <button
                          type="button"
                          onClick={() => onDeleteCustomPattern(pat.id)}
                          aria-label="Delete custom pattern"
                          className="rounded p-1 text-[#94A3B8] hover:text-[#B91C1C]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <h3 className="mt-1 font-display text-base font-semibold text-[#17202A]">
                      {uiLang === 'bn' ? pat.name : pat.nameEn}
                    </h3>
                    <p className="mt-1 font-mono text-xs text-[#0F5E4D] tabular-nums">
                      {pat.totalMarks} marks · {pat.duration} · {pat.columns} col
                    </p>
                    <p className="mt-1.5 text-[11px] text-[#64748B]">
                      Source: {pat.source} · Checked {pat.lastChecked}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onApplyPattern(pat);
                      onClose();
                    }}
                    className="mt-4 w-full rounded-lg border border-[#0F5E4D]/35 bg-[#F0FDF9] py-2 text-xs font-medium text-[#0F5E4D] transition-colors hover:bg-[#0F5E4D] hover:text-white"
                  >
                    Use this pattern
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
