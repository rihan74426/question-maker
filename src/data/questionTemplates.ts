import { PaperLang, PaperPurpose, PaperQuestion, SubItemStyle, UILang } from '../types';
import { createId, getCQPartLabels } from '../utils/numbering';

export type QuestionTemplateCategory = 'core' | 'exam' | 'kg';

export type QuestionTemplateId =
  | 'mcq'
  | 'multi_mcq'
  | 'cq'
  | 'cq_math'
  | 'cq_quran'
  | 'short'
  | 'fill'
  | 'section'
  | 'passage'
  | 'true_false'
  | 'word_meaning'
  | 'word_box'
  | 'matching'
  | 'complete_table'
  | 'stats_table'
  | 'translation'
  | 'rearrange'
  | 'make_sentences'
  | 'grammar'
  | 'poem_surah'
  | 'writing_task'
  | 'oral'
  | 'grid_empty'
  | 'grid_fill'
  | 'grid_arrange'
  | 'grid_label'
  | 'drawing'
  | 'writing';

export interface QuestionTemplateDef {
  id: QuestionTemplateId;
  category: QuestionTemplateCategory;
  labels: Record<UILang, string>;
}

export const QUESTION_TEMPLATES: QuestionTemplateDef[] = [
  // Core question types
  { id: 'mcq', category: 'core', labels: { bn: 'বহুনির্বাচনি (MCQ)', en: 'MCQ', ar: 'اختيار من متعدد' } },
  { id: 'multi_mcq', category: 'core', labels: { bn: 'বহুপদী MCQ (i, ii, iii)', en: 'Multi-stmt MCQ', ar: 'اختيار متعدد العبارات' } },
  { id: 'short', category: 'core', labels: { bn: 'সংক্ষিপ্ত প্রশ্ন', en: 'Short Q', ar: 'سؤال قصير' } },
  { id: 'fill', category: 'core', labels: { bn: 'শূন্যস্থান পূরণ', en: 'Fill Blank', ar: 'املأ الفراغ' } },
  { id: 'cq', category: 'core', labels: { bn: 'সৃজনশীল (১+২+৩+৪)', en: 'CQ (1+2+3+4)', ar: 'إبداعي (1+2+3+4)' } },
  { id: 'cq_math', category: 'core', labels: { bn: 'গণিত CQ (২+৪+৪)', en: 'Math CQ (2+4+4)', ar: 'رياضيات (2+4+4)' } },
  { id: 'cq_quran', category: 'core', labels: { bn: 'কুরআন/আরবি CQ (১+৪+৫)', en: 'Quran CQ (1+4+5)', ar: 'قرآن/عربي (1+4+5)' } },

  // Authentic school, madrasa & coaching exam types from real PDFs
  { id: 'section', category: 'exam', labels: { bn: 'বিভাগ / শিরোনাম', en: 'Section Head', ar: 'عنوان قسم' } },
  { id: 'passage', category: 'exam', labels: { bn: 'অনুচ্ছেদ / উদ্দীপক', en: 'Passage / Uddipok', ar: 'نص قراءة' } },
  { id: 'true_false', category: 'exam', labels: { bn: 'সত্য / মিথ্যা (T/F)', en: 'True / False', ar: 'صح أم خطأ' } },
  { id: 'word_meaning', category: 'exam', labels: { bn: 'শব্দার্থ (Word Meaning)', en: 'Word Meaning', ar: 'معاني الكلمات' } },
  { id: 'word_box', category: 'exam', labels: { bn: 'বক্স থেকে শূন্যস্থান', en: 'Word Box Cloze', ar: 'فراغات من الصندوق' } },
  { id: 'matching', category: 'exam', labels: { bn: 'ডান-বাম মিলকরণ', en: 'Match Col A/B', ar: 'صل العمودين' } },
  { id: 'complete_table', category: 'exam', labels: { bn: 'তথ্য ছক পূরণ', en: 'Info Table', ar: 'إكمال الجدول' } },
  { id: 'stats_table', category: 'exam', labels: { bn: 'পরিসংখ্যান ছক', en: 'Frequency Table', ar: 'جدول تكراري' } },
  { id: 'translation', category: 'exam', labels: { bn: 'অনুবাদ (Translation)', en: 'Translation', ar: 'ترجمة' } },
  { id: 'rearrange', category: 'exam', labels: { bn: 'সাজিয়ে লেখা (Rearrange)', en: 'Rearrange', ar: 'إعادة ترتيب' } },
  { id: 'make_sentences', category: 'exam', labels: { bn: 'বাক্য গঠন', en: 'Make Sentences', ar: 'كوّن جملاً' } },
  { id: 'grammar', category: 'exam', labels: { bn: 'ব্যাকরণ / কাওয়াইদ', en: 'Grammar Task', ar: 'قواعد / صرف ونحو' } },
  { id: 'poem_surah', category: 'exam', labels: { bn: 'কবিতা / সূরা / দুআ', en: 'Poem / Surah / Dua', ar: 'سورة / دعاء / نشيد' } },
  { id: 'writing_task', category: 'exam', labels: { bn: 'রচনা / পত্র / Paragraph', en: 'Writing / Letter', ar: 'تعبير / رسالة' } },
  { id: 'oral', category: 'exam', labels: { bn: 'মৌখিক / হিফয', en: 'Oral / Hifz', ar: 'شفهي / حفظ' } },

  // Play, Nursery & KG write-on sheets
  { id: 'grid_empty', category: 'kg', labels: { bn: 'খালি ঘর (লেখা)', en: 'Empty Box Grid', ar: 'مربعات فارغة' } },
  { id: 'grid_fill', category: 'kg', labels: { bn: 'ঘর পূরণ (Fill Grid)', en: 'Fill-in Grid', ar: 'شبكة فراغات' } },
  { id: 'grid_arrange', category: 'kg', labels: { bn: 'সাজিয়ে বক্সে লেখো', en: 'Arrange Grid', ar: 'رتّب في المربعات' } },
  { id: 'grid_label', category: 'kg', labels: { bn: 'সমান চিহ্ন ঘর (A= )', en: 'Label = Box', ar: 'مطابقة بالرمز' } },
  { id: 'drawing', category: 'kg', labels: { bn: 'ছবি আঁকা / রং করা', en: 'Drawing / Color', ar: 'رسم وتلوين' } },
  { id: 'writing', category: 'kg', labels: { bn: 'হাতের লেখার বক্স', en: 'Writing Boxes', ar: 'مربعات الخط' } },
];

