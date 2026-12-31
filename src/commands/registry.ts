import type { QuestionKind, UILang } from '../types';

export interface QuickCommandItem {
  id: string;
  label: Record<UILang, string>;
  keywords: string[];
  group: 'insert' | 'layout' | 'spacing' | 'export' | 'history';
  execute: () => void;
}

export function buildEditorCommands(actions: {
  addQuestion: (kind: QuestionKind) => void;
  setColumns: (cols: 1 | 2) => void;
  setSpacing: (lineSpacing: number, questionGapPx: number) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onPrint?: () => void;
  onExportJson?: () => void;
}): QuickCommandItem[] {
  const items: QuickCommandItem[] = [
    {
      id: 'insert-mcq',
      group: 'insert',
      label: { en: 'Add MCQ question', bn: 'বহুনির্বাচনি (MCQ) যোগ করুন', ar: 'إضافة سؤال اختيار من متعدد' },
      keywords: ['mcq', 'multiple choice', 'add', 'insert', 'বহুনির্বাচনি', 'اختيار', 'متعدد', 'إضافة'],
      execute: () => actions.addQuestion('mcq'),
    },
    {
      id: 'insert-short',
      group: 'insert',
      label: { en: 'Add Short question', bn: 'সংক্ষিপ্ত প্রশ্ন যোগ করুন', ar: 'إضافة سؤال قصير' },
      keywords: ['short', 'add', 'question', 'সংক্ষিপ্ত', 'قصير', 'سؤال'],
      execute: () => actions.addQuestion('short'),
    },
    {
      id: 'insert-cq',
      group: 'insert',
      label: { en: 'Add Creative (CQ) question', bn: 'সৃজনশীল (CQ) যোগ করুন', ar: 'إضافة سؤال إبداعي' },
      keywords: ['cq', 'creative', 'stem', 'সৃজনশীল', 'إبداعي', 'مقالي'],
      execute: () => actions.addQuestion('cq'),
    },
    {
      id: 'insert-section',
      group: 'insert',
      label: { en: 'Add Section heading', bn: 'নতুন বিভাগ (Section) যোগ করুন', ar: 'إضافة عنوان قسم' },
      keywords: ['section', 'heading', 'বিভাগ', 'قسم', 'عنوان'],
      execute: () => actions.addQuestion('section'),
    },
    {
      id: 'layout-1col',
      group: 'layout',
      label: { en: 'Switch to 1 column', bn: '১ কলামে পরিবর্তন করুন', ar: 'التبديل إلى عمود واحد' },
      keywords: ['1 column', 'single', 'layout', 'কলাম', 'عمود', 'واحد', 'تخطيط'],
      execute: () => actions.setColumns(1),
    },
    {
      id: 'layout-2col',
      group: 'layout',
      label: { en: 'Switch to 2 columns', bn: '২ কলামে পরিবর্তন করুন', ar: 'التبديل إلى عمودين' },
      keywords: ['2 columns', 'two', 'split', 'layout', 'কলাম', 'عمودين', 'عمود', 'تخطيط'],
      execute: () => actions.setColumns(2),
    },
    {
      id: 'spacing-tight',
      group: 'spacing',
      label: { en: 'Spacing: Tight (1.45 / 10px)', bn: 'ফাঁকা জায়গা: চাপা (১.৪৫ / ১০px)', ar: 'تباعد: ضيق' },
      keywords: ['spacing', 'tight', 'compact', 'line', 'gap', 'ফাঁকা', 'تباعد', 'ضيق'],
      execute: () => actions.setSpacing(1.45, 10),
    },
    {
      id: 'spacing-normal',
      group: 'spacing',
      label: { en: 'Spacing: Normal (1.72 / 16px)', bn: 'ফাঁকা জায়গা: স্বাভাবিক (১.৭২ / ১৬px)', ar: 'تباعد: عادي' },
      keywords: ['spacing', 'normal', 'default', 'line', 'gap', 'ফাঁকা', 'تباعد', 'عادي'],
      execute: () => actions.setSpacing(1.72, 16),
    },
    {
      id: 'spacing-roomy',
      group: 'spacing',
      label: { en: 'Spacing: Roomy (2.05 / 26px)', bn: 'ফাঁকা জায়গা: প্রশস্ত (২.০৫ / ২৬px)', ar: 'تباعد: واسع' },
      keywords: ['spacing', 'roomy', 'wide', 'gap', 'breathing', 'ফাঁকা', 'تباعد', 'واسع'],
      execute: () => actions.setSpacing(2.05, 26),
    },
  ];

  if (actions.onUndo) {
    items.push({
      id: 'history-undo',
      group: 'history',
      label: { en: 'Undo last change', bn: 'আগের অবস্থায় ফিরুন (Undo)', ar: 'تراجع عن آخر تعديل' },
      keywords: ['undo', 'revert', 'back', 'পূর্বাবস্থা', 'আগের', 'تراجع', 'رجوع'],
      execute: actions.onUndo,
    });
  }
  if (actions.onRedo) {
    items.push({
      id: 'history-redo',
      group: 'history',
      label: { en: 'Redo last change', bn: 'পুনরায় করুন (Redo)', ar: 'إعادة آخر تعديل' },
      keywords: ['redo', 'forward', 'إعادة'],
      execute: actions.onRedo,
    });
  }
  if (actions.onPrint) {
    items.push({
      id: 'export-print',
      group: 'export',
      label: { en: 'Print / Save as PDF', bn: 'প্রিন্ট / PDF সংরক্ষণ', ar: 'طباعة / حفظ كـ PDF' },
      keywords: ['print', 'pdf', 'export', 'প্রিন্ট', 'طباعة', 'تصدير'],
      execute: actions.onPrint,
    });
  }
  if (actions.onExportJson) {
    items.push({
      id: 'export-json',
      group: 'export',
      label: { en: 'Export paper backup (JSON)', bn: 'প্রশ্নপত্র ব্যাকআপ (JSON)', ar: 'تصدير نسخة احتياطية JSON' },
      keywords: ['json', 'backup', 'export', 'download', 'ব্যাকআপ', 'نسخة', 'احتياطية', 'تصدير'],
      execute: actions.onExportJson,
    });
  }

  return items;
}

export function filterCommands(items: QuickCommandItem[], query: string, uiLang: UILang): QuickCommandItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  return items.filter(
    (item) =>
      item.label[uiLang].toLowerCase().includes(q) ||
      item.label.en.toLowerCase().includes(q) ||
      item.label.ar.toLowerCase().includes(q) ||
      item.label.bn.toLowerCase().includes(q) ||
      item.keywords.some((kw) => kw.toLowerCase().includes(q))
  );
}
