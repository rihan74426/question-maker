import { useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  DrawingShapeId,
  GridMode,
  PaperLang,
  PaperQuestion,
  SubItemStyle,
  UILang,
} from '../types';
import { createId, formatSubItemLabel, getCQPartLabels } from '../utils/numbering';
import { DRAWING_SHAPE_OPTIONS } from './DrawingShape';

interface GuidedQuestionFieldsProps {
  q: PaperQuestion;
  qLang: PaperLang;
  uiLang: UILang;
  onUpdate: (patch: Partial<PaperQuestion>) => void;
}

export default function GuidedQuestionFields({
  q,
  qLang,
  uiLang,
  onUpdate,
}: GuidedQuestionFieldsProps) {
  const dir = qLang === 'ar' ? 'rtl' : 'ltr';
  const cqLabels = getCQPartLabels(qLang);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const pendingFocusIdRef = useRef<string | null>(null);

  if (q.kind === 'section') {
    return (
      <div className="mt-2">
        <input
          type="text"
          dir={dir}
          value={q.subtitle ?? ''}
          onChange={(e) => onUpdate({ subtitle: e.target.value })}
          placeholder={
            uiLang === 'bn'
              ? 'উপশিরোনাম বা নির্দেশনা (ঐচ্ছিক)'
              : uiLang === 'ar'
              ? 'عنوان فرعي أو تعليمات (اختياري)'
              : 'Subtitle / instruction (optional)'
          }
          className="min-h-[38px] w-full rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
        />
      </div>
    );
  }

  if (q.kind === 'mcq') {
    const statements = q.statements ?? [];
    const hasStatements = statements.length > 0;
    return (
      <div className="mt-2 space-y-2 border-t border-[#EEF1F5] pt-2">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="text-[11px] font-medium text-[#5B6575]">
            {uiLang === 'bn' ? 'বহুপদী বিবৃতি (i, ii, iii)' : uiLang === 'ar' ? 'عبارات متعددة (i, ii, iii)' : 'Multi-statements (i, ii, iii)'}
          </span>
          {!hasStatements ? (
            <button
              type="button"
              onClick={() =>
                onUpdate({
                  statements: ['', '', ''],
                  statementPrompt:
                    qLang === 'bn'
                      ? 'নিচের কোনটি সঠিক?'
                      : qLang === 'ar'
                      ? 'أي مما يلي صحيح؟'
                      : 'Which of the following is correct?',
                  options:
                    qLang === 'bn'
                      ? ['i ও ii', 'i ও iii', 'ii ও iii', 'i, ii ও iii']
                      : qLang === 'ar'
                      ? ['i و ii', 'i و iii', 'ii و iii', 'i و ii و iii']
                      : ['i & ii', 'i & iii', 'ii & iii', 'i, ii & iii'],
                  mcqCols: 2,
                })
              }
              className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-[#DCE1E8] bg-white px-2 text-[11px] font-medium text-[#0F5E4D] hover:border-[#0F5E4D]"
            >
              <Plus className="h-3 w-3" />
              {uiLang === 'bn' ? 'i/ii/iii যোগ করো' : uiLang === 'ar' ? 'إضافة i/ii/iii' : 'Add i / ii / iii'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onUpdate({ statements: [], statementPrompt: '' })}
              className="text-[11px] font-medium text-[#B91C1C] hover:underline"
            >
              {uiLang === 'bn' ? 'সরিয়ে ফেলো' : uiLang === 'ar' ? 'إزالة العبارات' : 'Remove statements'}
            </button>
          )}
        </div>

        {hasStatements && (
          <div className="space-y-1.5">
            {statements.map((st, sIdx) => (
              <div key={sIdx} className="flex items-center gap-1.5">
                <span className="w-6 shrink-0 text-center font-mono text-[11px] text-[#64748B]">
                  {['i', 'ii', 'iii', 'iv', 'v', 'vi'][sIdx] ?? sIdx + 1})
                </span>
                <input
                  type="text"
                  dir={dir}
                  value={st}
                  onChange={(e) => {
                    const next = [...statements];
                    next[sIdx] = e.target.value;
                    onUpdate({ statements: next });
                  }}
                  placeholder={`Statement ${sIdx + 1}`}
                  className="min-h-[36px] flex-1 rounded-md border border-[#DCE1E8] bg-white px-2.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
                />
                {statements.length > 1 && (
                  <button
                    type="button"
                    aria-label="Remove statement"
                    onClick={() =>
                      onUpdate({ statements: statements.filter((_, idx) => idx !== sIdx) })
                    }
                    className="rounded p-1.5 text-[#94A3B8] hover:text-[#B91C1C]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="text"
                dir={dir}
                value={q.statementPrompt ?? ''}
                onChange={(e) => onUpdate({ statementPrompt: e.target.value })}
                placeholder={
                  qLang === 'bn'
                    ? 'নিচের কোনটি সঠিক?'
                    : 'Which of the following is correct?'
                }
                className="min-h-[36px] flex-1 rounded-md border border-[#DCE1E8] bg-white px-2.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
              />
              {statements.length < 5 && (
                <button
                  type="button"
                  onClick={() => onUpdate({ statements: [...statements, ''] })}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-[#DCE1E8] bg-white px-2.5 text-[11px] font-medium text-[#17202A]"
                >
                  <Plus className="h-3 w-3" />
                  Row
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (q.kind === 'cq') {
    const parts = q.parts ?? [];
    const applyPreset = (weights: number[]) => {
      const nextParts = weights.map((m, idx) => ({
        id: parts[idx]?.id ?? createId('p'),
        label: cqLabels[idx] ?? String(idx + 1),
        text: parts[idx]?.text ?? '',
        marks: m,
      }));
      onUpdate({
        parts: nextParts,
        marks: nextParts.reduce((s, p) => s + p.marks, 0),
      });
    };

    return (
      <div className="mt-2 space-y-2 border-t border-[#EEF1F5] pt-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-[#5B6575]">
            {uiLang === 'bn' ? 'অংশ ও নম্বর:' : 'Parts:'}
          </span>
          <button
            type="button"
            onClick={() => applyPreset([1, 2, 3, 4])}
            className="rounded-md border border-[#DCE1E8] bg-white px-2 py-1 text-[11px] font-medium text-[#17202A] hover:border-[#0F5E4D]"
          >
            1+2+3+4
          </button>
          <button
            type="button"
            onClick={() => applyPreset([2, 4, 4])}
            className="rounded-md border border-[#DCE1E8] bg-white px-2 py-1 text-[11px] font-medium text-[#17202A] hover:border-[#0F5E4D]"
          >
            Math 2+4+4
          </button>
          <button
            type="button"
            onClick={() => applyPreset([1, 4, 5])}
            className="rounded-md border border-[#DCE1E8] bg-white px-2 py-1 text-[11px] font-medium text-[#17202A] hover:border-[#0F5E4D]"
          >
            Quran 1+4+5
          </button>
          <input
            type="text"
            dir={dir}
            value={q.choiceNote ?? ''}
            onChange={(e) => onUpdate({ choiceNote: e.target.value })}
            placeholder={
              uiLang === 'bn'
                ? 'নির্দেশনা (যেমন: যেকোন ৫টি)'
                : uiLang === 'ar'
                ? 'ملاحظة (مثال: اختر ٢)'
                : 'Choice note (e.g. any 5)'
            }
            className="min-h-[30px] min-w-[130px] flex-1 rounded-md border border-[#DCE1E8] bg-white px-2 text-[11px] focus:border-[#0F5E4D] focus:outline-none"
          />
        </div>

        <div className="space-y-1.5">
          {parts.map((part, pIdx) => (
            <div key={part.id} className="flex items-start gap-1.5">
              <span className="mt-2 w-6 shrink-0 text-center text-xs font-semibold text-[#0F5E4D]">
                ({part.label})
              </span>
              <textarea
                rows={1}
                dir={dir}
                data-origin-key={`cqp:${q.id}:${part.id}`}
                value={part.text}
                onChange={(e) => {
                  const next = parts.map((p, i) =>
                    i === pIdx ? { ...p, text: e.target.value } : p
                  );
                  onUpdate({ parts: next });
                }}
                placeholder={`${part.label}) sub-question...`}
                className="min-h-[38px] flex-1 resize-y rounded-md border border-[#DCE1E8] bg-white px-2.5 py-1.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
              />
              <input
                type="number"
                min={1}
                max={20}
                aria-label={`Marks for ${part.label}`}
                value={part.marks}
                onChange={(e) => {
                  const m = Math.max(1, Number(e.target.value) || 1);
                  const next = parts.map((p, i) => (i === pIdx ? { ...p, marks: m } : p));
                  onUpdate({
                    parts: next,
                    marks: next.reduce((s, p) => s + p.marks, 0),
                  });
                }}
                className="min-h-[38px] w-12 shrink-0 rounded-md border border-[#DCE1E8] bg-white px-1.5 text-center font-mono text-xs tabular-nums"
              />
              {parts.length > 1 && (
                <button
                  type="button"
                  aria-label="Remove part"
                  onClick={() => {
                    const next = parts.filter((_, i) => i !== pIdx);
                    onUpdate({
                      parts: next,
                      marks: next.reduce((s, p) => s + p.marks, 0),
                    });
                  }}
                  className="mt-1 rounded p-1.5 text-[#94A3B8] hover:text-[#B91C1C]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            const next = [
              ...parts,
              {
                id: createId('p'),
                label: cqLabels[parts.length] ?? String(parts.length + 1),
                text: '',
                marks: 2,
              },
            ];
            onUpdate({
              parts: next,
              marks: next.reduce((s, p) => s + p.marks, 0),
            });
          }}
          className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-[#DCE1E8] bg-white px-2.5 text-[11px] font-medium text-[#17202A] hover:border-[#0F5E4D]"
        >
          <Plus className="h-3 w-3" />
          {uiLang === 'bn' ? 'অংশ যোগ করো' : uiLang === 'ar' ? 'إضافة جزء' : 'Add part'}
        </button>
      </div>
    );
  }

  if (q.kind === 'passage') {
    return (
      <div className="mt-2 space-y-2 border-t border-[#EEF1F5] pt-2">
        <input
          type="text"
          dir={dir}
          value={q.passageTitle ?? ''}
          onChange={(e) => onUpdate({ passageTitle: e.target.value })}
          placeholder={
            uiLang === 'bn'
              ? 'অনুচ্ছেদের শিরোনাম (ঐচ্ছিক)'
              : uiLang === 'ar'
              ? 'عنوان النص (اختياري)'
              : 'Passage title (optional)'
          }
          className="min-h-[38px] w-full rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1.5 text-xs font-medium focus:border-[#0F5E4D] focus:outline-none"
        />
        <textarea
          rows={4}
          dir={dir}
          value={q.passageBody ?? ''}
          onChange={(e) => onUpdate({ passageBody: e.target.value })}
          placeholder={
            uiLang === 'bn'
              ? 'মূল অনুচ্ছেদ বা উদ্দীপক এখানে লিখুন...'
              : uiLang === 'ar'
              ? 'الصق أو اكتب نص القراءة هنا...'
              : 'Paste or write the reading passage here...'
          }
          className="w-full rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-2 text-xs leading-relaxed focus:border-[#0F5E4D] focus:outline-none"
        />
      </div>
    );
  }

  if (q.kind === 'group') {
    const subItems = q.subItems ?? [];
    const subStyle: SubItemStyle =
      q.subStyle ?? (qLang === 'bn' ? 'bn-paren' : qLang === 'ar' ? 'ar-alpha' : 'en-paren');
    return (
      <div className="mt-2 space-y-2 border-t border-[#EEF1F5] pt-2">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <input
            type="text"
            dir={dir}
            value={q.choiceNote ?? ''}
            onChange={(e) => onUpdate({ choiceNote: e.target.value })}
            placeholder={
              uiLang === 'bn'
                ? 'যেমন: (যেকোন ৫টি)'
                : uiLang === 'ar'
                ? 'ملاحظة مثلاً: (خمسة فقط)'
                : 'Note e.g. (any 5)'
            }
            className="min-h-[36px] rounded-md border border-[#DCE1E8] bg-white px-2.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
          />
          <select
            aria-label={uiLang === 'bn' ? 'উপ-ক্রমিক ধরন' : uiLang === 'ar' ? 'نمط الترقيم الفرعي' : 'Sub-item numbering'}
            value={subStyle}
            onChange={(e) => onUpdate({ subStyle: e.target.value as SubItemStyle })}
            className="min-h-[36px] rounded-md border border-[#DCE1E8] bg-white px-2 text-xs focus:border-[#0F5E4D] focus:outline-none"
          >
            <option value="bn-paren">ক) খ) গ)</option>
            <option value="bn-num">১) ২) ৩)</option>
            <option value="en-paren">a) b) c)</option>
            <option value="roman">i) ii) iii)</option>
            <option value="ar-alpha">(أ) (ب) (ج)</option>
            <option value="ar-num">(١) (٢) (٣)</option>
          </select>
          <select
            aria-label={uiLang === 'bn' ? 'কলাম সংখ্যা' : uiLang === 'ar' ? 'عدد الأعمدة' : 'Columns'}
            value={q.subCols ?? 1}
            onChange={(e) => onUpdate({ subCols: Number(e.target.value) as 1 | 2 | 3 })}
            className="min-h-[36px] rounded-md border border-[#DCE1E8] bg-white px-2 text-xs focus:border-[#0F5E4D] focus:outline-none"
          >
            <option value={1}>{uiLang === 'bn' ? '১ কলাম' : uiLang === 'ar' ? 'عمود ١' : '1 col'}</option>
            <option value={2}>{uiLang === 'bn' ? '২ কলাম' : uiLang === 'ar' ? 'عمودان' : '2 cols'}</option>
            <option value={3}>{uiLang === 'bn' ? '৩ কলাম' : uiLang === 'ar' ? '٣ أعمدة' : '3 cols'}</option>
          </select>
        </div>

        <div className="space-y-1">
          <input
            type="text"
            dir={dir}
            value={q.wordList ?? ''}
            onChange={(e) => onUpdate({ wordList: e.target.value })}
            placeholder={
              uiLang === 'bn'
                ? 'শব্দ তালিকা (কমা দিয়ে আলাদা করুন, ঐচ্ছিক)'
                : uiLang === 'ar'
                ? 'قائمة كلمات (مفصولة بفاصلة، اختياري)'
                : 'Word list / Word bank (comma-separated, optional)'
            }
            className="min-h-[36px] w-full rounded-md border border-[#DCE1E8] bg-white px-2.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
          />
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-[#475569]">
            <input
              type="checkbox"
              checked={Boolean(q.wordListBoxed)}
              onChange={(e) => onUpdate({ wordListBoxed: e.target.checked })}
              className="accent-[#0F5E4D]"
            />
            {uiLang === 'bn'
              ? 'শব্দগুলো বক্সে দেখাও (Word Box)'
              : uiLang === 'ar'
              ? 'عرض قائمة الكلمات داخل إطار'
              : 'Show word list inside a box'}
          </label>
        </div>

        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-[#64748B]">
              {uiLang === 'bn'
                ? 'দ্রুত যোগ করতে Enter চাপুন'
                : uiLang === 'ar'
                ? 'اضغط Enter لإضافة بند جديد'
                : 'Press Enter to add next item'}
            </span>
            <button
              type="button"
              onClick={() => {
                setBulkOpen((v) => !v);
                setBulkText('');
              }}
              className="rounded-md border border-[#0F5E4D]/35 bg-white px-2 py-0.5 text-[11px] font-medium text-[#0F5E4D] hover:bg-[#F0FDF9]"
            >
              {uiLang === 'bn' ? 'একসাথে পেস্ট করুন' : uiLang === 'ar' ? 'لصق متعدد' : 'Bulk paste lines'}
            </button>
          </div>

          {bulkOpen && (
            <div className="space-y-1.5 rounded-md border border-[#0F5E4D]/30 bg-white p-2">
              <textarea
                rows={4}
                dir={dir}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={
                  uiLang === 'bn'
                    ? 'প্রতি লাইনে একটি প্রশ্ন/শব্দ পেস্ট করুন — আমরা নিজেই নম্বর বসিয়ে দেব।'
                    : uiLang === 'ar'
                    ? 'الصق بندًا في كل سطر وسيتم ترقيمها تلقائيًا.'
                    : 'Paste one item per line — numbering is added automatically.'
                }
                className="w-full rounded border border-[#DCE1E8] px-2 py-1.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBulkOpen(false)}
                  className="text-[11px] text-[#64748B] hover:text-[#17202A]"
                >
                  {uiLang === 'bn' ? 'বাতিল' : uiLang === 'ar' ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const lines = bulkText
                      .split('\n')
                      .map((l) => l.trim())
                      .filter(Boolean);
                    if (lines.length === 0) return;
                    const items = lines.map((line) => ({
                      id: createId('si'),
                      text: line.replace(/^[ক-হa-zA-Z0-9১-৯٠-٩]+\s*[).।:-]\s*/, ''),
                    }));
                    onUpdate({ subItems: [...subItems, ...items] });
                    setBulkText('');
                    setBulkOpen(false);
                  }}
                  className="rounded bg-[#0F5E4D] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#0B473A]"
                >
                  {uiLang === 'bn' ? 'যোগ করুন' : uiLang === 'ar' ? 'إضافة' : 'Add lines'}
                </button>
              </div>
            </div>
          )}

          {subItems.map((si, sIdx) => (
            <div key={si.id} className="flex items-center gap-1.5">
              <span className="w-6 shrink-0 text-center text-[11px] font-semibold text-[#64748B]">
                {formatSubItemLabel(sIdx, subStyle)}
              </span>
              <input
                type="text"
                dir={dir}
                data-origin-key={`si:${q.id}:${si.id}`}
                ref={(el) => {
                  if (el && pendingFocusIdRef.current === si.id) {
                    pendingFocusIdRef.current = null;
                    el.focus();
                  }
                }}
                value={si.text}
                onChange={(e) =>
                  onUpdate({
                    subItems: subItems.map((item, i) =>
                      i === sIdx ? { ...item, text: e.target.value } : item
                    ),
                  })
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    const newId = createId('si');
                    pendingFocusIdRef.current = newId;
                    const next = [...subItems];
                    next.splice(sIdx + 1, 0, { id: newId, text: '' });
                    onUpdate({ subItems: next });
                  }
                }}
                placeholder={`Item ${sIdx + 1}`}
                className="min-h-[36px] flex-1 rounded-md border border-[#DCE1E8] bg-white px-2.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
              />
              <input
                type="number"
                min={0}
                value={si.marks ?? ''}
                onChange={(e) => {
                  const val = e.target.value;
                  onUpdate({
                    subItems: subItems.map((item, i) =>
                      i === sIdx ? { ...item, marks: val ? Math.max(0, Number(val) || 0) : undefined } : item
                    ),
                  });
                }}
                placeholder="mk"
                title={uiLang === 'bn' ? 'আইটেম নম্বর (ঐচ্ছিক)' : 'Item mark (optional)'}
                className="min-h-[36px] w-11 shrink-0 rounded-md border border-[#DCE1E8] bg-white px-1 text-center font-mono text-[11px] tabular-nums"
              />
              <button
                type="button"
                aria-label="Remove item"
                onClick={() => onUpdate({ subItems: subItems.filter((_, i) => i !== sIdx) })}
                className="rounded p-1.5 text-[#94A3B8] hover:text-[#B91C1C]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => {
              const newId = createId('si');
              pendingFocusIdRef.current = newId;
              onUpdate({
                subItems: [...subItems, { id: newId, text: '' }],
              });
            }}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-[#DCE1E8] bg-white px-2.5 text-[11px] font-medium text-[#17202A] hover:border-[#0F5E4D]"
          >
            <Plus className="h-3 w-3" />
            {uiLang === 'bn' ? 'আইটেম যোগ করো' : uiLang === 'ar' ? 'إضافة بند' : 'Add item'}
          </button>
        </div>
      </div>
    );
  }

  if (q.kind === 'table') {
    const headers = q.tableHeaders ?? ['Column A', 'Column B'];
    const rows = q.tableRows ?? [['', '']];
    const colCount = Math.max(1, headers.length);

    return (
      <div className="mt-2 space-y-2 border-t border-[#EEF1F5] pt-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-[#5B6575]">
            {uiLang === 'bn' ? 'ছকের কলাম ও সারি' : 'Table columns & rows'}
          </span>
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-[#475569]">
            <input
              type="checkbox"
              checked={Boolean(q.tableCompact)}
              onChange={(e) => onUpdate({ tableCompact: e.target.checked })}
              className="accent-[#0F5E4D]"
            />
            {uiLang === 'bn' ? 'কমপ্যাক্ট ছক' : 'Compact'}
          </label>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="min-w-[260px] space-y-1.5">
            <div className="flex items-center gap-1">
              {headers.map((h, cIdx) => (
                <input
                  key={cIdx}
                  type="text"
                  dir={dir}
                  value={h}
                  onChange={(e) => {
                    const nextH = [...headers];
                    nextH[cIdx] = e.target.value;
                    onUpdate({ tableHeaders: nextH });
                  }}
                  placeholder={`Col ${cIdx + 1}`}
                  className="min-h-[34px] min-w-[90px] flex-1 rounded-md border border-[#0F5E4D]/35 bg-[#F0FDF9] px-2 text-xs font-semibold text-[#0F5E4D] focus:border-[#0F5E4D] focus:outline-none"
                />
              ))}
              <span className="w-7 shrink-0" />
            </div>

            {rows.map((row, rIdx) => (
              <div key={rIdx} className="flex items-center gap-1">
                {Array.from({ length: colCount }).map((_, cIdx) => (
                  <input
                    key={cIdx}
                    type="text"
                    dir={dir}
                    value={row[cIdx] ?? ''}
                    onChange={(e) => {
                      const nextRows = rows.map((r, ri) => {
                        if (ri !== rIdx) return r;
                        const copy = Array.from({ length: colCount }, (_, ci) => r[ci] ?? '');
                        copy[cIdx] = e.target.value;
                        return copy;
                      });
                      onUpdate({ tableRows: nextRows });
                    }}
                    placeholder={`R${rIdx + 1}C${cIdx + 1}`}
                    className="min-h-[34px] min-w-[90px] flex-1 rounded-md border border-[#DCE1E8] bg-white px-2 text-xs focus:border-[#0F5E4D] focus:outline-none"
                  />
                ))}
                <button
                  type="button"
                  aria-label="Remove row"
                  onClick={() => onUpdate({ tableRows: rows.filter((_, i) => i !== rIdx) })}
                  className="w-7 shrink-0 rounded p-1 text-[#94A3B8] hover:text-[#B91C1C]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() =>
              onUpdate({ tableRows: [...rows, Array.from({ length: colCount }, () => '')] })
            }
            className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-[#DCE1E8] bg-white px-2.5 text-[11px] font-medium text-[#17202A]"
          >
            <Plus className="h-3 w-3" />
            Row
          </button>
          {colCount < 5 && (
            <button
              type="button"
              onClick={() =>
                onUpdate({
                  tableHeaders: [...headers, `Col ${colCount + 1}`],
                  tableRows: rows.map((r) => [...r, '']),
                })
              }
              className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-[#DCE1E8] bg-white px-2.5 text-[11px] font-medium text-[#17202A]"
            >
              <Plus className="h-3 w-3" />
              Column
            </button>
          )}
          {colCount > 2 && (
            <button
              type="button"
              onClick={() =>
                onUpdate({
                  tableHeaders: headers.slice(0, -1),
                  tableRows: rows.map((r) => r.slice(0, -1)),
                })
              }
              className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-[#DCE1E8] bg-white px-2.5 text-[11px] font-medium text-[#B91C1C]"
            >
              - Column
            </button>
          )}
        </div>
      </div>
    );
  }

  if (q.kind === 'grid') {
    const mode: GridMode = q.gridMode ?? 'empty';
    const cols = q.gridCols ?? 5;
    const rows = q.gridRows ?? 1;
    const total = cols * rows;
    const cells = Array.from({ length: total }, (_, i) => q.gridCells?.[i] ?? '');

    const resizeGrid = (nextCols: number, nextRows: number) => {
      const c = Math.max(2, Math.min(12, nextCols));
      const r = Math.max(1, Math.min(6, nextRows));
      onUpdate({
        gridCols: c,
        gridRows: r,
        gridCells: Array.from({ length: c * r }, (_, i) => q.gridCells?.[i] ?? ''),
      });
    };

    return (
      <div className="mt-2 space-y-2 border-t border-[#EEF1F5] pt-2">
        <div className="grid grid-cols-3 gap-2">
          <select
            aria-label="Grid mode"
            value={mode}
            onChange={(e) => onUpdate({ gridMode: e.target.value as GridMode })}
            className="min-h-[36px] rounded-md border border-[#DCE1E8] bg-white px-2 text-xs focus:border-[#0F5E4D] focus:outline-none"
          >
            <option value="empty">Empty</option>
            <option value="fill">Fill blank</option>
            <option value="arrange">Arrange</option>
            <option value="label-eq">Label = Box</option>
          </select>
          <input
            type="number"
            min={2}
            max={12}
            aria-label="Grid columns"
            value={cols}
            onChange={(e) => resizeGrid(Number(e.target.value) || 5, rows)}
            className="min-h-[36px] rounded-md border border-[#DCE1E8] bg-white px-2 text-center font-mono text-xs"
          />
          <input
            type="number"
            min={1}
            max={6}
            aria-label="Grid rows"
            value={rows}
            onChange={(e) => resizeGrid(cols, Number(e.target.value) || 1)}
            className="min-h-[36px] rounded-md border border-[#DCE1E8] bg-white px-2 text-center font-mono text-xs"
          />
        </div>

        {mode === 'arrange' && (
          <input
            type="text"
            dir={dir}
            value={q.gridArrangeText ?? ''}
            onChange={(e) => onUpdate({ gridArrangeText: e.target.value })}
            placeholder="h - a - e - b - c - d"
            className="min-h-[36px] w-full rounded-md border border-[#DCE1E8] bg-white px-2.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
          />
        )}

        {(mode === 'fill' || mode === 'label-eq') && (
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
            {cells.map((val, idx) => (
              <input
                key={idx}
                type="text"
                dir={dir}
                value={val}
                onChange={(e) => {
                  const next = [...cells];
                  next[idx] = e.target.value;
                  onUpdate({ gridCells: next });
                }}
                placeholder={mode === 'label-eq' ? `${idx + 1}=` : `#${idx + 1}`}
                className="min-h-[36px] rounded-md border border-[#DCE1E8] bg-white px-2 text-center text-xs focus:border-[#0F5E4D] focus:outline-none"
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  if (q.kind === 'drawing') {
    const drawings = q.drawings ?? [{ id: createId('dr'), shape: 'mango' as DrawingShapeId, caption: '' }];
    return (
      <div className="mt-2 space-y-1.5 border-t border-[#EEF1F5] pt-2">
        {drawings.map((dr, idx) => (
          <div key={dr.id} className="flex flex-wrap items-center gap-1.5">
            <select
              aria-label="Drawing shape"
              value={dr.shape}
              onChange={(e) =>
                onUpdate({
                  drawings: drawings.map((item, i) =>
                    i === idx ? { ...item, shape: e.target.value as DrawingShapeId } : item
                  ),
                })
              }
              className="min-h-[36px] rounded-md border border-[#DCE1E8] bg-white px-2 text-xs focus:border-[#0F5E4D] focus:outline-none"
            >
              {DRAWING_SHAPE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {uiLang === 'bn' ? opt.labelBn : opt.labelEn}
                </option>
              ))}
            </select>
            <input
              type="text"
              dir={dir}
              value={dr.caption}
              onChange={(e) =>
                onUpdate({
                  drawings: drawings.map((item, i) =>
                    i === idx ? { ...item, caption: e.target.value } : item
                  ),
                })
              }
              placeholder={uiLang === 'bn' ? 'নাম / ক্যাপশন' : 'Caption'}
              className="min-h-[36px] flex-1 rounded-md border border-[#DCE1E8] bg-white px-2.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
            />
            {drawings.length > 1 && (
              <button
                type="button"
                aria-label="Remove drawing"
                onClick={() => onUpdate({ drawings: drawings.filter((_, i) => i !== idx) })}
                className="rounded p-1.5 text-[#94A3B8] hover:text-[#B91C1C]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          onClick={() =>
            onUpdate({
              drawings: [...drawings, { id: createId('dr'), shape: 'flower', caption: '' }],
            })
          }
          className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-[#DCE1E8] bg-white px-2.5 text-[11px] font-medium text-[#17202A]"
        >
          <Plus className="h-3 w-3" />
          {uiLang === 'bn' ? 'আরেকটি ছবি যোগ করো' : 'Add shape'}
        </button>
      </div>
    );
  }

  if (q.kind === 'writing') {
    return (
      <div className="mt-2 grid grid-cols-1 gap-2 border-t border-[#EEF1F5] pt-2 sm:grid-cols-3">
        <label className="flex flex-col gap-0.5 text-[11px] text-[#5B6575]">
          Boxes / row
          <input
            type="number"
            min={2}
            max={12}
            value={q.boxCount ?? 6}
            onChange={(e) => onUpdate({ boxCount: Math.max(2, Math.min(12, Number(e.target.value) || 6)) })}
            className="min-h-[36px] rounded-md border border-[#DCE1E8] bg-white px-2 font-mono text-xs"
          />
        </label>
        <label className="flex flex-col gap-0.5 text-[11px] text-[#5B6575]">
          Rows
          <input
            type="number"
            min={1}
            max={6}
            value={q.boxRows ?? 2}
            onChange={(e) => onUpdate({ boxRows: Math.max(1, Math.min(6, Number(e.target.value) || 2)) })}
            className="min-h-[36px] rounded-md border border-[#DCE1E8] bg-white px-2 font-mono text-xs"
          />
        </label>
        <label className="flex flex-col gap-0.5 text-[11px] text-[#5B6575]">
          Trace text
          <input
            type="text"
            dir={dir}
            value={q.traceText ?? ''}
            onChange={(e) => onUpdate({ traceText: e.target.value })}
            placeholder="ক / A / أ"
            className="min-h-[36px] rounded-md border border-[#DCE1E8] bg-white px-2 text-xs"
          />
        </label>
      </div>
    );
  }

  if (q.kind === 'short' || q.kind === 'fill') {
    return (
      <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-[#EEF1F5] pt-2 text-[11px] text-[#5B6575]">
        <input
          type="text"
          dir={dir}
          value={q.answerText ?? ''}
          onChange={(e) => onUpdate({ answerText: e.target.value })}
          placeholder={
            uiLang === 'bn'
              ? 'উত্তর / সংকেত (ঐচ্ছিক, উত্তরমালা পাতার জন্য)'
              : uiLang === 'ar'
              ? 'الإجابة / تلميح (اختياري لصفحة الإجابات)'
              : 'Answer / hint (optional, for Answer Key)'
          }
          className="min-h-[34px] min-w-[160px] flex-1 rounded-md border border-[#DCE1E8] bg-white px-2.5 text-xs focus:border-[#0F5E4D] focus:outline-none"
        />
        {q.kind === 'short' && (
          <label className="inline-flex items-center gap-1.5">
            {uiLang === 'bn' ? 'লেখার লাইন:' : uiLang === 'ar' ? 'الأسطر:' : 'Lines:'}
            <input
              type="number"
              min={0}
              max={8}
              value={q.lines ?? 0}
              onChange={(e) => onUpdate({ lines: Math.max(0, Math.min(8, Number(e.target.value) || 0)) })}
              className="min-h-[34px] w-14 rounded-md border border-[#DCE1E8] bg-white px-2 text-center font-mono text-xs tabular-nums"
            />
          </label>
        )}
      </div>
    );
  }

  return null;
}