export function buildQuestionFromTemplate(
  id: QuestionTemplateId,
  lang: PaperLang,
  purpose: PaperPurpose = 'question-paper'
): PaperQuestion {
  const cqLabels = getCQPartLabels(lang);
  const defaultSubStyle: SubItemStyle =
    lang === 'bn' ? 'bn-paren' : lang === 'ar' ? 'ar-alpha' : 'en-paren';

  switch (id) {
    case 'section':
      return {
        id: createId('sec'),
        kind: 'section',
        text: lang === 'bn' ? 'নতুন বিভাগ' : lang === 'ar' ? 'قسم جديد' : 'New Section',
        subtitle: '',
        marks: 0,
      };
    case 'mcq':
      return {
        id: createId('q'),
        kind: 'mcq',
        text: '',
        marks: 1,
        options: ['', '', '', ''],
        answerIndex: 0,
        mcqCols: 'auto',
      };
    case 'multi_mcq':
      return {
        id: createId('q'),
        kind: 'mcq',
        text:
          lang === 'bn'
            ? 'নিচের তথ্যগুলো লক্ষ করো:'
            : lang === 'ar'
            ? 'تأمل العبارات التالية:'
            : 'Read the following statements:',
        statements: ['', '', ''],
        statementPrompt:
          lang === 'bn'
            ? 'নিচের কোনটি সঠিক?'
            : lang === 'ar'
            ? 'أي مما يلي صحيح؟'
            : 'Which of the following is correct?',
        options:
          lang === 'bn'
            ? ['i ও ii', 'i ও iii', 'ii ও iii', 'i, ii ও iii']
            : lang === 'ar'
            ? ['i و ii', 'i و iii', 'ii و iii', 'i و ii و iii']
            : ['i & ii', 'i & iii', 'ii & iii', 'i, ii & iii'],
        answerIndex: 0,
        marks: 1,
        mcqCols: 2,
      };
    case 'cq':
      return {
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
    case 'cq_math':
      return {
        id: createId('q'),
        kind: 'cq',
        text: '',
        marks: 10,
        parts: [
          { id: createId('p'), label: cqLabels[0], text: '', marks: 2 },
          { id: createId('p'), label: cqLabels[1], text: '', marks: 4 },
          { id: createId('p'), label: cqLabels[2], text: '', marks: 4 },
        ],
      };
    case 'cq_quran':
      return {
        id: createId('q'),
        kind: 'cq',
        text: '',
        marks: 10,
        parts: [
          { id: createId('p'), label: cqLabels[0], text: '', marks: 1 },
          { id: createId('p'), label: cqLabels[1], text: '', marks: 4 },
          { id: createId('p'), label: cqLabels[2], text: '', marks: 5 },
        ],
      };
    case 'short':
      return {
        id: createId('q'),
        kind: 'short',
        text: '',
        marks: 2,
        lines: purpose === 'write-on-sheet' ? 2 : 0,
      };
    case 'fill':
      return {
        id: createId('q'),
        kind: 'fill',
        text: '___',
        marks: 1,
      };
    case 'passage':
      return {
        id: createId('q'),
        kind: 'passage',
        text:
          lang === 'bn'
            ? 'নিচের অনুচ্ছেদটি পড়ে প্রশ্নগুলোর উত্তর দাও:'
            : lang === 'ar'
            ? 'اقرأ الفقرة التالية وأجب عن الأسئلة:'
            : 'Read the passage carefully and answer the questions:',
        passageTitle: lang === 'en' ? 'Seen Passage' : lang === 'bn' ? 'অনুচ্ছেদ' : 'نص القراءة',
        passageBody: '',
        marks: 0,
      };
    case 'true_false':
      return {
        id: createId('q'),
        kind: 'group',
        text:
          lang === 'bn'
            ? 'সত্য হলে "সত্য" এবং মিথ্যা হলে সঠিক উত্তর লেখো:'
            : lang === 'ar'
            ? 'اكتب (صح) أو (خطأ) مع التصحيح:'
            : 'Write "True" or "False". If false, give the correct answer:',
        marks: 5,
        subStyle: defaultSubStyle,
        subCols: 1,
        subItems: [
          { id: createId('si'), text: '', marks: 1 },
          { id: createId('si'), text: '', marks: 1 },
          { id: createId('si'), text: '', marks: 1 },
          { id: createId('si'), text: '', marks: 1 },
          { id: createId('si'), text: '', marks: 1 },
        ],
      };
    case 'word_meaning':
      return {
        id: createId('q'),
        kind: 'group',
        text:
          lang === 'bn'
            ? 'নিচের শব্দগুলোর অর্থ লেখো:'
            : lang === 'ar'
            ? 'اكتب معاني الكلمات التالية:'
            : 'Write the meaning of the following words:',
        choiceNote: lang === 'bn' ? '(যেকোন ৫টি)' : lang === 'ar' ? '(خمسة فقط)' : '(any 5)',
        wordList:
          lang === 'bn' ? 'সততা, শ্রদ্ধা, মেধা, ধৈর্য, ঐক্য' : lang === 'ar' ? 'علم، أدب، صدق، صبر، كتاب' : 'Honest, Brave, Kind, Wisdom, Unity',
        wordListBoxed: false,
        marks: 5,
        subStyle: defaultSubStyle,
        subCols: 2,
        subItems: [],
      };
    case 'word_box':
      return {
        id: createId('q'),
        kind: 'group',
        text:
          lang === 'bn'
            ? 'বক্স থেকে সঠিক শব্দ নিয়ে শূন্যস্থান পূরণ করো:'
            : lang === 'ar'
            ? 'املأ الفراغات من الصندوق التالي:'
            : 'Fill in the blanks with suitable words from the box:',
        wordList:
          lang === 'bn' ? 'শব্দ১, শব্দ২, শব্দ৩, শব্দ৪, শব্দ৫' : lang === 'ar' ? 'كلمة١، كلمة٢، كلمة٣، كلمة٤' : 'word1, word2, word3, word4, word5',
        wordListBoxed: true,
        marks: 5,
        subStyle: defaultSubStyle,
        subCols: 1,
        subItems: [
          { id: createId('si'), text: '___' },
          { id: createId('si'), text: '___' },
          { id: createId('si'), text: '___' },
        ],
      };
    case 'matching':
      return {
        id: createId('q'),
        kind: 'table',
        text:
          lang === 'bn'
            ? 'বাম পাশের অংশের সাথে ডান পাশের অংশের মিল করো:'
            : lang === 'ar'
            ? 'صل ما في العمود (أ) بما يناسبه في العمود (ب):'
            : 'Match the parts in Column A with Column B:',
        marks: 5,
        tableHeaders:
          lang === 'bn' ? ['কলাম ক', 'কলাম খ'] : lang === 'ar' ? ['العمود أ', 'العمود ب'] : ['Column A', 'Column B'],
        tableRows: [
          ['', ''],
          ['', ''],
          ['', ''],
          ['', ''],
          ['', ''],
        ],
      };
    case 'complete_table':
      return {
        id: createId('q'),
        kind: 'table',
        text:
          lang === 'bn'
            ? 'তথ্য দিয়ে নিচের ছকটি পূরণ করো:'
            : lang === 'ar'
            ? 'أكمل الجدول بالمعلومات المناسبة:'
            : 'Complete the table below with information from the text:',
        marks: 5,
        tableHeaders:
          lang === 'bn'
            ? ['বিষয়', 'স্থান / বছর', 'ফলাফল']
            : lang === 'ar'
            ? ['الحدث', 'الزمان / المكان', 'النتيجة']
            : ['Who / What', 'Place / Time', 'Result'],
        tableRows: [
          ['', '', ''],
          ['', '', ''],
          ['', '', ''],
        ],
      };
    case 'stats_table':
      return {
        id: createId('q'),
        kind: 'table',
        text:
          lang === 'bn'
            ? 'নিচের গণসংখ্যা নিবেশন সারণি থেকে গড় / মধ্যক নির্ণয় করো:'
            : lang === 'ar'
            ? 'أوجد المتوسط من الجدول التكراري التالي:'
            : 'Find the mean / median from the frequency distribution table below:',
        marks: 10,
        tableCompact: true,
        tableHeaders:
          lang === 'bn' ? ['শ্রেণিব্যাপ্তি', 'গণসংখ্যা'] : ['Class Interval', 'Frequency'],
        tableRows: [
          ['40-49', '5'],
          ['50-59', '8'],
          ['60-69', '12'],
          ['70-79', '7'],
        ],
      };
    case 'translation':
      return {
        id: createId('q'),
        kind: 'group',
        text:
          lang === 'bn'
            ? 'বাংলায় / ইংরেজিতে অনুবাদ করো:'
            : lang === 'ar'
            ? 'ترجم الجمل التالية:'
            : 'Translate the following sentences:',
        choiceNote: lang === 'bn' ? '(যেকোন ৫টি)' : lang === 'ar' ? '(خمسة فقط)' : '(any 5)',
        marks: 5,
        subStyle: defaultSubStyle,
        subCols: 1,
        subItems: [
          { id: createId('si'), text: '' },
          { id: createId('si'), text: '' },
          { id: createId('si'), text: '' },
        ],
      };
    case 'rearrange':
      return {
        id: createId('q'),
        kind: 'group',
        text:
          lang === 'bn'
            ? 'বাক্যগুলো সঠিক ক্রমে সাজিয়ে লেখো:'
            : lang === 'ar'
            ? 'أعد ترتيب الجمل التالية:'
            : 'Rearrange the following sentences in correct order:',
        marks: 8,
        subStyle: lang === 'bn' ? 'bn-paren' : 'en-paren',
        subCols: 1,
        subItems: [
          { id: createId('si'), text: '' },
          { id: createId('si'), text: '' },
          { id: createId('si'), text: '' },
          { id: createId('si'), text: '' },
        ],
      };
    case 'make_sentences':
      return {
        id: createId('q'),
        kind: 'group',
        text:
          lang === 'bn'
            ? 'নিচের শব্দগুলো দিয়ে বাক্য গঠন করো:'
            : lang === 'ar'
            ? 'كوّن جملاً مفيدة من الكلمات التالية:'
            : 'Make meaningful sentences with the following words:',
        wordList: lang === 'bn' ? 'সূর্য, নদী, বিদ্যালয়, বই, দেশ' : lang === 'ar' ? 'شمس، نهر، مدرسة، كتاب، وطن' : 'Sun, River, School, Book, Country',
        marks: 5,
        subStyle: defaultSubStyle,
        subCols: 2,
        subItems: [],
      };
    case 'grammar':
      return {
        id: createId('q'),
        kind: 'group',
        text:
          lang === 'bn'
            ? 'নির্দেশনা অনুসারে ব্যাকরণগত পরিবর্তন করো (ইসম/ফেল/হরফ / সিগাহ / Transformation):'
            : lang === 'ar'
            ? 'بيّن نوع الكلمة (اسم / فعل / حرف) أو الصيغة والإعراب:'
            : 'Do as directed (Right form of verb / Transformation / Narration / Punctuation):',
        marks: 5,
        subStyle: defaultSubStyle,
        subCols: 1,
        subItems: [
          { id: createId('si'), text: '' },
          { id: createId('si'), text: '' },
          { id: createId('si'), text: '' },
        ],
      };
    case 'poem_surah':
      return {
        id: createId('q'),
        kind: 'group',
        text:
          lang === 'bn'
            ? 'কবিতার প্রথম ৮ লাইন লেখো / সূরা বা দুআর অর্থ লেখো:'
            : lang === 'ar'
            ? 'اكتب الآيات / الدعاء التالي مع المعنى:'
            : 'Write the first 8 lines of the poem / Surah / Dua:',
        marks: 10,
        subStyle: defaultSubStyle,
        subCols: 1,
        subItems: [{ id: createId('si'), text: '' }],
      };
    case 'writing_task':
      return {
        id: createId('q'),
        kind: 'short',
        text:
          lang === 'bn'
            ? 'নিচের যেকোনো একটি বিষয়ে রচনা / পত্র / ভাবসম্প্রসারণ লেখো:'
            : lang === 'ar'
            ? 'اكتب موضوع تعبير أو رسالة حول أحد المواضيع التالية:'
            : 'Write a paragraph / letter / application / dialogue on the following topic:',
        marks: 10,
        lines: 0,
      };
    case 'oral':
      return {
        id: createId('q'),
        kind: 'short',
        text:
          lang === 'bn'
            ? 'মৌখিক পরীক্ষা / তিলাওয়াত ও হিফয যাচাই:'
            : lang === 'ar'
            ? 'الاختبار الشفهي / التسميع والحفظ:'
            : 'Oral / Viva / Recitation & Hifz assessment:',
        marks: 10,
        lines: 0,
      };
    case 'grid_empty':
      return {
        id: createId('q'),
        kind: 'grid',
        text:
          lang === 'bn'
            ? 'খালি ঘরে ধারাবাহিকভাবে লেখো:'
            : lang === 'ar'
            ? 'اكتب الحروف / الأرقام بالترتيب في المربعات:'
            : 'Write in order inside the empty boxes:',
        marks: 10,
        gridMode: 'empty',
        gridCols: 5,
        gridRows: 2,
        gridCells: Array.from({ length: 10 }, () => ''),
      };
    case 'grid_fill':
      return {
        id: createId('q'),
        kind: 'grid',
        text:
          lang === 'bn'
            ? 'খালি ঘরে সঠিক বর্ণ/সংখ্যা লেখো:'
            : lang === 'ar'
            ? 'املأ الفراغ في المربعات:'
            : 'Fill in the missing letters/numbers:',
        marks: 10,
        gridMode: 'fill',
        gridCols: 6,
        gridRows: 1,
        gridCells: lang === 'bn' ? ['ক', '', 'গ', '', 'ঙ', ''] : lang === 'ar' ? ['أ', '', 'ت', '', 'ج', ''] : ['A', '', 'C', '', 'E', ''],
      };
    case 'grid_arrange':
      return {
        id: createId('q'),
        kind: 'grid',
        text:
          lang === 'bn'
            ? 'এলোমেলো বর্ণ/সংখ্যা সাজিয়ে নিচের ঘরে লেখো:'
            : lang === 'ar'
            ? 'رتّب الحروف التالية واكتبها في المربعات:'
            : 'Arrange the jumbled letters/numbers and write in the boxes:',
        marks: 10,
        gridMode: 'arrange',
        gridCols: 6,
        gridRows: 1,
        gridArrangeText: lang === 'bn' ? 'গ - ক - চ - খ - ঘ - ঙ' : lang === 'ar' ? 'ص - ض - س - ش - ج - ح' : 'f - a - d - b - e - c',
        gridCells: ['', '', '', '', '', ''],
      };
    case 'grid_label':
      return {
        id: createId('q'),
        kind: 'grid',
        text:
          lang === 'bn'
            ? 'সমান চিহ্নের পাশে উত্তর লেখো:'
            : lang === 'ar'
            ? 'اكتب الإجابة بجانب كل رمز:'
            : 'Write the matching letter/word in each box:',
        marks: 10,
        gridMode: 'label-eq',
        gridCols: 4,
        gridRows: 1,
        gridCells: lang === 'bn' ? ['১=', '২=', '৩=', '৪='] : ['A=', 'B=', 'C=', 'D='],
      };
    case 'drawing':
      return {
        id: createId('q'),
        kind: 'drawing',
        text:
          lang === 'bn'
            ? 'ছবিটি রং করো:'
            : lang === 'ar'
            ? 'لوّن الشكل:'
            : 'Color the picture:',
        marks: 10,
        drawings: [{ id: createId('dr'), shape: 'mango', caption: '' }],
      };
    case 'writing':
      return {
        id: createId('q'),
        kind: 'writing',
        text:
          lang === 'bn'
            ? 'দাগের ওপর ও খালি ঘরে লেখো:'
            : lang === 'ar'
            ? 'اكتب في المربعات التالية:'
            : 'Trace and write in the boxes:',
        marks: 5,
        boxCount: 6,
        boxRows: 2,
        traceText: '',
      };
  }
}
