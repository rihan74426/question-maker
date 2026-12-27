import { useState } from 'react';
import { ChevronDown, ChevronUp, Plus } from 'lucide-react';
import { UILang } from '../types';
import {
  QUESTION_TEMPLATES,
  QuestionTemplateCategory,
  QuestionTemplateId,
} from '../data/questionTemplates';

interface QuestionTemplatePickerProps {
  uiLang: UILang;
  onSelectTemplate: (id: QuestionTemplateId) => void;
  defaultExpanded?: boolean;
}

export default function QuestionTemplatePicker({
  uiLang,
  onSelectTemplate,
  defaultExpanded = false,
}: QuestionTemplatePickerProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [cat, setCat] = useState<QuestionTemplateCategory>('exam');

  const coreTemplates = QUESTION_TEMPLATES.filter((t) => t.category === 'core');
  const activeExtra = QUESTION_TEMPLATES.filter((t) => t.category === cat);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {coreTemplates.map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            onClick={() => onSelectTemplate(tpl.id)}
            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#DCE1E8] bg-white px-2.5 text-xs font-medium text-[#17202A] hover:border-[#0F5E4D] hover:text-[#0F5E4D]"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            <span>{tpl.labels[uiLang]}</span>
          </button>
        ))}

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#0F5E4D]/35 bg-[#F0FDF9] px-2.5 text-xs font-semibold text-[#0F5E4D] hover:bg-[#E1F7F1]"
        >
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          {uiLang === 'bn'
            ? 'আরও ধরন (ছক, মিলকরণ, প্লে-কেজি)'
            : uiLang === 'ar'
            ? 'أنواع أخرى'
            : 'More types (21+)'}
        </button>
      </div>

      {expanded && (
        <div className="space-y-2 rounded-lg border border-[#DCE1E8] bg-[#FAFBFD] p-2.5">
          <div className="inline-flex rounded-lg border border-[#DCE1E8] bg-white p-0.5">
            <button
              type="button"
              onClick={() => setCat('exam')}
              className={`min-h-[32px] rounded-md px-2.5 text-[11px] font-medium transition-colors ${
                cat === 'exam' ? 'bg-[#0F5E4D] text-white' : 'text-[#475569] hover:text-[#17202A]'
              }`}
            >
              {uiLang === 'bn'
                ? 'স্কুল / মাদরাসা / কোচিং'
                : uiLang === 'ar'
                ? 'مدرسة / معهد'
                : 'School / Madrasa'}
            </button>
            <button
              type="button"
              onClick={() => setCat('kg')}
              className={`min-h-[32px] rounded-md px-2.5 text-[11px] font-medium transition-colors ${
                cat === 'kg' ? 'bg-[#0F5E4D] text-white' : 'text-[#475569] hover:text-[#17202A]'
              }`}
            >
              {uiLang === 'bn'
                ? 'প্লে / নার্সারি / কেজি'
                : uiLang === 'ar'
                ? 'تمهيدي / روضة'
                : 'Play / Nursery / KG'}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {activeExtra.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => onSelectTemplate(tpl.id)}
                className="flex min-h-[38px] items-center gap-1 rounded-lg border border-[#DCE1E8] bg-white px-2.5 py-1.5 text-start text-[11.5px] font-medium text-[#17202A] hover:border-[#0F5E4D] hover:text-[#0F5E4D]"
              >
                <Plus className="h-3 w-3 shrink-0 text-[#0F5E4D]" />
                <span className="truncate">{tpl.labels[uiLang]}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
